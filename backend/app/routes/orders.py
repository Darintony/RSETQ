from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    get_current_user,
    hash_token,
    qr_rate_limiter,
    rate_limit,
    require_roles,
    verify_token_hash,
)
from app.models.entities import (
    CollectionToken,
    Document,
    Notification,
    Order,
    OrderStatusHistory,
    PlatformSettings,
    PricingRule,
    Printer,
    QueueEntry,
    Review,
    Shop,
    User,
)
from app.routes.shops import verify_shop_access
from app.scheduling.engine import enqueue_order, estimate_processing_seconds, reschedule_shop_queue
from app.schemas.schemas import (
    CostEstimateRequest,
    CreateOrderRequest,
    CreateReviewRequest,
    PaymentUpdateRequest,
    RejectOrderRequest,
    ReleaseConfidentialRequest,
    VerifyQRRequest,
)
from app.services.crypto_storage import delete_document_blob
from app.services.pdf_service import parse_page_range
from app.services.pricing import calculate_print_cost
from app.services.qr_service import generate_qr_png_data_url, issue_collection_token
from app.ws.connection_manager import emit_realtime_event

router = APIRouter(prefix="/orders", tags=["Orders & QR Collection"])
settings = get_settings()


def _next_order_code(db: Session) -> str:
    count = db.query(Order).count() + 1001
    return f"RQ-{count}-{secrets.token_hex(2).upper()}"


def validate_shop_supports_config(shop: Shop, cfg: Dict[str, Any]) -> None:
    if not shop.is_approved or not shop.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected shop is not active.")
    if shop.is_paused:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Shop is temporarily paused: {shop.pause_reason or 'Check back shortly.'}",
        )
    try:
        services = set(json.loads(shop.supported_services_json))
    except Exception:
        services = {"bw", "duplex"}

    if cfg.get("color_mode") == "color" and "color" not in services:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected shop does not support color printing.")
    if cfg.get("sides") == "double" and "duplex" not in services:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected shop does not support duplex printing.")
    if cfg.get("paper_size") == "A3" and "a3" not in services:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected shop does not support A3 paper.")
    if cfg.get("binding") and "binding" not in services:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected shop does not support binding.")
    if cfg.get("lamination") and "lamination" not in services:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected shop does not support lamination.")


def serialize_order(db: Session, order: Order, include_history: bool = False) -> Dict[str, Any]:
    shop = db.query(Shop).filter(Shop.id == order.shop_id).first()
    printer = db.query(Printer).filter(Printer.id == order.assigned_printer_id).first() if order.assigned_printer_id else None
    q = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
    doc = db.query(Document).filter(Document.id == order.document_id).first() if order.document_id else None

    try:
        cfg = json.loads(order.print_config_json)
    except Exception:
        cfg = {}
    try:
        breakdown = json.loads(order.pricing_breakdown_json)
    except Exception:
        breakdown = {}

    now = datetime.now(timezone.utc)
    eta_seconds = None
    if order.estimated_completion_at and order.status in ("accepted", "queued", "printing"):
        est = order.estimated_completion_at
        if est.tzinfo is None:
            est = est.replace(tzinfo=timezone.utc)
        eta_seconds = max(0, int((est - now).total_seconds()))

    data: Dict[str, Any] = {
        "id": order.id,
        "order_code": order.order_code,
        "shop_id": order.shop_id,
        "shop_name": shop.name if shop else "Unknown Shop",
        "shop_location": shop.location if shop else "",
        "user_id": order.user_id,
        "guest_name": order.guest_name,
        "walkin_token": order.walkin_token,
        "source": order.source,
        "batch_id": order.batch_id,
        "batch_segment_index": order.batch_segment_index,
        "document_id": order.document_id,
        "document_name": doc.original_filename if doc else None,
        "document_deleted": doc.is_deleted if doc else True,
        "status": order.status,
        "rejection_reason": order.rejection_reason,
        "is_confidential": order.is_confidential,
        "confidential_released": order.confidential_released,
        "needs_partial_check": order.needs_partial_check,
        "print_config": cfg,
        "doc_pages": order.doc_pages,
        "printed_sides": order.printed_sides,
        "physical_sheets": order.physical_sheets,
        "confirmed_price": order.confirmed_price,
        "discount_amount": order.discount_amount,
        "pricing_breakdown": breakdown,
        "payment_status": order.payment_status,
        "payment_method": order.payment_method,
        "receipt_number": order.receipt_number,
        "assigned_printer_id": order.assigned_printer_id,
        "assigned_printer_name": printer.name if printer else None,
        "queue_position": q.queue_position if q and q.status == "waiting" else None,
        "priority_score": q.priority_score if q else None,
        "estimated_duration_sec": order.estimated_duration_sec,
        "estimated_completion_at": order.estimated_completion_at,
        "eta_seconds": eta_seconds,
        "eta_range_min_sec": order.eta_range_min_sec,
        "eta_range_max_sec": order.eta_range_max_sec,
        "created_at": order.created_at,
        "accepted_at": order.accepted_at,
        "started_at": order.started_at,
        "ready_at": order.ready_at,
        "collected_at": order.collected_at,
    }

    if include_history:
        hist = (
            db.query(OrderStatusHistory)
            .filter(OrderStatusHistory.order_id == order.id)
            .order_by(OrderStatusHistory.created_at.asc())
            .all()
        )
        data["status_history"] = [
            {
                "from_status": h.from_status,
                "to_status": h.to_status,
                "note": h.note,
                "created_at": h.created_at,
            }
            for h in hist
        ]
    return data


@router.post("/estimate-cost")
def estimate_cost(payload: CostEstimateRequest, db: Session = Depends(get_db)):
    shop = db.query(Shop).filter(Shop.id == payload.shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Printing shop not found.")

    cfg = payload.config.model_dump()
    validate_shop_supports_config(shop, cfg)

    total_doc_pages = payload.manual_page_count or 1
    if payload.document_id:
        doc = db.query(Document).filter(Document.id == payload.document_id).first()
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
        total_doc_pages = doc.page_count

    selected_pages = len(parse_page_range(cfg.get("page_range"), total_doc_pages))
    pricing = shop.pricing_rule or PricingRule(shop_id=shop.id)
    cost = calculate_print_cost(pricing, selected_pages, cfg, payload.approved_batch_discount_pct)
    est_proc_sec = estimate_processing_seconds(cost.printed_sides, cfg, None)

    return {
        "total_document_pages": total_doc_pages,
        "selected_pages": selected_pages,
        "printed_sides": cost.printed_sides,
        "physical_sheets": cost.physical_sheets,
        "breakdown": cost.breakdown,
        "estimated_processing_seconds": est_proc_sec,
    }


@router.post("")
def create_order(
    payload: CreateOrderRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.id == payload.shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shop not found.")
    cfg = payload.config.model_dump()
    validate_shop_supports_config(shop, cfg)

    doc = db.query(Document).filter(Document.id == payload.document_id).first()
    if not doc or doc.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Uploaded document not found or expired.")
    if doc.owner_id and doc.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot order using another user's private document.")

    # Duplicate Order Detection (within 10 minutes, same user + doc hash + shop + config)
    if not payload.confirm_duplicate:
        cutoff = datetime.now(timezone.utc) - timedelta(minutes=10)
        recent = (
            db.query(Order)
            .filter(
                Order.user_id == current_user.id,
                Order.shop_id == shop.id,
                Order.document_sha256 == doc.sha256_hash,
                Order.created_at >= cutoff,
                Order.status.notin_(["cancelled", "rejected", "expired"]),
            )
            .all()
        )
        cfg_canonical = json.dumps(cfg, sort_keys=True)
        for prev in recent:
            try:
                prev_canonical = json.dumps(json.loads(prev.print_config_json), sort_keys=True)
            except Exception:
                prev_canonical = ""
            if prev_canonical == cfg_canonical:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "duplicate_warning": True,
                        "message": f"You already submitted an identical order ({prev.order_code}) to {shop.name} within the last 10 minutes. Confirm if this repeat order is intentional.",
                        "existing_order_code": prev.order_code,
                    },
                )

    selected_pages = len(parse_page_range(cfg.get("page_range"), doc.page_count))
    pricing = shop.pricing_rule or PricingRule(shop_id=shop.id)
    cost = calculate_print_cost(pricing, selected_pages, cfg)
    est_proc_sec = estimate_processing_seconds(cost.printed_sides, cfg, None)

    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    expiry_hours = (
        (ps.confidential_expiry_hours if ps else 24)
        if payload.is_confidential
        else (ps.collection_expiry_hours if ps else 48)
    )

    release_pin_plain = payload.release_pin or (
        "".join(secrets.choice("0123456789") for _ in range(6)) if payload.is_confidential else None
    )

    order = Order(
        order_code=_next_order_code(db),
        shop_id=shop.id,
        user_id=current_user.id,
        source="online",
        document_id=doc.id,
        document_sha256=doc.sha256_hash,
        status="submitted",
        is_confidential=payload.is_confidential,
        release_pin_hash=hash_token(release_pin_plain) if release_pin_plain else None,
        confidential_released=not payload.is_confidential,
        print_config_json=json.dumps(cfg),
        doc_pages=selected_pages,
        printed_sides=cost.printed_sides,
        physical_sheets=cost.physical_sheets,
        confirmed_price=cost.final_amount,
        discount_amount=cost.bulk_discount,
        pricing_breakdown_json=json.dumps(cost.breakdown),
        payment_status="unpaid",
        estimated_duration_sec=est_proc_sec,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=expiry_hours),
    )
    db.add(order)
    db.flush()

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=None,
            to_status="submitted",
            changed_by_id=current_user.id,
            note="Order submitted online",
        )
    )
    db.add(
        Notification(
            user_id=current_user.id,
            title="Order submitted",
            message=f"Order {order.order_code} submitted to {shop.name} (₹{order.confirmed_price:.2f}).",
            category="order",
            related_order_id=order.id,
        )
    )
    if payload.is_confidential:
        issue_collection_token(db, order.id, shop.id, token_type="confidential_release", expiry_hours=expiry_hours)

    log_audit(
        db,
        "order_created",
        "order",
        order.id,
        actor_id=current_user.id,
        actor_role=current_user.role,
        details={"shop_id": shop.id, "price": order.confirmed_price, "confidential": order.is_confidential},
        request=request,
    )
    db.commit()
    db.refresh(order)

    serialized = serialize_order(db, order, include_history=True)
    if release_pin_plain:
        serialized["confidential_release_pin"] = release_pin_plain

    emit_realtime_event(f"shop:{shop.id}", "order_created", serialized)
    return {"order": serialized}


@router.get("/my")
def list_my_orders(
    status_filter: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Order).filter(Order.user_id == current_user.id)
    if status_filter:
        q = q.filter(Order.status == status_filter)
    orders = q.order_by(Order.created_at.desc()).limit(100).all()
    return {"orders": [serialize_order(db, o) for o in orders]}


@router.get("/{order_id}")
def get_order_detail(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    if current_user.role in ("student", "faculty") and order.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot view another user's order.")
    if current_user.role in ("shop_owner", "shop_staff"):
        verify_shop_access(db, current_user, order.shop_id)

    return {"order": serialize_order(db, order, include_history=True)}


@router.post("/{order_id}/accept")
def accept_order(
    order_id: str,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    verify_shop_access(db, current_user, order.shop_id)

    if order.status != "submitted":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Cannot accept order in status '{order.status}'.")

    order.status = "accepted"
    order.accepted_at = datetime.now(timezone.utc)
    enqueue_order(db, order)
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status="submitted",
            to_status="queued",
            changed_by_id=current_user.id,
            note="Accepted by shop and added to unified Aging-SJF queue",
        )
    )
    if order.user_id:
        db.add(
            Notification(
                user_id=order.user_id,
                title="Order accepted & queued",
                message=f"Order {order.order_code} was accepted and placed in the unified queue.",
                category="order",
                related_order_id=order.id,
            )
        )
    log_audit(db, "order_accepted", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{order.shop_id}", "queue_updated", {"order_id": order.id})
    emit_realtime_event(f"order:{order.id}", "order_updated", serialized)
    return {"order": serialized}


@router.post("/{order_id}/reject")
def reject_order(
    order_id: str,
    payload: RejectOrderRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    verify_shop_access(db, current_user, order.shop_id)

    if order.status not in ("submitted", "accepted", "queued"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Order can no longer be rejected.")

    prev = order.status
    order.status = "rejected"
    order.rejection_reason = payload.reason.strip()
    q = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
    if q:
        q.status = "cancelled"
    db.flush()

    if order.document_id:
        doc = db.query(Document).filter(Document.id == order.document_id).first()
        if doc:
            delete_document_blob(db, doc, reason="order_rejected")

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=prev,
            to_status="rejected",
            changed_by_id=current_user.id,
            note=f"Rejected: {order.rejection_reason}",
        )
    )
    if order.user_id:
        db.add(
            Notification(
                user_id=order.user_id,
                title="Order rejected",
                message=f"Order {order.order_code} was rejected: {order.rejection_reason}",
                category="alert",
                related_order_id=order.id,
            )
        )
    reschedule_shop_queue(db, order.shop_id, event_type="order_rejected")
    log_audit(db, "order_rejected", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{order.shop_id}", "queue_updated", {"order_id": order.id})
    emit_realtime_event(f"order:{order.id}", "order_updated", serialized)
    return {"order": serialized}


@router.post("/{order_id}/cancel")
def cancel_order(
    order_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    if current_user.role in ("student", "faculty"):
        if order.user_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot cancel another user's order.")
    elif current_user.role in ("shop_owner", "shop_staff"):
        verify_shop_access(db, current_user, order.shop_id)

    if order.status not in ("submitted", "accepted", "queued"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only orders not yet printing can be cancelled.",
        )

    prev = order.status
    order.status = "cancelled"
    q = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
    if q:
        q.status = "cancelled"
    db.flush()

    if order.document_id:
        doc = db.query(Document).filter(Document.id == order.document_id).first()
        if doc:
            delete_document_blob(db, doc, reason="order_cancelled")

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=prev,
            to_status="cancelled",
            changed_by_id=current_user.id,
            note="Cancelled by user/staff",
        )
    )
    reschedule_shop_queue(db, order.shop_id, event_type="order_cancelled")
    log_audit(db, "order_cancelled", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{order.shop_id}", "queue_updated", {"order_id": order.id})
    emit_realtime_event(f"order:{order.id}", "order_updated", serialized)
    return {"order": serialized}


@router.get("/{order_id}/qr")
def get_order_qr(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if current_user.role in ("student", "faculty") and order.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized.")

    tok_type = "confidential_release" if (order.is_confidential and not order.confidential_released) else "collection"
    if tok_type == "collection" and order.status != "ready":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Collection QR becomes active once the order status is 'ready'.",
        )

    rec = (
        db.query(CollectionToken)
        .filter(
            CollectionToken.order_id == order.id,
            CollectionToken.token_type == tok_type,
            CollectionToken.is_used == False,  # noqa: E712
        )
        .order_by(CollectionToken.created_at.desc())
        .first()
    )
    # Re-issue a fresh single-use token when the user opens their active QR view so raw token is freshly signed
    _, qr_payload = issue_collection_token(db, order.id, order.shop_id, token_type=tok_type, expiry_hours=48)
    db.commit()
    latest = (
        db.query(CollectionToken)
        .filter(CollectionToken.order_id == order.id, CollectionToken.token_type == tok_type, CollectionToken.is_used == False)  # noqa: E712
        .order_by(CollectionToken.created_at.desc())
        .first()
    )
    return {
        "order_code": order.order_code,
        "token_type": tok_type,
        "short_code": latest.short_code if latest else (rec.short_code if rec else ""),
        "expires_at": latest.expires_at if latest else None,
        "qr_payload": qr_payload,
        "qr_image_data_url": generate_qr_png_data_url(qr_payload),
    }


@router.post("/{order_id}/release-confidential")
def release_confidential_order(
    order_id: str,
    payload: ReleaseConfidentialRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    verify_shop_access(db, current_user, order.shop_id)

    if not order.is_confidential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This order is not confidential.")
    if order.confidential_released:
        return {"message": "Confidential job already released.", "order": serialize_order(db, order)}

    verified = False
    if payload.release_pin and order.release_pin_hash:
        verified = verify_token_hash(payload.release_pin.strip(), order.release_pin_hash)
    elif payload.qr_payload:
        try:
            parsed = json.loads(payload.qr_payload)
            raw_tok = parsed.get("token", "")
            tok_rec = (
                db.query(CollectionToken)
                .filter(
                    CollectionToken.order_id == order.id,
                    CollectionToken.token_type == "confidential_release",
                    CollectionToken.token_hash == hash_token(raw_tok),
                    CollectionToken.is_used == False,  # noqa: E712
                )
                .first()
            )
            if tok_rec:
                tok_rec.is_used = True
                tok_rec.used_at = datetime.now(timezone.utc)
                verified = True
        except Exception:
            verified = False

    if not verified:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid confidential release PIN or QR token.")

    order.confidential_released = True
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=order.status,
            to_status=order.status,
            changed_by_id=current_user.id,
            note="Confidential document released by student verification at counter (staff-assisted)",
        )
    )
    log_audit(db, "confidential_released", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"message": "Confidential print released for printing.", "order": serialize_order(db, order, include_history=True)}


@router.post("/verify-qr", dependencies=[Depends(rate_limit(qr_rate_limiter, "qr_verify"))])
def verify_collection_qr(
    payload: VerifyQRRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    """Single-use, shop-bound QR / short-code verification with replay protection."""
    now = datetime.now(timezone.utc)
    token_rec: Optional[CollectionToken] = None

    if payload.qr_payload:
        try:
            parsed = json.loads(payload.qr_payload)
            raw_token = parsed.get("token", "")
        except Exception:
            raw_token = payload.qr_payload.strip()
        tok_hash = hash_token(raw_token)
        token_rec = db.query(CollectionToken).filter(CollectionToken.token_hash == tok_hash).first()
    elif payload.short_code and payload.shop_id:
        token_rec = (
            db.query(CollectionToken)
            .filter(
                CollectionToken.shop_id == payload.shop_id,
                CollectionToken.short_code == payload.short_code.strip().upper(),
                CollectionToken.token_type == "collection",
            )
            .order_by(CollectionToken.created_at.desc())
            .first()
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either qr_payload or (short_code + shop_id).",
        )

    if not token_rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid collection QR or verification code.")

    verify_shop_access(db, current_user, token_rec.shop_id)

    if token_rec.is_used:
        log_audit(
            db,
            "qr_replay_blocked",
            "collection_token",
            token_rec.id,
            actor_id=current_user.id,
            actor_role=current_user.role,
            request=request,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="QR token has already been used. Duplicate collection blocked.",
        )

    exp = token_rec.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Collection QR token has expired.")

    order = db.query(Order).filter(Order.id == token_rec.order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated order not found.")
    if order.status != "ready":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Order {order.order_code} is in status '{order.status}' and cannot be collected yet.",
        )

    # Mark single-use token consumed and complete collection
    token_rec.is_used = True
    token_rec.used_at = now

    order.status = "collected"
    order.collected_at = now
    if order.payment_status in ("unpaid", "pending"):
        order.payment_status = "paid"
        order.receipt_number = order.receipt_number or f"RCP-{order.order_code}"

    # Ensure encrypted PDF is cleaned up if not already deleted
    doc_deleted = False
    if order.document_id:
        doc = db.query(Document).filter(Document.id == order.document_id).first()
        if doc:
            doc_deleted = delete_document_blob(db, doc, reason="collected_and_verified")

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status="ready",
            to_status="collected",
            changed_by_id=current_user.id,
            note="QR collection verified and token invalidated",
        )
    )
    if order.user_id:
        db.add(
            Notification(
                user_id=order.user_id,
                title="Order collected",
                message=f"Order {order.order_code} marked collected. Receipt {order.receipt_number or ''} is available.",
                category="order",
                related_order_id=order.id,
            )
        )
    log_audit(
        db,
        "qr_collection_verified",
        "order",
        order.id,
        actor_id=current_user.id,
        actor_role=current_user.role,
        details={"doc_deleted": doc_deleted},
        request=request,
    )
    db.commit()

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{order.shop_id}", "order_collected", serialized)
    emit_realtime_event(f"order:{order.id}", "order_updated", serialized)
    return {
        "verified": True,
        "message": f"Order {order.order_code} verified and marked collected.",
        "document_deleted": doc_deleted,
        "order": serialized,
    }


@router.put("/{order_id}/payment")
def update_payment_status(
    order_id: str,
    payload: PaymentUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    verify_shop_access(db, current_user, order.shop_id)

    order.payment_status = payload.payment_status
    order.payment_method = payload.payment_method
    if payload.payment_status == "paid" and not order.receipt_number:
        order.receipt_number = f"RCP-{order.order_code}"

    log_audit(
        db,
        "payment_status_updated",
        "order",
        order.id,
        actor_id=current_user.id,
        actor_role=current_user.role,
        details={"payment_status": payload.payment_status},
        request=request,
    )
    db.commit()
    return {"order": serialize_order(db, order)}


@router.get("/{order_id}/receipt")
def get_digital_receipt(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if current_user.role in ("student", "faculty") and order.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized.")
    shop = db.query(Shop).filter(Shop.id == order.shop_id).first()
    return {
        "receipt": {
            "receipt_number": order.receipt_number or f"DRAFT-{order.order_code}",
            "order_code": order.order_code,
            "shop_name": shop.name if shop else "",
            "shop_location": shop.location if shop else "",
            "issued_at": order.collected_at or order.created_at,
            "payment_status": order.payment_status,
            "payment_method": order.payment_method,
            "breakdown": json.loads(order.pricing_breakdown_json or "{}"),
            "total_amount": order.confirmed_price,
            "currency": "INR",
        }
    }


@router.post("/reviews")
def submit_review(
    payload: CreateReviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == payload.order_id, Order.user_id == current_user.id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if order.status != "collected":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You can review after collecting your printout.")

    existing = db.query(Review).filter(Review.order_id == order.id).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Review already submitted for this order.")

    rev = Review(
        shop_id=order.shop_id,
        user_id=current_user.id,
        order_id=order.id,
        rating=payload.rating,
        comment=payload.comment.strip(),
    )
    db.add(rev)
    db.commit()
    return {"message": "Thank you for your feedback!"}
