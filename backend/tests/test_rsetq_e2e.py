from __future__ import annotations

import os
import sys
from pathlib import Path

import fitz
import pytest
from fastapi.testclient import TestClient

# Ensure backend package is on sys.path and use isolated test DB & storage
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

os.environ["DATABASE_URL"] = "sqlite:///./rsetq_test.db"
os.environ["LOCAL_STORAGE_PATH"] = "./storage/test_encrypted_docs"
os.environ["APP_ENV"] = "development"

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.seed import seed_demo_data  # noqa: E402


def make_pdf(pages: int = 5, text: str = "RSETQ Test PDF") -> bytes:
    doc = fitz.open()
    for i in range(pages):
        p = doc.new_page()
        p.insert_text((50, 80), f"{text} - Page {i + 1}")
    raw = doc.tobytes()
    doc.close()
    return raw


@pytest.fixture(scope="module")
def client():
    test_db = Path("rsetq_test.db")
    if test_db.exists():
        test_db.unlink()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    seed_demo_data(db, force_reset=True)
    db.close()

    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str, password: str = "DemoPass@2026") -> dict:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_and_demo_accounts(client: TestClient):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    demos = client.get("/api/v1/auth/demo-accounts")
    assert demos.status_code == 200
    assert len(demos.json()["accounts"]) >= 4


def test_rbac_enforcement(client: TestClient):
    student_hdr = _login(client, "arjun.cs26@rset.ac.in")
    res = client.get("/api/v1/admin/overview", headers=student_hdr)
    assert res.status_code == 403

    shops = client.get("/api/v1/shops").json()["shops"]
    shop_id = shops[0]["id"]
    res2 = client.get(f"/api/v1/shops/{shop_id}/queue", headers=student_hdr)
    assert res2.status_code == 403


def test_smart_recommendations_and_cost_estimation(client: TestClient):
    rec = client.post(
        "/api/v1/shops/recommend",
        json={"mode": "balanced", "total_pages": 20, "config": {"color_mode": "bw", "copies": 2, "sides": "double"}},
    )
    assert rec.status_code == 200
    recs = rec.json()["recommendations"]
    assert len(recs) >= 2
    assert recs[0]["score"] >= recs[-1]["score"]

    shop_id = recs[0]["shop"]["id"]
    est = client.post(
        "/api/v1/orders/estimate-cost",
        json={
            "shop_id": shop_id,
            "manual_page_count": 10,
            "config": {"color_mode": "bw", "copies": 2, "sides": "double", "page_range": "1-6"},
        },
    )
    assert est.status_code == 200
    data = est.json()
    assert data["selected_pages"] == 6
    assert data["printed_sides"] == 12
    assert data["physical_sheets"] == 6


def test_pdf_security_and_invalid_upload_rejected(client: TestClient):
    student_hdr = _login(client, "arjun.cs26@rset.ac.in")
    bad = client.post(
        "/api/v1/documents/upload",
        headers=student_hdr,
        files={"file": ("evil.pdf", b"not-a-pdf-payload", "application/pdf")},
    )
    assert bad.status_code == 400

    good = client.post(
        "/api/v1/documents/upload",
        headers=student_hdr,
        files={"file": ("notes.pdf", make_pdf(7, "Unique Security Doc"), "application/pdf")},
    )
    assert good.status_code == 200
    doc_id = good.json()["document_id"]
    assert good.json()["page_count"] == 7
    assert good.json()["is_encrypted"] is True

    # Student 2 must not access Student 1's encrypted PDF
    student2_hdr = _login(client, "meera.ec26@rset.ac.in")
    forbidden = client.get(f"/api/v1/documents/{doc_id}/content", headers=student2_hdr)
    assert forbidden.status_code == 403


def test_end_to_end_order_qr_replay_and_auto_delete(client: TestClient):
    student_hdr = _login(client, "arjun.cs26@rset.ac.in")
    staff_hdr = _login(client, "staff@campusprint.demo")
    shops = client.get("/api/v1/shops").json()["shops"]
    shop_id = shops[0]["id"]

    up = client.post(
        "/api/v1/documents/upload",
        headers=student_hdr,
        files={"file": ("lab_record.pdf", make_pdf(4, "E2E Print Test"), "application/pdf")},
    )
    doc_id = up.json()["document_id"]

    order_req = {
        "shop_id": shop_id,
        "document_id": doc_id,
        "config": {"color_mode": "bw", "copies": 1, "sides": "single", "page_range": "all"},
    }
    o_res = client.post("/api/v1/orders", headers=student_hdr, json=order_req)
    assert o_res.status_code == 200
    order = o_res.json()["order"]
    order_id = order["id"]

    # Duplicate detection triggers 409 unless confirm_duplicate=True
    dup_res = client.post("/api/v1/orders", headers=student_hdr, json=order_req)
    assert dup_res.status_code == 409
    assert dup_res.json()["detail"]["duplicate_warning"] is True

    # Shop accepts -> starts print -> completes print
    acc = client.post(f"/api/v1/orders/{order_id}/accept", headers=staff_hdr)
    assert acc.status_code == 200
    assert acc.json()["order"]["status"] == "queued"

    printers = client.get(f"/api/v1/shops/{shop_id}/printers", headers=staff_hdr).json()["printers"]
    avail_printer = next(p for p in printers if p["status"] == "available")

    start = client.post(
        f"/api/v1/shops/{shop_id}/queue/{order_id}/start-print?printer_id={avail_printer['id']}",
        headers=staff_hdr,
    )
    assert start.status_code == 200
    assert start.json()["order"]["status"] == "printing"

    comp = client.post(f"/api/v1/shops/{shop_id}/queue/{order_id}/complete-print", headers=staff_hdr)
    assert comp.status_code == 200
    assert comp.json()["order"]["status"] == "ready"
    assert comp.json()["result"]["document_deleted"] is True

    # Student fetches QR code
    qr_res = client.get(f"/api/v1/orders/{order_id}/qr", headers=student_hdr)
    assert qr_res.status_code == 200
    qr_payload = qr_res.json()["qr_payload"]

    # Staff verifies QR -> Collected
    ver = client.post("/api/v1/orders/verify-qr", headers=staff_hdr, json={"qr_payload": qr_payload})
    assert ver.status_code == 200
    assert ver.json()["verified"] is True
    assert ver.json()["order"]["status"] == "collected"

    # Replay attempt must be blocked with 409
    replay = client.post("/api/v1/orders/verify-qr", headers=staff_hdr, json={"qr_payload": qr_payload})
    assert replay.status_code == 409

    # Document blob is deleted -> 410 Gone
    gone = client.get(f"/api/v1/documents/{doc_id}/content", headers=student_hdr)
    assert gone.status_code == 410


def test_walkin_guest_and_batch_and_printer_failure_and_sim(client: TestClient):
    staff_hdr = _login(client, "staff@campusprint.demo")
    faculty_hdr = _login(client, "priya.faculty@rset.ac.in")
    student_hdr = _login(client, "arjun.cs26@rset.ac.in")
    shops = client.get("/api/v1/shops").json()["shops"]
    shop_id = shops[0]["id"]

    # 1. Guest QR self-service upload + order + tracking
    g_up = client.post(
        "/api/v1/documents/upload",
        files={"file": ("guest_form.pdf", make_pdf(3, "Guest Walkin"), "application/pdf")},
    )
    assert g_up.status_code == 200
    g_doc_id = g_up.json()["document_id"]
    g_sess = g_up.json()["guest_session_token"]

    g_ord = client.post(
        "/api/v1/walkin/guest-order",
        json={
            "shop_id": shop_id,
            "document_id": g_doc_id,
            "guest_name": "Visitor Kiran",
            "guest_session_token": g_sess,
            "config": {"color_mode": "bw", "copies": 1, "sides": "single"},
        },
    )
    assert g_ord.status_code == 200
    g_code = g_ord.json()["order"]["order_code"]
    g_tok = g_ord.json()["guest_track_token"]

    trk = client.get(f"/api/v1/walkin/guest-track/{g_code}?token={g_tok}")
    assert trk.status_code == 200
    assert trk.json()["order"]["order_code"] == g_code

    # Wrong token blocked
    bad_trk = client.get(f"/api/v1/walkin/guest-track/{g_code}?token=wrongtoken")
    assert bad_trk.status_code == 403

    # 2. Batch creation -> join -> shop discount -> close
    b_up = client.post(
        "/api/v1/documents/upload",
        headers=faculty_hdr,
        files={"file": ("batch_notes.pdf", make_pdf(10, "Batch PDF"), "application/pdf")},
    )
    b_doc_id = b_up.json()["document_id"]

    b_create = client.post(
        "/api/v1/batches",
        headers=faculty_hdr,
        json={
            "title": "Test S6 Lab Manual",
            "shop_id": shop_id,
            "document_id": b_doc_id,
            "default_config": {"color_mode": "bw", "copies": 1, "sides": "double"},
            "join_deadline_minutes": 60,
        },
    )
    assert b_create.status_code == 200
    batch = b_create.json()["batch"]

    join = client.post(f"/api/v1/batches/{batch['batch_code']}/join", headers=student_hdr, json={"copies": 2})
    assert join.status_code == 200

    disc = client.post(
        f"/api/v1/batches/{batch['id']}/shop-approve",
        headers=staff_hdr,
        json={"approve": True, "discount_pct": 20.0},
    )
    assert disc.status_code == 200
    assert disc.json()["batch"]["approved_discount_pct"] == 20.0

    closed = client.post(f"/api/v1/batches/{batch['id']}/close", headers=faculty_hdr)
    assert closed.status_code == 200
    assert closed.json()["orders_created"] == 1

    # 3. Printer failure recovery
    printers = client.get(f"/api/v1/shops/{shop_id}/printers", headers=staff_hdr).json()["printers"]
    p0 = printers[0]
    fail = client.put(
        f"/api/v1/shops/{shop_id}/printers/{p0['id']}/status",
        headers=staff_hdr,
        json={"status": "paper_shortage", "reason": "Tray 2 empty"},
    )
    assert fail.status_code == 200
    assert fail.json()["recovery"]["new_status"] == "paper_shortage"

    # Restore printer
    restore = client.put(
        f"/api/v1/shops/{shop_id}/printers/{p0['id']}/status",
        headers=staff_hdr,
        json={"status": "available", "reason": "Refilled"},
    )
    assert restore.status_code == 200

    # 4. Scheduling algorithm comparison endpoint
    sim = client.post("/api/v1/simulation/compare", json={"preset": "starvation_test", "num_jobs": 14, "num_printers": 2})
    assert sim.status_code == 200
    res = sim.json()["results"]
    assert res["AGING_SJF"]["metrics"]["max_wait_sec"] <= res["SJF"]["metrics"]["max_wait_sec"]
    assert res["AGING_SJF"]["metrics"]["avg_wait_sec"] <= res["FCFS"]["metrics"]["avg_wait_sec"]
