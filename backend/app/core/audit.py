from __future__ import annotations

import json
from typing import Any, Dict, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.entities import AuditLog


def log_audit(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    actor_id: Optional[str] = None,
    actor_role: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> AuditLog:
    """Record a security/operational audit log without storing document contents or secrets."""
    ip_address = None
    if request and request.client:
        ip_address = request.client.host

    entry = AuditLog(
        actor_id=actor_id,
        actor_role=actor_role or "system",
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details_json=json.dumps(details or {}),
        ip_address=ip_address,
    )
    db.add(entry)
    return entry
