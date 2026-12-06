"""Stage 4 tests: upload validation, magic bytes, SSRF protection, URL classification, and integrations."""


async def _auth_headers(client, email: str = "ingest@example.com") -> tuple[dict, str]:
    res = await client.post("/api/v1/auth/dev-token", json={"email": email})
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    proj = await client.post("/api/v1/projects", headers=headers, json={"title": "Upload Test Project"})
    return headers, proj.json()["id"]


async def test_upload_validation_magic_bytes_and_delete(client):
    headers, project_id = await _auth_headers(client, "uploader1@example.com")

    # Reject without copyright attestation
    no_rights = await client.post(
        f"/api/v1/projects/{project_id}/uploads/init",
        headers=headers,
        json={"filename": "talk.mp4", "size_bytes": 1024, "rights_attested": False},
    )
    assert no_rights.status_code == 400

    # Reject unsupported file extension
    bad_ext = await client.post(
        f"/api/v1/projects/{project_id}/uploads/init",
        headers=headers,
        json={"filename": "malware.exe", "size_bytes": 1024, "rights_attested": True},
    )
    assert bad_ext.status_code == 400

    # Reject oversized upload above Free plan 500 MB cap
    too_big = await client.post(
        f"/api/v1/projects/{project_id}/uploads/init",
        headers=headers,
        json={"filename": "huge.mp4", "size_bytes": 600 * 1024 * 1024, "rights_attested": True},
    )
    assert too_big.status_code == 400

    # Valid upload init
    init_res = await client.post(
        f"/api/v1/projects/{project_id}/uploads/init",
        headers=headers,
        json={"filename": "podcast.mp4", "size_bytes": 64, "rights_attested": True},
    )
    assert init_res.status_code == 201
    data = init_res.json()
    object_key = data["object_key"]
    video_id = data["video_id"]

    # Reject fake MP4 bytes
    bad_magic = await client.put(
        f"/api/v1/storage/local/{object_key}",
        headers=headers,
        content=b"not a real video file at all",
    )
    assert bad_magic.status_code == 400

    # Accept valid ISO-BMFF ftyp header
    valid_mp4 = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom"
    ok_put = await client.put(
        f"/api/v1/storage/local/{object_key}",
        headers=headers,
        content=valid_mp4,
    )
    assert ok_put.status_code == 200
    assert ok_put.json()["size_bytes"] == len(valid_mp4)

    comp = await client.post(f"/api/v1/videos/{video_id}/uploads/complete", headers=headers, json={})
    assert comp.status_code == 200

    # Delete video cleans up storage
    del_res = await client.delete(f"/api/v1/videos/{video_id}", headers=headers)
    assert del_res.status_code == 204
    assert (await client.get(f"/api/v1/videos/{video_id}", headers=headers)).status_code == 404


async def test_url_import_ssrf_and_platform_compliance(client):
    headers, project_id = await _auth_headers(client, "urlcheck@example.com")

    # SSRF protection blocks localhost / private / metadata endpoints
    ssrf_local = await client.post(
        f"/api/v1/projects/{project_id}/import-url",
        headers=headers,
        json={"url": "http://127.0.0.1/secret.mp4", "rights_attested": True},
    )
    assert ssrf_local.status_code == 400

    ssrf_meta = await client.post(
        f"/api/v1/projects/{project_id}/import-url",
        headers=headers,
        json={"url": "https://169.254.169.254/latest/meta-data/clip.mp4", "rights_attested": True},
    )
    assert ssrf_meta.status_code == 400

    # YouTube / TikTok / Instagram clearly refused with explanation
    yt = await client.post(
        f"/api/v1/projects/{project_id}/import-url",
        headers=headers,
        json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "rights_attested": True},
    )
    assert yt.status_code == 200
    assert yt.json()["accepted"] is False
    assert yt.json()["category"] == "official_integration_required"

    # Google Drive authorized import accepted
    gd = await client.post(
        f"/api/v1/projects/{project_id}/import-url",
        headers=headers,
        json={"url": "https://drive.google.com/file/d/abc123/view", "rights_attested": True},
    )
    assert gd.status_code == 200
    assert gd.json()["accepted"] is True
    assert gd.json()["provider"] == "gdrive"


async def test_integrations_registry_and_encrypted_connect(client):
    headers, _ = await _auth_headers(client, "oauth@example.com")
    list_res = await client.get("/api/v1/integrations", headers=headers)
    assert list_res.status_code == 200
    providers = {p["provider"]: p for p in list_res.json()["providers"]}
    assert providers["tiktok"]["supports_import"] is False
    assert providers["tiktok"]["supports_publish"] is True
    assert providers["gdrive"]["supports_import"] is True

    conn_res = await client.post(
        "/api/v1/integrations/gdrive/connect",
        headers=headers,
        json={
            "external_account_id": "gd-123",
            "display_label": "Studio Drive",
            "access_token": "ya29.secret_test_token",
            "scopes": ["drive.readonly"],
        },
    )
    assert conn_res.status_code == 201
    assert conn_res.json()["connected"] is True
