from __future__ import annotations

import json
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    auth_rate_limiter,
    create_access_token,
    get_current_user,
    hash_password,
    rate_limit,
    verify_password,
)
from app.models.entities import PlatformSettings, User
from app.schemas.schemas import GoogleOAuthSimRequest, LoginRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


def _check_email_domain(db: Session, email: str, role: str) -> None:
    if role not in ("student", "faculty"):
        return
    ps = db.query(PlatformSettings).filter(PlatformSettings.id == 1).first()
    require_domain = ps.require_college_email if ps else settings.REQUIRE_COLLEGE_EMAIL_FOR_STUDENTS
    if not require_domain:
        return
    try:
        domains = json.loads(ps.allowed_email_domains_json) if ps else settings.allowed_domain_list
    except Exception:
        domains = settings.allowed_domain_list
    domain = email.split("@")[-1].lower()
    if domains and domain not in [d.lower() for d in domains]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Please use a valid institutional email domain ({', '.join(domains)}).",
        )


@router.post("/register", response_model=Dict[str, Any], dependencies=[Depends(rate_limit(auth_rate_limiter, "register"))])
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    _check_email_domain(db, email, payload.role)

    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        department=payload.department,
        roll_number=payload.roll_number,
        phone=payload.phone,
        is_verified=True,
        is_demo=False,
    )
    db.add(user)
    db.flush()
    log_audit(db, "user_registered", "user", user.id, actor_id=user.id, actor_role=user.role, request=request)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    return {"access_token": token, "token_type": "bearer", "user": UserOut.model_validate(user)}


@router.post("/login", response_model=Dict[str, Any], dependencies=[Depends(rate_limit(auth_rate_limiter, "login"))])
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash or ""):
        log_audit(
            db,
            "login_failed",
            "user",
            email,
            actor_role="anonymous",
            details={"reason": "invalid_credentials"},
            request=request,
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated.")

    token = create_access_token(user.id, user.email, user.role)
    log_audit(db, "user_login", "user", user.id, actor_id=user.id, actor_role=user.role, request=request)
    db.commit()
    return {"access_token": token, "token_type": "bearer", "user": UserOut.model_validate(user)}


@router.post("/google-demo", response_model=Dict[str, Any], dependencies=[Depends(rate_limit(auth_rate_limiter, "oauth"))])
def google_oauth_dev_adapter(payload: GoogleOAuthSimRequest, request: Request, db: Session = Depends(get_db)):
    """Development Google OAuth adapter when external Google OAuth credentials are not configured."""
    if settings.APP_ENV == "production" and not settings.GOOGLE_OAUTH_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google OAuth is not configured on this server.",
        )
    email = payload.email.lower().strip()
    _check_email_domain(db, email, "student")
    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            email=email,
            full_name=payload.full_name.strip(),
            role="student",
            oauth_provider="google_dev_adapter",
            is_verified=True,
            is_demo=True,
        )
        db.add(user)
        db.flush()
    token = create_access_token(user.id, user.email, user.role)
    log_audit(db, "google_oauth_login", "user", user.id, actor_id=user.id, actor_role=user.role, request=request)
    db.commit()
    return {"access_token": token, "token_type": "bearer", "user": UserOut.model_validate(user)}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.post("/logout")
def logout(request: Request, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    log_audit(db, "user_logout", "user", current_user.id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"message": "Logged out successfully."}


@router.get("/demo-accounts")
def list_demo_accounts(db: Session = Depends(get_db)):
    """Return clearly labeled non-sensitive demonstration accounts for evaluation."""
    demos = (
        db.query(User)
        .filter(User.is_demo == True, User.is_active == True)  # noqa: E712
        .order_by(User.role.asc())
        .all()
    )
    return {
        "note": "Fictional demonstration accounts for RSETQ evaluation. Demo password: DemoPass@2026",
        "accounts": [
            {
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "department": u.department,
            }
            for u in demos
        ],
    }
