from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    role: Literal["student", "faculty"] = "student"
    department: Optional[str] = Field(default=None, max_length=80)
    roll_number: Optional[str] = Field(default=None, max_length=40)
    phone: Optional[str] = Field(default=None, max_length=24)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class GoogleOAuthSimRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    department: Optional[str] = None
    roll_number: Optional[str] = None
    phone: Optional[str] = None
    is_verified: bool
    is_active: bool
    is_demo: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class PrintConfig(BaseModel):
    color_mode: Literal["bw", "color"] = "bw"
    copies: int = Field(default=1, ge=1, le=500)
    sides: Literal["single", "double"] = "single"
    paper_size: Literal["A4", "A3", "Letter"] = "A4"
    orientation: Literal["portrait", "landscape"] = "portrait"
    page_range: str = Field(default="all", max_length=120)
    pages_per_sheet: Literal[1, 2, 4] = 1
    stapling: bool = False
    binding: bool = False
    lamination: bool = False
    notes: str = Field(default="", max_length=400)


class CostEstimateRequest(BaseModel):
    shop_id: str
    document_id: Optional[str] = None
    manual_page_count: Optional[int] = Field(default=None, ge=1, le=500)
    config: PrintConfig
    approved_batch_discount_pct: float = 0.0


class RecommendationRequest(BaseModel):
    mode: Literal["fastest", "cheapest", "nearest", "balanced"] = "balanced"
    total_pages: int = Field(default=10, ge=1, le=500)
    config: PrintConfig = Field(default_factory=PrintConfig)
    weight_wait: float = Field(default=0.40, ge=0.0, le=1.0)
    weight_cost: float = Field(default=0.35, ge=0.0, le=1.0)
    weight_distance: float = Field(default=0.25, ge=0.0, le=1.0)
    user_lat: Optional[float] = None
    user_lng: Optional[float] = None


class CreateOrderRequest(BaseModel):
    shop_id: str
    document_id: str
    config: PrintConfig
    is_confidential: bool = False
    release_pin: Optional[str] = Field(default=None, min_length=4, max_length=8)
    confirm_duplicate: bool = False


class GuestOrderRequest(BaseModel):
    shop_id: str
    document_id: str
    guest_name: str = Field(min_length=2, max_length=120)
    guest_phone: Optional[str] = Field(default=None, max_length=24)
    guest_session_token: str
    config: PrintConfig


class StaffWalkInOrderRequest(BaseModel):
    shop_id: str
    customer_name: str = Field(default="Walk-in Customer", min_length=1, max_length=120)
    customer_phone: Optional[str] = Field(default=None, max_length=24)
    document_id: Optional[str] = None
    manual_page_count: int = Field(default=5, ge=1, le=500)
    config: PrintConfig
    mark_paid: bool = False


class RejectOrderRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=255)


class PriorityOverrideRequest(BaseModel):
    new_priority_score: float
    reason: str = Field(min_length=3, max_length=255)


class PrinterCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    model: str = Field(default="Simulated LaserJet Pro", max_length=100)
    printer_type: str = Field(default="laser", max_length=40)
    ppm_bw: float = Field(default=35.0, ge=5.0, le=120.0)
    ppm_color: float = Field(default=18.0, ge=3.0, le=90.0)
    duplex_factor: float = Field(default=0.72, ge=0.3, le=1.0)
    supports_color: bool = True
    supports_duplex: bool = True
    supported_paper_sizes: List[str] = Field(default_factory=lambda: ["A4", "A3"])


class PrinterStatusUpdateRequest(BaseModel):
    status: Literal["available", "printing", "offline", "maintenance", "paper_shortage", "error"]
    reason: str = Field(default="Updated by shop staff", max_length=255)


class PricingUpdateRequest(BaseModel):
    bw_single_a4: float = Field(gt=0, le=100)
    bw_duplex_a4: float = Field(gt=0, le=150)
    color_single_a4: float = Field(gt=0, le=200)
    color_duplex_a4: float = Field(gt=0, le=300)
    a3_multiplier: float = Field(ge=1.0, le=5.0)
    stapling_price: float = Field(ge=0, le=100)
    binding_price: float = Field(ge=0, le=500)
    lamination_price: float = Field(ge=0, le=500)
    bulk_discount_pct: float = Field(ge=0, le=60)
    bulk_min_pages: int = Field(ge=10, le=5000)


class ShopAvailabilityUpdateRequest(BaseModel):
    is_paused: bool
    pause_reason: Optional[str] = Field(default=None, max_length=255)
    expected_delay_minutes: int = Field(default=0, ge=0, le=180)
    max_queue_capacity: int = Field(default=100, ge=5, le=1000)
    operating_hours: Optional[Dict[str, str]] = None
    supported_services: Optional[List[str]] = None


class CreateBatchRequest(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=600)
    shop_id: str
    document_id: str
    default_config: PrintConfig
    join_deadline_minutes: int = Field(default=120, ge=5, le=10080)
    max_participants: Optional[int] = Field(default=None, ge=2, le=500)
    collection_window: str = Field(default="Next break after batch completion", max_length=120)


class JoinBatchRequest(BaseModel):
    copies: int = Field(default=1, ge=1, le=20)


class ApproveBatchDiscountRequest(BaseModel):
    approve: bool
    discount_pct: float = Field(default=15.0, ge=0, le=60)
    rejection_reason: Optional[str] = None


class VerifyQRRequest(BaseModel):
    qr_payload: Optional[str] = None
    short_code: Optional[str] = None
    shop_id: Optional[str] = None


class ReleaseConfidentialRequest(BaseModel):
    release_pin: Optional[str] = None
    qr_payload: Optional[str] = None


class PaymentUpdateRequest(BaseModel):
    payment_status: Literal["unpaid", "pending", "paid", "failed", "refunded", "partially_refunded"]
    payment_method: str = Field(default="pay_at_counter", max_length=32)


class CreateComplaintRequest(BaseModel):
    order_id: Optional[str] = None
    shop_id: Optional[str] = None
    category: Literal[
        "missing_pages",
        "incorrect_printing",
        "wrong_copies",
        "damaged_document",
        "incorrect_pricing",
        "excessive_delay",
        "other",
    ]
    description: str = Field(min_length=8, max_length=1000)


class ResolveComplaintRequest(BaseModel):
    status: Literal["open", "in_review", "resolved", "closed"]
    resolution_note: str = Field(min_length=3, max_length=500)


class CreateReviewRequest(BaseModel):
    order_id: str
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=500)


class SimulationJobInput(BaseModel):
    job_id: str
    label: str
    source: Literal["online", "walkin", "batch_segment"] = "online"
    arrival_sec: int = Field(ge=0, le=86400)
    pages: int = Field(ge=1, le=500)
    copies: int = Field(default=1, ge=1, le=100)
    is_color: bool = False
    is_duplex: bool = False


class SimulationCompareRequest(BaseModel):
    preset: Optional[Literal["lunch_rush", "starvation_test", "batch_vs_walkin", "custom"]] = "lunch_rush"
    num_jobs: int = Field(default=16, ge=4, le=50)
    seed: int = Field(default=42, ge=1, le=99999)
    num_printers: int = Field(default=2, ge=1, le=6)
    ppm_bw: float = Field(default=35.0, ge=10.0, le=100.0)
    ppm_color: float = Field(default=18.0, ge=5.0, le=60.0)
    aging_factor: float = Field(default=0.5, ge=0.05, le=5.0)
    max_wait_threshold_sec: int = Field(default=180, ge=30, le=3600)
    custom_jobs: Optional[List[SimulationJobInput]] = None


class PlatformSettingsUpdateRequest(BaseModel):
    allowed_email_domains: Optional[List[str]] = None
    require_college_email: Optional[bool] = None
    aging_factor: Optional[float] = Field(default=None, ge=0.05, le=5.0)
    max_wait_threshold_sec: Optional[int] = Field(default=None, ge=60, le=7200)
    collection_expiry_hours: Optional[int] = Field(default=None, ge=1, le=168)
    confidential_expiry_hours: Optional[int] = Field(default=None, ge=1, le=72)
    max_upload_mb: Optional[int] = Field(default=None, ge=1, le=100)
    max_pdf_pages: Optional[int] = Field(default=None, ge=10, le=2000)
    demo_acceleration_factor: Optional[int] = Field(default=None, ge=1, le=60)
