"""Dramatiq background worker actors for video ingestion, AI analysis, and rendering."""

import asyncio
import json
import uuid
from datetime import UTC, datetime

import dramatiq
import redis
from dramatiq.brokers.redis import RedisBroker

from app.core.config import get_settings

settings = get_settings()
broker = RedisBroker(url=settings.redis_url)
dramatiq.set_broker(broker)


def publish_job_progress(job_id: str, status: str, progress_pct: int, message: str = "") -> None:
    try:
        r = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=1)
        r.publish(
            f"job_progress:{job_id}",
            json.dumps({"job_id": job_id, "status": status, "progress_pct": progress_pct, "message": message}),
        )
    except Exception:
        pass


@dramatiq.actor(queue_name="render", max_retries=2, time_limit=900_000)
def render_clip_actor(rendering_job_id: str) -> None:
    async def _run() -> None:
        from app.core.database import AsyncSessionLocal
        from app.models.editing import RenderingJob

        async with AsyncSessionLocal() as db:
            job = await db.get(RenderingJob, uuid.UUID(rendering_job_id))
            if not job or job.status == "cancelled":
                return
            job.status = "running"
            job.started_at = datetime.now(UTC)
            job.progress_pct = 15
            await db.commit()
            publish_job_progress(rendering_job_id, "running", 15, "Worker picked up render job")

    asyncio.run(_run())
