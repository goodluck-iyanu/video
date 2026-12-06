"""Stage 12 & 13 tests: security headers, production MFA/auth guards, suspended accounts, rate limits, concurrency."""

import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.main import create_app
from app.services.credits import reserve_credits


async def test_security_headers_and_suspended_user_blocked(client):
    res = await client.get("/api/v1/health")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["referrer-policy"] == "strict-origin-when-cross-origin"

    # Provision regular user & admin, then suspend regular user
    u_tok = await client.post("/api/v1/auth/dev-token", json={"email": "suspend_me@example.com"})
    a_tok = await client.post("/api/v1/auth/dev-token", json={"email": "sec_admin@example.com", "role": "admin"})
    u_headers = {"Authorization": f"Bearer {u_tok.json()['access_token']}"}
    a_headers = {"Authorization": f"Bearer {a_tok.json()['access_token']}"}
    uid = u_tok.json()["user_id"]

    susp = await client.patch(
        f"/api/v1/admin/users/{uid}",
        headers=a_headers,
        json={"status": "suspended", "suspended_reason": "Policy violation"},
    )
    assert susp.status_code == 200
    assert (await client.get("/api/v1/me", headers=u_headers)).status_code == 403


async def test_production_mode_disables_dev_token_and_enforces_aal2(db_session):
    settings = get_settings()
    orig_env = settings.app_env
    try:
        settings.app_env = "production"
        prod_app = create_app()
        assert prod_app.docs_url is None

        from httpx import ASGITransport, AsyncClient

        from app.core.database import get_db

        async def _override():
            yield db_session

        prod_app.dependency_overrides[get_db] = _override
        async with AsyncClient(transport=ASGITransport(app=prod_app), base_url="http://test") as pc:
            # dev-token must 404 in production
            dev_res = await pc.post("/api/v1/auth/dev-token", json={"email": "x@example.com"})
            assert dev_res.status_code == 404

            # Admin JWT without MFA (aal1) must be rejected with 403 in production
            now = datetime.now(UTC)
            token_aal1 = jwt.encode(
                {
                    "sub": str(uuid.uuid4()),
                    "email": "mfa_test@example.com",
                    "app_role": "admin",
                    "aal": "aal1",
                    "exp": int((now + timedelta(hours=1)).timestamp()),
                },
                settings.supabase_jwt_secret,
                algorithm="HS256",
            )
            adm = await pc.get("/api/v1/admin/overview", headers={"Authorization": f"Bearer {token_aal1}"})
            assert adm.status_code == 403
    finally:
        settings.app_env = orig_env


def test_rate_limiter_blocks_burst():
    limiter = SlidingWindowRateLimiter()
    for _ in range(3):
        limiter.check("1.2.3.4:/auth", limit=3, window_sec=60)
    with pytest.raises(HTTPException) as exc:
        limiter.check("1.2.3.4:/auth", limit=3, window_sec=60)
    assert exc.value.status_code == 429


async def test_credit_idempotency_and_overdraft_prevention(client, db_session):
    tok = await client.post("/api/v1/auth/dev-token", json={"email": "ledger@example.com"})
    uid = uuid.UUID(tok.json()["user_id"])

    # Reserve 4 out of 5 credits with same idempotency key twice -> only 4 reserved once
    await reserve_credits(
        db_session,
        owner_id=uid,
        amount=4,
        idempotency_key="idem-op-1",
        reason="First",
        reference_type="job",
        reference_id=uuid.uuid4(),
    )
    await reserve_credits(
        db_session,
        owner_id=uid,
        amount=4,
        idempotency_key="idem-op-1",
        reason="Duplicate retry",
        reference_type="job",
        reference_id=uuid.uuid4(),
    )
    # Trying to reserve 2 more when only 1 remains must fail with 402
    with pytest.raises(HTTPException) as exc:
        await reserve_credits(
            db_session,
            owner_id=uid,
            amount=2,
            idempotency_key="idem-op-2",
            reason="Overdraft",
            reference_type="job",
            reference_id=uuid.uuid4(),
        )
    assert exc.value.status_code == 402
