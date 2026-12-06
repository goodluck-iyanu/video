"""Async SQLAlchemy engine, Supabase PgBouncer/SSL normalization, and DB utilities."""

from collections.abc import AsyncGenerator
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings


def prepare_async_db_config(raw_url: str) -> tuple[str, dict]:
    """Normalize PostgreSQL/Supabase URIs for asyncpg (SSL + PgBouncer pooler compatibility)."""
    if raw_url.startswith("sqlite"):
        return raw_url, {"check_same_thread": False}

    url = raw_url
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    connect_args: dict = {}

    sslmode = query.pop("sslmode", [None])[0]
    if sslmode in {"require", "verify-ca", "verify-full"} or "supabase." in (parsed.hostname or ""):
        connect_args["ssl"] = "require"

    # Supabase Transaction Pooler (port 6543) uses PgBouncer and disables prepared statement cache
    if parsed.port == 6543 or "pooler.supabase.com" in (parsed.hostname or ""):
        connect_args["statement_cache_size"] = 0

    clean_query = urlencode(query, doseq=True)
    normalized_url = urlunparse(parsed._replace(query=clean_query))
    return normalized_url, connect_args


settings = get_settings()
_db_url, _connect_args = prepare_async_db_config(settings.database_url)

engine = create_async_engine(
    _db_url,
    echo=False,
    pool_pre_ping=True,
    connect_args=_connect_args,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session


async def check_db_health() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
