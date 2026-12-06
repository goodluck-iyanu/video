"""Stage 2 tests: 29+ table schema completeness, health endpoints, and dynamic pricing plans."""

from app.models import Base


def test_all_required_tables_registered():
    expected_tables = {
        "users",
        "profiles",
        "organizations",
        "teams",
        "team_memberships",
        "projects",
        "videos",
        "video_metadata",
        "storage_records",
        "transcripts",
        "transcript_segments",
        "ai_analyses",
        "clip_candidates",
        "brand_kits",
        "clips",
        "editing_instructions",
        "rendering_jobs",
        "exported_files",
        "pricing_plans",
        "subscriptions",
        "credit_balances",
        "credit_transactions",
        "payments",
        "payment_webhooks",
        "connected_accounts",
        "api_usage",
        "notifications",
        "support_tickets",
        "audit_logs",
        "platform_settings",
    }
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))


async def test_health_and_plans_seed(client):
    res = await client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    plans_res = await client.get("/api/v1/plans")
    assert plans_res.status_code == 200
    codes = [p["code"] for p in plans_res.json()]
    assert codes == ["free", "starter", "creator", "pro"]
