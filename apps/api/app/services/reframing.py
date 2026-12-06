"""Smart speaker-aware reframing and smoothed virtual camera crop solver."""

from dataclasses import dataclass
from pathlib import Path


@dataclass
class CropWindow:
    crop_w: int
    crop_h: int
    x: int
    y: int


def compute_crop_dimensions(src_w: int, src_h: int, target_aspect_ratio: str) -> tuple[int, int]:
    ratios = {"9:16": 9 / 16, "16:9": 16 / 9, "1:1": 1.0}
    target_r = ratios.get(target_aspect_ratio, 9 / 16)
    src_r = src_w / src_h if src_h > 0 else 16 / 9

    if src_r >= target_r:
        crop_h = src_h
        crop_w = int(round(crop_h * target_r))
    else:
        crop_w = src_w
        crop_h = int(round(crop_w / target_r))

    # Ensure even dimensions for YUV420p H.264/H.265 encoding
    crop_w = max(2, crop_w - (crop_w % 2))
    crop_h = max(2, crop_h - (crop_h % 2))
    return crop_w, crop_h


def smooth_crop_trajectory(
    face_centers_x: list[float | None],
    *,
    src_w: int,
    src_h: int,
    target_aspect_ratio: str = "9:16",
    alpha: float = 0.18,
    deadzone_ratio: float = 0.05,
    max_step_px: int = 24,
) -> list[CropWindow]:
    """
    Smooth horizontal camera panning using EMA + dead-zone hysteresis + max velocity clamp.
    Falls back cleanly to center-crop when no face is detected.
    """
    crop_w, crop_h = compute_crop_dimensions(src_w, src_h, target_aspect_ratio)
    max_x = max(0, src_w - crop_w)
    center_y = max(0, (src_h - crop_h) // 2)
    deadzone_px = src_w * deadzone_ratio

    current_cx = src_w / 2.0
    windows: list[CropWindow] = []

    for detected_cx in face_centers_x or [None]:
        target_cx = float(detected_cx) if detected_cx is not None else current_cx
        if abs(target_cx - current_cx) > deadzone_px:
            next_cx = current_cx + alpha * (target_cx - current_cx)
            delta = next_cx - current_cx
            if abs(delta) > max_step_px:
                next_cx = current_cx + (max_step_px if delta > 0 else -max_step_px)
            current_cx = next_cx

        x = int(round(current_cx - crop_w / 2.0))
        x = max(0, min(max_x, x))
        windows.append(CropWindow(crop_w=crop_w, crop_h=crop_h, x=x, y=center_y))

    return windows


def extract_face_centers_mediapipe(
    video_path: Path, start_sec: float, end_sec: float, sample_fps: float = 4.0
) -> list[float | None]:
    """Optional MediaPipe face detection hook for worker nodes."""
    try:
        import cv2  # type: ignore
        import mediapipe as mp  # type: ignore
    except ImportError:
        return [None]

    if not video_path.exists():
        return [None]

    cap = cv2.VideoCapture(str(video_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1920)
    step = max(1, int(round(fps / sample_fps)))
    start_frame = int(start_sec * fps)
    end_frame = int(end_sec * fps)

    centers: list[float | None] = []
    with mp.solutions.face_detection.FaceDetection(model_selection=1, min_detection_confidence=0.5) as fd:
        cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)
        frame_idx = start_frame
        while frame_idx <= end_frame:
            ok, frame = cap.read()
            if not ok:
                break
            if (frame_idx - start_frame) % step == 0:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                res = fd.process(rgb)
                if res.detections:
                    best = max(
                        res.detections,
                        key=lambda d: d.location_data.relative_bounding_box.width
                        * d.location_data.relative_bounding_box.height,
                    )
                    bb = best.location_data.relative_bounding_box
                    centers.append((bb.xmin + bb.width / 2.0) * width)
                else:
                    centers.append(None)
            frame_idx += 1
    cap.release()
    return centers or [None]
