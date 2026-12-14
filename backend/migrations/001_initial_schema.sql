-- ============================================================================
-- TRUSTCHAIN Normalized PostgreSQL Schema (Migration 001)
-- Covers all 14 domain tables + configurable detection settings
-- ============================================================================

-- 1. manufacturers
CREATE TABLE IF NOT EXISTS manufacturers (
    id UUID PRIMARY KEY,
    company_name VARCHAR(200) NOT NULL,
    business_registration_number VARCHAR(100) NOT NULL UNIQUE,
    country_of_origin VARCHAR(100) NOT NULL,
    address TEXT NOT NULL,
    contact_email VARCHAR(200) NOT NULL,
    contact_phone VARCHAR(60) NOT NULL,
    website VARCHAR(255),
    logo_url TEXT,
    wallet_address VARCHAR(64) UNIQUE,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'PENDING'
        CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
    approval_notes TEXT,
    approved_at TIMESTAMPTZ,
    on_chain_approval_tx VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_manufacturers_status ON manufacturers(verification_status);
CREATE INDEX IF NOT EXISTS idx_manufacturers_wallet ON manufacturers(wallet_address);

-- 2. users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    email VARCHAR(200) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('ADMIN', 'MANUFACTURER')),
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'PENDING', 'SUSPENDED')),
    manufacturer_id UUID REFERENCES manufacturers(id) ON DELETE SET NULL,
    wallet_address VARCHAR(64),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_manufacturer ON users(manufacturer_id);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

-- 3. products (product lines / SKUs)
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY,
    manufacturer_id UUID NOT NULL REFERENCES manufacturers(id) ON DELETE RESTRICT,
    sku VARCHAR(80) NOT NULL UNIQUE,
    brand VARCHAR(140) NOT NULL,
    name VARCHAR(220) NOT NULL,
    model VARCHAR(140) NOT NULL,
    category VARCHAR(100) NOT NULL,
    volume_ml VARCHAR(60),
    country_of_origin VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    ingredients TEXT,
    image_url TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'DISCONTINUED', 'RECALLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_manufacturer ON products(manufacturer_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);

-- 4. product_batches
CREATE TABLE IF NOT EXISTS product_batches (
    id UUID PRIMARY KEY,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    manufacturer_id UUID NOT NULL REFERENCES manufacturers(id) ON DELETE RESTRICT,
    batch_number VARCHAR(100) NOT NULL UNIQUE,
    manufacturing_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    facility_location VARCHAR(200) NOT NULL,
    quantity_planned INTEGER NOT NULL DEFAULT 1 CHECK (quantity_planned > 0),
    quality_certificate_ref VARCHAR(120),
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'QUARANTINED', 'RECALLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (expiry_date > manufacturing_date)
);

CREATE INDEX IF NOT EXISTS idx_batches_product ON product_batches(product_id);
CREATE INDEX IF NOT EXISTS idx_batches_manufacturer ON product_batches(manufacturer_id);

-- 5. product_serials (each physical unit)
CREATE TABLE IF NOT EXISTS product_serials (
    id UUID PRIMARY KEY,
    unique_product_id VARCHAR(100) NOT NULL UNIQUE,
    serial_number VARCHAR(100) NOT NULL UNIQUE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    batch_id UUID NOT NULL REFERENCES product_batches(id) ON DELETE RESTRICT,
    manufacturer_id UUID NOT NULL REFERENCES manufacturers(id) ON DELETE RESTRICT,
    product_hash VARCHAR(80) NOT NULL,
    hash_algorithm VARCHAR(32) NOT NULL DEFAULT 'KECCAK256',
    blockchain_registration_id VARCHAR(120),
    blockchain_tx_hash VARCHAR(80),
    blockchain_block_number INTEGER,
    registered_wallet VARCHAR(64),
    registered_on_chain BOOLEAN NOT NULL DEFAULT FALSE,
    registered_at TIMESTAMPTZ,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REGISTRATION'
        CHECK (status IN ('PENDING_REGISTRATION', 'ACTIVE', 'SUSPICIOUS', 'REVOKED', 'RECALLED')),
    status_reason TEXT,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revocation_tx_hash VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_serials_product ON product_serials(product_id);
CREATE INDEX IF NOT EXISTS idx_serials_batch ON product_serials(batch_id);
CREATE INDEX IF NOT EXISTS idx_serials_manufacturer ON product_serials(manufacturer_id);
CREATE INDEX IF NOT EXISTS idx_serials_status ON product_serials(status);
CREATE INDEX IF NOT EXISTS idx_serials_on_chain ON product_serials(registered_on_chain);

-- 6. qr_codes
CREATE TABLE IF NOT EXISTS qr_codes (
    id UUID PRIMARY KEY,
    product_serial_id UUID NOT NULL UNIQUE REFERENCES product_serials(id) ON DELETE CASCADE,
    qr_code_token VARCHAR(120) NOT NULL UNIQUE,
    payload_json TEXT NOT NULL,
    verification_url TEXT NOT NULL,
    qr_image_data_url TEXT NOT NULL,
    checksum VARCHAR(64) NOT NULL,
    scan_count INTEGER NOT NULL DEFAULT 0,
    first_scanned_at TIMESTAMPTZ,
    last_scanned_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_qr_codes_serial ON qr_codes(product_serial_id);
CREATE INDEX IF NOT EXISTS idx_qr_codes_token ON qr_codes(qr_code_token);

-- 7. supply_chain_events
CREATE TABLE IF NOT EXISTS supply_chain_events (
    id UUID PRIMARY KEY,
    product_serial_id UUID NOT NULL REFERENCES product_serials(id) ON DELETE CASCADE,
    event_type VARCHAR(48) NOT NULL CHECK (event_type IN (
        'MANUFACTURED',
        'PACKAGED',
        'TRANSFERRED_TO_DISTRIBUTOR',
        'RECEIVED_BY_DISTRIBUTOR',
        'TRANSFERRED_TO_RETAILER',
        'RECEIVED_BY_RETAILER',
        'AVAILABLE_FOR_SALE',
        'RECALL_INITIATED'
    )),
    actor_organization VARCHAR(200) NOT NULL,
    actor_role VARCHAR(64) NOT NULL,
    location VARCHAR(200) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    notes TEXT,
    metadata_hash VARCHAR(80),
    blockchain_tx_hash VARCHAR(80),
    blockchain_block_number INTEGER,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    event_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sc_events_serial ON supply_chain_events(product_serial_id);
CREATE INDEX IF NOT EXISTS idx_sc_events_timestamp ON supply_chain_events(event_timestamp);

-- 8. blockchain_transactions
CREATE TABLE IF NOT EXISTS blockchain_transactions (
    id UUID PRIMARY KEY,
    tx_hash VARCHAR(80) NOT NULL UNIQUE,
    block_number INTEGER NOT NULL,
    from_wallet VARCHAR(64) NOT NULL,
    contract_name VARCHAR(64) NOT NULL,
    contract_address VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED'
        CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
    gas_used VARCHAR(64),
    product_serial_id UUID REFERENCES product_serials(id) ON DELETE SET NULL,
    manufacturer_id UUID REFERENCES manufacturers(id) ON DELETE SET NULL,
    payload_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    tx_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bctx_block ON blockchain_transactions(block_number DESC);
CREATE INDEX IF NOT EXISTS idx_bctx_contract ON blockchain_transactions(contract_name);
CREATE INDEX IF NOT EXISTS idx_bctx_event ON blockchain_transactions(event_type);
CREATE INDEX IF NOT EXISTS idx_bctx_serial ON blockchain_transactions(product_serial_id);
CREATE INDEX IF NOT EXISTS idx_bctx_mfg ON blockchain_transactions(manufacturer_id);

-- 9. verification_records
CREATE TABLE IF NOT EXISTS verification_records (
    id UUID PRIMARY KEY,
    product_serial_id UUID REFERENCES product_serials(id) ON DELETE SET NULL,
    submitted_identifier VARCHAR(160) NOT NULL,
    verification_method VARCHAR(32) NOT NULL CHECK (verification_method IN ('QR_SCAN', 'MANUAL_SERIAL', 'PRODUCT_ID')),
    result_status VARCHAR(32) NOT NULL CHECK (result_status IN ('VERIFIED', 'SUSPICIOUS', 'NOT_FOUND', 'REVOKED', 'EXPIRED', 'UNAVAILABLE')),
    explanation TEXT NOT NULL,
    hash_valid BOOLEAN,
    blockchain_verified BOOLEAN NOT NULL DEFAULT FALSE,
    blockchain_tx_hash VARCHAR(80),
    supply_chain_consistent BOOLEAN,
    risk_score INTEGER NOT NULL DEFAULT 0,
    triggered_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    client_ip VARCHAR(64),
    user_agent TEXT,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verifications_serial ON verification_records(product_serial_id);
CREATE INDEX IF NOT EXISTS idx_verifications_status ON verification_records(result_status);
CREATE INDEX IF NOT EXISTS idx_verifications_time ON verification_records(verified_at DESC);

-- 10. scan_locations
CREATE TABLE IF NOT EXISTS scan_locations (
    id UUID PRIMARY KEY,
    verification_record_id UUID NOT NULL UNIQUE REFERENCES verification_records(id) ON DELETE CASCADE,
    product_serial_id UUID REFERENCES product_serials(id) ON DELETE SET NULL,
    city VARCHAR(120),
    country VARCHAR(120),
    country_code VARCHAR(8),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    location_source VARCHAR(48) NOT NULL DEFAULT 'INDICATIVE_CLIENT',
    accuracy_disclaimer TEXT NOT NULL DEFAULT 'Location signals are indicative only and may be imprecise, VPN-routed, or spoofed.',
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scan_loc_serial ON scan_locations(product_serial_id);
CREATE INDEX IF NOT EXISTS idx_scan_loc_time ON scan_locations(scanned_at DESC);

-- 11. fraud_alerts
CREATE TABLE IF NOT EXISTS fraud_alerts (
    id UUID PRIMARY KEY,
    product_serial_id UUID REFERENCES product_serials(id) ON DELETE SET NULL,
    serial_number VARCHAR(100) NOT NULL,
    unique_product_id VARCHAR(100),
    rule_code VARCHAR(64) NOT NULL,
    detection_reason TEXT NOT NULL,
    risk_level VARCHAR(16) NOT NULL CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    investigation_status VARCHAR(32) NOT NULL DEFAULT 'OPEN'
        CHECK (investigation_status IN ('OPEN', 'INVESTIGATING', 'CONFIRMED_COUNTERFEIT', 'FALSE_POSITIVE', 'RESOLVED')),
    related_verification_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    evidence_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    assigned_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
    resolution_notes TEXT,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fraud_serial ON fraud_alerts(product_serial_id);
CREATE INDEX IF NOT EXISTS idx_fraud_risk ON fraud_alerts(risk_level);
CREATE INDEX IF NOT EXISTS idx_fraud_status ON fraud_alerts(investigation_status);
CREATE INDEX IF NOT EXISTS idx_fraud_detected ON fraud_alerts(detected_at DESC);

-- 12. counterfeit_reports
CREATE TABLE IF NOT EXISTS counterfeit_reports (
    id UUID PRIMARY KEY,
    reference_number VARCHAR(64) NOT NULL UNIQUE,
    product_serial_id UUID REFERENCES product_serials(id) ON DELETE SET NULL,
    submitted_serial VARCHAR(120),
    category VARCHAR(64) NOT NULL CHECK (category IN (
        'SUSPECTED_FAKE_PACKAGING',
        'DUPLICATE_QR_CODE',
        'TAMPERED_SEAL',
        'ADVERSE_SKIN_REACTION',
        'UNVERIFIED_SELLER',
        'EXPIRED_SOLD_AS_NEW',
        'OTHER'
    )),
    description TEXT NOT NULL,
    purchase_location VARCHAR(200),
    seller_name VARCHAR(200),
    reporter_email VARCHAR(200),
    evidence_url TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'LINKED_TO_ALERT', 'RESOLVED', 'DISMISSED')),
    admin_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON counterfeit_reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_serial ON counterfeit_reports(product_serial_id);

-- 13. product_recalls
CREATE TABLE IF NOT EXISTS product_recalls (
    id UUID PRIMARY KEY,
    recall_code VARCHAR(64) NOT NULL UNIQUE,
    manufacturer_id UUID NOT NULL REFERENCES manufacturers(id) ON DELETE RESTRICT,
    product_serial_id UUID REFERENCES product_serials(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES product_batches(id) ON DELETE SET NULL,
    scope VARCHAR(32) NOT NULL CHECK (scope IN ('SINGLE_SERIAL', 'BATCH')),
    reason TEXT NOT NULL,
    severity VARCHAR(24) NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    status VARCHAR(32) NOT NULL DEFAULT 'REQUESTED'
        CHECK (status IN ('REQUESTED', 'APPROVED', 'EXECUTED', 'REJECTED')),
    requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revocation_tx_hash VARCHAR(80),
    affected_count INTEGER NOT NULL DEFAULT 1,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    executed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recalls_mfg ON product_recalls(manufacturer_id);
CREATE INDEX IF NOT EXISTS idx_recalls_status ON product_recalls(status);

-- 14. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_email VARCHAR(200),
    actor_role VARCHAR(32) NOT NULL,
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id VARCHAR(120),
    summary TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

-- Configurable Counterfeit Detection & Platform Settings
CREATE TABLE IF NOT EXISTS system_settings (
    key VARCHAR(80) PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT NOT NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
