from __future__ import annotations

import csv
import io
import json
import secrets
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import (
    AuditLog,
    Batch,
    Complaint,
    Document,
    Notification,
    Order,
    PlatformSettings,
    Printer,
    Shop,
    User,
)
from app.routes.shops import serialize_shop, verify_shop_access
from app.scheduling.simulator import SimJob, compare_algorithms, generate_campus_workload
from app.schemas.schemas import (
    CreateComplaintRequest,
    PlatformSettingsUpdateRequest,
    ResolveComplaintRequest,
    SimulationCompareRequest,
)
from app.services.cleanup_service import run_retention_cleanup
from app.services.seed import seed_demo_data

router = APIRouter(tags=["Analytics, Notifications, Complaints, Admin & Simulation"])
settings = get_settings()


@router.get("/shops/{shop_id}/analytics")
def get_shop_analytics(
    shop_id: str,
    days: int = 30,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    since = datetime.now(timezone.utc) - timedelta(days=max(1, min(days, 365)))
    orders = db.query(Order).filter(Order.shop_id == shop_id, Order.created_at >= since).all()
    printers = db.query(Printer).filter(Printer.shop_id == shop_id).all()

    total_orders = len(orders)
    confirmed_paid_revenue = round(
        sum(o.confirmed_price for o in orders if o.payment_status == "paid" and o.status not in ("cancelled", "rejected")),
        2,
    )
    estimated_order_value = round(
        sum(o.confirmed_price for o in orders if o.status not in ("cancelled", "rejected", "expired")),
        2,
    )

    wait_times = []
    proc_times = []
    total_pages = 0
    total_sheets = 0
    source_counts = Counter()
    hour_counts = defaultdict(int)
    service_counts = Counter()
    cancelled_count = 0
    failed_count = 0

    for o in orders:
        source_counts[o.source] += 1
        if o.status in ("cancelled", "rejected"):
            cancelled_count += 1
        if o.status == "failed":
            failed_count += 1
        if o.status not in ("cancelled", "rejected"):
            total_pages += o.printed_sides
            total_sheets += o.physical_sheets

        created = o.created_at.replace(tzinfo=timezone.utc) if o.created_at.tzinfo is None else o.created_at
        hour_counts[f"{created.hour:02d}:00"] += 1

        if o.accepted_at and o.started_at:
            a = o.accepted_at.replace(tzinfo=timezone.utc) if o.accepted_at.tzinfo is None else o.accepted_at
            s = o.started_at.replace(tzinfo=timezone.utc) if o.started_at.tzinfo is None else o.started_at
            wait_times.append(max(0.0, (s - a).total_seconds()))
        if o.started_at and o.ready_at:
            s = o.started_at.replace(tzinfo=timezone.utc) if o.started_at.tzinfo is None else o.started_at
            r = o.ready_at.replace(tzinfo=timezone.utc) if o.ready_at.tzinfo is None else o.ready_at
            proc_times.append(max(0.0, (r - s).total_seconds()))

        try:
            cfg = json.loads(o.print_config_json)
            service_counts[cfg.get("color_mode", "bw")] += 1
            if cfg.get("sides") == "double":
                service_counts["duplex"] += 1
            if cfg.get("binding"):
                service_counts["binding"] += 1
            if cfg.get("stapling"):
                service_counts["stapling"] += 1
            if cfg.get("lamination"):
                service_counts["lamination"] += 1
        except Exception:
            pass

    batches = db.query(Batch).filter(Batch.shop_id == shop_id, Batch.created_at >= since).all()

    return {
        "window_days": days,
        "summary": {
            "total_orders": total_orders,
            "confirmed_paid_revenue": confirmed_paid_revenue,
            "estimated_order_value": estimated_order_value,
            "avg_wait_seconds": round(sum(wait_times) / len(wait_times), 1) if wait_times else 0.0,
            "avg_processing_seconds": round(sum(proc_times) / len(proc_times), 1) if proc_times else 0.0,
            "total_printed_sides": total_pages,
            "total_physical_sheets": total_sheets,
            "cancellation_rate_pct": round((cancelled_count / total_orders) * 100.0, 1) if total_orders else 0.0,
            "failed_jobs_count": failed_count,
            "batch_count": len(batches),
            "batch_participants_total": sum(b.total_participants for b in batches),
        },
        "source_breakdown": [
            {"source": "Online", "count": source_counts.get("online", 0)},
            {"source": "Walk-in (Staff)", "count": source_counts.get("walkin_staff", 0)},
            {"source": "Walk-in (QR)", "count": source_counts.get("walkin_qr", 0)},
            {"source": "Batch", "count": source_counts.get("batch", 0)},
        ],
        "peak_hours": [{"hour": h, "orders": hour_counts[h]} for h in sorted(hour_counts.keys())],
        "printer_stats": [
            {
                "name": p.name,
                "status": p.status,
                "total_pages_printed": p.total_pages_printed,
                "is_simulated": p.is_simulated,
            }
            for p in printers
        ],
        "service_demand": [{"service": k, "count": v} for k, v in service_counts.most_common()],
    }


@router.get("/shops/{shop_id}/analytics/csv")
def export_shop_analytics_csv(
    shop_id: str,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    """Export non-sensitive order & revenue operational metrics as CSV."""
    verify_shop_access(db, current_user, shop_id)
    orders = db.query(Order).filter(Order.shop_id == shop_id).order_by(Order.created_at.desc()).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "order_code",
            "source",
            "status",
            "doc_pages",
            "printed_sides",
            "physical_sheets",
            "confirmed_price_inr",
            "payment_status",
            "created_at",
        ]
    )
    for o in orders:
        writer.writerow(
            [
                o.order_code,
                o.source,
                o.status,
                o.doc_pages,
                o.printed_sides,
                o.physical_sheets,
                o.confirmed_price,
                o.payment_status,
                o.created_at.isoformat(),
            ]
        )

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="rsetq_shop_{shop_id}_analytics.csv"'},
    )


@router.get("/notifications")
def list_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    unread_count = sum(1 for n in items if not n.is_read)
    return {
        "unread_count": unread_count,
        "notifications": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "category": n.category,
                "related_order_id": n.related_order_id,
                "is_read": n.is_read,
                "created_at": n.created_at,
            }
            for n in items
        ],
    }


@router.post("/notifications/mark-read")
def mark_notifications_read(
    notification_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Notification).filter(Notification.user_id == current_user.id, Notification.is_read == False)  # noqa: E712
    if notification_id:
        q = q.filter(Notification.id == notification_id)
    for n in q.all():
        n.is_read = True
    db.commit()
    return {"message": "Notifications marked as read."}


@router.get("/complaints")
def list_complaints(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role == "admin":
        items = db.query(Complaint).order_by(Complaint.created_at.desc()).all()
    elif current_user.role in ("shop_owner", "shop_staff"):
        items = db.query(Complaint).order_by(Complaint.created_at.desc()).all()
    else:
        items = db.query(Complaint).filter(Complaint.user_id == current_user.id).order_by(Complaint.created_at.desc()).all()

    return {
        "complaints": [
            {
                "id": c.id,
                "ticket_code": c.ticket_code,
                "order_id": c.order_id,
                "shop_id": c.shop_id,
                "category": c.category,
                "description": c.description,
                "status": c.status,
                "resolution_note": c.resolution_note,
                "created_at": c.created_at,
                "updated_at": c.updated_at,
            }
            for c in items
        ]
    }


@router.post("/complaints")
def create_complaint(
    payload: CreateComplaintRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    shop_id = payload.shop_id
    if payload.order_id:
        order = db.query(Order).filter(Order.id == payload.order_id).first()
        if order:
            shop_id = order.shop_id

    ticket_code = f"TKT-{secrets.randbelow(900) + 100}-{secrets.token_hex(1).upper()}"
    c = Complaint(
        ticket_code=ticket_code,
        user_id=current_user.id,
        order_id=payload.order_id,
        shop_id=shop_id,
        category=payload.category,
        description=payload.description.strip(),
        status="open",
    )
    db.add(c)
    db.commit()
    return {"ticket_code": c.ticket_code, "id": c.id, "status": c.status}


@router.put("/complaints/{complaint_id}/resolve")
def resolve_complaint(
    complaint_id: str,
    payload: ResolveComplaintRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    c = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not c:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint ticket not found.")
    c.status = payload.status
    c.resolution_note = payload.resolution_note.strip()
    c.resolved_by_id = current_user.id
    log_audit(db, "complaint_updated", "complaint", c.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"message": "Complaint updated.", "status": c.status}


@router.post("/simulation/compare")
def run_scheduling_comparison(payload: SimulationCompareRequest):
    """Compare FCFS, SJF, and Aging-Based SJF on identical workloads with Gantt chart output."""
    if payload.custom_jobs:
        jobs = [SimJob(**j.model_dump()) for j in payload.custom_jobs]
    else:
        jobs = generate_campus_workload(
            preset=payload.preset or "lunch_rush",
            num_jobs=payload.num_jobs,
            seed=payload.seed,
        )

    return compare_algorithms(
        jobs=jobs,
        num_printers=payload.num_printers,
        ppm_bw=payload.ppm_bw,
        ppm_color=payload.ppm_color,
        aging_factor=payload.aging_factor,
        max_wait_threshold_sec=payload.max_wait_threshold_sec,
    )


# ---------------- Platform Admin Routes ----------------


@router.get("/admin/overview")
def admin_overview(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return {
        "users_count": db.query(User).count(),
        "shops_count": db.query(Shop).count(),
        "orders_count": db.query(Order).count(),
        "batches_count": db.query(Batch).count(),
        "open_complaints": db.query(Complaint).filter(Complaint.status.in_(["open", "in_review"])).count(),
        "active_encrypted_docs": db.query(Document).filter(Document.is_deleted == False).count(),  # noqa: E712
        "deleted_docs_count": db.query(Document).filter(Document.is_deleted == True).count(),  # noqa: E712
    }


@router.get("/admin/shops")
def admin_list_shops(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    shops = db.query(Shop).all()
    return {"shops": [serialize_shop(db, s) for s in shops]}


@router.put("/admin/shops/{shop_id}/approve")
def admin_approve_shop(
    shop_id: str,
    approved: bool = True,
    request: Request = None,  # type: ignore[assignment]
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shop not found.")
    shop.is_approved = approved
    log_audit(db, "admin_shop_approval", "shop", shop.id, actor_id=current_user.id, actor_role="admin", details={"approved": approved}, request=request)
    db.commit()
    return {"shop_id": shop.id, "is_approved": shop.is_approved}


@router.get("/admin/users")
def admin_list_users(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.created_at.desc()).limit(200).all()
    return {
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "department": u.department,
                "is_active": u.is_active,
                "is_demo": u.is_demo,
                "created_at": u.created_at,
            }
            for u in users
        ]
    }


@router.put("/admin/users/{user_id}/role")
def admin_update_user_role(
    user_id: str,
    role: str,
    is_active: Optional[bool] = None,
    request: Request = None,  # type: ignore[assignment]
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    if role not in ("student", "faculty", "shop_owner", "shop_staff", "admin"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role.")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if current_user.is_demo and user.id != current_user.id and user.role == "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Demo admin cannot alter other admin accounts.")
    user.role = role
    if is_active is not None:
        user.is_active = is_active
    log_audit(db, "admin_user_role_updated", "user", user.id, actor_id=current_user.id, actor_role="admin", details={"role": role}, request=request)
    db.commit()
    return {"id": user.id, "role": user.role, "is_active": user.is_active}


@router.get("/admin/audit-logs")
def admin_audit_logs(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(150).all()
    return {
        "logs": [
            {
                "id": l.id,
                "actor_id": l.actor_id,
                "actor_role": l.actor_role,
                "action": l.action,
                "resource_type": l.resource_type,
                "resource_id": l.resource_id,
                "details": json.loads(l.details_json or "{}"),
                "ip_address": l.ip_address,
                "created_at": l.created_at,
            }
            for l in logs
        ]
    }


@router.get("/admin/settings")
def get_platform_settings(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    if not ps:
        ps = PlatformSettings(id=1)
        db.add(ps)
        db.commit()
    return {
        "allowed_email_domains": json.loads(ps.allowed_email_domains_json),
        "require_college_email": ps.require_college_email,
        "aging_factor": ps.aging_factor,
        "max_wait_threshold_sec": ps.max_wait_threshold_sec,
        "collection_expiry_hours": ps.collection_expiry_hours,
        "confidential_expiry_hours": ps.confidential_expiry_hours,
        "max_upload_mb": ps.max_upload_mb,
        "max_pdf_pages": ps.max_pdf_pages,
        "demo_acceleration_factor": ps.demo_acceleration_factor,
    }


@router.put("/admin/settings")
def update_platform_settings(
    payload: PlatformSettingsUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    if not ps:
        ps = PlatformSettings(id=1)
        db.add(ps)
    data = payload.model_dump(exclude_none=True)
    if "allowed_email_domains" in data:
        ps.allowed_email_domains_json = json.dumps([d.strip().lower() for d in data.pop("allowed_email_domains")])
    for k, v in data.items():
        setattr(ps, k, v)
    log_audit(db, "platform_settings_updated", "platform_settings", "1", actor_id=current_user.id, actor_role="admin", request=request)
    db.commit()
    return {"message": "Platform settings updated."}


@router.post("/admin/cleanup-now")
def trigger_cleanup(current_user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    return run_retention_cleanup(db)


@router.post("/demo/reset")
def reset_demo_environment(db: Session = Depends(get_db)):
    """Safe reproducible demonstration reset (disabled in production unless explicitly enabled)."""
    if settings.APP_ENV == "production":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Demo reset disabled in production.")
    res = seed_demo_data(db, force_reset=True)
    return res
