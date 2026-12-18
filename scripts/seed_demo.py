"""Reproducible demonstration seed & reset utility for RSETQ."""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.services.seed import seed_demo_data  # noqa: E402


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        res = seed_demo_data(db, force_reset=True)
        print("RSETQ Demo Seed:", res)
    finally:
        db.close()


if __name__ == "__main__":
    main()
