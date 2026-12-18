from __future__ import annotations

import base64
import os
import secrets
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


def _ensure_dev_secret(name: str, length: int = 32, b64: bool = False) -> str:
    """Provide a stable local development secret without hardcoding production keys."""
    env_val = os.getenv(name)
    if env_val:
        return env_val
    key_dir = Path("./storage/.dev_keys")
    key_dir.mkdir(parents=True, exist_ok=True)
    key_file = key_dir / f"{name.lower()}.key"
    if key_file.exists():
        return key_file.read_text(encoding="utf-8").strip()
    raw = secrets.token_bytes(length)
    val = base64.b64encode(raw).decode("ascii") if b64 else secrets.token_urlsafe(length)
    key_file.write_text(val, encoding="utf-8")
    return val


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "RSETQ"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = ""
    DOCUMENT_ENCRYPTION_KEY_B64: str = ""
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12

    DATABASE_URL: str = "sqlite:///./rsetq_dev.db"

    STORAGE_BACKEND: str = "local"
    LOCAL_STORAGE_PATH: str = "./storage/encrypted_docs"
    MAX_UPLOAD_MB: int = 25
    MAX_PDF_PAGES: int = 500

    ALLOWED_COLLEGE_EMAIL_DOMAINS: str = "rajagiritech.edu.in,rset.ac.in,student.rset.ac.in"
    REQUIRE_COLLEGE_EMAIL_FOR_STUDENTS: bool = False
    GOOGLE_OAUTH_CLIENT_ID: str = ""
    GOOGLE_OAUTH_CLIENT_SECRET: str = ""

    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DEFAULT_AGING_FACTOR: float = 0.5
    MAX_WAIT_THRESHOLD_SECONDS: int = 900
    COLLECTION_TOKEN_EXPIRY_HOURS: int = 48
    CONFIDENTIAL_RELEASE_EXPIRY_HOURS: int = 24
    DEMO_ACCELERATION_FACTOR: int = 15

    def model_post_init(self, __context: object) -> None:
        if not self.SECRET_KEY or self.SECRET_KEY.startswith("replace-with"):
            if self.APP_ENV == "production":
                raise ValueError("SECRET_KEY must be set in production")
            self.SECRET_KEY = _ensure_dev_secret("RSETQ_DEV_JWT_SECRET", 32, b64=False)
        if not self.DOCUMENT_ENCRYPTION_KEY_B64 or self.DOCUMENT_ENCRYPTION_KEY_B64.startswith("replace-with"):
            if self.APP_ENV == "production":
                raise ValueError("DOCUMENT_ENCRYPTION_KEY_B64 must be set in production")
            self.DOCUMENT_ENCRYPTION_KEY_B64 = _ensure_dev_secret("RSETQ_DEV_DOC_AES_KEY", 32, b64=True)

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def allowed_domain_list(self) -> List[str]:
        return [d.strip().lower() for d in self.ALLOWED_COLLEGE_EMAIL_DOMAINS.split(",") if d.strip()]

    @property
    def aes_key_bytes(self) -> bytes:
        raw = base64.b64decode(self.DOCUMENT_ENCRYPTION_KEY_B64)
        if len(raw) != 32:
            raise ValueError("DOCUMENT_ENCRYPTION_KEY_B64 must decode to exactly 32 bytes for AES-256-GCM")
        return raw


@lru_cache
def get_settings() -> Settings:
    return Settings()
