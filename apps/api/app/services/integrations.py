"""Extensible cloud file import and official social publishing/creator integration registry."""

import base64
import hashlib
from dataclasses import dataclass

from cryptography.fernet import Fernet

from app.core.config import get_settings


@dataclass(frozen=True)
class ProviderCapability:
    provider: str
    display_name: str
    kind: str  # cloud_storage | social_platform
    supports_import: bool
    supports_publish: bool
    notes: str


PROVIDER_REGISTRY: dict[str, ProviderCapability] = {
    "gdrive": ProviderCapability(
        provider="gdrive",
        display_name="Google Drive",
        kind="cloud_storage",
        supports_import=True,
        supports_publish=False,
        notes="Official Google Drive OAuth 2.0 read-only file import.",
    ),
    "dropbox": ProviderCapability(
        provider="dropbox",
        display_name="Dropbox",
        kind="cloud_storage",
        supports_import=True,
        supports_publish=False,
        notes="Official Dropbox API authorized file import.",
    ),
    "onedrive": ProviderCapability(
        provider="onedrive",
        display_name="OneDrive",
        kind="cloud_storage",
        supports_import=True,
        supports_publish=False,
        notes="Official Microsoft Graph OneDrive authorized file import.",
    ),
    "tiktok": ProviderCapability(
        provider="tiktok",
        display_name="TikTok",
        kind="social_platform",
        supports_import=False,
        supports_publish=True,
        notes="Official TikTok Content Posting API (creator upload/publish only; no video download).",
    ),
    "youtube": ProviderCapability(
        provider="youtube",
        display_name="YouTube",
        kind="social_platform",
        supports_import=False,
        supports_publish=True,
        notes="Official YouTube Data API v3 (Shorts upload/metadata only; no third-party download).",
    ),
    "instagram": ProviderCapability(
        provider="instagram",
        display_name="Instagram",
        kind="social_platform",
        supports_import=False,
        supports_publish=True,
        notes="Official Instagram Graph API (Reels publishing for professional accounts; no download).",
    ),
}


def _fernet() -> Fernet:
    settings = get_settings()
    digest = hashlib.sha256(settings.app_secret_key.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_token(raw_token: str) -> str:
    return _fernet().encrypt(raw_token.encode("utf-8")).decode("utf-8")


def decrypt_token(cipher_text: str) -> str:
    return _fernet().decrypt(cipher_text.encode("utf-8")).decode("utf-8")
