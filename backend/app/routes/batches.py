from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import (
    Batch,
    BatchParticipant,
    Document,
    Notification,
    Order,
    OrderStatusHistory,
    PricingRule,
    Shop,
    User,
)
from app.routes.orders import _next_order_code, validate_shop_supports_config
from app.routes.shops import verify_shop_access
from app.scheduling.engine import enqueue_order, estimate_processing_seconds, reschedule_shop_queue
from app.schemas.schemas import ApproveBatchDiscountRequest, CreateBatchRequest, JoinBatchRequest
from app.services.crypto_storage import delete_document_blob
from app.services.pdf_service import parse_page_range
from app.services.pricing import calculate_print_cost
from app.ws.connection_manager import emit_realtime_event

router = APIRouter(prefix="/batches", tags=["Class & Department Batch Printing"])


def _generate_batch_code() -> str:
    return "CLS-" + "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))


def _recalculate_batch_totals(db: Session, batch: Batch) -> None:
    parts = (
        db.query(BatchParticipant)
        .filter(BatchParticipant.batch_id == batch.id, BatchParticipant.status != "cancelled")
        .all()
    )
    shop = db.query(Shop).filter(Shop.id == batch.shop_id).first()
    pricing = shop.pricing_rule if shop and shop.pricing_rule else PricingRule(shop_id=batch.shop_id)
    doc = db.query(Document).filter(Document.id == batch.document_id).first() if batch.document_id else None
    cfg = json.loads(batch.default_config_json)
    selected_pages = len(parse_page_range(cfg.get("page_range"), doc.page_count if doc else 1))

    discount_pct = batch.approved_discount_pct if batch.bulk_discount_approved else 0.0
    total_copies = 0
    total_pages = 0
    for p in parts:
        p_cfg = {**cfg, "copies": p.copies}
        norm = calculate_print_cost(pricing, selected_pages, p_cfg, approved_batch_discount_pct=0.0)
        disc = calculate_print_cost(pricing, selected_pages, p_cfg, approved_batch_discount_pct=discount_pct)
        p.normal_price = norm.final_amount
        p.individual_price = disc.final_amount
        p.savings_amount = round(max(0.0, norm.final_amount - disc.final_amount), 2)
        total_copies += p.copies
        total_pages += selected_pages * p.copies

    batch.total_participants = len(parts)
    batch.total_copies = total_copies
    batch.total_pages = total_pages


def serialize_batch(db: Session, batch: Batch, current_user: User) -> Dict[str, Any]:
    shop = db.query(Shop).filter(Shop.id == batch.shop_id).first()
    creator = db.query(User).filter(User.id == batch.creator_id).first()
    doc = db.query(Document).filter(Document.id == batch.document_id).first() if batch.document_id else None
    cfg = json.loads(batch.default_config_json)

    parts = (
        db.query(BatchParticipant, User)
        .join(User, BatchParticipant.user_id == User.id)
        .filter(BatchParticipant.batch_id == batch.id, BatchParticipant.status != "cancelled")
        .all()
    )
    my_part = next((p for p, _ in parts if p.user_id == current_user.id), None)

    is_privileged = (
        batch.creator_id == current_user.id
        or current_user.role in ("admin", "shop_owner", "shop_staff")
    )

    total_batch_cost = round(sum(p.individual_price for p, _ in parts), 2)
    total_normal_cost = round(sum(p.normal_price for p, _ in parts), 2)

    data: Dict[str, Any] = {
        "id": batch.id,
        "batch_code": batch.batch_code,
        "title": batch.title,
        "description": batch.description,
        "creator_id": batch.creator_id,
        "creator_name": creator.full_name if creator else "Coordinator",
        "shop_id": batch.shop_id,
        "shop_name": shop.name if shop else "",
        "document_id": batch.document_id,
        "document_name": doc.original_filename if doc else None,
        "document_pages": doc.page_count if doc else 0,
        "default_config": cfg,
        "status": batch.status,
        "join_deadline": batch.join_deadline,
        "max_participants": batch.max_participants,
        "collection_window": batch.collection_window,
        "bulk_discount_approved": batch.bulk_discount_approved,
        "approved_discount_pct": batch.approved_discount_pct,
        "total_participants": batch.total_participants,
        "total_copies": batch.total_copies,
        "total_pages": batch.total_pages,
        "total_normal_cost": total_normal_cost,
        "total_batch_cost": total_batch_cost,
        "total_savings": round(max(0.0, total_normal_cost - total_batch_cost), 2),
        "rejection_reason": batch.rejection_reason,
        "created_at": batch.created_at,
        "closed_at": batch.closed_at,
        "my_participation": {
            "copies": my_part.copies,
            "normal_price": my_part.normal_price,
            "individual_price": my_part.individual_price,
            "savings_amount": my_part.savings_amount,
            "order_id": my_part.order_id,
            "status": my_part.status,
        }
        if my_part
        else None,
    }

    if is_privileged:
        data["participants"] = [
            {
                "id": p.id,
                "user_id": u.id,
                "full_name": u.full_name,
                "roll_number": u.roll_number,
                "copies": p.copies,
                "individual_price": p.individual_price,
                "order_id": p.order_id,
                "status": p.status,
            }
            for p, u in parts
        ]
    return data


@router.get("")
def list_my_batches(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return batches the user created, joined, or manages (private batches are never exposed publicly)."""
    if current_user.role in ("shop_owner", "shop_staff", "admin"):
        batches = db.query(Batch).order_by(Batch.created_at.desc()).all()
    else:
        joined_ids = [
            bp.batch_id
            for bp in db.query(BatchParticipant)
            .filter(BatchParticipant.user_id == current_user.id, BatchParticipant.status != "cancelled")
            .all()
        ]
        batches = (
            db.query(Batch)
            .filter((Batch.creator_id == current_user.id) | (Batch.id.in_(joined_ids)))
            .order_by(Batch.created_at.desc())
            .all()
        )
    return {"batches": [serialize_batch(db, b, current_user) for b in batches]}


@router.get("/lookup/{batch_code}")
def lookup_batch_by_code(
    batch_code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    code = batch_code.strip().upper()
    batch = db.query(Batch).filter(Batch.batch_code == code).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No batch found for that joining code.")
    return {"batch": serialize_batch(db, batch, current_user)}


@router.get("/{batch_id}")
def get_batch_detail(
    batch_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found.")

    # Verify authorized participant, creator, or shop/admin
    is_part = (
        db.query(BatchParticipant)
        .filter(BatchParticipant.batch_id == batch.id, BatchParticipant.user_id == current_user.id)
        .first()
        is not None
    )
    if (
        not is_part
        and batch.creator_id != current_user.id
        and current_user.role not in ("shop_owner", "shop_staff", "admin")
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Private batch requires joining code.")

    return {"batch": serialize_batch(db, batch, current_user)}


@router.post("")
def create_batch(
    payload: CreateBatchRequest,
    request: Request,
    current_user: User = Depends(require_roles("student", "faculty", "admin")),
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.id == payload.shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shop not found.")
    cfg = payload.default_config.model_dump()
    validate_shop_supports_config(shop, cfg)

    doc = db.query(Document).filter(Document.id == payload.document_id).first()
    if not doc or doc.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch PDF document not found.")
    if doc.owner_id and doc.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot create batch from another user's document.")

    batch = Batch(
        batch_code=_generate_batch_code(),
        title=payload.title.strip(),
        description=payload.description.strip(),
        creator_id=current_user.id,
        shop_id=shop.id,
        document_id=doc.id,
        default_config_json=json.dumps(cfg),
        status="open",
        join_deadline=datetime.now(timezone.utc) + timedelta(minutes=payload.join_deadline_minutes),
        max_participants=payload.max_participants,
        collection_window=payload.collection_window.strip(),
        bulk_discount_approved=False,
        approved_discount_pct=0.0,
    )
    db.add(batch)
    db.flush()

    log_audit(db, "batch_created", "batch", batch.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    db.refresh(batch)

    emit_realtime_event(f"shop:{shop.id}", "batch_created", {"batch_code": batch.batch_code, "title": batch.title})
    return {"batch": serialize_batch(db, batch, current_user)}


@router.post("/{batch_code}/join")
def join_batch(
    batch_code: str,
    payload: JoinBatchRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    batch = db.query(Batch).filter(Batch.batch_code == batch_code.strip().upper()).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found.")
    if batch.status != "open":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Batch is '{batch.status}' and no longer accepting participants.")

    deadline = batch.join_deadline
    if deadline.tzinfo is None:
        deadline = deadline.replace(tzinfo=timezone.utc)
    if deadline < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The joining deadline for this batch has passed.")

    existing = (
        db.query(BatchParticipant)
        .filter(BatchParticipant.batch_id == batch.id, BatchParticipant.user_id == current_user.id)
        .first()
    )
    if existing and existing.status != "cancelled":
        existing.copies = payload.copies
    else:
        if batch.max_participants and batch.total_participants >= batch.max_participants:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Batch participant limit reached.")
        if existing:
            existing.status = "joined"
            existing.copies = payload.copies
        else:
            db.add(BatchParticipant(batch_id=batch.id, user_id=current_user.id, copies=payload.copies))

    db.flush()
    _recalculate_batch_totals(db, batch)
    log_audit(db, "batch_joined", "batch", batch.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"batch": serialize_batch(db, batch, current_user)}


@router.post("/{batch_id}/leave")
def leave_batch(
    batch_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found.")
    if batch.status != "open":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot cancel participation after batch closes.")

    part = (
        db.query(BatchParticipant)
        .filter(BatchParticipant.batch_id == batch.id, BatchParticipant.user_id == current_user.id)
        .first()
    )
    if not part or part.status == "cancelled":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="You are not participating in this batch.")

    part.status = "cancelled"
    _recalculate_batch_totals(db, batch)
    db.commit()
    return {"batch": serialize_batch(db, batch, current_user)}


@router.post("/{batch_id}/shop-approve")
def approve_or_reject_batch(
    batch_id: str,
    payload: ApproveBatchDiscountRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found.")
    verify_shop_access(db, current_user, batch.shop_id)

    if not payload.approve:
        batch.status = "rejected"
        batch.rejection_reason = payload.rejection_reason or "Rejected by shop"
        if batch.document_id:
            doc = db.query(Document).filter(Document.id == batch.document_id).first()
            if doc:
                delete_document_blob(db, doc, reason="batch_rejected")
        db.commit()
        return {"batch": serialize_batch(db, batch, current_user)}

    batch.bulk_discount_approved = True
    batch.approved_discount_pct = payload.discount_pct
    _recalculate_batch_totals(db, batch)
    log_audit(
        db,
        "batch_discount_approved",
        "batch",
        batch.id,
        actor_id=current_user.id,
        actor_role=current_user.role,
        details={"discount_pct": payload.discount_pct},
        request=request,
    )
    db.commit()
    return {"batch": serialize_batch(db, batch, current_user)}


@router.post("/{batch_id}/close")
def close_and_submit_batch(
    batch_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Close batch, generate individual participant orders + QR tracking, and segment workload into unified queue."""
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found.")

    if batch.creator_id != current_user.id and current_user.role not in ("shop_owner", "shop_staff", "admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only batch creator or shop staff can close this batch.")

    if batch.status != "open":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Batch is already '{batch.status}'.")

    _recalculate_batch_totals(db, batch)
    parts = (
        db.query(BatchParticipant)
        .filter(BatchParticipant.batch_id == batch.id, BatchParticipant.status == "joined")
        .order_by(BatchParticipant.joined_at.asc())
        .all()
    )
    if not parts:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot submit an empty batch with 0 participants.")

    shop = db.query(Shop).filter(Shop.id == batch.shop_id).first()
    pricing = shop.pricing_rule if shop and shop.pricing_rule else PricingRule(shop_id=batch.shop_id)
    doc = db.query(Document).filter(Document.id == batch.document_id).first() if batch.document_id else None
    cfg = json.loads(batch.default_config_json)
    selected_pages = len(parse_page_range(cfg.get("page_range"), doc.page_count if doc else 1))
    discount_pct = batch.approved_discount_pct if batch.bulk_discount_approved else 0.0

    # Segment batch into logical segments (max ~80 pages or 8 participants per segment)
    segment_index = 1
    segment_pages_acc = 0
    segment_count_acc = 0
    created_orders: List[Order] = []

    for part in parts:
        p_cfg = {**cfg, "copies": part.copies}
        cost = calculate_print_cost(pricing, selected_pages, p_cfg, approved_batch_discount_pct=discount_pct)
        part_pages = selected_pages * part.copies

        if segment_count_acc > 0 and (segment_pages_acc + part_pages > 80 or segment_count_acc >= 8):
            segment_index += 1
            segment_pages_acc = 0
            segment_count_acc = 0

        segment_pages_acc += part_pages
        segment_count_acc += 1

        est_sec = estimate_processing_seconds(cost.printed_sides, p_cfg, None)
        order = Order(
            order_code=_next_order_code(db),
            shop_id=batch.shop_id,
            user_id=part.user_id,
            source="batch",
            batch_id=batch.id,
            batch_segment_index=segment_index,
            document_id=batch.document_id,
            document_sha256=doc.sha256_hash if doc else None,
            status="accepted",
            print_config_json=json.dumps(p_cfg),
            doc_pages=selected_pages,
            printed_sides=cost.printed_sides,
            physical_sheets=cost.physical_sheets,
            confirmed_price=cost.final_amount,
            discount_amount=cost.bulk_discount,
            pricing_breakdown_json=json.dumps(cost.breakdown),
            payment_status="unpaid",
            estimated_duration_sec=est_sec,
            accepted_at=datetime.now(timezone.utc),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=48),
        )
        db.add(order)
        db.flush()

        part.order_id = order.id
        part.status = "order_created"
        enqueue_order(db, order)
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=None,
                to_status="queued",
                changed_by_id=current_user.id,
                note=f"Generated from batch {batch.batch_code} (Segment #{segment_index})",
            )
        )
        db.add(
            Notification(
                user_id=part.user_id,
                title=f"Batch {batch.batch_code} submitted",
                message=f"Your individual order {order.order_code} (Segment #{segment_index}, ₹{order.confirmed_price:.2f}) is queued.",
                category="batch",
                related_order_id=order.id,
            )
        )
        created_orders.append(order)

    batch.status = "queued"
    batch.closed_at = datetime.now(timezone.utc)
    reschedule_shop_queue(db, batch.shop_id, event_type="batch_closed_segmented")
    log_audit(
        db,
        "batch_closed",
        "batch",
        batch.id,
        actor_id=current_user.id,
        actor_role=current_user.role,
        details={"segments": segment_index, "orders": len(created_orders)},
        request=request,
    )
    db.commit()

    emit_realtime_event(f"shop:{batch.shop_id}", "queue_updated", {"batch_id": batch.id, "segments": segment_index})
    return {
        "batch": serialize_batch(db, batch, current_user),
        "segments_created": segment_index,
        "orders_created": len(created_orders),
    }
