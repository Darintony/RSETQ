from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="student", index=True)
    department: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    roll_number: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    oauth_provider: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Shop(Base):
    __tablename__ = "shops"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    campus_zone: Mapped[str] = mapped_column(String(80), nullable=False, default="Main Campus")
    latitude: Mapped[float] = mapped_column(Float, nullable=False, default=9.9935)
    longitude: Mapped[float] = mapped_column(Float, nullable=False, default=76.3582)
    distance_meters: Mapped[int] = mapped_column(Integer, nullable=False, default=150)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    owner_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_paused: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    pause_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    max_queue_capacity: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    expected_delay_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    operating_hours_json: Mapped[str] = mapped_column(Text, default='{"open":"08:00","close":"19:00"}', nullable=False)
    holiday_dates_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    supported_services_json: Mapped[str] = mapped_column(
        Text, default='["bw","color","duplex","stapling","binding","lamination","a3"]', nullable=False
    )
    walkin_qr_secret: Mapped[str] = mapped_column(String(64), default=new_uuid, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    printers = relationship("Printer", back_populates="shop", cascade="all, delete-orphan")
    pricing_rule = relationship("PricingRule", back_populates="shop", uselist=False, cascade="all, delete-orphan")


class ShopStaff(Base):
    __tablename__ = "shop_staff"
    __table_args__ = (UniqueConstraint("shop_id", "user_id", name="uq_shop_staff_user"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    staff_role: Mapped[str] = mapped_column(String(32), default="staff", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Printer(Base):
    __tablename__ = "printers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False, default="Simulated LaserJet Pro")
    printer_type: Mapped[str] = mapped_column(String(40), nullable=False, default="laser")
    ppm_bw: Mapped[float] = mapped_column(Float, nullable=False, default=35.0)
    ppm_color: Mapped[float] = mapped_column(Float, nullable=False, default=18.0)
    duplex_factor: Mapped[float] = mapped_column(Float, nullable=False, default=0.72)
    supports_color: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    supports_duplex: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    supported_paper_sizes_json: Mapped[str] = mapped_column(Text, default='["A4","A3","Letter"]', nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="available", nullable=False, index=True)
    current_job_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    total_pages_printed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    shop = relationship("Shop", back_populates="printers")


class PricingRule(Base):
    __tablename__ = "pricing_rules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), unique=True, nullable=False)
    bw_single_a4: Mapped[float] = mapped_column(Float, default=1.5, nullable=False)
    bw_duplex_a4: Mapped[float] = mapped_column(Float, default=2.2, nullable=False)
    color_single_a4: Mapped[float] = mapped_column(Float, default=6.0, nullable=False)
    color_duplex_a4: Mapped[float] = mapped_column(Float, default=10.0, nullable=False)
    a3_multiplier: Mapped[float] = mapped_column(Float, default=2.0, nullable=False)
    stapling_price: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    binding_price: Mapped[float] = mapped_column(Float, default=25.0, nullable=False)
    lamination_price: Mapped[float] = mapped_column(Float, default=20.0, nullable=False)
    bulk_discount_pct: Mapped[float] = mapped_column(Float, default=15.0, nullable=False)
    bulk_min_pages: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    shop = relationship("Shop", back_populates="pricing_rule")


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    guest_session_token_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    storage_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), default="application/pdf", nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False)
    is_encrypted: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    encryption_nonce_b64: Mapped[str] = mapped_column(String(64), nullable=False)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delete_reason: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    retention_policy: Mapped[str] = mapped_column(String(40), default="delete_after_print", nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Batch(Base):
    __tablename__ = "batches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    batch_code: Mapped[str] = mapped_column(String(16), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    creator_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id"), nullable=False, index=True)
    document_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("documents.id"), nullable=True)
    default_config_json: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False, index=True)
    join_deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    max_participants: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    collection_window: Mapped[str] = mapped_column(String(120), default="Next break after completion", nullable=False)
    bulk_discount_approved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    approved_discount_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_participants: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_copies: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_pages: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rejection_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        Index("ix_orders_shop_status", "shop_id", "status"),
        Index("ix_orders_user_created", "user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id"), nullable=False, index=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    guest_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    guest_phone: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    guest_track_token_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    walkin_token: Mapped[Optional[str]] = mapped_column(String(20), nullable=True, index=True)
    source: Mapped[str] = mapped_column(String(24), default="online", nullable=False, index=True)
    batch_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("batches.id"), nullable=True, index=True)
    batch_segment_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    document_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("documents.id"), nullable=True)
    document_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    status: Mapped[str] = mapped_column(String(32), default="submitted", nullable=False, index=True)
    rejection_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_confidential: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    release_pin_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    confidential_released: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    needs_partial_check: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    print_config_json: Mapped[str] = mapped_column(Text, nullable=False)
    doc_pages: Mapped[int] = mapped_column(Integer, nullable=False)
    printed_sides: Mapped[int] = mapped_column(Integer, nullable=False)
    physical_sheets: Mapped[int] = mapped_column(Integer, nullable=False)

    confirmed_price: Mapped[float] = mapped_column(Float, nullable=False)
    discount_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    pricing_breakdown_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)

    payment_status: Mapped[str] = mapped_column(String(24), default="unpaid", nullable=False)
    payment_method: Mapped[str] = mapped_column(String(32), default="pay_at_counter", nullable=False)
    receipt_number: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)

    assigned_printer_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("printers.id"), nullable=True)
    estimated_duration_sec: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    estimated_completion_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    eta_range_min_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    eta_range_max_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ready_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    collected_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class BatchParticipant(Base):
    __tablename__ = "batch_participants"
    __table_args__ = (UniqueConstraint("batch_id", "user_id", name="uq_batch_participant"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    batch_id: Mapped[str] = mapped_column(String(36), ForeignKey("batches.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    copies: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    normal_price: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    individual_price: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    savings_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    order_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("orders.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="joined", nullable=False)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class QueueEntry(Base):
    __tablename__ = "queue_entries"
    __table_args__ = (Index("ix_queue_shop_status", "shop_id", "status"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), unique=True, nullable=False)
    printer_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("printers.id"), nullable=True)
    priority_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    manual_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    override_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    estimated_processing_seconds: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    queue_position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="waiting", nullable=False, index=True)
    enqueued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class CollectionToken(Base):
    __tablename__ = "collection_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    short_code: Mapped[str] = mapped_column(String(12), nullable=False, index=True)
    token_type: Mapped[str] = mapped_column(String(24), default="collection", nullable=False)
    is_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(40), default="order", nullable=False)
    related_order_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Complaint(Base):
    __tablename__ = "complaints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    ticket_code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    order_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("orders.id"), nullable=True)
    shop_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("shops.id"), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="open", nullable=False, index=True)
    resolution_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    resolved_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class Review(Base):
    __tablename__ = "reviews"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    order_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("orders.id"), nullable=True)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    actor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    actor_role: Mapped[str] = mapped_column(String(32), default="system", nullable=False)
    action: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(60), nullable=False)
    resource_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PrinterEvent(Base):
    __tablename__ = "printer_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    printer_id: Mapped[str] = mapped_column(String(36), ForeignKey("printers.id", ondelete="CASCADE"), nullable=False, index=True)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SchedulingEvent(Base):
    __tablename__ = "scheduling_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    shop_id: Mapped[str] = mapped_column(String(36), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    algorithm_used: Mapped[str] = mapped_column(String(40), default="AGING_SJF", nullable=False)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    from_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str] = mapped_column(String(32), nullable=False)
    changed_by_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PlatformSettings(Base):
    __tablename__ = "platform_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    allowed_email_domains_json: Mapped[str] = mapped_column(
        Text, default='["rajagiritech.edu.in","rset.ac.in","student.rset.ac.in"]', nullable=False
    )
    require_college_email: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    aging_factor: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    max_wait_threshold_sec: Mapped[int] = mapped_column(Integer, default=900, nullable=False)
    collection_expiry_hours: Mapped[int] = mapped_column(Integer, default=48, nullable=False)
    confidential_expiry_hours: Mapped[int] = mapped_column(Integer, default=24, nullable=False)
    max_upload_mb: Mapped[int] = mapped_column(Integer, default=25, nullable=False)
    max_pdf_pages: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    demo_acceleration_factor: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
