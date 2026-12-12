-- Chryspar Multi-Tenant Database Schema
-- ADR-001 through ADR-013 compliant

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Companies (Tenants)
CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    logo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- Stores (Outlets)
CREATE TABLE IF NOT EXISTS stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    address TEXT,
    phone VARCHAR(50),
    tax_rate_bps INT NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
    tax_mode VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE' CHECK (tax_mode IN ('EXCLUSIVE', 'INCLUSIVE')),
    currency_code CHAR(3) NOT NULL DEFAULT 'IDR' CHECK (currency_code IN ('IDR', 'USD', 'MYR', 'SGD', 'EUR', 'JPY')),
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_rate_bps INT NOT NULL DEFAULT 0;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_mode VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'IDR' CHECK (currency_code IN ('IDR', 'USD', 'MYR', 'SGD', 'EUR', 'JPY'));

CREATE INDEX IF NOT EXISTS idx_stores_company_id ON stores(company_id);

-- Users (Owners, Managers, Cashiers)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
    firebase_uid VARCHAR(128) UNIQUE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE,
    password_hash VARCHAR(255),
    pin_hash VARCHAR(255),
    pin_updated_at TIMESTAMPTZ,
    auth_provider VARCHAR(50) NOT NULL DEFAULT 'FIREBASE' CHECK (auth_provider IN ('FIREBASE', 'LOCAL_PIN')),
    role VARCHAR(50) NOT NULL CHECK (role IN ('OWNER', 'MANAGER', 'CASHIER')),
    avatar_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    failed_attempts INT NOT NULL DEFAULT 0,
    cooldown_count INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    is_banned BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_users_identity_binding CHECK (
        (role IN ('OWNER', 'MANAGER') AND auth_provider = 'FIREBASE' AND firebase_uid IS NOT NULL)
        OR
        (role = 'CASHIER' AND (
            (auth_provider = 'FIREBASE' AND firebase_uid IS NOT NULL)
            OR
            (auth_provider = 'LOCAL_PIN' AND pin_hash IS NOT NULL)
        ))
    )
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_uid VARCHAR(128) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_updated_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(50) NOT NULL DEFAULT 'FIREBASE';
ALTER TABLE users ADD COLUMN IF NOT EXISTS cooldown_count INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_auth_provider_check') THEN
        ALTER TABLE users ADD CONSTRAINT users_auth_provider_check CHECK (auth_provider IN ('FIREBASE', 'LOCAL_PIN'));
    END IF;

    UPDATE users
    SET auth_provider = 'LOCAL_PIN',
        pin_updated_at = COALESCE(pin_updated_at, NOW())
    WHERE role = 'CASHIER' AND firebase_uid IS NULL AND pin_hash IS NOT NULL AND auth_provider <> 'LOCAL_PIN';

    UPDATE users
    SET firebase_uid = 'legacy-' || id::text
    WHERE role IN ('OWNER', 'MANAGER') AND firebase_uid IS NULL;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_identity_binding') THEN
        ALTER TABLE users ADD CONSTRAINT chk_users_identity_binding CHECK (
            (role IN ('OWNER', 'MANAGER') AND auth_provider = 'FIREBASE' AND firebase_uid IS NOT NULL)
            OR
            (role = 'CASHIER' AND (
                (auth_provider = 'FIREBASE' AND firebase_uid IS NOT NULL)
                OR
                (auth_provider = 'LOCAL_PIN' AND pin_hash IS NOT NULL)
            ))
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_company_id ON users(company_id);
CREATE INDEX IF NOT EXISTS idx_users_store_id ON users(store_id);

-- Devices (POS Terminal Binding, ADR-0001)
CREATE TABLE IF NOT EXISTS devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    device_fingerprint VARCHAR(255) NOT NULL,
    device_name VARCHAR(255),
    device_token_hash VARCHAR(255),
    registered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_device_fingerprint UNIQUE (company_id, device_fingerprint)
);

ALTER TABLE devices ADD COLUMN IF NOT EXISTS device_token_hash VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_devices_company_id ON devices(company_id);
CREATE INDEX IF NOT EXISTS idx_devices_store_id ON devices(store_id);
CREATE INDEX IF NOT EXISTS idx_devices_token_hash ON devices(device_token_hash);

-- Device Pairing Codes (ADR-0003: 15-min TTL, single-use 6-digit / QR code)
CREATE TABLE IF NOT EXISTS device_pairing_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    code VARCHAR(128) NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    used_by_device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
    pin_setup_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE device_pairing_codes ALTER COLUMN code TYPE VARCHAR(128);
ALTER TABLE device_pairing_codes ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE device_pairing_codes ADD COLUMN IF NOT EXISTS pin_setup_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_device_pairing_codes_code ON device_pairing_codes(code);
CREATE INDEX IF NOT EXISTS idx_device_pairing_codes_company_id ON device_pairing_codes(company_id);
CREATE INDEX IF NOT EXISTS idx_device_pairing_codes_target_user_id ON device_pairing_codes(target_user_id) WHERE target_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_device_pairing_codes_used_by_device_id ON device_pairing_codes(used_by_device_id) WHERE used_by_device_id IS NOT NULL;

-- Categories
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_company_id ON categories(company_id);

-- Products (Single-SKU, Soft Delete ADR-009, BigInt Rupiah ADR-005)
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    barcode VARCHAR(100),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    selling_price BIGINT NOT NULL CHECK (selling_price >= 0),
    min_stock INT NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
    image_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;

CREATE INDEX IF NOT EXISTS idx_products_company_id ON products(company_id);
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);

-- ADR-009: Partial Unique Index for Barcode per Company
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_company_barcode_active
    ON products(company_id, barcode)
    WHERE is_active = true AND barcode IS NOT NULL AND barcode <> '';

-- Moving Average Cost per Store (ADR-005)
CREATE TABLE IF NOT EXISTS product_store_costs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    average_cost BIGINT NOT NULL DEFAULT 0 CHECK (average_cost >= 0),
    last_restock_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_product_store_cost UNIQUE(store_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_product_store_costs_store_prod ON product_store_costs(store_id, product_id);

-- Cash Shifts (ADR-007: Blind count reconciliation)
CREATE TABLE IF NOT EXISTS cash_shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_cash BIGINT NOT NULL DEFAULT 0,
    initial_cash BIGINT GENERATED ALWAYS AS (start_cash) STORED,
    actual_cash BIGINT,
    expected_cash BIGINT,
    variance BIGINT,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    status VARCHAR(50) NOT NULL DEFAULT 'OPEN' CONSTRAINT cash_shifts_status_check CHECK (status IN ('OPEN', 'CLOSED', 'VOIDED')),
    void_reason TEXT,
    void_by UUID REFERENCES users(id),
    void_at TIMESTAMPTZ
);

ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS void_by UUID REFERENCES users(id);
ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS void_at TIMESTAMPTZ;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_shifts_status_check') THEN
        ALTER TABLE cash_shifts DROP CONSTRAINT cash_shifts_status_check;
    END IF;
    ALTER TABLE cash_shifts ADD CONSTRAINT cash_shifts_status_check CHECK (status IN ('OPEN', 'CLOSED', 'VOIDED'));
END $$;

CREATE INDEX IF NOT EXISTS idx_cash_shifts_store ON cash_shifts(store_id);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_user ON cash_shifts(user_id);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_company_status ON cash_shifts(company_id, status);

-- Orders (ADR-004, ADR-005, ADR-006)
CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    cashier_id UUID REFERENCES users(id) ON DELETE SET NULL,
    shift_id UUID REFERENCES cash_shifts(id) ON DELETE SET NULL,
    device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
    invoice_number VARCHAR(100) NOT NULL,
    total_amount BIGINT NOT NULL,
    total_cogs BIGINT NOT NULL DEFAULT 0,
    payment_method VARCHAR(50) NOT NULL DEFAULT 'CASH',
    payment_amount BIGINT NOT NULL,
    change_amount BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(50) NOT NULL DEFAULT 'COMPLETED' CONSTRAINT orders_status_check CHECK (status IN ('COMPLETED', 'VOIDED')),
    needs_review BOOLEAN NOT NULL DEFAULT false,
    qris_proof_url TEXT,
    customer_name TEXT,
    void_reason TEXT,
    void_by UUID REFERENCES users(id),
    void_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS device_id UUID REFERENCES devices(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS qris_proof_url TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_rate_bps INT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_mode VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'IDR' CHECK (currency_code IN ('IDR', 'USD', 'MYR', 'SGD', 'EUR', 'JPY'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_amount BIGINT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_breakdown JSONB;

CREATE TABLE IF NOT EXISTS store_taxes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    rate_bps INT NOT NULL CHECK (rate_bps >= 0 AND rate_bps <= 10000),
    tax_mode VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE' CHECK (tax_mode IN ('EXCLUSIVE', 'INCLUSIVE')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_taxes_store_id ON store_taxes(company_id, store_id, is_active);

DO $$
BEGIN
    UPDATE orders SET status = 'VOIDED' WHERE status = 'VOID';
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_status_check') THEN
        ALTER TABLE orders DROP CONSTRAINT orders_status_check;
    END IF;
    ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN ('COMPLETED', 'VOIDED'));
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_company_id ON orders(company_id);
CREATE INDEX IF NOT EXISTS idx_orders_store_id ON orders(store_id);
CREATE INDEX IF NOT EXISTS idx_orders_device_id ON orders(device_id);
CREATE INDEX IF NOT EXISTS idx_orders_shift_id ON orders(shift_id);
CREATE INDEX IF NOT EXISTS idx_orders_company_store_status_created ON orders(company_id, store_id, status, created_at);

-- Order Items (Snapshot HPP locked at server ADR-005)
CREATE TABLE IF NOT EXISTS order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price BIGINT NOT NULL,
    subtotal BIGINT NOT NULL,
    unit_cost_snapshot BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items(product_id);

-- Inventory Ledger (ADR-004: Append-only ledger)
CREATE TABLE IF NOT EXISTS inventory_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    change_type VARCHAR(50) NOT NULL CHECK (change_type IN ('SALE', 'RESTOCK', 'ADJUSTMENT', 'VOID_REVERSAL')),
    entry_type VARCHAR(50) GENERATED ALWAYS AS (change_type) STORED,
    quantity INT NOT NULL,
    unit_cost BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    reference_id UUID,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_ledger_store_product ON inventory_ledger(store_id, product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_ledger_company ON inventory_ledger(company_id);

ALTER TABLE inventory_ledger ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE inventory_ledger ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'inventory_ledger_unit_cost_check'
          AND conrelid = 'inventory_ledger'::regclass
    ) THEN
        ALTER TABLE inventory_ledger ADD CONSTRAINT inventory_ledger_unit_cost_check CHECK (unit_cost >= 0);
    END IF;
END $$;

-- Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity VARCHAR(100) NOT NULL,
    entity_id UUID,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_company_id ON audit_logs(company_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_company_created ON audit_logs(company_id, created_at DESC);

-- ============================================================================
-- Row Level Security (RLS) Defense-in-Depth (ADR-0001, SPEC Section 7.1)
-- ============================================================================
-- Extract companyId UUID from Supabase auth.jwt() when available, or fallback
-- to PostgreSQL request.jwt.claims GUC for local plain-Postgres verification.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'auth' AND p.proname = 'jwt'
    ) THEN
        EXECUTE $fn$
            CREATE OR REPLACE FUNCTION public.current_company_id()
            RETURNS UUID
            LANGUAGE sql
            STABLE
            AS $inner$
                SELECT NULLIF(auth.jwt() ->> 'companyId', '')::UUID;
            $inner$;
        $fn$;
    ELSE
        EXECUTE $fn$
            CREATE OR REPLACE FUNCTION public.current_company_id()
            RETURNS UUID
            LANGUAGE sql
            STABLE
            AS $inner$
                SELECT NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'companyId', '')::UUID;
            $inner$;
        $fn$;
    END IF;
END $$;

-- ============================================================================
-- Supabase Storage Buckets & Policies (SPEC Section 7.3)
-- Guarded so plain PostgreSQL without Supabase `storage` schema succeeds.
-- ============================================================================
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'storage' AND table_name = 'buckets'
    ) THEN
        INSERT INTO storage.buckets (id, name, public)
        VALUES
            ('product-images', 'product-images', true),
            ('receipts', 'receipts', false)
        ON CONFLICT (id) DO NOTHING;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'storage' AND table_name = 'objects'
    ) THEN
        DROP POLICY IF EXISTS "Public read product-images" ON storage.objects;
        CREATE POLICY "Public read product-images" ON storage.objects
            FOR SELECT
            USING (bucket_id = 'product-images');

        DROP POLICY IF EXISTS "Tenant insert product-images" ON storage.objects;
        CREATE POLICY "Tenant insert product-images" ON storage.objects
            FOR INSERT
            WITH CHECK (
                bucket_id = 'product-images'
                AND (storage.foldername(name))[1] = public.current_company_id()::text
            );

        DROP POLICY IF EXISTS "Tenant access receipts" ON storage.objects;
        CREATE POLICY "Tenant access receipts" ON storage.objects
            FOR ALL
            USING (
                bucket_id = 'receipts'
                AND (storage.foldername(name))[1] = public.current_company_id()::text
            )
            WITH CHECK (
                bucket_id = 'receipts'
                AND (storage.foldername(name))[1] = public.current_company_id()::text
            );
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 1,
    reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at);
