"""Stage 6 tests: chunked timeline planning, credit estimation, pipeline execution, and transcript editing."""

from app.models.ai import AIAnalysis
from app.models.billing import CreditBalance
from app.models.media import Video, VideoMetadata
from app.modules.ai.interfaces import AIUsageMetrics
from app.modules.ai.schemas import ClipSuggestion, VideoAnalysisResponse
from app.services.analysis_pipeline import (
    estimate_analysis_credits,
    plan_analysis_chunks,
    run_video_analysis_pipeline,
    upsert_transcript_segments,
)
from app.services.credits import reserve_credits


class _FakeGeminiPipelineProvider:
    name = "gemini"

    def analyze_video_chunk(self, *, chunk_start_sec, chunk_end_sec, **_kwargs):
        # Simulate highlights inside each chunk using global offsets
        c1_start = chunk_start_sec + 15.0
        c1_end = min(chunk_end_sec, c1_start + 35.0)
        return VideoAnalysisResponse(
            summary="Chunk analysis",
            clips=[
                ClipSuggestion(
                    start_time=c1_start,
                    end_time=c1_end,
                    title=f"Insight at {int(c1_start)}s",
                    opening_quality=9,
                    context_completeness=9,
                    interesting_score=8,
                )
            ],
        ), AIUsageMetrics(
            provider="gemini",
            model="gemini-3.8-flash",
            operation="video_analysis",
            input_tokens=15000,
            output_tokens=400,
            estimated_cost_usd=0.01275,
        )


def test_long_video_chunk_planning_and_credit_estimation():
    # 35-minute video -> overlapping 12-min chunks with 60s overlap
    chunks = plan_analysis_chunks(2100.0, chunk_sec=720.0, overlap_sec=60.0)
    assert len(chunks) == 4
    assert chunks[0] == (0.0, 720.0)
    assert chunks[1][0] == 660.0
    assert chunks[-1][1] == 2100.0

    assert estimate_analysis_credits(600.0, target_clips=5, resolution="1080p") == 15
    assert estimate_analysis_credits(600.0, target_clips=5, resolution="4k") == 20


async def test_analysis_pipeline_and_transcript_editing(client, db_session):
    tok_res = await client.post("/api/v1/auth/dev-token", json={"email": "stage6@example.com"})
    token = tok_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    proj_res = await client.post("/api/v1/projects", headers=headers, json={"title": "60m Podcast"})
    proj_id = proj_res.json()["id"]

    # Create video + 150s metadata directly in DB for pipeline test
    me = await client.get("/api/v1/me", headers=headers)
    import uuid

    user_uuid = uuid.UUID(me.json()["user"]["id"])
    video = Video(
        project_id=uuid.UUID(proj_id),
        owner_id=user_uuid,
        source_type="upload",
        original_filename="long_podcast.mp4",
        rights_attested=True,
        status="ready",
    )
    db_session.add(video)
    await db_session.flush()
    db_session.add(VideoMetadata(video_id=video.id, duration_sec=150.0, width=1920, height=1080, fps=30.0))
    await db_session.commit()

    # Upsert transcript & test segment edit endpoint
    transcript = await upsert_transcript_segments(
        db_session,
        video_id=video.id,
        provider="faster_whisper",
        model="small",
        language="en",
        has_word_timestamps=True,
        segments=[
            {
                "speaker": "Host",
                "start_ms": 1000,
                "end_ms": 5000,
                "text": "Welcom to the show.",
                "words": [{"word": "Welcom", "start_ms": 1000, "end_ms": 1500}],
            }
        ],
    )

    tr_get = await client.get(f"/api/v1/videos/{video.id}/transcript", headers=headers)
    assert tr_get.status_code == 200
    seg_id = tr_get.json()["segments"][0]["id"]

    edit_res = await client.patch(
        f"/api/v1/transcripts/{transcript.id}/segments/{seg_id}",
        headers=headers,
        json={"text": "Welcome to the show."},
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["is_user_edited"] is True

    # Cost estimate & pipeline run with credit reserve + commit
    est = await client.post(
        f"/api/v1/videos/{video.id}/cost-estimate",
        headers=headers,
        json={"target_clips": 2, "resolution": "1080p"},
    )
    assert est.status_code == 200
    assert est.json()["estimated_credits"] == 5

    analysis = AIAnalysis(
        video_id=video.id,
        provider="gemini",
        model="gemini-3.8-flash",
        target_duration_preset="30s",
        editing_style="podcast_viral",
        status="queued",
    )
    db_session.add(analysis)
    await db_session.flush()
    await reserve_credits(
        db_session,
        owner_id=user_uuid,
        amount=3,
        idempotency_key=f"reserve:test:{analysis.id}",
        reason="Test reserve",
        reference_type="ai_analysis",
        reference_id=analysis.id,
    )
    await db_session.commit()

    cands = await run_video_analysis_pipeline(
        db_session,
        analysis=analysis,
        video=video,
        credits_reserved=3,
        provider_override=_FakeGeminiPipelineProvider(),
    )
    assert len(cands) == 1

    cand_res = await client.get(f"/api/v1/videos/{video.id}/candidates", headers=headers)
    assert cand_res.status_code == 200
    assert len(cand_res.json()) == 1
    assert cand_res.json()[0]["title"] == "Insight at 15s"

    # Credits committed cleanly (5 - 3 = 2 available, 0 reserved)
    bal_res = await db_session.get(CreditBalance, user_uuid)
    assert bal_res.available_credits == 2
    assert bal_res.reserved_credits == 0
