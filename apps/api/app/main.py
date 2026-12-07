"""FastAPI application entrypoint with security headers and rate-limiting middleware."""

from contextlib import asynccontextmanager

import sentry_sdk
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, engine
from app.core.logging import configure_logging
from app.core.rate_limit import rate_limiter
from app.models import Base
from app.services.seed import ensure_seed_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.app_env)
    if settings.sentry_dsn:
        sentry_sdk.init(dsn=settings.sentry_dsn, environment=settings.app_env)

    # In local dev/sqlite mode auto-create schema; production uses Alembic migrations.
    if settings.database_url.startswith("sqlite"):
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    try:
        async with AsyncSessionLocal() as session:
            await ensure_seed_data(session)
    except Exception:
        pass
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-Id"],
    )

    @app.middleware("http")
    async def security_and_rate_limit_middleware(request: Request, call_next) -> Response:
        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path
        if settings.app_env != "test" and (
            path.startswith("/api/v1/auth") or path.startswith("/api/v1/payments/initialize")
        ):
            try:
                rate_limiter.check(f"{client_ip}:{path}", limit=30, window_sec=60)
            except Exception as exc:
                return JSONResponse(status_code=429, content={"detail": str(exc)})

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response

    @app.get("/")
    async def root() -> dict:
        return {"status": "ok", "service": settings.app_name, "version": settings.app_version}

    app.include_router(api_router)
    return app


app = create_app()
