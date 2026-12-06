"""Health and readiness endpoints."""

from fastapi import APIRouter, Response, status

from app.core.config import get_settings
from app.core.database import check_db_health

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_env,
    }


@router.get("/health/ready")
async def readiness(response: Response) -> dict:
    db_ok = await check_db_health()
    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "ready" if db_ok else "degraded", "database": db_ok}
