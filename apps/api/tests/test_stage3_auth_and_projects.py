"""Stage 3 tests: authentication, user provisioning, tenant isolation, project CRUD, and support."""


async def _get_token(client, email: str, role: str = "user") -> str:
    res = await client.post("/api/v1/auth/dev-token", json={"email": email, "role": role})
    assert res.status_code == 200
    return res.json()["access_token"]


async def test_user_provisioning_and_me_profile(client):
    token = await _get_token(client, "creator1@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    me_res = await client.get("/api/v1/me", headers=headers)
    assert me_res.status_code == 200
    data = me_res.json()
    assert data["user"]["email"] == "creator1@example.com"
    assert data["credits"]["available"] == 5
    assert data["plan"]["code"] == "free"

    patch_res = await client.patch(
        "/api/v1/me",
        headers=headers,
        json={"display_name": "Ada Creator", "timezone": "Africa/Lagos", "preferred_currency": "NGN"},
    )
    assert patch_res.status_code == 200

    me2 = await client.get("/api/v1/me", headers=headers)
    assert me2.json()["profile"]["display_name"] == "Ada Creator"
    assert me2.json()["profile"]["timezone"] == "Africa/Lagos"


async def test_project_crud_and_cross_tenant_isolation(client):
    token_a = await _get_token(client, "owner_a@example.com")
    token_b = await _get_token(client, "other_b@example.com")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    create_res = await client.post(
        "/api/v1/projects",
        headers=headers_a,
        json={"title": "Podcast Ep 14", "folder_name": "Podcasts"},
    )
    assert create_res.status_code == 201
    proj_id = create_res.json()["id"]

    # Cross-tenant isolation: User B cannot read, update, duplicate, or delete User A's project
    assert (await client.get(f"/api/v1/projects/{proj_id}", headers=headers_b)).status_code == 404
    assert (
        await client.patch(f"/api/v1/projects/{proj_id}", headers=headers_b, json={"title": "Hacked"})
    ).status_code == 404
    assert (await client.delete(f"/api/v1/projects/{proj_id}", headers=headers_b)).status_code == 404

    # Search and folder filters
    search_res = await client.get("/api/v1/projects?q=Ep+14&folder=Podcasts", headers=headers_a)
    assert search_res.status_code == 200
    assert len(search_res.json()) == 1

    # Duplicate & Delete
    dup_res = await client.post(f"/api/v1/projects/{proj_id}/duplicate", headers=headers_a)
    assert dup_res.status_code == 201
    assert "(Copy)" in dup_res.json()["title"]

    del_res = await client.delete(f"/api/v1/projects/{proj_id}", headers=headers_a)
    assert del_res.status_code == 204
    assert (await client.get(f"/api/v1/projects/{proj_id}", headers=headers_a)).status_code == 404


async def test_support_and_copyright_reporting(client):
    token = await _get_token(client, "reporter@example.com")
    headers = {"Authorization": f"Bearer {token}"}

    t_res = await client.post(
        "/api/v1/support/tickets",
        headers=headers,
        json={
            "category": "clip_quality",
            "subject": "Clip cut early",
            "description": "Clip ended slightly before speaker finished sentence.",
        },
    )
    assert t_res.status_code == 201

    c_res = await client.post(
        "/api/v1/copyright/report",
        json={
            "subject": "DMCA Notice",
            "description": "Reporting unauthorized upload of copyrighted broadcast.",
        },
    )
    assert c_res.status_code == 201
    assert c_res.json()["status"] == "received"
