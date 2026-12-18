from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.entities import (
    Notification,
    Order,
    PlatformSettings,
    Printer,
    PrinterEvent,
    QueueEntry,
    SchedulingEvent,
    Shop,
)


def _as_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def estimate_processing_seconds(
    printed_sides: int,
    config: Dict[str, Any],
    printer: Optional[Printer] = None,
) -> int:
    """Deterministic workload-based processing time estimation (in seconds)."""
    color_mode = config.get("color_mode", "bw")
    sides = config.get("sides", "single")
    copies = max(1, int(config.get("copies", 1)))
    paper_size = config.get("paper_size", "A4")

    if printer:
        base_ppm = printer.ppm_color if color_mode == "color" else printer.ppm_bw
        if sides == "double":
            base_ppm *= printer.duplex_factor
    else:
        base_ppm = 18.0 if color_mode == "color" else 34.0
        if sides == "double":
            base_ppm *= 0.72

    if paper_size == "A3":
        base_ppm *= 0.65

    effective_ppm = max(4.0, base_ppm)
    print_time = (max(1, printed_sides) / effective_ppm) * 60.0

    # Setup + staff handling + finishing time
    setup_time = 15.0
    finishing_time = 0.0
    if config.get("stapling"):
        finishing_time += 8.0 * copies
    if config.get("binding"):
        finishing_time += 60.0 + 15.0 * copies
    if config.get("lamination"):
        finishing_time += 45.0 * copies

    total_sec = int(math.ceil(print_time + setup_time + finishing_time))
    return max(20, total_sec)


def printer_supports_config(printer: Printer, config: Dict[str, Any]) -> bool:
    if printer.status in ("offline", "maintenance", "paper_shortage", "error"):
        return False
    color_mode = config.get("color_mode", "bw")
    sides = config.get("sides", "single")
    paper_size = config.get("paper_size", "A4")

    if color_mode == "color" and not printer.supports_color:
        return False
    if sides == "double" and not printer.supports_duplex:
        return False
    try:
        sizes = json.loads(printer.supported_paper_sizes_json)
    except Exception:
        sizes = ["A4"]
    if paper_size not in sizes:
        return False
    return True


def _get_scheduler_params(db: Session) -> Tuple[float, int]:
    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    if ps:
        return ps.aging_factor, ps.max_wait_threshold_sec
    return 0.5, 900


def compute_aging_priority(
    estimated_processing_sec: int,
    waiting_seconds: float,
    aging_factor: float,
    max_wait_threshold_sec: int,
) -> float:
    """Compute Aging-Based SJF priority (lower score = higher priority).

    Formula:
      Priority = Estimated Processing Time - (Aging Factor * Waiting Time)
    Safeguard:
      Once Waiting Time >= max_wait_threshold_sec, apply starvation-prevention boost
      so large orders or batch segments are guaranteed timely service.
    """
    base_score = float(estimated_processing_sec) - (aging_factor * max(0.0, waiting_seconds))
    if waiting_seconds >= max_wait_threshold_sec:
        # Guaranteed elevated band ordered by how long past threshold it waited
        return -100000.0 - (waiting_seconds - max_wait_threshold_sec)
    return round(base_score, 3)


def reschedule_shop_queue(
    db: Session,
    shop_id: str,
    event_type: str = "queue_rebalance",
    algorithm: str = "AGING_SJF",
) -> Dict[str, Any]:
    """Recalculate priorities, load-balance across compatible printers, and update ETAs."""
    now = datetime.now(timezone.utc)
    aging_factor, max_wait_threshold = _get_scheduler_params(db)

    printers = db.query(Printer).filter(Printer.shop_id == shop_id).all()
    active_printers = [p for p in printers if p.status in ("available", "printing")]

    # Track when each printer becomes free from non-preemptive running jobs
    printer_busy_until: Dict[str, datetime] = {}
    for p in active_printers:
        printer_busy_until[p.id] = now

    running_entries = (
        db.query(QueueEntry)
        .filter(QueueEntry.shop_id == shop_id, QueueEntry.status == "running")
        .all()
    )
    for r in running_entries:
        order = db.query(Order).filter(Order.id == r.order_id).first()
        if order and r.printer_id and r.printer_id in printer_busy_until:
            started = _as_utc(r.started_at or order.started_at or now)
            est_end = started + timedelta(seconds=max(15, r.estimated_processing_seconds))
            if est_end < now + timedelta(seconds=10):
                est_end = now + timedelta(seconds=10)
            if est_end > printer_busy_until[r.printer_id]:
                printer_busy_until[r.printer_id] = est_end
            order.estimated_completion_at = est_end
            order.eta_range_min_sec = max(5, int((est_end - now).total_seconds() * 0.9))
            order.eta_range_max_sec = max(15, int((est_end - now).total_seconds() * 1.15))

    waiting_entries = (
        db.query(QueueEntry)
        .filter(QueueEntry.shop_id == shop_id, QueueEntry.status == "waiting")
        .all()
    )

    # Load associated orders
    order_map: Dict[str, Order] = {}
    if waiting_entries:
        ids = [w.order_id for w in waiting_entries]
        for o in db.query(Order).filter(Order.id.in_(ids)).all():
            order_map[o.id] = o

    # Update priority scores using selected algorithm (uniformly across online/walkin/batch)
    scored: List[Tuple[float, datetime, QueueEntry, Order, Dict[str, Any]]] = []
    for entry in waiting_entries:
        order = order_map.get(entry.order_id)
        if not order:
            continue
        try:
            cfg = json.loads(order.print_config_json)
        except Exception:
            cfg = {}

        enqueued = _as_utc(entry.enqueued_at)
        wait_sec = max(0.0, (now - enqueued).total_seconds())
        proc_sec = estimate_processing_seconds(order.printed_sides, cfg, None)
        entry.estimated_processing_seconds = proc_sec

        if entry.manual_override:
            score = entry.priority_score
        elif algorithm == "FCFS":
            score = enqueued.timestamp()
        elif algorithm == "SJF":
            score = float(proc_sec)
        else:
            score = compute_aging_priority(proc_sec, wait_sec, aging_factor, max_wait_threshold)

        entry.priority_score = score
        scored.append((score, enqueued, entry, order, cfg))

    # Sort by priority_score asc, then enqueued_at asc
    scored.sort(key=lambda item: (item[0], item[1]))

    # Assign each waiting job to compatible printer with earliest feasible completion
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    shop_delay_sec = (shop.expected_delay_minutes * 60) if shop else 0

    assigned_summary = []
    for idx, (_, _, entry, order, cfg) in enumerate(scored, start=1):
        entry.queue_position = idx
        compatible = [p for p in active_printers if printer_supports_config(p, cfg)]

        if not compatible:
            entry.printer_id = None
            order.assigned_printer_id = None
            # Still compute conservative fallback ETA
            fallback_proc = entry.estimated_processing_seconds
            est_end = now + timedelta(seconds=fallback_proc + shop_delay_sec + idx * 60)
            order.estimated_duration_sec = fallback_proc
            order.estimated_completion_at = est_end
            order.eta_range_min_sec = int((est_end - now).total_seconds() * 0.85)
            order.eta_range_max_sec = int((est_end - now).total_seconds() * 1.35)
            continue

        best_printer: Optional[Printer] = None
        best_finish: Optional[datetime] = None
        best_dur = entry.estimated_processing_seconds

        for p in compatible:
            dur = estimate_processing_seconds(order.printed_sides, cfg, p)
            start_at = printer_busy_until[p.id]
            finish_at = start_at + timedelta(seconds=dur)
            if best_finish is None or finish_at < best_finish:
                best_finish = finish_at
                best_printer = p
                best_dur = dur

        if best_printer and best_finish:
            printer_busy_until[best_printer.id] = best_finish
            entry.printer_id = best_printer.id
            entry.estimated_processing_seconds = best_dur
            order.assigned_printer_id = best_printer.id
            order.estimated_duration_sec = best_dur

            adjusted_finish = best_finish + timedelta(seconds=shop_delay_sec)
            total_eta_sec = max(15, int((adjusted_finish - now).total_seconds()))
            uncertainty = 0.12 if not order.is_confidential else 0.22
            if cfg.get("binding") or cfg.get("lamination"):
                uncertainty += 0.08

            order.estimated_completion_at = adjusted_finish
            order.eta_range_min_sec = max(10, int(total_eta_sec * (1.0 - uncertainty)))
            order.eta_range_max_sec = max(20, int(total_eta_sec * (1.0 + uncertainty)))
            assigned_summary.append(
                {
                    "order_id": order.id,
                    "order_code": order.order_code,
                    "position": idx,
                    "printer": best_printer.name,
                    "priority_score": entry.priority_score,
                    "eta_seconds": total_eta_sec,
                }
            )

    sched_evt = SchedulingEvent(
        shop_id=shop_id,
        event_type=event_type,
        algorithm_used=algorithm,
        details_json=json.dumps(
            {
                "waiting_count": len(scored),
                "running_count": len(running_entries),
                "active_printers": len(active_printers),
            }
        ),
    )
    db.add(sched_evt)

    return {
        "shop_id": shop_id,
        "algorithm": algorithm,
        "waiting_count": len(scored),
        "running_count": len(running_entries),
        "active_printers": len(active_printers),
        "assignments": assigned_summary,
    }


def enqueue_order(db: Session, order: Order) -> QueueEntry:
    """Place an accepted order into the shop's unified queue and trigger rescheduling."""
    existing = db.query(QueueEntry).filter(QueueEntry.order_id == order.id).first()
    if existing:
        return existing

    try:
        cfg = json.loads(order.print_config_json)
    except Exception:
        cfg = {}
    est_sec = estimate_processing_seconds(order.printed_sides, cfg, None)

    entry = QueueEntry(
        shop_id=order.shop_id,
        order_id=order.id,
        estimated_processing_seconds=est_sec,
        status="waiting",
    )
    db.add(entry)
    db.flush()

    order.status = "queued"
    if not order.accepted_at:
        order.accepted_at = datetime.now(timezone.utc)

    reschedule_shop_queue(db, order.shop_id, event_type="order_enqueued")
    return entry


def handle_printer_failure(
    db: Session,
    printer: Printer,
    new_status: str,
    reason: str = "Hardware issue reported",
) -> Dict[str, Any]:
    """Handle printer failure/offline/paper shortage:
    - Mark printer unavailable.
    - Flag any actively running job for staff partial-print confirmation (prevents duplicate printing).
    - Reassign waiting jobs to remaining compatible printers and recalculate ETAs.
    - Notify affected students.
    """
    printer.status = new_status
    printer.updated_at = datetime.now(timezone.utc)

    db.add(
        PrinterEvent(
            printer_id=printer.id,
            shop_id=printer.shop_id,
            event_type=f"status_{new_status}",
            message=reason,
        )
    )

    affected_running: List[str] = []
    if printer.current_job_id:
        running_order = db.query(Order).filter(Order.id == printer.current_job_id).first()
        if running_order and running_order.status == "printing":
            running_order.status = "failed"
            running_order.needs_partial_check = True
            running_order.assigned_printer_id = None
            q_entry = db.query(QueueEntry).filter(QueueEntry.order_id == running_order.id).first()
            if q_entry:
                q_entry.status = "failed"
            affected_running.append(running_order.order_code)
            if running_order.user_id:
                db.add(
                    Notification(
                        user_id=running_order.user_id,
                        title="Printer interruption on active job",
                        message=f"Order {running_order.order_code} paused due to {printer.name} ({new_status}). Staff is verifying printed pages before resuming.",
                        category="printer_failure",
                        related_order_id=running_order.id,
                    )
                )
        printer.current_job_id = None

    # Find queued jobs that were assigned to this printer so we can notify users after reassignment
    previously_assigned = (
        db.query(QueueEntry)
        .filter(
            QueueEntry.shop_id == printer.shop_id,
            QueueEntry.printer_id == printer.id,
            QueueEntry.status == "waiting",
        )
        .all()
    )
    affected_waiting_order_ids = [q.order_id for q in previously_assigned]

    rebalance = reschedule_shop_queue(db, printer.shop_id, event_type=f"printer_failure_{new_status}")

    for oid in affected_waiting_order_ids:
        o = db.query(Order).filter(Order.id == oid).first()
        if o and o.user_id:
            db.add(
                Notification(
                    user_id=o.user_id,
                    title="Queue automatically rebalanced",
                    message=f"{printer.name} became unavailable ({new_status}). Your order {o.order_code} was automatically reassigned and its ETA updated.",
                    category="eta_update",
                    related_order_id=o.id,
                )
            )

    return {
        "printer_id": printer.id,
        "printer_name": printer.name,
        "new_status": new_status,
        "affected_running_orders": affected_running,
        "reassigned_waiting_count": len(affected_waiting_order_ids),
        "rebalance": rebalance,
    }


def estimate_shop_live_summary(db: Session, shop_id: str) -> Dict[str, Any]:
    """Compute live shop queue workload and baseline ETA for shop comparison cards."""
    now = datetime.now(timezone.utc)
    printers = db.query(Printer).filter(Printer.shop_id == shop_id).all()
    active_printers = [p for p in printers if p.status in ("available", "printing")]
    waiting = (
        db.query(QueueEntry)
        .filter(QueueEntry.shop_id == shop_id, QueueEntry.status.in_(["waiting", "running"]))
        .all()
    )
    total_workload_sec = sum(q.estimated_processing_seconds for q in waiting)
    parallelism = max(1, len(active_printers))
    est_wait_minutes = round((total_workload_sec / parallelism) / 60.0, 1) if active_printers else None

    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if est_wait_minutes is not None and shop:
        est_wait_minutes = round(est_wait_minutes + shop.expected_delay_minutes, 1)

    return {
        "active_printers": len(active_printers),
        "total_printers": len(printers),
        "queue_length": len(waiting),
        "total_workload_seconds": total_workload_sec,
        "estimated_wait_minutes": est_wait_minutes,
        "as_of": now.isoformat(),
    }
