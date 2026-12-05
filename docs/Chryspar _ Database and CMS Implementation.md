# **Chryspar**

## *SISTEM MINI ERP RITEL HYBRID UNTUK UMKM*

## *LAPORAN PROYEK PENGEMBANGAN APLIKASI MOBILE*

![][image1]

Disusun oleh

**Muhammad Abdul Aziz**

NIM 2024320028

Program Studi Sistem Informasi

**Bina Insani University**

**2026**

**Contents**

**[3  Database and CMS Implementation	2](#3-database-and-cms-implementation)**

[3.1  Designing the Chryspar Database	2](#3.1-designing-the-chryspar-database)

[3.2  Creating the Profiles Table	3](#3.2-creating-the-profiles-table)

[3.3  Creating the Categories Table	4](#3.3-creating-the-categories-table)

[3.4  Creating the Transactions Table	5](#3.4-creating-the-transactions-table)

[3.5  Creating the Budgets Table	6](#3.5-creating-the-budgets-table)

[3.6  Creating the Attachments Table	7](#3.6-creating-the-attachments-table)

[3.7  Defining Database Relationships	8](#3.7-defining-database-relationships)

[3.8  Creating Database Constraints	9](#3.8-creating-database-constraints)

[3.9  Configuring Row Level Security	10](#3.9-configuring-row-level-security)

[3.10  Configuring Supabase Storage	11](#3.10-configuring-supabase-storage)

[3.11  Managing Categories Through Supabase Dashboard	11](#3.11-managing-categories-through-supabase-dashboard)

[3.12  Inserting Initial Master Data	12](#3.12-inserting-initial-master-data)

[3.13  Testing Database Access	13](#3.13-testing-database-access)

# **3  Database and CMS Implementation** {#3-database-and-cms-implementation}

Bab ini menguraikan perancangan teknis dan implementasi basis data relasional serta integrasi Content Management System (Web CMS Back-Office) untuk sistem Chryspar (Point of Sale Multi-Tenant SaaS dengan Klien Offline-First). Perancangan ini menghasilkan skema basis data tingkat produksi (production-grade) berbasis PostgreSQL 15+ / Supabase dengan integrasi Firebase Third-Party Auth (Project ID: chyrspar) serta kepatuhan pada standar keamanan OWASP ASVS Level 2\.

## **3.1  Designing the Chryspar Database** {#3.1-designing-the-chryspar-database}

Sistem Point of Sale (POS) modern membutuhkan struktur data yang tidak hanya mencatat aliran transaksi finansial, melainkan juga menjamin isolasi data antarpemilik (multi-tenancy), rekonsiliasi kas kasir, pelacakan persediaan non-destruktif (append-only inventory ledger), penilaian Harga Pokok Penjualan (HPP) berbasis metode Moving Average, serta proteksi identitas sesuai OWASP ASVS Level 2\.

1. Tenant Root (companies): Setiap badan usaha/pemilik terisolasi secara mutlak.

2. Branch Entity (stores): Satu perusahaan dapat menaungi beberapa cabang fisik atau gerai tunggal (default store).

3. Actor Profile (users): Peran pengguna terbagi hierarkis (Role-Based Access Control) meliputi OWNER, MANAGER, dan CASHIER.

4. Append-Only Inventory Ledger: Menghilangkan operasi UPDATE kuantitas stok secara langsung untuk mencegah race condition transaksi offline.

5. Integer Currency Standard: Seluruh nilai nominal uang disimpan dalam tipe data BIGINT satuan Rupiah tanpa pecahan sen/desimal.

6. Device Binding & Offline POS Security: Perangkat kasir (terminal POS) harus terdaftar dan terikat ke company\_id serta store\_id melalui tabel devices sebelum dapat melakukan operasional shift offline. Pemisahan identitas diterapkan antara autentikasi eksternal Firebase Auth (Owner/Manager) dan PIN 6-digit lokal berbasis Argon2id (Kasir) sesuai standar OWASP ASVS Level 2\.

Ekstensi Basis Data PostgreSQL:  
Skema menggunakan ekstensi kriptografi internal PostgreSQL untuk menghasilkan Universally Unique Identifier (UUID v4) berkinerja tinggi:

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
```

## **3.2  Creating the Profiles Table** {#3.2-creating-the-profiles-table}

Dalam Chryspar, entitas profil direpresentasikan melalui triad terintegrasi: profil badan usaha (companies), profil gerai fisik (stores), dan profil pengguna/karyawan (users).

**DDL Tabel Perusahaan (companies) & Cabang (stores):**

```sql

-- Entitas Tenant / Badan Usaha
CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Entitas Cabang / Toko Fisik
CREATE TABLE IF NOT EXISTS stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    address TEXT,
    phone VARCHAR(50),
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stores_company_id ON stores(company_id);
```

**DDL Tabel Pengguna (users) dan Sesi Refresh Token (refresh\_tokens):**  
Tabel users menyimpan integrasi Firebase Auth (firebase\_uid) untuk Owner dan Manager dengan verifikasi Multi-Factor Authentication (MFA) wajib (OWASP ASVS Level 2 V2.7/V2.8), serta kredensial Kasir yang menggunakan hash PIN 6-digit berbasis algoritma **Argon2id** (OWASP V2.1) untuk mencegah brute-force offline. Pembatasan integritas identitas diikat melalui batasan chk\_users\_identity\_binding.

```sql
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
    mfa_enabled BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_users_identity_binding CHECK (
        (role IN ('OWNER', 'MANAGER') AND firebase_uid IS NOT NULL) OR
        (role = 'CASHIER' AND (firebase_uid IS NOT NULL OR pin_hash IS NOT NULL))
    )
);

CREATE INDEX IF NOT EXISTS idx_users_company_id ON users(company_id);
CREATE INDEX IF NOT EXISTS idx_users_store_id ON users(store_id);
CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);

-- Refresh Tokens untuk Revokasi Sesi Terpusat
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
```

**DDL Tabel Perangkat Terdaftar (devices):**  
Untuk mengamankan operasional offline-first pada terminal POS kasir, setiap perangkat keras yang mengakses sistem wajib terikat (device binding) ke perusahaan dan outlet tertentu:

```sql
CREATE TABLE IF NOT EXISTS devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    device_fingerprint VARCHAR(255) NOT NULL,
    device_name VARCHAR(255) NOT NULL,
    registered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_device_fingerprint UNIQUE (company_id, device_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_devices_company_id ON devices(company_id);
CREATE INDEX IF NOT EXISTS idx_devices_store_id ON devices(store_id);
```

## **3.3  Creating the Categories Table** {#3.3-creating-the-categories-table}

Kategori digunakan untuk mengelompokkan katalog produk barang/jasa yang dijual oleh kasir. Setiap kategori wajib terikat ke company\_id sehingga tidak terjadi kebocoran katalog lintas tenant.

```sql
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_company_id ON categories(company_id);
```

**Tabel Relasional Terkait: Master Produk (products):**  
Katalog barang single-SKU dihubungkan ke kategori melalui relasi opsional (ON DELETE SET NULL), memastikan histori penjualan tidak terganggu apabila sebuah kategori dihapus:

```sql
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    barcode VARCHAR(100),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    selling_price BIGINT NOT NULL CHECK (selling_price >= 0),
    min_stock INT NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_company_id ON products(company_id);
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
```

## **3.4  Creating the Transactions Table** {#3.4-creating-the-transactions-table}

Dalam konteks operasional POS Chryspar, pencatatan transaksi kasir dibagi ke dalam tabel entitas pendukung (cash\_shifts dan devices), tabel header transaksi (**orders**), rincian item (**order\_items**), serta pembukuan persediaan non-destruktif (**inventory\_ledger**).

**DDL Tabel Header Transaksi (orders):**  
Tabel orders mencatat metode pembayaran (CASH atau QRIS), kasir yang bertugas, sesi shift aktif, perangkat POS (device\_id), serta flag konflik stok offline (needs\_review):

```sql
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
    status VARCHAR(50) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'VOID', 'VOIDED')),
    needs_review BOOLEAN NOT NULL DEFAULT false,
    void_reason TEXT,
    void_by UUID REFERENCES users(id),
    void_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_company_id ON orders(company_id);
CREATE INDEX IF NOT EXISTS idx_orders_store_id ON orders(store_id);
CREATE INDEX IF NOT EXISTS idx_orders_device_id ON orders(device_id);
```

**DDL Tabel Item Transaksi (order\_items):**  
Setiap baris item transaksi mengunci snapshot nilai HPP saat transaksi diproses oleh server (unit\_cost\_snapshot). Hal ini menjamin integritas perhitungan laba kotor di masa depan meskipun harga beli restock berikutnya berfluktuasi:

```sql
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
```

**DDL Tabel Log Persediaan Append-Only (inventory\_ledger):**  
Tabel inventory\_ledger mencatat setiap perpindahan fisik stok barang tanpa mengubah kuantitas secara destruktif guna mencegah race condition pada sinking offline:

```sql
CREATE TABLE IF NOT EXISTS inventory_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    change_type VARCHAR(50) NOT NULL CHECK (change_type IN ('SALE', 'RESTOCK', 'ADJUSTMENT', 'VOID_REVERSAL')),
    quantity_change INT NOT NULL,
    unit_cost BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_ledger_company_id ON inventory_ledger(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_ledger_store_prod ON inventory_ledger(store_id, product_id);
```

## **3.5  Creating the Budgets Table** {#3.5-creating-the-budgets-table}

Dalam sistem retail & F\&B Chryspar, konsep *Budgets* (anggaran & kontrol modal kas) diimplementasikan ke dalam dua mekanisme finansial inti:

1. **Rekonsiliasi Kas Laci (cash\_shifts)**: Pengendalian modal awal kasir dan pencegahan fraud uang fisik melalui metode *Blind Count*.

2. **Kontrol Batas HPP (product\_store\_costs)**: Penentuan rata-rata biaya modal barang berjalan (*Moving Average Cost*) per cabang.

**DDL Tabel Shift Kasir (cash\_shifts):**  
Kasir memulai shift dengan modal awal (start\_cash). Saat shift ditutup, kasir wajib menghitung uang fisik tanpa mengetahui nominal sistem (actual\_cash). Server secara otomatis menghitung selisih kas (variance \= actual\_cash \- expected\_cash):

```sql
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
    status VARCHAR(50) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED'))
);

CREATE INDEX IF NOT EXISTS idx_cash_shifts_store ON cash_shifts(store_id);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_user ON cash_shifts(user_id);
```

**DDL Tabel Biaya Pokok Per Cabang (product\_store\_costs):**

```sql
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
```

## **3.6  Creating the Attachments Table** {#3.6-creating-the-attachments-table}

Entitas lampiran (*attachments*) dan bukti forensik sistem Chryspar dikelola melalui tabel **audit\_logs** yang mencatat metadata berkas, bukti struk QRIS, pembatalan pesanan (*order void*), perubahan harga master, dan rekaman audit penyesuaian stok (*stock adjustment*) dengan kolom payload terstruktur JSONB.

**DDL Tabel Log Audit & Bukti Sistem (audit\_logs):**

```sql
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
```

**Contoh Struktur JSONB pada Bukti Audit Pembatalan Transaksi (VOID\_ORDER):**

```json
{
  "order_id": "8b52b2f6-cb0f-48d6-953b-fcf629cb2544",
  "invoice_number": "INV-20261113-0001",
  "reason": "Salah input jumlah pesanan oleh kasir",
  "receipt_snapshot_url": "https://xyz.supabase.co/storage/v1/object/public/receipts/inv-0001.jpg",
  "reversed_total": 45000,
  "stock_reversal_entries": 2
}
```

## **3.7  Defining Database Relationships** {#3.7-defining-database-relationships}

Relasi basis data Chryspar dibangun dengan integritas referensial yang ketat (*Foreign Key Cascades & Restrictions*) guna menjamin konsistensi data relasional tingkat enterprise:

1. **Hierarki Tenant (companies)**: Memiliki relasi *One-to-Many* (1:N) terhadap tabel stores, users, devices, categories, products, orders, inventory\_ledger, dan audit\_logs.

2. **Operasional Cabang (stores)**: Memiliki relasi *One-to-Many* (1:N) terhadap devices, cash\_shifts, orders, product\_store\_costs, dan inventory\_ledger.

3. **Aktivitas Pengguna & Perangkat (users & devices)**: Memiliki relasi *One-to-Many* (1:N) terhadap cash\_shifts (pembukaan shift), orders (eksekusi transaksi kasir & perangkat POS), registrasi perangkat (devices.registered\_by), dan refresh\_tokens.

4. **Katalog & Transaksi**: Tabel categories memiliki relasi 1:N ke products; tabel products terhubung 1:N ke order\_items, product\_store\_costs, dan inventory\_ledger; serta orders terhubung 1:N ke order\_items.

**Karakteristik Integritas Referensial:**

* **Cascade Deletion (ON DELETE CASCADE)**: Jika sebuah profil entitas company dihapus, seluruh data cabang, user, produk, order, dan ledger yang dinaunginya terhapus secara bersih tanpa meninggalkan data yatim (*orphan data*).

* **Restricted Product Deletion (ON DELETE RESTRICT)**: Sebuah produk tidak boleh dihapus dari basis data fisik jika ID-nya telah tercatat dalam baris transaksi order\_items. Hal ini memaksa penerapan kebijakan penghapusan halus (*Soft Delete*) via products.is\_active \= false.

## **3.8  Creating Database Constraints** {#3.8-creating-database-constraints}

Integritas data dipertahankan secara deklaratif pada lapis basis data menggunakan aturan pembatas (*constraints*) dan indeks unik parsial.

**Batasan Nilai Kolom & Identitas Pengguna (CHECK Constraints):**  
1\. **Validasi Identitas Pengguna & Perangkat (OWASP ASVS Level 2\)**:

```sql
ALTER TABLE users ADD CONSTRAINT chk_users_identity_binding CHECK (
    (role IN ('OWNER', 'MANAGER') AND firebase_uid IS NOT NULL) OR
    (role = 'CASHIER' AND (firebase_uid IS NOT NULL OR pin_hash IS NOT NULL))
);
ALTER TABLE devices ADD CONSTRAINT uq_company_device_fingerprint UNIQUE (company_id, device_fingerprint);
```

2\. **Pencegahan Nilai Negatif pada Harga & Stok**:

```sql
ALTER TABLE products ADD CONSTRAINT chk_products_selling_price CHECK (selling_price >= 0);
ALTER TABLE products ADD CONSTRAINT chk_products_min_stock CHECK (min_stock >= 0);
ALTER TABLE product_store_costs ADD CONSTRAINT chk_average_cost CHECK (average_cost >= 0);
ALTER TABLE order_items ADD CONSTRAINT chk_order_items_qty CHECK (quantity > 0);
```

2\. **Pencegahan Tipe Status Tidak Terdaftar (Enum Simulation)**:

```sql
ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('OWNER', 'MANAGER', 'CASHIER'));
ALTER TABLE cash_shifts ADD CONSTRAINT chk_shift_status CHECK (status IN ('OPEN', 'CLOSED'));
ALTER TABLE orders ADD CONSTRAINT chk_order_status CHECK (status IN ('COMPLETED', 'VOID', 'VOIDED'));
ALTER TABLE inventory_ledger ADD CONSTRAINT chk_inventory_change_type CHECK (
    change_type IN ('SALE', 'RESTOCK', 'ADJUSTMENT', 'VOID_REVERSAL')
);
```

**Indeks Unik Parsial Barcode:**  
Dua tenant yang berbeda diperbolehkan memiliki produk dengan barcode yang sama. Namun, di dalam satu tenant, barcode tidak boleh duplikat khusus untuk produk yang berstatus aktif:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_company_barcode_active
    ON products(company_id, barcode)
    WHERE is_active = true AND barcode IS NOT NULL AND barcode <> '';
```

## **3.9  Configuring Row Level Security** {#3.9-configuring-row-level-security}

Untuk deployment yang berinteraksi langsung dengan Supabase PostgreSQL via Third-Party Auth (Firebase Project ID: chyrspar), **Row Level Security (RLS)** dikonfigurasi pada seluruh 13 tabel untuk membatasi akses baris data berbasis klaim companyId pada token JWT Firebase.

**Pengaktifan RLS pada Tabel Inti:**

**Pengaktifan RLS pada Seluruh Tabel Inti Basis Data (13 Tabel):**

```sql
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_store_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
```

**Pembuatan Helper Function & Kebijakan Isolasi Tenant (Tenant Isolation Policy):**  
Fungsi helper public.current\_company\_id() mengekstrak klaim companyId dari token JWT Supabase Third-Party Auth (Firebase Auth):

```sql
-- Helper Function untuk Ekstraksi Tenant ID dari JWT
CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS UUID AS $$
BEGIN
    RETURN NULLIF(auth.jwt() ->> 'companyId', '')::UUID;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Kebijakan RLS untuk Produk
CREATE POLICY tenant_products_isolation_policy ON products
    FOR ALL
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

-- Kebijakan RLS untuk Transaksi Orders
CREATE POLICY tenant_orders_isolation_policy ON orders
    FOR ALL
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());

-- Kebijakan RLS untuk Devices
CREATE POLICY tenant_devices_isolation_policy ON devices
    FOR ALL
    USING (company_id = public.current_company_id())
    WITH CHECK (company_id = public.current_company_id());
```

Catatan Arsitektur: Express.js bertindak sebagai *Single Source of Truth*. Pada backend Chryspar, isolasi tenant dieksekusi secara primer oleh middleware autentikasi Express (req.user.companyId), sehingga RLS bertindak sebagai lapis pertahanan tambahan (*Defense-in-Depth*).

## **3.10  Configuring Supabase Storage** {#3.10-configuring-supabase-storage}

Supabase Storage digunakan untuk menampung aset multimedia seperti gambar katalog produk, avatar staf, logo gerai usaha, serta bukti struk digital.

**Pembuatan Bucket Penyimpanan:**

```sql
-- Membuat Bucket 'product-images' untuk foto produk kasir (public)
INSERT INTO storage.buckets (id, name, public) 
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO NOTHING;

-- Membuat Bucket 'receipts' untuk arsip lampiran bukti audit (private)
INSERT INTO storage.buckets (id, name, public) 
VALUES ('receipts', 'receipts', false)
ON CONFLICT (id) DO NOTHING;
```

**Konfigurasi Kebijakan Akses Berkas (Storage Security Policies):**  
Aset gambar produk dapat dibaca secara publik oleh aplikasi Flutter Kasir, namun proses unggah (*upload*) hanya diizinkan bagi pengguna yang telah terautentikasi:

```sql
-- Publik dapat melihat foto produk
CREATE POLICY "Public Read Product Images" ON storage.objects
    FOR SELECT USING (bucket_id = 'product-images');

-- Hanya User Terdaftar yang dapat mengunggah gambar produk
CREATE POLICY "Authenticated Upload Product Images" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'product-images' 
        AND auth.role() = 'authenticated'
    );
```

## **3.11  Managing Categories Through Supabase Dashboard** {#3.11-managing-categories-through-supabase-dashboard}

Selain melalui antarmuka Web CMS Back-Office Chryspar (frontend/src/pages/CategoriesPage.tsx), administrator dan teknisi dapat mengelola kategori langsung melalui antarmuka **Supabase Dashboard Table Editor**.

**Langkah Operasional pada Supabase Table Editor:**

1. Buka dashboard proyek Supabase dan navigasi ke menu **Table Editor**.

2. Pilih tabel **categories**.

3. Klik tombol **Insert Row**:

   1. Kolom company\_id: Masukkan UUID tenant terkait (diambil dari tabel companies).

   2. Kolom name: Masukkan nama kategori (contoh: Kopi & Espresso, Makanan Ringan, Camilan, Pembersih).

4. Klik **Save** untuk menyimpan perubahan.

**Tabel 3.1: Contoh Data Master Kategori pada Supabase Table Editor**

| id (UUID) | company\_id (UUID) | name | created\_at |
| :---- | :---- | :---- | :---- |
| d1a2e3f4-5b6c-7d8e-9f0a-1b2c3d4e5f6a | aaaaaaaa-1111-2222-3333-444444444444 | Kopi & Espresso | 2026-11-13 00:00:00Z |
| e2b3c4d5-6e7f-8a9b-0c1d-2e3f4a5b6c7d | aaaaaaaa-1111-2222-3333-444444444444 | Makanan Ringan | 2026-11-13 00:00:00Z |

## **3.12  Inserting Initial Master Data** {#3.12-inserting-initial-master-data}

Untuk memvalidasi skema basis data dan pengujian pilar sistem multi-tenant, Chryspar menyediakan skrip seeder otomatis (backend/src/db/seed.ts). Skrip ini menyuntikkan dua badan usaha uji independen lengkap dengan firebase\_uid terverifikasi untuk Owner/Manager serta registrasi perangkat POS (devices):

1. **Tenant 1 (F\&B)**: Kopi Kenangan Senja (2 Outlet: Senopati & Dago, 1 Owner, 1 Manager, 2 Kasir, 6 Menu Kopi).

2. **Tenant 2 (Retail)**: Minimarket Berkah Jaya (1 Outlet Utama, 1 Owner, 1 Kasir, 8 Produk Sembako & Barcode).

**Eksekusi Seeder Otomatis:**

```sh
cd backend
npm run seed
```

**Output Eksekusi Seeder (Integrasi Firebase & Device Binding):**

```sh
[Seed] Starting comprehensive Chryspar demo data seeding...
[Seed] Cleaning previous demo data...
[Seed] Seeding Company 1: Kopi Kenangan Senja (Firebase Auth Enabled)...
[Seed] Seeding Company 2: Minimarket Berkah Jaya (Firebase Auth Enabled)...
[Seed] Registering initial POS terminal devices...
[Seed] Seeding completed successfully.
- 2 Companies (Kopi Kenangan Senja & Minimarket Berkah Jaya)
- 3 Outlets (Senopati, Dago, Berkah Jaya Utama)
- 6 Users (4 Linked with Firebase Auth UID, Argon2id PIN for Cashiers)
- 3 Registered POS Devices bound to store terminals
- 14 Master Products with Initial Stock Ledger Entries
- Active Shifts and Initial Transaction History Populated
```

**Tabel 3.2: Kredensial Akun Pengujian Awal (Demo Tenants)**

| Entitas Usaha | Peran | Email / Identitas | Password / PIN | Outlet |
| :---- | :---- | :---- | :---- | :---- |
| **Kopi Kenangan Senja** | Owner | owner@kopisenja.com | password123 | Outlet Senopati |
| **Kopi Kenangan Senja** | Manager | manager@kopisenja.com | password123 / PIN: 888999 | Outlet Senopati |
| **Kopi Kenangan Senja** | Kasir | Budi Pratama | PIN: 123456 | Outlet Senopati |
| **Minimarket Berkah Jaya** | Owner | owner@berkahjaya.com | password123 | Outlet Berkah Jaya |
| **Minimarket Berkah Jaya** | Kasir | Siti Aminah | PIN: 654321 | Outlet Berkah Jaya |

## **3.13  Testing Database Access** {#3.13-testing-database-access}

Tahap verifikasi memastikan koneksi basis data stabil, *connection pool* tidak mengalami kebocoran (*leak*), dan kueri relasional dieksekusi dengan latensi rendah.

**Verifikasi Uji Kesehatan Akses Basis Data:**  
Backend menyediakan endpoint kesehatan sistem di /health:

```sh
curl -X GET http://localhost:8000/health
```

Respons:

```json
{
  "status": "healthy",
  "database": "connected",
  "timestamp": "2026-11-13T05:30:00.000Z"
}
```

**Menjalankan Suite Verifikasi Skema & Relasi:**  
Untuk memverifikasi kekokohan skema relasi dan pembatas (*constraints*), jalankan skrip verifikasi otomatis:

```sh
cd backend
npm run test:pillars
```

Rangkaian tes ini memverifikasi secara langsung:

* Validasi klaim Firebase Auth firebase\_uid untuk Owner/Manager serta pembatasan chk\_users\_identity\_binding.

* Validasi device binding terminal kasir offline (devices) dan uq\_company\_device\_fingerprint.

* Penolakan akses data lintas tenant melalui Supabase Third-Party Auth JWT (companyId) via fungsi public.current\_company\_id().

* Kalkulasi akurat nilai stok append-only inventory\_ledger.

* Kunci nilai snapshot HPP pada tabel order\_items.

Dengan penyelesaian seluruh tahapan pada Bab 3 ini, basis data relasional PostgreSQL dan integrasi Web CMS Chryspar telah siap sepenuhnya menopang operasi kasir offline-first maupun analitik back-office real-time.

[image1]: <data:image/png;base64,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>