"""Modular payment provider architecture and official Paystack API client."""

from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import get_settings


@dataclass
class PaymentInitResult:
    reference: str
    authorization_url: str
    access_code: str


@dataclass
class PaymentVerifyResult:
    reference: str
    status: str  # success | failed | abandoned
    amount_minor: int
    currency: str
    customer_code: str | None = None
    subscription_code: str | None = None
    raw: dict | None = None


class PaymentProvider(Protocol):
    name: str

    async def initialize_transaction(
        self,
        *,
        email: str,
        amount_minor: int,
        currency: str,
        reference: str,
        callback_url: str,
        metadata: dict,
        plan_code: str | None = None,
    ) -> PaymentInitResult: ...

    async def verify_transaction(self, reference: str) -> PaymentVerifyResult: ...


class PaystackProvider:
    name = "paystack"
    base_url = "https://api.paystack.co"

    def __init__(self, secret_key: str | None = None) -> None:
        self.secret_key = secret_key or get_settings().paystack_secret_key

    def _headers(self) -> dict[str, str]:
        if not self.secret_key:
            raise RuntimeError("PAYSTACK_SECRET_KEY is not configured")
        return {
            "Authorization": f"Bearer {self.secret_key}",
            "Content-Type": "application/json",
        }

    async def initialize_transaction(
        self,
        *,
        email: str,
        amount_minor: int,
        currency: str,
        reference: str,
        callback_url: str,
        metadata: dict,
        plan_code: str | None = None,
    ) -> PaymentInitResult:
        payload: dict = {
            "email": email,
            "amount": amount_minor,
            "currency": currency,
            "reference": reference,
            "callback_url": callback_url,
            "metadata": metadata,
        }
        if plan_code:
            payload["plan"] = plan_code

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.base_url}/transaction/initialize",
                headers=self._headers(),
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()["data"]
            return PaymentInitResult(
                reference=data["reference"],
                authorization_url=data["authorization_url"],
                access_code=data["access_code"],
            )

    async def verify_transaction(self, reference: str) -> PaymentVerifyResult:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{self.base_url}/transaction/verify/{reference}",
                headers=self._headers(),
            )
            resp.raise_for_status()
            data = resp.json()["data"]
            customer = data.get("customer") or {}
            return PaymentVerifyResult(
                reference=data["reference"],
                status=data["status"],
                amount_minor=int(data["amount"]),
                currency=str(data.get("currency", "NGN")),
                customer_code=customer.get("customer_code"),
                raw=data,
            )
