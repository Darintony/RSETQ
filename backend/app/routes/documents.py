from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.database import get_db
from app.core.security import (
    generate_opaque_token,
    get_current_user,
    get_optional_user,
    hash_token,
    rate_limit,
    upload_rate_limiter,
    verify_token_hash,
)
from app.models.entities import Batch, BatchParticipant, Document, Order, PlatformSettings, ShopStaff, User
from app.services.crypto_storage import storage_service
from app.services.pdf_service import validate_and_inspect_pdf

router = APIRouter(prefix="/documents", tags=["Documents & Privacy"])


@router.post("/upload", dependencies=[Depends(rate_limit(upload_rate_limiter, "doc_upload"))])
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    guest_session_token: Optional[str] = Form(default=None),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Validate, inspect page count via PyMuPDF, and encrypt PDF using AES-256-GCM."""
    if not current_user and not guest_session_token:
        guest_session_token = generate_opaque_token(18)

    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    max_mb = ps.max_upload_mb if ps else 25
    max_pages = ps.max_pdf_pages if ps else 500

    raw_bytes = await file.read()
    filename = (file.filename or "document.pdf").strip()
    inspection = validate_and_inspect_pdf(raw_bytes, filename, max_mb=max_mb, max_pages=max_pages)

    storage_key, nonce_b64, sha256_hex = storage_service.store_encrypted(raw_bytes)
    doc = Document(
        owner_id=current_user.id if current_user else None,
        guest_session_token_hash=hash_token(guest_session_token) if not current_user and guest_session_token else None,
        storage_key=storage_key,
        original_filename=filename[:250],
        mime_type="application/pdf",
        sha256_hash=sha256_hex,
        file_size_bytes=inspection.file_size_bytes,
        page_count=inspection.page_count,
        is_encrypted=True,
        encryption_nonce_b64=nonce_b64,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=48),
    )
    db.add(doc)
    db.flush()

    log_audit(
        db,
        "document_uploaded_encrypted",
        "document",
        doc.id,
        actor_id=current_user.id if current_user else None,
        actor_role=current_user.role if current_user else "guest",
        details={"pages": doc.page_count, "bytes": doc.file_size_bytes, "aes_gcm": True},
        request=request,
    )
    db.commit()
    db.refresh(doc)

    return {
        "document_id": doc.id,
        "filename": doc.original_filename,
        "page_count": doc.page_count,
        "file_size_bytes": doc.file_size_bytes,
        "sha256_hash": doc.sha256_hash,
        "is_encrypted": doc.is_encrypted,
        "guest_session_token": guest_session_token if not current_user else None,
    }


def _authorize_document_access(
    db: Session,
    doc: Document,
    current_user: Optional[User],
    guest_session_token: Optional[str],
) -> str:
    """Strict backend RBAC for document decryption.

    - Document owner can view.
    - Batch participants can view authorized shared batch PDFs.
    - Shop staff/owner of a shop with an active non-confidential (or PIN-released) order for this doc can access for printing.
    - Platform admins do NOT have unrestricted preview access.
    """
    if doc.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail=f"Document has been automatically deleted ({doc.delete_reason or 'retention policy'}).",
        )

    if guest_session_token and doc.guest_session_token_hash:
        if verify_token_hash(guest_session_token, doc.guest_session_token_hash):
            return "guest_owner"

    if not current_user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required to access document.")

    if doc.owner_id == current_user.id:
        return "owner"

    # Authorized batch participant
    batch = db.query(Batch).filter(Batch.document_id == doc.id).first()
    if batch:
        if batch.creator_id == current_user.id:
            return "batch_creator"
        part = (
            db.query(BatchParticipant)
            .filter(
                BatchParticipant.batch_id == batch.id,
                BatchParticipant.user_id == current_user.id,
                BatchParticipant.status != "cancelled",
            )
            .first()
        )
        if part:
            return "batch_participant"

    # Shop staff/owner assigned to an active order using this document
    if current_user.role in ("shop_owner", "shop_staff"):
        staff_shop_ids = {r.shop_id for r in db.query(ShopStaff).filter(ShopStaff.user_id == current_user.id).all()}
        orders = db.query(Order).filter(Order.document_id == doc.id, Order.shop_id.in_(staff_shop_ids)).all()
        for o in orders:
            if o.status in ("submitted", "accepted", "queued", "printing", "ready", "failed"):
                if o.is_confidential and not o.confidential_released:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Confidential document remains encrypted until student verifies release PIN/QR at counter.",
                    )
                return "authorized_shop_staff"

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not authorized to access this document.")


@router.get("/{document_id}/content")
def stream_decrypted_document(
    document_id: str,
    request: Request,
    guest_session_token: Optional[str] = None,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    access_reason = _authorize_document_access(db, doc, current_user, guest_session_token)
    try:
        plaintext = storage_service.read_decrypted(doc.storage_key, doc.encryption_nonce_b64)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Encrypted document blob no longer exists.") from exc

    log_audit(
        db,
        "document_decrypted_view",
        "document",
        doc.id,
        actor_id=current_user.id if current_user else None,
        actor_role=current_user.role if current_user else "guest",
        details={"access_reason": access_reason},
        request=request,
    )
    db.commit()

    return Response(
        content=plaintext,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{doc.original_filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{document_id}/metadata")
def get_document_metadata(
    document_id: str,
    guest_session_token: Optional[str] = None,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    _authorize_document_access(db, doc, current_user, guest_session_token)
    return {
        "document_id": doc.id,
        "filename": doc.original_filename,
        "page_count": doc.page_count,
        "file_size_bytes": doc.file_size_bytes,
        "sha256_hash": doc.sha256_hash,
        "is_encrypted": doc.is_encrypted,
        "is_deleted": doc.is_deleted,
        "delete_reason": doc.delete_reason,
        "created_at": doc.created_at,
    }
