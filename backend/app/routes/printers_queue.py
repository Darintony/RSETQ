from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.database import get_db
from app.core.security import require_roles
from app.models.entities import Order, OrderStatusHistory, Printer, QueueEntry, SchedulingEvent, User
from app.routes.orders import serialize_order
from app.routes.shops import verify_shop_access
from app.scheduling.engine import enqueue_order, handle_printer_failure, reschedule_shop_queue
from app.schemas.schemas import (
    PrinterCreateRequest,
    PrinterStatusUpdateRequest,
    PriorityOverrideRequest,
)
from app.services.printer_adapter import printer_adapter
from app.ws.connection_manager import emit_realtime_event

router = APIRouter(tags=["Unified Queue & Printers"])


@router.get("/shops/{shop_id}/orders")
def list_shop_orders(
    shop_id: str,
    status_filter: Optional[str] = None,
    source_filter: Optional[str] = None,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    q = db.query(Order).filter(Order.shop_id == shop_id)
    if status_filter:
        q = q.filter(Order.status == status_filter)
    if source_filter:
        q = q.filter(Order.source == source_filter)
    orders = q.order_by(Order.created_at.desc()).limit(200).all()
    return {"orders": [serialize_order(db, o) for o in orders]}


@router.get("/shops/{shop_id}/queue")
def get_unified_queue(
    shop_id: str,
    source: Optional[str] = None,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    """Return unified queue with anonymous tokens, source labels, priorities, and assigned printers."""
    verify_shop_access(db, current_user, shop_id)
    entries = (
        db.query(QueueEntry)
        .filter(QueueEntry.shop_id == shop_id, QueueEntry.status.in_(["waiting", "running", "failed"]))
        .order_by(QueueEntry.status.asc(), QueueEntry.queue_position.asc())
        .all()
    )

    now = datetime.now(timezone.utc)
    items = []
    for qe in entries:
        order = db.query(Order).filter(Order.id == qe.order_id).first()
        if not order:
            continue
        if source and order.source != source:
            continue
        printer = db.query(Printer).filter(Printer.id == qe.printer_id).first() if qe.printer_id else None
        enq = qe.enqueued_at
        if enq.tzinfo is None:
            enq = enq.replace(tzinfo=timezone.utc)
        wait_sec = int(max(0, (now - enq).total_seconds()))

        # Anonymous queue display token (hides student PII / filename in queue board)
        anon_token = order.walkin_token or order.order_code
        items.append(
            {
                "queue_entry_id": qe.id,
                "order_id": order.id,
                "anonymous_token": anon_token,
                "order_code": order.order_code,
                "source": order.source,
                "batch_segment_index": order.batch_segment_index,
                "status": order.status,
                "queue_status": qe.status,
                "queue_position": qe.queue_position,
                "priority_score": qe.priority_score,
                "manual_override": qe.manual_override,
                "override_reason": qe.override_reason,
                "waiting_seconds": wait_sec,
                "estimated_processing_seconds": qe.estimated_processing_seconds,
                "assigned_printer_id": qe.printer_id,
                "assigned_printer_name": printer.name if printer else "Pending compatible printer",
                "estimated_completion_at": order.estimated_completion_at,
                "is_confidential": order.is_confidential,
                "confidential_released": order.confidential_released,
                "needs_partial_check": order.needs_partial_check,
                "printed_sides": order.printed_sides,
                "physical_sheets": order.physical_sheets,
                "confirmed_price": order.confirmed_price,
                "payment_status": order.payment_status,
                "print_config": json.loads(order.print_config_json or "{}"),
            }
        )

    recent_events = (
        db.query(SchedulingEvent)
        .filter(SchedulingEvent.shop_id == shop_id)
        .order_by(SchedulingEvent.created_at.desc())
        .limit(10)
        .all()
    )
    return {
        "shop_id": shop_id,
        "queue": items,
        "recent_scheduling_events": [
            {
                "event_type": e.event_type,
                "algorithm_used": e.algorithm_used,
                "details": json.loads(e.details_json or "{}"),
                "created_at": e.created_at,
            }
            for e in recent_events
        ],
    }


@router.post("/shops/{shop_id}/queue/rebalance")
def rebalance_queue(
    shop_id: str,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    summary = reschedule_shop_queue(db, shop_id, event_type="manual_rebalance")
    db.commit()
    emit_realtime_event(f"shop:{shop_id}", "queue_updated", summary)
    return summary


@router.post("/shops/{shop_id}/queue/{order_id}/override-priority")
def override_queue_priority(
    shop_id: str,
    order_id: str,
    payload: PriorityOverrideRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    qe = db.query(QueueEntry).filter(QueueEntry.shop_id == shop_id, QueueEntry.order_id == order_id).first()
    if not qe or qe.status != "waiting":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Waiting queue entry not found.")

    qe.manual_override = True
    qe.priority_score = payload.new_priority_score
    qe.override_reason = payload.reason.strip()
    reschedule_shop_queue(db, shop_id, event_type="manual_priority_override")
    log_audit(
        db,
        "queue_priority_overridden",
        "queue_entry",
        qe.id,
        actor_id=current_user.id,
        actor_role=current_user.role,
        details={"order_id": order_id, "score": payload.new_priority_score, "reason": qe.override_reason},
        request=request,
    )
    db.commit()
    emit_realtime_event(f"shop:{shop_id}", "queue_updated", {"order_id": order_id})
    return {"message": "Priority override recorded and queue rebalanced."}


@router.post("/shops/{shop_id}/queue/{order_id}/start-print")
def start_printing_order(
    shop_id: str,
    order_id: str,
    printer_id: Optional[str] = None,
    request: Request = None,  # type: ignore[assignment]
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == shop_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if order.status not in ("queued", "failed"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Order cannot start from status '{order.status}'.")

    target_printer_id = printer_id or order.assigned_printer_id
    if not target_printer_id:
        printer = db.query(Printer).filter(Printer.shop_id == shop_id, Printer.status == "available").first()
    else:
        printer = db.query(Printer).filter(Printer.id == target_printer_id, Printer.shop_id == shop_id).first()

    if not printer:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No available printer found.")

    try:
        res = printer_adapter.dispatch_job(db, printer, order)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    log_audit(db, "print_job_started", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{shop_id}", "queue_updated", {"order_id": order.id})
    emit_realtime_event(f"order:{order.id}", "order_updated", serialized)
    return {"dispatch": res, "order": serialized}


@router.post("/shops/{shop_id}/queue/{order_id}/complete-print")
def complete_printing_order(
    shop_id: str,
    order_id: str,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == shop_id).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if order.status != "printing":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Order is not currently printing.")

    printer = db.query(Printer).filter(Printer.id == order.assigned_printer_id).first()
    if not printer:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assigned printer record missing.")

    res = printer_adapter.complete_job(db, printer, order)
    log_audit(db, "print_job_completed", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()

    serialized = serialize_order(db, order, include_history=True)
    emit_realtime_event(f"shop:{shop_id}", "queue_updated", {"order_id": order.id})
    emit_realtime_event(f"order:{order.id}", "order_updated", serialized)
    return {"result": res, "order": serialized}


@router.post("/shops/{shop_id}/queue/{order_id}/resume-failed")
def resume_failed_order(
    shop_id: str,
    order_id: str,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    """Staff confirmation to safely re-queue a partially printed / failed job without duplicate accidents."""
    verify_shop_access(db, current_user, shop_id)
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == shop_id).first()
    if not order or order.status != "failed":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Failed order not found.")

    order.needs_partial_check = False
    order.status = "queued"
    qe = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
    if qe:
        qe.status = "waiting"
    else:
        enqueue_order(db, order)

    reschedule_shop_queue(db, shop_id, event_type="failed_job_confirmed_resume")
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status="failed",
            to_status="queued",
            changed_by_id=current_user.id,
            note="Staff verified printed pages and safely re-queued job",
        )
    )
    log_audit(db, "failed_job_resumed", "order", order.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    emit_realtime_event(f"shop:{shop_id}", "queue_updated", {"order_id": order.id})
    return {"order": serialize_order(db, order, include_history=True)}


@router.get("/shops/{shop_id}/printers")
def list_shop_printers(
    shop_id: str,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    printers = db.query(Printer).filter(Printer.shop_id == shop_id).all()
    return {
        "printers": [
            {
                "id": p.id,
                "shop_id": p.shop_id,
                "name": p.name,
                "model": p.model,
                "printer_type": p.printer_type,
                "ppm_bw": p.ppm_bw,
                "ppm_color": p.ppm_color,
                "duplex_factor": p.duplex_factor,
                "supports_color": p.supports_color,
                "supports_duplex": p.supports_duplex,
                "supported_paper_sizes": json.loads(p.supported_paper_sizes_json),
                "status": p.status,
                "current_job_id": p.current_job_id,
                "total_pages_printed": p.total_pages_printed,
                "is_simulated": p.is_simulated,
                "updated_at": p.updated_at,
            }
            for p in printers
        ]
    }


@router.post("/shops/{shop_id}/printers")
def add_shop_printer(
    shop_id: str,
    payload: PrinterCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    p = Printer(
        shop_id=shop_id,
        name=payload.name.strip(),
        model=payload.model.strip(),
        printer_type=payload.printer_type,
        ppm_bw=payload.ppm_bw,
        ppm_color=payload.ppm_color,
        duplex_factor=payload.duplex_factor,
        supports_color=payload.supports_color,
        supports_duplex=payload.supports_duplex,
        supported_paper_sizes_json=json.dumps(payload.supported_paper_sizes),
        status="available",
        is_simulated=True,
    )
    db.add(p)
    db.flush()
    reschedule_shop_queue(db, shop_id, event_type="printer_added")
    log_audit(db, "printer_added", "printer", p.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"printer_id": p.id, "name": p.name}


@router.put("/shops/{shop_id}/printers/{printer_id}/status")
def update_printer_status(
    shop_id: str,
    printer_id: str,
    payload: PrinterStatusUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    printer = db.query(Printer).filter(Printer.id == printer_id, Printer.shop_id == shop_id).first()
    if not printer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Printer not found.")

    if payload.status in ("offline", "maintenance", "paper_shortage", "error"):
        recovery = handle_printer_failure(db, printer, payload.status, payload.reason)
        log_audit(
            db,
            "printer_failure_recovery",
            "printer",
            printer.id,
            actor_id=current_user.id,
            actor_role=current_user.role,
            details=recovery,
            request=request,
        )
        db.commit()
        emit_realtime_event(f"shop:{shop_id}", "printer_failure", recovery)
        return {"recovery": recovery}

    printer.status = payload.status
    printer.updated_at = datetime.now(timezone.utc)
    rebalance = reschedule_shop_queue(db, shop_id, event_type=f"printer_restored_{payload.status}")
    log_audit(db, "printer_status_updated", "printer", printer.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    emit_realtime_event(f"shop:{shop_id}", "queue_updated", rebalance)
    return {"status": printer.status, "rebalance": rebalance}
