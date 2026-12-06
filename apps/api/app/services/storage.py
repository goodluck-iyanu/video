"""Object storage service: Cloudflare R2 (S3-compatible) with local disk fallback for dev/test."""

import hashlib
from pathlib import Path
from typing import Any

import boto3
from botocore.config import Config as BotoConfig

from app.core.config import get_settings


class StorageService:
    def __init__(self) -> None:
        self.settings = get_settings()
        self.use_r2 = bool(
            self.settings.r2_endpoint_url
            and self.settings.r2_access_key_id
            and self.settings.r2_secret_access_key
        )
        self.local_root = Path(self.settings.media_scratch_dir).resolve() / "storage"
        if not self.use_r2:
            self.local_root.mkdir(parents=True, exist_ok=True)
        self._client = None

    @property
    def client(self) -> Any:
        if not self.use_r2:
            return None
        if self._client is None:
            self._client = boto3.client(
                "s3",
                endpoint_url=self.settings.r2_endpoint_url,
                aws_access_key_id=self.settings.r2_access_key_id,
                aws_secret_access_key=self.settings.r2_secret_access_key,
                config=BotoConfig(signature_version="s3v4"),
                region_name="auto",
            )
        return self._client

    def create_presigned_put_url(self, object_key: str, content_type: str, expires_sec: int = 3600) -> str:
        if self.use_r2:
            return self.client.generate_presigned_url(
                "put_object",
                Params={
                    "Bucket": self.settings.r2_bucket_name,
                    "Key": object_key,
                    "ContentType": content_type,
                },
                ExpiresIn=expires_sec,
            )
        return f"{self.settings.api_base_url}/api/v1/storage/local/{object_key}"

    def create_presigned_get_url(
        self, object_key: str, filename: str | None = None, expires_sec: int = 900
    ) -> str:
        if self.use_r2:
            params: dict[str, Any] = {
                "Bucket": self.settings.r2_bucket_name,
                "Key": object_key,
            }
            if filename:
                params["ResponseContentDisposition"] = f'attachment; filename="{filename}"'
            return self.client.generate_presigned_url(
                "get_object",
                Params=params,
                ExpiresIn=expires_sec,
            )
        return f"{self.settings.api_base_url}/api/v1/storage/local/{object_key}"

    def local_path_for(self, object_key: str) -> Path:
        safe_rel = Path(*[part for part in Path(object_key).parts if part not in {"..", ".", ""}])
        dest = (self.local_root / safe_rel).resolve()
        if not str(dest).startswith(str(self.local_root)):
            raise ValueError("Invalid storage object key path")
        dest.parent.mkdir(parents=True, exist_ok=True)
        return dest

    def write_local_bytes(self, object_key: str, data: bytes) -> str:
        path = self.local_path_for(object_key)
        path.write_bytes(data)
        return hashlib.sha256(data).hexdigest()

    def put_file(self, object_key: str, local_file: Path, content_type: str = "application/octet-stream") -> None:
        if self.use_r2:
            self.client.upload_file(
                str(local_file),
                self.settings.r2_bucket_name,
                object_key,
                ExtraArgs={"ContentType": content_type},
            )
        else:
            dest = self.local_path_for(object_key)
            if local_file.resolve() != dest:
                dest.write_bytes(local_file.read_bytes())

    def get_file(self, object_key: str, dest_file: Path) -> Path:
        dest_file.parent.mkdir(parents=True, exist_ok=True)
        if self.use_r2:
            self.client.download_file(self.settings.r2_bucket_name, object_key, str(dest_file))
        else:
            src = self.local_path_for(object_key)
            if not src.exists():
                raise FileNotFoundError(f"Object not found: {object_key}")
            if src != dest_file.resolve():
                dest_file.write_bytes(src.read_bytes())
        return dest_file

    def delete_object(self, object_key: str) -> None:
        if self.use_r2:
            self.client.delete_object(Bucket=self.settings.r2_bucket_name, Key=object_key)
        else:
            path = self.local_path_for(object_key)
            if path.exists():
                path.unlink()
