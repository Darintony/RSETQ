from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import generate_opaque_token, hash_token, require_roles, verify_token_hash
from app.models.entities import (
    CollectionToken,
    Document,
    Order,
    OrderStatusHistory,
    PricingRule,
    Shop,
    User,
)
from app.routes.orders import _next_order_code, serialize_order, validate_shop_supports_config
from app.routes.shops import verify_shop_access
from app.scheduling.engine import enqueue_order, estimate_processing_seconds
from app.schemas.schemas import GuestOrderRequest, StaffWalkInOrderRequest
from app.services.pdf_service import parse_page_range
from app.services.pricing import calculate_print_cost
from app.services.qr_service import generate_qr_png_data_url
from app.ws.connection_manager import emit_realtime_event

router = APIRouter(prefix="/walkin", tags=["Walk-In & Guest Portal"])
settings = get_settings()


@router.post("/staff-order")
def create_staff_walkin_order(
    payload: StaffWalkInOrderRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    """Staff-assisted walk-in registration directly into the shop's unified fairness-aware queue."""
    shop = verify_shop_access(db, current_user, payload.shop_id)
    cfg = payload.config.model_dump()
    validate_shop_supports_config(shop, cfg)

    total_pages = payload.manual_page_count
    doc_sha = None
    if payload.document_id:
        doc = db.query(Document).filter(Document.id == payload.document_id).first()
        if not doc or doc.is_deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
        total_pages = doc.page_count
        doc_sha = doc.sha256_hash

    selected_pages = len(parse_page_range(cfg.get("page_range"), total_pages))
    pricing = shop.pricing_rule or PricingRule(shop_id=shop.id)
    cost = calculate_print_cost(pricing, selected_pages, cfg)
    est_proc_sec = estimate_processing_seconds(cost.printed_sides, cfg, None)

    walkin_token = f"WK-{secrets.randbelow(900) + 100}"
    order_code = _next_order_code(db)
    order = Order(
        order_code=order_code,
        shop_id=shop.id,
        guest_name=payload.customer_name.strip(),
        guest_phone=payload.customer_phone,
        walkin_token=walkin_token,
        source="walkin_staff",
        document_id=payload.document_id,
        document_sha256=doc_sha,
        status="accepted",
        print_config_json=json.dumps(cfg),
        doc_pages=selected_pages,
        printed_sides=cost.printed_sides,
        physical_sheets=cost.physical_sheets,
        confirmed_price=cost.final_amount,
        discount_amount=cost.bulk_discount,
        pricing_breakdown_json=json.dumps(cost.breakdown),
        payment_status="paid" if payload.mark_paid else "unpaid",
        receipt_number=f"RCP-{order_code}" if payload.mark_paid else None,
        estimated_duration_sec=est_proc_sec,
        accepted_at=datetime.now(timezone.utc),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
    )
    db.add(order)
    db.flush()

    enqueue_order(db, order)
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=None,
            to_status="queued",
            changed_by_id=current_user.id,
            note=f"Staff-assisted walk-in order ({walkin_token}) added to unified queue",
        )
    )
    log_audit(db, "walkin_staff_order_created", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    db.refresh(order)

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{shop.id}", "queue_updated", {"order_id": order.id})
    return {"order": serialized}


@router.post("/guest-order")
def create_guest_qr_order(
    payload: GuestOrderRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """QR-based self-service walk-in order without mandatory account registration."""
    shop = db.query(Shop).filter(Shop.id == payload.shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Printing shop not found.")

    cfg = payload.config.model_dump()
    validate_shop_supports_config(shop, cfg)

    doc = db.query(Document).filter(Document.id == payload.document_id).first()
    if not doc or doc.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Uploaded document not found.")
    if not doc.guest_session_token_hash or not verify_token_hash(payload.guest_session_token, doc.guest_session_token_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid guest session token for document.")

    selected_pages = len(parse_page_range(cfg.get("page_range"), doc.page_count))
    pricing = shop.pricing_rule or PricingRule(shop_id=shop.id)
    cost = calculate_print_cost(pricing, selected_pages, cfg)
    est_proc_sec = estimate_processing_seconds(cost.printed_sides, cfg, None)

    raw_track_token = generate_opaque_token(24)
    walkin_token = f"GW-{secrets.randbelow(900) + 100}"

    order = Order(
        order_code=_next_order_code(db),
        shop_id=shop.id,
        guest_name=payload.guest_name.strip(),
        guest_phone=payload.guest_phone,
        guest_track_token_hash=hash_token(raw_track_token),
        walkin_token=walkin_token,
        source="walkin_qr",
        document_id=doc.id,
        document_sha256=doc.sha256_hash,
        status="submitted",
        print_config_json=json.dumps(cfg),
        doc_pages=selected_pages,
        printed_sides=cost.printed_sides,
        physical_sheets=cost.physical_sheets,
        confirmed_price=cost.final_amount,
        discount_amount=cost.bulk_discount,
        pricing_breakdown_json=json.dumps(cost.breakdown),
        payment_status="unpaid",
        estimated_duration_sec=est_proc_sec,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
    )
    db.add(order)
    db.flush()
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=None,
            to_status="submitted",
            note=f"Self-service QR walk-in order submitted ({walkin_token})",
        )
    )
    log_audit(db, "walkin_guest_order_created", "order", order.id, actor_role="guest", request=request)
    db.commit()
    db.refresh(order)

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{shop.id}", "order_created", serialized)

    track_url = f"/guest/track/{order.order_code}?token={raw_track_token}"
    return {
        "order": serialized,
        "walkin_token": walkin_token,
        "guest_track_token": raw_track_token,
        "tracking_path": track_url,
    }


@router.get("/guest-track/{order_code}")
def track_guest_order(
    order_code: str,
    token: str,
    db: Session = Depends(get_db),
):
    """Secure expiring guest tracking endpoint that exposes only the matching guest's order."""
    order = db.query(Order).filter(Order.order_code == order_code).first()
    if not order or not order.guest_track_token_hash:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Guest order not found.")

    if not verify_token_hash(token, order.guest_track_token_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid or unauthorized tracking token.")

    exp = order.expires_at
    if exp:
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc) and order.status not in ("collected",):
            raise HTTPException(status_code=status.HTTP_410_GONE, detail="Guest tracking link has expired.")

    data = serialize_order(db, order, include_history=True)
    # Include collection short code / QR if ready
    if order.status == "ready":
        tok_rec = (
            db.query(CollectionToken)
            .filter(
                CollectionToken.order_id == order.id,
                CollectionToken.token_type == "collection",
                CollectionToken.is_used == False,  # noqa: E712
            )
            .order_by(CollectionToken.created_at.desc())
            .first()
        )
        if tok_rec:
            data["collection_short_code"] = tok_rec.short_code
            # Provide QR image for guest collection verification
            from app.services.qr_service import issue_collection_token

            _, qr_payload = issue_collection_token(db, order.id, order.shop_id, token_type="collection", expiry_hours=24)
            db.commit()
            latest = (
                db.query(CollectionToken)
                .filter(CollectionToken.order_id == order.id, CollectionToken.token_type == "collection", CollectionToken.is_used == False)  # noqa: E712
                .order_by(CollectionToken.created_at.desc())
                .first()
            )
            data["collection_short_code"] = latest.short_code if latest else tok_rec.short_code
            data["collection_qr_image"] = generate_qr_png_data_url(qr_payload)

    return {"order": data}
