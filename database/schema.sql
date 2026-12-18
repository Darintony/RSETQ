-- RSETQ PostgreSQL Reference Schema
-- Matches SQLAlchemy ORM definitions in backend/app/models/entities.py

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255),
    role VARCHAR(32) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'faculty', 'shop_owner', 'shop_staff', 'admin')),
    department VARCHAR(80),
    roll_number VARCHAR(40),
    phone VARCHAR(24),
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    oauth_provider VARCHAR(32),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shops (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    location VARCHAR(255) NOT NULL,
    campus_zone VARCHAR(80) NOT NULL DEFAULT 'Main Campus',
    latitude DOUBLE PRECISION NOT NULL DEFAULT 9.9935,
    longitude DOUBLE PRECISION NOT NULL DEFAULT 76.3582,
    distance_meters INTEGER NOT NULL DEFAULT 150,
    description TEXT NOT NULL DEFAULT '',
    owner_id VARCHAR(36) REFERENCES users(id),
    is_approved BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_paused BOOLEAN NOT NULL DEFAULT FALSE,
    pause_reason VARCHAR(255),
    max_queue_capacity INTEGER NOT NULL DEFAULT 100,
    expected_delay_minutes INTEGER NOT NULL DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT TRUE,
    operating_hours_json TEXT NOT NULL DEFAULT '{"open":"08:00","close":"19:00"}',
    holiday_dates_json TEXT NOT NULL DEFAULT '[]',
    supported_services_json TEXT NOT NULL DEFAULT '["bw","color","duplex","stapling","binding","lamination","a3"]',
    walkin_qr_secret VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shop_staff (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    staff_role VARCHAR(32) NOT NULL DEFAULT 'staff',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (shop_id, user_id)
);

CREATE TABLE IF NOT EXISTS printers (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    model VARCHAR(100) NOT NULL DEFAULT 'Simulated LaserJet Pro',
    printer_type VARCHAR(40) NOT NULL DEFAULT 'laser',
    ppm_bw DOUBLE PRECISION NOT NULL DEFAULT 35.0,
    ppm_color DOUBLE PRECISION NOT NULL DEFAULT 18.0,
    duplex_factor DOUBLE PRECISION NOT NULL DEFAULT 0.72,
    supports_color BOOLEAN NOT NULL DEFAULT TRUE,
    supports_duplex BOOLEAN NOT NULL DEFAULT TRUE,
    supported_paper_sizes_json TEXT NOT NULL DEFAULT '["A4","A3","Letter"]',
    status VARCHAR(32) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'printing', 'offline', 'maintenance', 'paper_shortage', 'error')),
    current_job_id VARCHAR(36),
    total_pages_printed INTEGER NOT NULL DEFAULT 0,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pricing_rules (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) UNIQUE NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    bw_single_a4 DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    bw_duplex_a4 DOUBLE PRECISION NOT NULL DEFAULT 2.2,
    color_single_a4 DOUBLE PRECISION NOT NULL DEFAULT 6.0,
    color_duplex_a4 DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    a3_multiplier DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    stapling_price DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    binding_price DOUBLE PRECISION NOT NULL DEFAULT 25.0,
    lamination_price DOUBLE PRECISION NOT NULL DEFAULT 20.0,
    bulk_discount_pct DOUBLE PRECISION NOT NULL DEFAULT 15.0,
    bulk_min_pages INTEGER NOT NULL DEFAULT 100,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS documents (
    id VARCHAR(36) PRIMARY KEY,
    owner_id VARCHAR(36) REFERENCES users(id),
    guest_session_token_hash VARCHAR(64),
    storage_key VARCHAR(128) UNIQUE NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    mime_type VARCHAR(80) NOT NULL DEFAULT 'application/pdf',
    sha256_hash VARCHAR(64) NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    page_count INTEGER NOT NULL,
    is_encrypted BOOLEAN NOT NULL DEFAULT TRUE,
    encryption_nonce_b64 VARCHAR(64) NOT NULL,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    delete_reason VARCHAR(120),
    retention_policy VARCHAR(40) NOT NULL DEFAULT 'delete_after_print',
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batches (
    id VARCHAR(36) PRIMARY KEY,
    batch_code VARCHAR(16) UNIQUE NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    creator_id VARCHAR(36) NOT NULL REFERENCES users(id),
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id),
    document_id VARCHAR(36) REFERENCES documents(id),
    default_config_json TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    join_deadline TIMESTAMPTZ NOT NULL,
    max_participants INTEGER,
    collection_window VARCHAR(120) NOT NULL,
    bulk_discount_approved BOOLEAN NOT NULL DEFAULT FALSE,
    approved_discount_pct DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    total_participants INTEGER NOT NULL DEFAULT 0,
    total_copies INTEGER NOT NULL DEFAULT 0,
    total_pages INTEGER NOT NULL DEFAULT 0,
    rejection_reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS orders (
    id VARCHAR(36) PRIMARY KEY,
    order_code VARCHAR(24) UNIQUE NOT NULL,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id),
    user_id VARCHAR(36) REFERENCES users(id),
    guest_name VARCHAR(120),
    guest_phone VARCHAR(24),
    guest_track_token_hash VARCHAR(64),
    walkin_token VARCHAR(20),
    source VARCHAR(24) NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'walkin_staff', 'walkin_qr', 'batch')),
    batch_id VARCHAR(36) REFERENCES batches(id),
    batch_segment_index INTEGER,
    document_id VARCHAR(36) REFERENCES documents(id),
    document_sha256 VARCHAR(64),
    status VARCHAR(32) NOT NULL DEFAULT 'submitted',
    rejection_reason VARCHAR(255),
    is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
    release_pin_hash VARCHAR(64),
    confidential_released BOOLEAN NOT NULL DEFAULT FALSE,
    needs_partial_check BOOLEAN NOT NULL DEFAULT FALSE,
    print_config_json TEXT NOT NULL,
    doc_pages INTEGER NOT NULL,
    printed_sides INTEGER NOT NULL,
    physical_sheets INTEGER NOT NULL,
    confirmed_price DOUBLE PRECISION NOT NULL,
    discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    pricing_breakdown_json TEXT NOT NULL DEFAULT '{}',
    payment_status VARCHAR(24) NOT NULL DEFAULT 'unpaid',
    payment_method VARCHAR(32) NOT NULL DEFAULT 'pay_at_counter',
    receipt_number VARCHAR(32),
    assigned_printer_id VARCHAR(36) REFERENCES printers(id),
    estimated_duration_sec INTEGER NOT NULL DEFAULT 60,
    estimated_completion_at TIMESTAMPTZ,
    eta_range_min_sec INTEGER NOT NULL DEFAULT 0,
    eta_range_max_sec INTEGER NOT NULL DEFAULT 0,
    accepted_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    ready_at TIMESTAMPTZ,
    collected_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batch_participants (
    id VARCHAR(36) PRIMARY KEY,
    batch_id VARCHAR(36) NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    copies INTEGER NOT NULL DEFAULT 1,
    normal_price DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    individual_price DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    savings_amount DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    order_id VARCHAR(36) REFERENCES orders(id),
    status VARCHAR(24) NOT NULL DEFAULT 'joined',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (batch_id, user_id)
);

CREATE TABLE IF NOT EXISTS queue_entries (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    order_id VARCHAR(36) UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    printer_id VARCHAR(36) REFERENCES printers(id),
    priority_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    manual_override BOOLEAN NOT NULL DEFAULT FALSE,
    override_reason VARCHAR(255),
    estimated_processing_seconds INTEGER NOT NULL DEFAULT 60,
    queue_position INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'waiting',
    enqueued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS collection_tokens (
    id VARCHAR(36) PRIMARY KEY,
    order_id VARCHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    short_code VARCHAR(12) NOT NULL,
    token_type VARCHAR(24) NOT NULL DEFAULT 'collection',
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(140) NOT NULL,
    message TEXT NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'order',
    related_order_id VARCHAR(36),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaints (
    id VARCHAR(36) PRIMARY KEY,
    ticket_code VARCHAR(20) UNIQUE NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id),
    order_id VARCHAR(36) REFERENCES orders(id),
    shop_id VARCHAR(36) REFERENCES shops(id),
    category VARCHAR(60) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'open',
    resolution_note TEXT,
    resolved_by_id VARCHAR(36) REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id),
    order_id VARCHAR(36) REFERENCES orders(id),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    actor_id VARCHAR(36),
    actor_role VARCHAR(32) NOT NULL DEFAULT 'system',
    action VARCHAR(80) NOT NULL,
    resource_type VARCHAR(60) NOT NULL,
    resource_id VARCHAR(64),
    details_json TEXT NOT NULL DEFAULT '{}',
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS printer_events (
    id VARCHAR(36) PRIMARY KEY,
    printer_id VARCHAR(36) NOT NULL REFERENCES printers(id) ON DELETE CASCADE,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    event_type VARCHAR(40) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduling_events (
    id VARCHAR(36) PRIMARY KEY,
    shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    event_type VARCHAR(40) NOT NULL,
    algorithm_used VARCHAR(40) NOT NULL DEFAULT 'AGING_SJF',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_status_history (
    id VARCHAR(36) PRIMARY KEY,
    order_id VARCHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status VARCHAR(32),
    to_status VARCHAR(32) NOT NULL,
    changed_by_id VARCHAR(36),
    note VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1,
    allowed_email_domains_json TEXT NOT NULL DEFAULT '["rajagiritech.edu.in","rset.ac.in","student.rset.ac.in"]',
    require_college_email BOOLEAN NOT NULL DEFAULT FALSE,
    aging_factor DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    max_wait_threshold_sec INTEGER NOT NULL DEFAULT 900,
    collection_expiry_hours INTEGER NOT NULL DEFAULT 48,
    confidential_expiry_hours INTEGER NOT NULL DEFAULT 24,
    max_upload_mb INTEGER NOT NULL DEFAULT 25,
    max_pdf_pages INTEGER NOT NULL DEFAULT 500,
    demo_acceleration_factor INTEGER NOT NULL DEFAULT 15,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_orders_shop_status ON orders(shop_id, status);
CREATE INDEX IF NOT EXISTS ix_orders_user_created ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_queue_shop_status ON queue_entries(shop_id, status);
