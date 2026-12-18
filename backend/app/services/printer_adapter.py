from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any, Dict

from sqlalchemy.orm import Session

from app.models.entities import (
    Notification,
    Order,
    OrderStatusHistory,
    PlatformSettings,
    Printer,
    PrinterEvent,
    QueueEntry,
)
from app.scheduling.engine import reschedule_shop_queue
from app.services.crypto_storage import delete_document_blob
from app.services.qr_service import issue_collection_token


class BasePrinterAdapter(ABC):
    """Hardware abstraction layer for physical (CUPS/IPP) or simulated campus printers."""

    @abstractmethod
    def dispatch_job(self, db: Session, printer: Printer, order: Order) -> Dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def complete_job(self, db: Session, printer: Printer, order: Order) -> Dict[str, Any]:
        raise NotImplementedError


class SimulatedPrinterAdapter(BasePrinterAdapter):
    """Simulated printer adapter for prototype & live demonstration.

    Supports realistic printer state transitions and optional demonstration acceleration
    without changing the scheduler's logical workload assumptions.
    """

    def dispatch_job(self, db: Session, printer: Printer, order: Order) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        if printer.status not in ("available",):
            raise ValueError(f"Printer {printer.name} is not available (current status: {printer.status}).")
        if order.is_confidential and not order.confidential_released:
            raise ValueError("Confidential order cannot be released to printer until student PIN/QR verification.")

        prev_status = order.status
        order.status = "printing"
        order.assigned_printer_id = printer.id
        order.started_at = now

        printer.status = "printing"
        printer.current_job_id = order.id
        printer.updated_at = now

        q_entry = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
        if q_entry:
            q_entry.status = "running"
            q_entry.printer_id = printer.id
            q_entry.started_at = now

        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=prev_status,
                to_status="printing",
                note=f"Dispatched to simulated printer {printer.name}",
            )
        )
        db.add(
            PrinterEvent(
                printer_id=printer.id,
                shop_id=printer.shop_id,
                event_type="job_started",
                message=f"[SIMULATED] Started printing {order.order_code} ({order.printed_sides} sides)",
            )
        )
        if order.user_id:
            db.add(
                Notification(
                    user_id=order.user_id,
                    title="Printing started",
                    message=f"Your order {order.order_code} is now printing on {printer.name}.",
                    category="order",
                    related_order_id=order.id,
                )
            )
        reschedule_shop_queue(db, order.shop_id, event_type="job_started")
        return {"printer_id": printer.id, "order_id": order.id, "simulated": True}

    def complete_job(self, db: Session, printer: Printer, order: Order) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        prev_status = order.status
        order.status = "ready"
        order.ready_at = now
        order.needs_partial_check = False
        db.flush()

        printer.status = "available"
        printer.current_job_id = None
        printer.total_pages_printed += order.printed_sides
        printer.updated_at = now

        q_entry = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
        if q_entry:
            q_entry.status = "completed"
            q_entry.completed_at = now

        ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
        expiry_hours = ps.collection_expiry_hours if ps else 48
        token_rec, _ = issue_collection_token(
            db, order_id=order.id, shop_id=order.shop_id, token_type="collection", expiry_hours=expiry_hours
        )

        # Delete encrypted document after confirmed successful printing (unless part of active batch)
        doc_deleted = False
        if order.document_id:
            from app.models.entities import Document

            doc = db.query(Document).filter(Document.id == order.document_id).first()
            if doc:
                doc_deleted = delete_document_blob(db, doc, reason="printed_successfully")

        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=prev_status,
                to_status="ready",
                note=f"Completed on simulated printer {printer.name}. Collection code issued.",
            )
        )
        db.add(
            PrinterEvent(
                printer_id=printer.id,
                shop_id=printer.shop_id,
                event_type="job_completed",
                message=f"[SIMULATED] Completed {order.order_code} ({order.printed_sides} sides)",
            )
        )
        if order.user_id:
            db.add(
                Notification(
                    user_id=order.user_id,
                    title="Order ready for collection",
                    message=f"Order {order.order_code} is ready! Show your collection QR (Code: {token_rec.short_code}) at the counter.",
                    category="ready",
                    related_order_id=order.id,
                )
            )

        reschedule_shop_queue(db, order.shop_id, event_type="job_completed")
        return {
            "order_id": order.id,
            "status": "ready",
            "short_code": token_rec.short_code,
            "document_deleted": doc_deleted,
            "simulated": True,
        }


class CUPSPrinterAdapter(BasePrinterAdapter):
    """Reference adapter interface for future CUPS / IPP physical campus printer integration."""

    def dispatch_job(self, db: Session, printer: Printer, order: Order) -> Dict[str, Any]:
        raise NotImplementedError("Physical CUPS/IPP daemon integration is configured via local print agent.")

    def complete_job(self, db: Session, printer: Printer, order: Order) -> Dict[str, Any]:
        raise NotImplementedError("Physical CUPS/IPP daemon integration is configured via local print agent.")


printer_adapter = SimulatedPrinterAdapter()
