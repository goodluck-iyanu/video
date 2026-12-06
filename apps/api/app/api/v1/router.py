"""API v1 router registry."""

from fastapi import APIRouter

from app.api.v1.admin import router as admin_router
from app.api.v1.analysis import router as analysis_router
from app.api.v1.auth import router as auth_router
from app.api.v1.billing import router as billing_router
from app.api.v1.health import router as health_router
from app.api.v1.ingestion import router as ingestion_router
from app.api.v1.integrations import router as integrations_router
from app.api.v1.me import router as me_router
from app.api.v1.plans import router as plans_router
from app.api.v1.projects import router as projects_router
from app.api.v1.studio import router as studio_router
from app.api.v1.support import router as support_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(me_router)
api_router.include_router(plans_router)
api_router.include_router(projects_router)
api_router.include_router(ingestion_router)
api_router.include_router(integrations_router)
api_router.include_router(analysis_router)
api_router.include_router(studio_router)
api_router.include_router(billing_router)
api_router.include_router(admin_router)
api_router.include_router(support_router)
