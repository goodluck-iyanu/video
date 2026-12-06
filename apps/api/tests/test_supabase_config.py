"""Tests for Supabase connection string normalization (SSL + PgBouncer pooler)."""

from app.core.database import prepare_async_db_config


def test_supabase_pooler_url_normalization():
    raw = "postgresql://postgres.abcdef:secret@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require"
    norm_url, c_args = prepare_async_db_config(raw)
    assert norm_url.startswith("postgresql+asyncpg://")
    assert "sslmode=" not in norm_url
    assert c_args["ssl"] == "require"
    assert c_args["statement_cache_size"] == 0


def test_sqlite_url_unchanged():
    norm_url, c_args = prepare_async_db_config("sqlite+aiosqlite:///:memory:")
    assert norm_url == "sqlite+aiosqlite:///:memory:"
    assert c_args == {"check_same_thread": False}
