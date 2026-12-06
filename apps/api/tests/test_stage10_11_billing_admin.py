"""Stage 10 & 11 tests: Paystack payment verification, webhooks, credit ledger, and RBAC admin controls."""

import hashlib
import hmac
import json

from app.api.v1.billing import get_payment_provider
from app.core.config import get_settings
from app.main import app as fastapi_app
from app.services.payments import PaymentInitResult, PaymentVerifyResult


class _FakePaystackProvider:
    name = "paystack"

    async def initialize_transaction(self, *, reference: str, **_kwargs) -> PaymentInitResult:
        return PaymentInitResult(
            reference=reference,
            authorization_url=f"https://checkout.paystack.com/{reference}",
            access_code="access_test_123",
        )

    async def verify_transaction(self, reference: str) -> PaymentVerifyResult:
        return PaymentVerifyResult(
            reference=reference,
            status="success",
            amount_minor=1200000,
            currency="NGN",
            customer_code="CUS_test_123",
        )


async def test_paystack_init_verify_and_idempotent_webhook(client, db_session):
    settings = get_settings()
    settings.paystack_webhook_secret = "test_paystack_secret_key"

    tok = await client.post("/api/v1/auth/dev-token", json={"email": "payer@example.com"})
    headers = {"Authorization": f"Bearer {tok.json()['access_token']}"}

    # Override Paystack provider dependency cleanly for test
    async def _fake_dep():
        return _FakePaystackProvider()

    client._transport.app.dependency_overrides[get_payment_provider] = _fake_dep

    init_res = await client.post(
        "/api/v1/payments/initialize",
        headers=headers,
        json={"purpose": "subscription", "plan_code": "creator", "billing_cycle": "monthly"},
    )
    assert init_res.status_code == 200
    ref = init_res.json()["reference"]
    assert init_res.json()["amount_minor"] == 1200000

    # Server-side verify grants 60 credits + initial 5 = 65
    ver_res = await client.get(f"/api/v1/payments/verify/{ref}", headers=headers)
    assert ver_res.status_code == 200
    assert ver_res.json()["verified"] is True

    bal = await client.get("/api/v1/credits/balance", headers=headers)
    assert bal.json()["available_credits"] == 65

    # Webhook signature check: invalid signature rejected
    bad_sig = await client.post(
        "/api/v1/webhooks/paystack",
        headers={"x-paystack-signature": "invalid"},
        content=b'{"event":"charge.success","data":{"id":99}}',
    )
    assert bad_sig.status_code == 401

    # Valid HMAC-SHA512 webhook processed idempotently (does NOT double-credit)
    payload = json.dumps({"event": "charge.success", "data": {"id": 991, "reference": ref, "amount": 1200000}}).encode()
    sig = hmac.new(settings.paystack_webhook_secret.encode(), payload, hashlib.sha512).hexdigest()
    ok_hook = await client.post(
        "/api/v1/webhooks/paystack",
        headers={"x-paystack-signature": sig},
        content=payload,
    )
    assert ok_hook.status_code == 200
    assert ok_hook.json()["status"] == "processed"

    dup_hook = await client.post(
        "/api/v1/webhooks/paystack",
        headers={"x-paystack-signature": sig},
        content=payload,
    )
    assert dup_hook.json()["status"] == "duplicate_ignored"

    bal2 = await client.get("/api/v1/credits/balance", headers=headers)
    assert bal2.json()["available_credits"] == 65
    fastapi_app.dependency_overrides.clear()


async def test_admin_rbac_and_controls(client):
    user_tok = await client.post("/api/v1/auth/dev-token", json={"email": "regular@example.com", "role": "user"})
    admin_tok = await client.post("/api/v1/auth/dev-token", json={"email": "boss@example.com", "role": "admin"})
    user_headers = {"Authorization": f"Bearer {user_tok.json()['access_token']}"}
    admin_headers = {"Authorization": f"Bearer {admin_tok.json()['access_token']}"}
    regular_id = user_tok.json()["user_id"]

    # Non-admin blocked from admin endpoints
    assert (await client.get("/api/v1/admin/overview", headers=user_headers)).status_code == 403

    ov = await client.get("/api/v1/admin/overview", headers=admin_headers)
    assert ov.status_code == 200
    assert ov.json()["system_health"] == "healthy"

    # Admin adjusts user credits with recorded reason
    adj = await client.patch(
        f"/api/v1/admin/users/{regular_id}",
        headers=admin_headers,
        json={"credit_adjustment": 15, "adjustment_reason": "Support goodwill credit"},
    )
    assert adj.status_code == 200

    # Admin switches AI model dynamically
    ai_upd = await client.patch(
        "/api/v1/admin/settings/ai",
        headers=admin_headers,
        json={"gemini_analysis_model": "gemini-4-carbon"},
    )
    assert ai_upd.status_code == 200
    assert ai_upd.json()["gemini_analysis_model"] == "gemini-4-carbon"

    # Audit log recorded
    logs = await client.get("/api/v1/admin/audit-logs", headers=admin_headers)
    assert logs.status_code == 200
    assert len(logs.json()) >= 2
