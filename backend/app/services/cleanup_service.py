from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict

from sqlalchemy.orm import Session

from app.models.entities import Batch, Document, Order, OrderStatusHistory, QueueEntry
from app.services.crypto_storage import delete_document_blob


def run_retention_cleanup(db: Session) -> Dict[str, int]:
    """Expire overdue uncollected/unreleased orders and delete stale encrypted PDFs."""
    now = datetime.now(timezone.utc)
    expired_orders_count = 0
    deleted_docs_count = 0

    # 1. Expire orders whose collection or confidential release deadline has passed
    overdue_orders = (
        db.query(Order)
        .filter(
            Order.expires_at.isnot(None),
            Order.expires_at < now,
            Order.status.in_(["submitted", "accepted", "queued", "ready", "failed"]),
        )
        .all()
    )
    for order in overdue_orders:
        prev = order.status
        order.status = "expired"
        q = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
        if q and q.status in ("waiting", "failed"):
            q.status = "cancelled"
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=prev,
                to_status="expired",
                note="Automatically expired by retention policy",
            )
        )
        expired_orders_count += 1

    db.flush()

    # 2. Delete encrypted documents for terminal orders or expired docs
    candidate_docs = db.query(Document).filter(Document.is_deleted == False).all()  # noqa: E712
    for doc in candidate_docs:
        exp = doc.expires_at
        if exp and exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp and exp < now:
            if delete_document_blob(db, doc, reason="retention_expired"):
                deleted_docs_count += 1
            continue

        # Also delete if all referencing orders are terminal (collected/cancelled/rejected/expired)
        if delete_document_blob(db, doc, reason="all_jobs_resolved"):
            # Only delete automatically if at least one order or batch already existed
            has_orders = db.query(Order).filter(Order.document_id == doc.id).count() > 0
            has_batches = db.query(Batch).filter(Batch.document_id == doc.id).count() > 0
            if not has_orders and not has_batches:
                # Newly uploaded preview doc not yet ordered — keep until expires_at
                doc.is_deleted = False
                doc.deleted_at = None
                doc.delete_reason = None
            else:
                deleted_docs_count += 1

    db.commit()
    return {
        "expired_orders": expired_orders_count,
        "deleted_documents": deleted_docs_count,
    }
