from __future__ import annotations

import base64
import io
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Tuple

import qrcode
from sqlalchemy.orm import Session

from app.core.security import generate_opaque_token, hash_token
from app.models.entities import CollectionToken


def generate_qr_png_data_url(payload: str) -> str:
    """Render a QR code PNG and return as a data:image/png;base64,... URL."""
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def issue_collection_token(
    db: Session,
    order_id: str,
    shop_id: str,
    token_type: str = "collection",
    expiry_hours: int = 48,
) -> Tuple[CollectionToken, str]:
    """Create a single-use opaque QR token + 6-char manual short code.

    Only the SHA-256 hash is stored in the database; the raw token is returned once for QR rendering.
    """
    # Invalidate any older unused token of the same type for this order
    existing = (
        db.query(CollectionToken)
        .filter(
            CollectionToken.order_id == order_id,
            CollectionToken.token_type == token_type,
            CollectionToken.is_used == False,  # noqa: E712
        )
        .all()
    )
    for t in existing:
        t.is_used = True
        t.used_at = datetime.now(timezone.utc)

    raw_token = generate_opaque_token(24)
    short_code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))
    expires_at = datetime.now(timezone.utc) + timedelta(hours=expiry_hours)

    record = CollectionToken(
        order_id=order_id,
        shop_id=shop_id,
        token_hash=hash_token(raw_token),
        short_code=short_code,
        token_type=token_type,
        expires_at=expires_at,
    )
    db.add(record)

    qr_payload = json.dumps(
        {
            "v": 1,
            "type": token_type,
            "token": raw_token,
            "shop_id": shop_id,
        },
        separators=(",", ":"),
    )
    return record, qr_payload
