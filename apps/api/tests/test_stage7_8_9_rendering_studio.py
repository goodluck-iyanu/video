"""Stage 7, 8 & 9 tests: reframing smoother, ASS subtitles, FFmpeg builder, Studio clips, brand kits, exports."""

from pathlib import Path

from app.models.media import Video
from app.services.reframing import CropWindow, smooth_crop_trajectory
from app.services.rendering import build_ffmpeg_render_command, build_thumbnail_command
from app.services.subtitles import build_ass_subtitles, hex_to_ass_color


def test_smart_reframing_smoothing_and_bounds():
    # Horizontal 1920x1080 -> Vertical 9:16 (606x1080), face moves from left to right
    centers = [400.0, 410.0, 1500.0, 1520.0, None]
    windows = smooth_crop_trajectory(centers, src_w=1920, src_h=1080, target_aspect_ratio="9:16")
    assert len(windows) == 5
    for w in windows:
        assert w.crop_w % 2 == 0
        assert w.crop_h == 1080
        assert 0 <= w.x <= 1920 - w.crop_w
    # Velocity clamping prevents instantaneous jump from center (960) to 1500
    assert windows[2].x - windows[1].x <= 25


def test_ass_subtitle_generation_karaoke_and_unicode():
    segments = [
        {
            "start_ms": 1000,
            "end_ms": 4000,
            "text": "Welcome creators — Àṣẹ & {escaped}!",
            "words": [
                {"word": "Welcome", "start_ms": 1000, "end_ms": 1800},
                {"word": "creators", "start_ms": 1800, "end_ms": 2800},
                {"word": "Àṣẹ", "start_ms": 2800, "end_ms": 3800},
            ],
        }
    ]
    ass = build_ass_subtitles(
        segments,
        clip_start_ms=500,
        clip_end_ms=5000,
        style_overrides={"preset": "karaoke", "highlight_color": "#22C55E"},
    )
    assert "[V4+ Styles]" in ass
    assert "\\kf" in ass
    assert "Àṣẹ" in ass
    assert hex_to_ass_color("#22C55E") == "&H005EC522"


def test_ffmpeg_command_builder_with_music_ducking_and_watermark(tmp_path: Path):
    music = tmp_path / "bgm.mp3"
    music.write_bytes(b"ID3")
    cmd = build_ffmpeg_render_command(
        input_video=tmp_path / "in.mp4",
        output_video=tmp_path / "out.mp4",
        start_sec=12.5,
        duration_sec=30.0,
        crop=CropWindow(crop_w=608, crop_h=1080, x=656, y=0),
        resolution="1080p",
        aspect_ratio="9:16",
        codec="h264",
        editing_style="podcast_viral",
        ass_subtitle_path=tmp_path / "subs.ass",
        music_path=music,
        watermarked=True,
    )
    joined = " ".join(cmd)
    assert "crop=608:1080:656:0" in joined
    assert "scale=1080:1920" in joined
    assert "sidechaincompress" in joined
    assert "drawtext=text='ClipForge Dev'" in joined
    assert "libx264" in joined

    t_cmd = build_thumbnail_command(input_video=tmp_path / "in.mp4", output_jpg=tmp_path / "thumb.jpg")
    assert "-vframes" in t_cmd


async def test_studio_clip_brand_kit_and_render_cancel(client, db_session):
    tok = await client.post("/api/v1/auth/dev-token", json={"email": "studio@example.com"})
    headers = {"Authorization": f"Bearer {tok.json()['access_token']}"}
    user_id = tok.json()["user_id"]

    proj = await client.post("/api/v1/projects", headers=headers, json={"title": "Studio Demo"})
    proj_id = proj.json()["id"]

    import uuid

    vid = Video(
        project_id=uuid.UUID(proj_id),
        owner_id=uuid.UUID(user_id),
        source_type="upload",
        original_filename="source.mp4",
        rights_attested=True,
        status="ready",
    )
    db_session.add(vid)
    await db_session.commit()

    # Brand kit CRUD
    bk = await client.post(
        "/api/v1/brand-kits",
        headers=headers,
        json={"name": "Agency Main", "font_family": "Montserrat"},
    )
    assert bk.status_code == 201
    kit_id = bk.json()["id"]

    # Create & autosave clip
    clip_res = await client.post(
        f"/api/v1/projects/{proj_id}/clips",
        headers=headers,
        json={
            "video_id": str(vid.id),
            "title": "Clip 1",
            "start_ms": 5000,
            "end_ms": 35000,
            "aspect_ratio": "9:16",
            "editing_style": "podcast_viral",
        },
    )
    assert clip_res.status_code == 201
    clip_id = clip_res.json()["id"]

    patch = await client.patch(
        f"/api/v1/clips/{clip_id}",
        headers=headers,
        json={
            "start_ms": 6000,
            "end_ms": 36000,
            "brand_kit_id": kit_id,
            "subtitle_style": {"preset": "karaoke", "words_per_line": 3},
        },
    )
    assert patch.status_code == 200

    # Trigger render (reserves 1 credit) then cancel (releases credit cleanly)
    ren = await client.post(
        f"/api/v1/clips/{clip_id}/render",
        headers=headers,
        json={"resolution": "1080p", "codec": "h264", "export_preset": "tiktok"},
    )
    assert ren.status_code == 202
    job_id = ren.json()["job_id"]
    assert ren.json()["watermarked"] is True

    cancel = await client.post(f"/api/v1/jobs/{job_id}/cancel", headers=headers)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelled"

    me = await client.get("/api/v1/me", headers=headers)
    assert me.json()["credits"]["available"] == 5
    assert me.json()["credits"]["reserved"] == 0
