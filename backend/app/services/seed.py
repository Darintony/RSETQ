from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Dict

import fitz  # PyMuPDF
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.entities import (
    Batch,
    BatchParticipant,
    Complaint,
    Document,
    Notification,
    Order,
    OrderStatusHistory,
    PlatformSettings,
    PricingRule,
    Printer,
    QueueEntry,
    Shop,
    ShopStaff,
    User,
)
from app.scheduling.engine import enqueue_order, reschedule_shop_queue
from app.services.crypto_storage import storage_service
from app.services.pricing import calculate_print_cost
from app.services.qr_service import issue_collection_token


def _create_sample_pdf_bytes(title: str, pages: int = 4) -> bytes:
    doc = fitz.open()
    for i in range(1, pages + 1):
        page = doc.new_page(width=595, height=842)
        page.insert_text(
            (60, 80),
            f"RSETQ Demonstration Document — {title}",
            fontsize=16,
        )
        page.insert_text(
            (60, 120),
            f"Page {i} of {pages} (Fictional Non-Sensitive Sample PDF)",
            fontsize=11,
        )
        page.insert_text(
            (60, 160),
            "Rajagiri School of Engineering & Technology (RSET)\n"
            "Intelligent Campus Printing & Queue Optimization Prototype.\n"
            "This generated document is safe for demonstration and testing.",
            fontsize=10,
        )
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def seed_demo_data(db: Session, force_reset: bool = False) -> Dict[str, str]:
    """Idempotently populate realistic RSET demonstration data."""
    if not force_reset and db.query(User).count() > 0:
        return {"status": "already_seeded"}

    if force_reset:
        # Clean transactional tables safely in dependency order
        for model in (
            Notification,
            Complaint,
            OrderStatusHistory,
            QueueEntry,
            BatchParticipant,
            Order,
            Batch,
            Document,
            Printer,
            PricingRule,
            ShopStaff,
            Shop,
            User,
        ):
            db.query(model).delete()
        db.commit()

    # Ensure platform settings row exists
    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    if not ps:
        ps = PlatformSettings(id=1)
        db.add(ps)
        db.flush()

    now = datetime.now(timezone.utc)

    # 1. Demo Users (clearly marked is_demo=True)
    demo_pw = hash_password("DemoPass@2026")
    student = User(
        email="arjun.cs26@rset.ac.in",
        full_name="Arjun Menon (Demo Student)",
        password_hash=demo_pw,
        role="student",
        department="Computer Science & Engineering",
        roll_number="RSET23CS042",
        phone="+91-9000000001",
        is_verified=True,
        is_demo=True,
    )
    faculty = User(
        email="priya.faculty@rset.ac.in",
        full_name="Prof. Priya Nair (Demo Faculty / CR)",
        password_hash=demo_pw,
        role="faculty",
        department="Computer Science & Engineering",
        phone="+91-9000000002",
        is_verified=True,
        is_demo=True,
    )
    shop_owner = User(
        email="owner@campusprint.demo",
        full_name="Ramesh Kurian (Demo Shop Owner)",
        password_hash=demo_pw,
        role="shop_owner",
        phone="+91-9000000003",
        is_verified=True,
        is_demo=True,
    )
    shop_staff = User(
        email="staff@campusprint.demo",
        full_name="Akhil Raj (Demo Shop Staff)",
        password_hash=demo_pw,
        role="shop_staff",
        phone="+91-9000000004",
        is_verified=True,
        is_demo=True,
    )
    admin = User(
        email="admin@rsetq.demo",
        full_name="RSETQ Platform Admin (Demo)",
        password_hash=demo_pw,
        role="admin",
        is_verified=True,
        is_demo=True,
    )
    student_two = User(
        email="meera.ec26@rset.ac.in",
        full_name="Meera Krishnan (Demo Student 2)",
        password_hash=demo_pw,
        role="student",
        department="Electronics & Communication",
        roll_number="RSET23EC019",
        is_verified=True,
        is_demo=True,
    )
    db.add_all([student, faculty, shop_owner, shop_staff, admin, student_two])
    db.flush()

    # 2. Fictional Demonstration Campus Shops around RSET
    shop1 = Shop(
        name="Campus Central Reprographics (Demo)",
        slug="campus-central-reprographics",
        location="Ground Floor, Academic Block A, RSET Campus",
        campus_zone="Academic Block A",
        latitude=9.9936,
        longitude=76.3583,
        distance_meters=90,
        description="High-speed multi-printer campus hub near the central courtyard. Supports spiral binding and lamination.",
        owner_id=shop_owner.id,
        is_approved=True,
        is_active=True,
        is_demo=True,
        operating_hours_json='{"open":"08:00","close":"19:30"}',
        supported_services_json='["bw","color","duplex","stapling","binding","lamination","a3"]',
    )
    shop2 = Shop(
        name="Rajagiri Gate Express Print (Demo)",
        slug="rajagiri-gate-express",
        location="Opposite Main Gate, Rajagiri Valley Road",
        campus_zone="Main Gate",
        latitude=9.9949,
        longitude=76.3571,
        distance_meters=260,
        description="Budget-friendly student print centre right outside the main gate with bulk batch discounts.",
        owner_id=shop_owner.id,
        is_approved=True,
        is_active=True,
        is_demo=True,
        operating_hours_json='{"open":"07:30","close":"20:30"}',
        supported_services_json='["bw","color","duplex","stapling","binding"]',
    )
    shop3 = Shop(
        name="Library Annex QuickPrint (Demo)",
        slug="library-annex-quickprint",
        location="2nd Floor Corridor, Knowledge Centre",
        campus_zone="Library Block",
        latitude=9.9931,
        longitude=76.3592,
        distance_meters=140,
        description="Quiet academic printing point for quick lab records, assignments, and confidential certificates.",
        owner_id=shop_owner.id,
        is_approved=True,
        is_active=True,
        is_demo=True,
        operating_hours_json='{"open":"08:30","close":"18:00"}',
        supported_services_json='["bw","duplex","stapling"]',
    )
    db.add_all([shop1, shop2, shop3])
    db.flush()

    db.add_all(
        [
            ShopStaff(shop_id=shop1.id, user_id=shop_owner.id, staff_role="owner"),
            ShopStaff(shop_id=shop1.id, user_id=shop_staff.id, staff_role="staff"),
            ShopStaff(shop_id=shop2.id, user_id=shop_owner.id, staff_role="owner"),
            ShopStaff(shop_id=shop3.id, user_id=shop_owner.id, staff_role="owner"),
        ]
    )

    # 3. Pricing Rules
    pr1 = PricingRule(
        shop_id=shop1.id,
        bw_single_a4=1.50,
        bw_duplex_a4=2.20,
        color_single_a4=6.00,
        color_duplex_a4=10.00,
        a3_multiplier=2.0,
        stapling_price=5.0,
        binding_price=25.0,
        lamination_price=20.0,
        bulk_discount_pct=15.0,
        bulk_min_pages=100,
    )
    pr2 = PricingRule(
        shop_id=shop2.id,
        bw_single_a4=1.00,
        bw_duplex_a4=1.60,
        color_single_a4=5.00,
        color_duplex_a4=8.50,
        a3_multiplier=2.0,
        stapling_price=3.0,
        binding_price=20.0,
        lamination_price=18.0,
        bulk_discount_pct=20.0,
        bulk_min_pages=80,
    )
    pr3 = PricingRule(
        shop_id=shop3.id,
        bw_single_a4=1.80,
        bw_duplex_a4=2.50,
        color_single_a4=7.00,
        color_duplex_a4=12.00,
        a3_multiplier=2.0,
        stapling_price=4.0,
        binding_price=30.0,
        lamination_price=25.0,
        bulk_discount_pct=10.0,
        bulk_min_pages=150,
    )
    db.add_all([pr1, pr2, pr3])

    # 4. Simulated Printers
    p1 = Printer(
        shop_id=shop1.id,
        name="Canon iR-ADV Mono #1 (Sim)",
        model="Canon imageRUNNER 4535i",
        printer_type="laser",
        ppm_bw=40.0,
        ppm_color=0.0,
        duplex_factor=0.78,
        supports_color=False,
        supports_duplex=True,
        supported_paper_sizes_json='["A4","A3","Letter"]',
        status="available",
        is_simulated=True,
    )
    p2 = Printer(
        shop_id=shop1.id,
        name="Xerox AltaLink Color #2 (Sim)",
        model="Xerox AltaLink C8135",
        printer_type="color_laser",
        ppm_bw=35.0,
        ppm_color=24.0,
        duplex_factor=0.75,
        supports_color=True,
        supports_duplex=True,
        supported_paper_sizes_json='["A4","A3","Letter"]',
        status="available",
        is_simulated=True,
    )
    p3 = Printer(
        shop_id=shop2.id,
        name="HP LaserJet Pro #1 (Sim)",
        model="HP LaserJet Enterprise M607",
        printer_type="laser",
        ppm_bw=45.0,
        ppm_color=0.0,
        duplex_factor=0.80,
        supports_color=False,
        supports_duplex=True,
        supported_paper_sizes_json='["A4","Letter"]',
        status="available",
        is_simulated=True,
    )
    p4 = Printer(
        shop_id=shop2.id,
        name="Epson EcoTank Color #2 (Sim)",
        model="Epson EcoTank L6490",
        printer_type="inkjet",
        ppm_bw=17.0,
        ppm_color=9.5,
        duplex_factor=0.68,
        supports_color=True,
        supports_duplex=True,
        supported_paper_sizes_json='["A4","Letter"]',
        status="available",
        is_simulated=True,
    )
    p5 = Printer(
        shop_id=shop3.id,
        name="Brother HL-L6400DW (Sim)",
        model="Brother HL-L6400DW",
        printer_type="laser",
        ppm_bw=36.0,
        ppm_color=0.0,
        duplex_factor=0.76,
        supports_color=False,
        supports_duplex=True,
        supported_paper_sizes_json='["A4","Letter"]',
        status="available",
        is_simulated=True,
    )
    db.add_all([p1, p2, p3, p4, p5])
    db.flush()

    # 5. Encrypted Sample PDFs & Seeded Orders
    def _make_doc(owner_id: str, name: str, pages: int) -> Document:
        raw = _create_sample_pdf_bytes(name, pages)
        key, nonce, sha = storage_service.store_encrypted(raw)
        d = Document(
            owner_id=owner_id,
            storage_key=key,
            original_filename=name,
            sha256_hash=sha,
            file_size_bytes=len(raw),
            page_count=pages,
            is_encrypted=True,
            encryption_nonce_b64=nonce,
            expires_at=now + timedelta(hours=72),
        )
        db.add(d)
        db.flush()
        return d

    doc_small = _make_doc(student.id, "OS_Lab_Experiment_04.pdf", 4)
    doc_large = _make_doc(student_two.id, "Mini_Project_Report_Draft.pdf", 48)
    doc_ready = _make_doc(student.id, "DAA_Assignment_2.pdf", 6)
    doc_batch = _make_doc(faculty.id, "CS304_Compiler_Design_Notes_Unit3.pdf", 12)

    cfg_bw_single = {
        "color_mode": "bw",
        "copies": 1,
        "sides": "single",
        "paper_size": "A4",
        "orientation": "portrait",
        "page_range": "all",
        "pages_per_sheet": 1,
        "stapling": True,
        "binding": False,
        "lamination": False,
        "notes": "",
    }
    cfg_duplex_bind = {
        "color_mode": "bw",
        "copies": 1,
        "sides": "double",
        "paper_size": "A4",
        "orientation": "portrait",
        "page_range": "all",
        "pages_per_sheet": 1,
        "stapling": False,
        "binding": True,
        "lamination": False,
        "notes": "Spiral bind neatly",
    }

    # Queued small online order
    c1 = calculate_print_cost(pr1, 4, cfg_bw_single)
    o1 = Order(
        order_code="RQ-1001",
        shop_id=shop1.id,
        user_id=student.id,
        source="online",
        document_id=doc_small.id,
        document_sha256=doc_small.sha256_hash,
        status="accepted",
        print_config_json=json.dumps(cfg_bw_single),
        doc_pages=4,
        printed_sides=c1.printed_sides,
        physical_sheets=c1.physical_sheets,
        confirmed_price=c1.final_amount,
        discount_amount=c1.bulk_discount,
        pricing_breakdown_json=json.dumps(c1.breakdown),
        payment_status="unpaid",
        expires_at=now + timedelta(hours=48),
    )
    db.add(o1)
    db.flush()
    enqueue_order(db, o1)

    # Queued large online order (demonstrates Aging-SJF fairness)
    c2 = calculate_print_cost(pr1, 48, cfg_duplex_bind)
    o2 = Order(
        order_code="RQ-1002",
        shop_id=shop1.id,
        user_id=student_two.id,
        source="online",
        document_id=doc_large.id,
        document_sha256=doc_large.sha256_hash,
        status="accepted",
        print_config_json=json.dumps(cfg_duplex_bind),
        doc_pages=48,
        printed_sides=c2.printed_sides,
        physical_sheets=c2.physical_sheets,
        confirmed_price=c2.final_amount,
        discount_amount=c2.bulk_discount,
        pricing_breakdown_json=json.dumps(c2.breakdown),
        payment_status="unpaid",
        expires_at=now + timedelta(hours=48),
    )
    db.add(o2)
    db.flush()
    enqueue_order(db, o2)

    # Walk-in order in unified queue
    c3 = calculate_print_cost(pr1, 6, cfg_bw_single)
    o3 = Order(
        order_code="RQ-1003",
        shop_id=shop1.id,
        guest_name="Walk-in Student #W104",
        walkin_token="WK-104",
        source="walkin_staff",
        status="accepted",
        print_config_json=json.dumps(cfg_bw_single),
        doc_pages=6,
        printed_sides=c3.printed_sides,
        physical_sheets=c3.physical_sheets,
        confirmed_price=c3.final_amount,
        discount_amount=c3.bulk_discount,
        pricing_breakdown_json=json.dumps(c3.breakdown),
        payment_status="paid",
        receipt_number="RCP-1003",
        expires_at=now + timedelta(hours=24),
    )
    db.add(o3)
    db.flush()
    enqueue_order(db, o3)

    # Ready-for-collection order with QR token
    c4 = calculate_print_cost(pr1, 6, cfg_bw_single)
    o4 = Order(
        order_code="RQ-1004",
        shop_id=shop1.id,
        user_id=student.id,
        source="online",
        document_id=doc_ready.id,
        document_sha256=doc_ready.sha256_hash,
        status="ready",
        print_config_json=json.dumps(cfg_bw_single),
        doc_pages=6,
        printed_sides=c4.printed_sides,
        physical_sheets=c4.physical_sheets,
        confirmed_price=c4.final_amount,
        discount_amount=c4.bulk_discount,
        pricing_breakdown_json=json.dumps(c4.breakdown),
        payment_status="unpaid",
        accepted_at=now - timedelta(minutes=18),
        started_at=now - timedelta(minutes=12),
        ready_at=now - timedelta(minutes=4),
        expires_at=now + timedelta(hours=48),
    )
    db.add(o4)
    db.flush()
    tok_rec, _ = issue_collection_token(db, o4.id, shop1.id, token_type="collection", expiry_hours=48)
    db.add(
        OrderStatusHistory(
            order_id=o4.id,
            from_status="printing",
            to_status="ready",
            note=f"Ready for collection (Code: {tok_rec.short_code})",
        )
    )

    # Pending incoming order awaiting shop acceptance
    o5 = Order(
        order_code="RQ-1005",
        shop_id=shop1.id,
        user_id=student.id,
        source="online",
        document_id=doc_small.id,
        document_sha256=doc_small.sha256_hash,
        status="submitted",
        print_config_json=json.dumps(cfg_bw_single),
        doc_pages=4,
        printed_sides=4,
        physical_sheets=4,
        confirmed_price=c1.final_amount,
        discount_amount=0.0,
        pricing_breakdown_json=json.dumps(c1.breakdown),
        payment_status="unpaid",
        expires_at=now + timedelta(hours=48),
    )
    db.add(o5)

    # Completed / collected historical order for analytics
    o6 = Order(
        order_code="RQ-1000",
        shop_id=shop1.id,
        user_id=student.id,
        source="online",
        status="collected",
        print_config_json=json.dumps(cfg_bw_single),
        doc_pages=10,
        printed_sides=10,
        physical_sheets=10,
        confirmed_price=20.0,
        discount_amount=0.0,
        pricing_breakdown_json=json.dumps({"printing_charge": 15.0, "finishing_charge": 5.0, "final_amount": 20.0}),
        payment_status="paid",
        receipt_number="RCP-1000",
        accepted_at=now - timedelta(hours=3, minutes=20),
        started_at=now - timedelta(hours=3, minutes=12),
        ready_at=now - timedelta(hours=3, minutes=8),
        collected_at=now - timedelta(hours=2, minutes=50),
        created_at=now - timedelta(hours=3, minutes=25),
    )
    db.add(o6)

    # 6. Active Demo Class Batch
    batch_cfg = {
        "color_mode": "bw",
        "copies": 1,
        "sides": "double",
        "paper_size": "A4",
        "orientation": "portrait",
        "page_range": "all",
        "pages_per_sheet": 1,
        "stapling": True,
        "binding": False,
        "lamination": False,
        "notes": "S6 CSE Class Batch",
    }
    batch = Batch(
        batch_code="CSE-S6-CD",
        title="CS304 Compiler Design — Unit 3 Notes (S6 CSE)",
        description="Shared class printing batch created by Prof. Priya Nair. Join before lunch break to get shop-approved 15% bulk discount.",
        creator_id=faculty.id,
        shop_id=shop1.id,
        document_id=doc_batch.id,
        default_config_json=json.dumps(batch_cfg),
        status="open",
        join_deadline=now + timedelta(hours=6),
        max_participants=65,
        collection_window="1:15 PM Lunch Break — Counter 2",
        bulk_discount_approved=True,
        approved_discount_pct=15.0,
        total_participants=2,
        total_copies=2,
        total_pages=24,
    )
    db.add(batch)
    db.flush()

    normal_b = calculate_print_cost(pr1, 12, batch_cfg, approved_batch_discount_pct=0.0)
    disc_b = calculate_print_cost(pr1, 12, batch_cfg, approved_batch_discount_pct=15.0)
    db.add_all(
        [
            BatchParticipant(
                batch_id=batch.id,
                user_id=student.id,
                copies=1,
                normal_price=normal_b.final_amount,
                individual_price=disc_b.final_amount,
                savings_amount=round(normal_b.final_amount - disc_b.final_amount, 2),
                status="joined",
            ),
            BatchParticipant(
                batch_id=batch.id,
                user_id=student_two.id,
                copies=1,
                normal_price=normal_b.final_amount,
                individual_price=disc_b.final_amount,
                savings_amount=round(normal_b.final_amount - disc_b.final_amount, 2),
                status="joined",
            ),
        ]
    )

    # Sample Notification & Complaint
    db.add(
        Notification(
            user_id=student.id,
            title="Order ready for collection",
            message=f"Order RQ-1004 is ready at Campus Central Reprographics. Collection code: {tok_rec.short_code}.",
            category="ready",
            related_order_id=o4.id,
        )
    )
    db.add(
        Complaint(
            ticket_code="TKT-101",
            user_id=student.id,
            order_id=o6.id,
            shop_id=shop1.id,
            category="incorrect_pricing",
            description="Sample resolved ticket: verified duplex rounding on counter receipt.",
            status="resolved",
            resolution_note="Verified calculation breakdown with student; receipt matched backend formula.",
            resolved_by_id=shop_staff.id,
        )
    )

    reschedule_shop_queue(db, shop1.id, event_type="demo_seed")
    db.commit()
    return {"status": "seeded_successfully"}
