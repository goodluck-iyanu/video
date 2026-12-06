"""Authentication sync and non-production development token helper."""

import uuid
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.services.provisioning import ensure_user_provisioned

router = APIRouter(prefix="/auth", tags=["auth"])


class DevTokenRequest(BaseModel):
    email: EmailStr
    display_name: str = ""
    role: str = "user"


class DevTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    email: str
    role: str


@router.post("/sync")
async def sync_authenticated_user(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    user = await ensure_user_provisioned(
        db,
        user_id=auth.user_id,
        email=auth.email or f"{auth.user_id}@user.local",
        role=auth.role,
    )
    return {"user_id": str(user.id), "email": user.email, "role": user.role, "status": user.status}


@router.post("/dev-token", response_model=DevTokenResponse)
async def issue_dev_token(
    body: DevTokenRequest,
    db: AsyncSession = Depends(get_db),
) -> DevTokenResponse:
    """Development/test-only JWT issuer when Supabase Auth is not yet wired."""
    settings = get_settings()
    if settings.app_env == "production":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Not available in production",
        )
    allowed_role = body.role if body.role in {"user", "admin", "super_admin"} else "user"
    user_id = uuid.uuid5(uuid.NAMESPACE_DNS, body.email.lower())
    await ensure_user_provisioned(
        db,
        user_id=user_id,
        email=body.email.lower(),
        display_name=body.display_name,
        role=allowed_role,
    )
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "email": body.email.lower(),
        "app_role": allowed_role,
        "aal": "aal2" if allowed_role in {"admin", "super_admin"} else "aal1",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=24)).timestamp()),
    }
    token = jwt.encode(payload, settings.supabase_jwt_secret, algorithm="HS256")
    return DevTokenResponse(
        access_token=token,
        user_id=str(user_id),
        email=body.email.lower(),
        role=allowed_role,
    )
