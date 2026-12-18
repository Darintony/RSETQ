from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List, Set

import fitz  # PyMuPDF
from fastapi import HTTPException, status

from app.core.config import get_settings

settings = get_settings()


@dataclass
class PdfInspectionResult:
    page_count: int
    file_size_bytes: int
    is_password_protected: bool


def validate_and_inspect_pdf(data: bytes, filename: str, max_mb: int | None = None, max_pages: int | None = None) -> PdfInspectionResult:
    """Validate PDF signature, size, structure, and extract accurate page count via PyMuPDF."""
    max_bytes = (max_mb or settings.MAX_UPLOAD_MB) * 1024 * 1024
    page_limit = max_pages or settings.MAX_PDF_PAGES

    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_mb or settings.MAX_UPLOAD_MB} MB.",
        )

    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PDF files (.pdf) are supported.")

    # Verify PDF magic header within first 1024 bytes (standard PDF spec allows leading whitespace/BOM)
    if b"%PDF-" not in data[:1024]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF signature. Please upload a valid PDF document.",
        )

    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Corrupted or unreadable PDF file.",
        ) from exc

    try:
        if doc.needs_pass:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password-protected PDFs cannot be processed automatically. Please remove the PDF password before uploading.",
            )
        page_count = doc.page_count
        if page_count <= 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="PDF contains zero pages.")
        if page_count > page_limit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"PDF has {page_count} pages, exceeding the limit of {page_limit} pages.",
            )
        return PdfInspectionResult(
            page_count=page_count,
            file_size_bytes=len(data),
            is_password_protected=False,
        )
    finally:
        doc.close()


def parse_page_range(page_range: str | None, total_pages: int) -> List[int]:
    """Parse expressions like 'all', '1-5,8,10-12' into sorted unique 1-based page numbers."""
    if not page_range or page_range.strip().lower() in ("", "all", "*"):
        return list(range(1, total_pages + 1))

    expr = page_range.replace(" ", "")
    if not re.fullmatch(r"[0-9,\-]+", expr):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid page range format. Use formats like '1-5' or '1-3,7,10-12'.",
        )

    selected: Set[int] = set()
    for part in expr.split(","):
        if not part:
            continue
        if "-" in part:
            bounds = part.split("-")
            if len(bounds) != 2 or not bounds[0] or not bounds[1]:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid range segment: '{part}'.")
            start, end = int(bounds[0]), int(bounds[1])
            if start < 1 or end > total_pages or start > end:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Page range '{part}' is out of bounds (document has {total_pages} pages).",
                )
            selected.update(range(start, end + 1))
        else:
            p = int(part)
            if p < 1 or p > total_pages:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Page {p} is out of bounds (document has {total_pages} pages).",
                )
            selected.add(p)

    if not selected:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one page must be selected.")
    return sorted(selected)
