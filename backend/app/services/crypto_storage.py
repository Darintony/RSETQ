from __future__ import annotations

import base64
import hashlib
import os
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Tuple

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import Document

settings = get_settings()


class EncryptedDocumentStorage:
    """Private AES-256-GCM encrypted storage for student & batch PDFs.

    Files are encrypted at rest with random 96-bit nonces and stored under
    opaque UUID keys outside any public web root.
    """

    def __init__(self) -> None:
        self.base_dir = Path(settings.LOCAL_STORAGE_PATH)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._aes = AESGCM(settings.aes_key_bytes)

    def _safe_path(self, storage_key: str) -> Path:
        # Strict path-traversal guard: allow only hexadecimal/dash/dot filenames inside base_dir
        clean = os.path.basename(storage_key)
        if clean != storage_key or ".." in storage_key or "/" in storage_key or "\\" in storage_key:
            raise ValueError("Invalid storage key")
        target = (self.base_dir / f"{clean}.enc").resolve()
        if target.parent != self.base_dir.resolve():
            raise ValueError("Path traversal blocked")
        return target

    def store_encrypted(self, plaintext: bytes) -> Tuple[str, str, str]:
        """Encrypt bytes with AES-256-GCM and persist to private storage.

        Returns (storage_key, nonce_b64, sha256_hex).
        """
        sha256_hex = hashlib.sha256(plaintext).hexdigest()
        storage_key = secrets.token_hex(24)
        nonce = os.urandom(12)
        ciphertext = self._aes.encrypt(nonce, plaintext, storage_key.encode("ascii"))
        target = self._safe_path(storage_key)
        target.write_bytes(ciphertext)
        nonce_b64 = base64.b64encode(nonce).decode("ascii")
        return storage_key, nonce_b64, sha256_hex

    def read_decrypted(self, storage_key: str, nonce_b64: str) -> bytes:
        target = self._safe_path(storage_key)
        if not target.exists():
            raise FileNotFoundError("Encrypted document is no longer stored.")
        nonce = base64.b64decode(nonce_b64)
        ciphertext = target.read_bytes()
        return self._aes.decrypt(nonce, ciphertext, storage_key.encode("ascii"))

    def secure_delete(self, storage_key: str) -> bool:
        target = self._safe_path(storage_key)
        if not target.exists():
            return False
        try:
            size = target.stat().st_size
            if size > 0:
                # Overwrite before unlink to reduce residual disk data
                with open(target, "r+b") as f:
                    f.write(b"\x00" * min(size, 65536))
            target.unlink(missing_ok=True)
            return True
        except Exception:
            target.unlink(missing_ok=True)
            return True


storage_service = EncryptedDocumentStorage()


def delete_document_blob(db: Session, document: Document, reason: str) -> bool:
    """Safely delete a document blob if no active non-terminal orders still reference it."""
    from app.models.entities import Batch, Order

    if document.is_deleted:
        return False

    active_orders = (
        db.query(Order)
        .filter(
            Order.document_id == document.id,
            Order.status.in_(["submitted", "accepted", "queued", "printing", "failed"]),
        )
        .count()
    )
    active_batches = (
        db.query(Batch)
        .filter(
            Batch.document_id == document.id,
            Batch.status.in_(["open", "closed", "queued", "printing"]),
        )
        .count()
    )
    if active_orders > 0 or active_batches > 0:
        return False

    storage_service.secure_delete(document.storage_key)
    document.is_deleted = True
    document.deleted_at = datetime.now(timezone.utc)
    document.delete_reason = reason
    return True
