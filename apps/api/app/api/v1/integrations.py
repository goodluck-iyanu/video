"""Creator account & cloud storage OAuth integration endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.ops import ConnectedAccount
from app.services.integrations import PROVIDER_REGISTRY, encrypt_token

router = APIRouter(prefix="/integrations", tags=["integrations"])


class ConnectAccountRequest(BaseModel):
    external_account_id: str = Field(min_length=1, max_length=160)
    display_label: str = Field(min_length=1, max_length=160)
    access_token: str = Field(min_length=4)
    refresh_token: str | None = None
    scopes: list[str] = Field(default_factory=list)


@router.get("")
async def list_integrations(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(ConnectedAccount).where(ConnectedAccount.user_id == auth.user_id)
    )
    connected = {a.provider: a for a in res.scalars().all()}
    items = []
    for key, cap in PROVIDER_REGISTRY.items():
        acc = connected.get(key)
        items.append(
            {
                "provider": cap.provider,
                "display_name": cap.display_name,
                "kind": cap.kind,
                "supports_import": cap.supports_import,
                "supports_publish": cap.supports_publish,
                "notes": cap.notes,
                "connected": acc is not None,
                "account_label": acc.display_label if acc else None,
            }
        )
    return {"providers": items}


@router.post("/{provider}/connect", status_code=status.HTTP_201_CREATED)
async def connect_account(
    provider: str,
    body: ConnectAccountRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if provider not in PROVIDER_REGISTRY:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown provider")

    res = await db.execute(
        select(ConnectedAccount).where(
            ConnectedAccount.user_id == auth.user_id, ConnectedAccount.provider == provider
        )
    )
    acc = res.scalar_one_or_none()
    if acc is None:
        acc = ConnectedAccount(
            user_id=auth.user_id,
            provider=provider,
            external_account_id=body.external_account_id,
            display_label=body.display_label,
            encrypted_access_token=encrypt_token(body.access_token),
            encrypted_refresh_token=encrypt_token(body.refresh_token) if body.refresh_token else None,
            scopes_jsonb=body.scopes,
        )
        db.add(acc)
    else:
        acc.display_label = body.display_label
        acc.encrypted_access_token = encrypt_token(body.access_token)
        if body.refresh_token:
            acc.encrypted_refresh_token = encrypt_token(body.refresh_token)
        acc.scopes_jsonb = body.scopes

    await db.commit()
    return {"provider": provider, "connected": True, "display_label": acc.display_label}
