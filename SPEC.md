# Chryspar — System Specification (`SPEC.md`)

> Synthesized from `docs/` and sharpened via `/grill-with-docs`.
> - Domain terms: [GLOSSARY.md](GLOSSARY.md)
> - Decisions: [ADR-0001](docs/adr/0001-firebase-auth-express-gateway.md), [ADR-0002](docs/adr/0002-append-only-ledger-needs-review.md), [ADR-0003](docs/adr/0003-cashier-pairing-code-and-pin-escalation.md), [ADR-0004](docs/adr/0004-mobile-solo-local-and-team-pair-only.md)
> - Source docs:
>   - [Project Planning & System Design](docs/Chryspar%20_%20%20PROJECT%20PLANNING%20AND%20SYSTEM%20DESIGN.md)
>   - [Development Environment Setup](docs/Chryspar%20_%20%20DEVELOPMENT%20ENVIRONMENT%20SETUP.md)
>   - [Database and CMS Implementation](docs/Chryspar%20_%20Database%20and%20CMS%20Implementation.md)
>   - [REST API and Services Integration](docs/Chryspar%20_%20REST%20API%20AND%20SERVICES%20INTEGRATION%20.md)

---

## 1. Overview & Scope

**Chryspar** is a hybrid **Multi-Tenant SaaS Mini ERP** with **Offline-First** mobile clients for retail and F&B UMKM (micro, small, and medium enterprises). It integrates three core modules:
1. **Point of Sale (POS)** — offline-capable cashier checkout, barcode scanning, cash/static QRIS payments, digital PDF receipts.
2. **Inventory Ledger** — single-SKU (one price per item, no variants) stock tracking via an append-only ledger, restock Moving Average Cost (HPP), and negative-stock anomaly flagging.
3. **Operational Finance** — blind-count cash shift reconciliation and daily gross profit reporting.

### 1.1 Architecture Topology (3-Tier Client-Server)
- **Mobile Client (Storefront):** Flutter / Dart with local ACID SQLite (`Drift`) + `sync_outbox` queue; 100% offline-first POS and shift operations.
- **Web CMS (Back-Office):** React SPA (Vite + TypeScript + Tailwind CSS + Recharts) for Owner/Manager catalog, inventory, shift, staff, and analytics management.
- **Backend API:** Node.js + Express.js REST API (JSON over HTTPS) acting as single gateway for business logic, RBAC, batch sync engine, Moving Average HPP calculation, and audit logging.
- **Cloud Database & Storage:** PostgreSQL 15+ on Supabase Cloud (with Row Level Security) + Supabase Storage (`product-images`, `receipts`).
- **Identity Provider:** Firebase Auth (Project ID: `chyrspar`) integrated as Supabase Third-Party Auth, paired with local Argon2id PIN auth for offline cashiers.

### 1.2 Scope Boundaries
- **In-Scope:** Multi-tenant SaaS (`companies` -> `stores`), single-SKU catalog with camera barcode scanning & `min_stock` alerts, offline-first Flutter POS + Express.js + Supabase PostgreSQL, Cash & manual-verified static QRIS payments.
- **Out-of-Scope:** Automated third-party payment gateway integration (dynamic QRIS Midtrans/Xendit), multi-warehouse / inter-branch stock transfers, employee payroll, corporate A/P & A/R management.

---

## 2. User Roles & Access Control (RBAC)

| Role | Platforms | Auth Method | Capabilities |
| :--- | :--- | :--- | :--- |
| **OWNER** | Web CMS (or Mobile Solo Local-Only) | Web CMS: Firebase Auth (Email/Password or Google) + mandatory **TOTP MFA**. Mobile Solo: **Local 6-digit PIN** (no cloud/Firebase). | Web CMS: full company/store onboarding, CRUD products & categories, restock & stock adjustments, void orders, blind-shift variance review, staff/device management, P&L & `needs_review` reports. Mobile Solo: local POS + local Product/Category/Stock CRUD + JSON backup/restore. |
| **MANAGER** | Web CMS | Firebase Auth + mandatory **TOTP MFA** | Store-level management, device pairing codes, restock/adjustments, anomaly (`needs_review`) review, shift oversight. |
| **CASHIER** | Mobile POS (Team Pair-Only) | **Offline 6-digit PIN** (Argon2id hash cached on paired device) | Open shift (initial cash), barcode scan & cart checkout (Cash / static QRIS), PDF/WhatsApp receipt sharing, blind close shift (actual physical cash). |

---

## 3. Functional Requirements

| ID | Description | Primary Actor | Module | Priority |
| :--- | :--- | :--- | :--- | :--- |
| `FR-AUTH-01` | Atomic registration of Owner, Company, default Store, and credentials. | Owner | Auth & Tenant Setup | Must Have |
| `FR-AUTH-02` | Role-based login (Email/Password or Google for Owner/Manager; Username/6-digit PIN for Cashier). | Owner, Cashier | Authentication | Must Have |
| `FR-AUTH-03` | Offline Cashier PIN verification via salted/Argon2id hash in secure storage with 5-attempt lockout. | Cashier | Authentication | Must Have |
| `FR-AUTH-04` | Backend JWT validation for `company_id` and `store_id` tenant isolation. | System | Security & Isolation | Must Have |
| `FR-SHFT-01` | Open new cashier shift with initial cash (`start_cash`) locally in Drift SQLite. | Cashier | Shift Management | Must Have |
| `FR-SHFT-02` | Close cashier shift via blind count of physical cash (`actual_cash`) without seeing expected cash. | Cashier | Shift Management | Must Have |
| `FR-SHFT-03` | Atomic recalculation of `expected_cash` and `variance` (over/short) when shift batch syncs to backend. | System, Owner | Shift Management | Must Have |
| `FR-POS-01` | Scan barcode via camera or search single-SKU catalog instantly from local DB. | Cashier | Point of Sale | Must Have |
| `FR-POS-02` | Manage cart, compute instant subtotal, and process checkout 100% offline. | Cashier | Point of Sale | Must Have |
| `FR-POS-03` | Accept Cash or static QRIS (manual confirmation) and deduct local stock. | Cashier | Point of Sale | Must Have |
| `FR-POS-04` | Generate and share digital receipts (PDF / WhatsApp). | Cashier | Point of Sale | Should Have |
| `FR-SYNC-01` | Persist transactions to Drift `sync_outbox` and batch-sync to Express.js when online. | System | Data Synchronization | Must Have |
| `FR-SYNC-02` | Process batch payload per record via SQL `SAVEPOINT` with granular status (`accepted`, `duplicate`, `rejected`). | System | Data Synchronization | Must Have |
| `FR-PROD-01` | Manage single-SKU catalog bound to `company_id` with unique active barcode. | Owner | Product Catalog | Must Have |
| `FR-PROD-02` | Set uniform selling price per company and `min_stock` threshold for restock alerts. | Owner | Product Catalog | Must Have |
| `FR-INVN-01` | Record restock entries and sequentially recalculate Moving Average HPP per store/product in `product_store_costs`. | Owner | Inventory Ledger | Must Have |
| `FR-INVN-02` | Append-only stock mutations in `inventory_ledger`; concurrent offline sales causing negative stock are flagged `needs_review = true`. | System | Inventory Ledger | Must Have |
| `FR-VOID-01` | Void transactions with `VOID_REVERSAL` ledger entry and active shift cash adjustment. | Owner | Transaction Mgmt | Must Have |
| `FR-REPT-01` | Monitor revenue, COGS (HPP), gross margin, and stock anomalies (`needs_review`) via CMS. | Owner | Reporting & Analytics | Must Have |
| `FR-AUDT-01` | Log all sensitive mutations (price changes, voids, stock adjustments) to `audit_logs`. | System, Owner | Audit Trail | Should Have |

---

## 4. Non-Functional Requirements

| Category | Target Specification | Verification Method |
| :--- | :--- | :--- |
| **Availability (Offline-First)** | POS & inventory mutations operate 100% without internet. | Airplane mode checkout test; verify Drift SQLite & `sync_outbox` recovery. |
| **Local Checkout Latency** | `< 150 ms` for checkout + local stock deduction on 1,000 SKUs (Android, 3 GB RAM). | Execution timer benchmark on atomic Drift SQLite transaction. |
| **Batch Sync Latency** | `< 500 ms` response for `/api/v1/sync/batch` (or `/api/sync/orders`) up to 50 transactions/batch. | Express.js & PostgreSQL pooler timing logs. |
| **Data Integrity (Atomicity)** | Per-record SQL `SAVEPOINT` during batch sync (poison pill isolation). | Integration test injecting malformed record in batch; verify partial commit. |
| **Multi-Tenant Isolation** | All queries strictly scoped to `company_id` extracted from verified JWT claims (never client body/query). | Cross-tenant penetration test expecting HTTP `403`/`404` or RLS denial. |
| **Local Storage Security** | Cashier PIN hashed (Argon2id / salted SHA-256) in `flutter_secure_storage` / SQLCipher; lockout after 5 consecutive failures. | Unit tests & brute-force PIN simulation. |
| **Responsive Layout** | Adaptive UI for smartphone portrait (`360dp`) and tablet landscape dual-pane split-view (`800dp`). | Flutter widget layout testing across `360dp`–`800dp`. |

---

## 5. Technology Stack & Project Structure

### 5.1 Tech Stack
- **Mobile (`mobile/`):** Flutter / Dart (`com.lilylac.chryspar` / `com.chryspar.chryspar_pos`), `provider`, `dio`, `connectivity_plus`, `drift`, `sqlite3_flutter_libs`, `flutter_secure_storage`, `crypto`, `mobile_scanner`, `pdf`, `printing`, `share_plus`, `uuid`, `fl_chart`, `firebase_core`, `firebase_auth`, `google_sign_in`.
- **Web CMS (`frontend/`):** React + Vite + TypeScript, Tailwind CSS, `axios`, `react-router-dom`, `lucide-react`, `recharts`.
- **Backend (`backend/`):** Node.js + Express.js, `pg` (node-postgres), `zod`, `jsonwebtoken`, `bcryptjs` / Argon2id, `firebase-admin`, `cors`, `helmet`, `dotenv`, `uuid`.
- **Database:** PostgreSQL 15+ (Supabase Cloud, `pgcrypto` enabled) + Drift SQLite (local mobile).

### 5.2 Mobile Source Layout (`mobile/lib/`)
- `core/config/` — `--dart-define` env (`APP_ENV`, `API_BASE_URL`, `SYNC_INTERVAL_SEC`), timeouts
- `core/security/` — PIN hashing, lockout counter, secure storage wrapper
- `core/utils/` — `BIGINT` Rupiah currency formatter, UUID v4 generator, date helpers
- `data/local/` — Drift tables (`local_products`, `local_categories`, `local_cash_shifts`, `local_orders`, `local_order_items`, `sync_outbox`) & DAOs
- `data/remote/` — Dio HTTP client, `AuthInterceptor` (`Bearer <token>`, `X-Device-Fingerprint`, 401 auto-refresh)
- `data/repositories/` — Offline-first repository pattern
- `models/` — Domain models & DTOs
- `providers/` — `AuthProvider`, `PosProvider`, `ShiftProvider`, `SyncProvider`
- `services/` — `sync_worker.dart`, `receipt_service.dart`
- `screens/` — `auth/`, `shift/`, `pos/`, `owner/`
- `widgets/` — Responsive smartphone/tablet components

---

## 6. Authentication, Security & Compliance (OWASP ASVS Level 2)

> **Target Architecture ([ADR-0001](docs/adr/0001-firebase-auth-express-gateway.md)):** Migrate existing Custom JWT codebase to **Firebase Auth + Express.js `/api/v1/*` Gateway + Device Binding**, with Supabase RLS as **defense-in-depth** only (no direct client PostgREST queries).

1. **Password Policy (OWASP V2.1):** Minimum 12 characters (or >= 8 with breached-password check). Passwords never stored in global state, logs, or plaintext local storage.
2. **Owner/Manager MFA (OWASP V2.7/V2.8):** Firebase Email/Password or Native Google Sign-In (Android Credential Manager, no external browser redirect) + mandatory **TOTP MFA** before accessing management routes.
3. **Custom Claims & Supabase RLS:** Backend (`firebase-admin`) injects `companyId`, `storeId`, and `role` into Firebase Custom Claims. Client calls `user.getIdToken(true)` after onboarding/role change. PostgreSQL RLS extracts `companyId` via `public.current_company_id()` as defense-in-depth.
4. **Mobile Modes, Device Binding & Offline PIN ([ADR-0003](docs/adr/0003-cashier-pairing-code-and-pin-escalation.md), [ADR-0004](docs/adr/0004-mobile-solo-local-and-team-pair-only.md)):**
   - **First-Run Mode Selection (`SetupModeScreen`):** Unconfigured Mobile POS chooses **Solo UMKM (Local-Only)** or **Team Cashier**. Mobile does not host Owner/Manager business onboarding, TOTP MFA, or Back-Office Reports.
   - **Solo UMKM (Local-Only):** Enters Store Name, Owner Name, and a 6-digit local PIN (no Firebase, no cloud sync). Products, Categories, Stock adjustments, Cash Shifts, and Orders live in local Drift SQLite with **JSON Export/Import backup** in `MoreScreen`.
   - **Team Cashier (Sign In / Sign Up + Pair + Setup PIN):** Cashier signs up/in with Email/Password (Firebase Email Verification link) or Google Sign-In (no Company/Store form, no TOTP MFA), then pairs via `POST /api/v1/devices/pair` (6-digit/QR code + `X-Device-Fingerprint` + Firebase ID token), auto-enrolling as `CASHIER` and setting their own 6-digit PIN (`SetupPinScreen`), receiving a scoped **Device Token** (`devices.device_token_hash`, revoked immediately if `devices.is_active = false`). Re-pairing the same `storeId` preserves local Shifts, Orders, and `sync_outbox`.
   - All active Store Cashiers + Argon2id `pin_hash` sync to `flutter_secure_storage`; Inventory stays view-only in Team mode.
   - **3-Strike Escalation:** 3 consecutive failed PIN attempts trigger a **15-minute cooldown** (`failed_attempts`, `locked_until`, `cooldown_count`). Exceeding 2 cooldowns (`cooldown_count >= 2` + 3 failures) sets **`is_banned = true`** until Owner resets PIN / unlocks in Web CMS (`StaffPage`). Successful PIN login resets `failed_attempts` and `cooldown_count` to `0`.
5. **Re-Pairing / Reset:**
   - Locking the POS screen returns to `PinLockScreen` without clearing Store data, cached PIN hashes, catalog, shifts, orders, or `sync_outbox`.
   - Switching Store or resetting mode from `MoreScreen` clears local tenant data and returns to `PairDeviceScreen` or `SetupModeScreen`.
6. **Generic Error Messages:** Login errors return generic copy (e.g., `"Kredensial tidak valid"`) to prevent user enumeration; API errors never expose SQL/stack traces.

---

## 7. Database Specification

### 7.1 PostgreSQL 15+ Schema (13 Core Tables)
All monetary values use `BIGINT` (Rupiah, no decimals). Primary keys use `UUID DEFAULT gen_random_uuid()` (`pgcrypto`). All 13 tables enable **Row Level Security (RLS)** with `public.current_company_id()` (`NULLIF(auth.jwt() ->> 'companyId', '')::UUID`).

| Table | Purpose & Key Columns | Constraints / Relationships |
| :--- | :--- | :--- |
| `companies` | Tenant root (`id`, `name`, `created_at`, `updated_at`) | Parent `1:N` (`ON DELETE CASCADE`) to all tenant-scoped tables. |
| `stores` | Physical outlets (`id`, `company_id`, `name`, `address`, `phone`, `is_default`) | FK `company_id -> companies(id)`. |
| `users` | Staff profiles (`id`, `company_id`, `store_id`, `firebase_uid`, `name`, `email`, `password_hash`, `pin_hash`, `pin_updated_at`, `auth_provider`, `role`, `mfa_enabled`, `is_active`, `failed_attempts`, `locked_until`) | `auth_provider IN ('FIREBASE','LOCAL_PIN')`; `role IN ('OWNER','MANAGER','CASHIER')`; `chk_users_identity_binding` enforces `firebase_uid` for Owner/Manager and `firebase_uid` or `pin_hash` for Cashier. |
| `refresh_tokens` | Centralized session revocation (`id`, `user_id`, `token_hash`, `expires_at`, `revoked`) | FK `user_id -> users(id)`. |
| `devices` | POS terminal binding (`id`, `company_id`, `store_id`, `device_fingerprint`, `device_name`, `registered_by`, `is_active`, `last_sync_at`) | `UNIQUE (company_id, device_fingerprint)`. |
| `categories` | Product categories (`id`, `company_id`, `name`) | FK `company_id -> companies(id)`. |
| `products` | Single-SKU catalog (`id`, `company_id`, `category_id`, `barcode`, `name`, `description`, `selling_price`, `min_stock`, `is_active`) | `selling_price >= 0`, `min_stock >= 0`; partial unique index `idx_products_company_barcode_active` on `(company_id, barcode) WHERE is_active = true AND barcode IS NOT NULL AND barcode <> ''`. Soft delete via `is_active = false`. |
| `cash_shifts` | Cashier shift & blind count (`id`, `company_id`, `store_id`, `user_id`, `start_cash`, `initial_cash` generated, `actual_cash`, `expected_cash`, `variance`, `opened_at`, `closed_at`, `status`) | `status IN ('OPEN', 'CLOSED')`. |
| `orders` | POS order header (`id`, `company_id`, `store_id`, `cashier_id`, `shift_id`, `device_id`, `invoice_number`, `total_amount`, `total_cogs`, `payment_method`, `payment_amount`, `change_amount`, `status`, `needs_review`, `void_reason`, `void_by`, `void_at`) | `status IN ('COMPLETED', 'VOIDED')`. |
| `order_items` | Order line items (`id`, `order_id`, `product_id`, `quantity`, `unit_price`, `subtotal`, `unit_cost_snapshot`) | `quantity > 0`; `product_id` has `ON DELETE RESTRICT`. Locks `unit_cost_snapshot` at sale time. |
| `inventory_ledger` | Append-only stock log (`id`, `company_id`, `store_id`, `product_id`, `order_id`, `user_id`, `change_type`, `quantity_change`, `unit_cost`, `notes`) | `change_type IN ('SALE', 'RESTOCK', 'ADJUSTMENT', 'VOID_REVERSAL')`; `unit_cost >= 0`. Real stock = `SUM(quantity_change)`. |
| `product_store_costs` | Moving Average HPP per store/product (`id`, `company_id`, `store_id`, `product_id`, `average_cost`, `last_restock_at`) | `average_cost >= 0`; `UNIQUE (store_id, product_id)`. |
| `audit_logs` | Immutable forensic trail (`id`, `company_id`, `user_id`, `action`, `entity`, `entity_id`, `details` JSONB) | Records price updates (`old_value`/`new_value`), `VOID_ORDER`, stock adjustments. |

### 7.2 Local Drift SQLite Tables (Mobile)
- `local_products`, `local_categories`, `local_cash_shifts`, `local_orders`, `local_order_items`, `sync_outbox` (stores `client_uuid` / `client_order_uuid` and sync state).

### 7.3 Supabase Storage Buckets
- `product-images` (public read, authenticated insert) — SKU photos.
- `receipts` (private) — audit receipt snapshots.

---

## 8. Business Logic & Core Flows

1. **Blind Shift Reconciliation:**
   - Open: Cashier enters `start_cash`.
   - Close: Cashier submits `actual_cash` without seeing system totals.
   - Server computes:
     - `expected_cash = initial_cash + SUM(cash orders) - SUM(cash voids)`
     - `variance = actual_cash - expected_cash`
2. **Moving Average Cost (HPP):**
   - Each `RESTOCK` sequentially recalculates `average_cost` in `product_store_costs` for `(store_id, product_id)`.
   - Each `order_items` row locks `unit_cost_snapshot` at transaction processing time so historical gross margin remains accurate if supplier prices change later.
3. **Append-Only Inventory & Conflict Detection:**
   - Stock is never mutated via `UPDATE`; all changes append to `inventory_ledger`.
   - If concurrent offline sales cause aggregate stock `< 0` upon sync, the transaction is **accepted** (never rejected after customer handoff) and flagged `needs_review = true` for Owner/Manager review.
4. **Order Void:**
   - Full-order reversal only (no partial item void), allowed only while the Order's `CashShift` is `OPEN` (blocked if `CLOSED`).
   - Marks order `VOIDED` with `void_by`, `void_at`, `void_reason`.
   - Appends `VOID_REVERSAL` to `inventory_ledger`, adjusts open shift `expected_cash` (if cash), and writes `VOID_ORDER` entry to `audit_logs`.
5. **Offline-First Batch Sync:**
   - `sync_worker.dart` listens to `connectivity_plus` and flushes up to **50 records/batch** via unified `POST /api/v1/sync/batch` envelope.
   - Server processes each batch in strict dependency order: **`shifts (OPEN)` -> `orders` -> `shifts (CLOSED)`** so `orders.shift_id` FKs never fail.
   - Each record runs inside a SQL `SAVEPOINT` for poison-pill isolation, returning per-record status: `accepted`, `duplicate` (idempotent UUID check), or `rejected`.
   - On `429` / `503`, client retries using **Exponential Backoff with Jitter**.

---

## 9. REST API Specification (`/api/v1/*`)

All client reads and writes go exclusively through the Express.js `/api/v1/*` gateway. Private endpoints require `Authorization: Bearer <Firebase_ID_Token>` (and `X-Device-Fingerprint` on mobile POS requests).

- **Health:** `GET /health` — Returns `{ status: "healthy", database: "connected", timestamp }`
- **Auth & Onboarding:**
  - `POST /api/v1/auth/onboard` — Atomic Owner + Company + default Store creation + Firebase Custom Claims (`companyId`, `storeId`, `role`)
  - `POST /api/v1/auth/logout` — Revoke server session / refresh state
- **Device Binding & Staff:**
  - `POST /api/v1/devices/pairing-codes` — Generate 15-min single-use 6-digit Pairing Code for a Store (MFA-verified Owner/Manager)
  - `POST /api/v1/devices/pair` — Pair POS device via 6-digit/QR code + `X-Device-Fingerprint`, returning scoped Device Token + Store info
  - `POST /api/v1/devices/bind` — Legacy/direct device binding (requires MFA-verified Owner/Manager). An unknown fingerprint is also registered automatically by the first authenticated owner/manager request, from verified claims.
  - `GET /api/v1/stores/:storeId/staff` — Download active store cashiers + Argon2id `pin_hash` for offline login
  - `GET /api/v1/users` | `POST /api/v1/users` | `PATCH /api/v1/users/:id`
- **Sync:**
  - `POST /api/v1/sync/batch` — Unified batch envelope (`shifts(OPEN)` -> `orders` -> `shifts(CLOSED)`) processed per record via SQL `SAVEPOINT` (`accepted`/`duplicate`/`rejected`), idempotent `client_order_uuid`, HPP & shift recalculation
- **Products & Categories:**
  - `GET /api/v1/products?updated_since=` — Incremental catalog sync
  - `POST /api/v1/products` | `PATCH /api/v1/products/:id` (audits price changes) | `DELETE /api/v1/products/:id` (soft delete)
  - `GET /api/v1/categories?updated_since=` | `POST /api/v1/categories` | `PATCH /api/v1/categories/:id`
- **Inventory:**
  - `GET /api/v1/inventory/stock?store_id=&updated_since=` — Aggregate real stock from `inventory_ledger`
  - `POST /api/v1/inventory/restock` — Append `RESTOCK` & recalculate Moving Average HPP
  - `POST /api/v1/inventory/adjustments` — Append `ADJUSTMENT` with `user_id` & `reason`
- **Orders, Shifts, Stores & Reports:**
  - `GET /api/v1/orders?store_id=&from=&to=` | `POST /api/v1/orders/:id/void` (full-order `VOIDED`, open shift only)
  - `GET /api/v1/shifts?store_id=&from=&to=`
  - `GET /api/v1/stores`
  - `GET /api/v1/reports/summary?store_id=` | `GET /api/v1/reports/needs-review`

### 9.3 Standard HTTP Error Handling
- `400` / `422`: Payload validation error (mapped to UI fields)
- `401`: Expired/invalid token (triggers auto-refresh via `getIdToken(true)` or `/auth/refresh`)
- `403`: Tenant isolation violation, inactive device, or missing TOTP MFA
- `409`: Version conflict or duplicate idempotency key
- `429` / `503`: Rate limited / unavailable (triggers Exponential Backoff with Jitter)

---

## 10. Verification & Seed Data

- **Database Seeder (`backend/npm run seed`):** Provisions 2 isolated demo tenants:
  1. **Kopi Kenangan Senja** (F&B — 2 outlets: Senopati & Dago, Owner, Manager, 2 Cashiers, 6 products)
  2. **Minimarket Berkah Jaya** (Retail — 1 outlet, Owner, Cashier, 8 products)
- **Schema & Pillar Suite (`backend/npm run test:pillars`):** Verifies `chk_users_identity_binding`, `uq_company_device_fingerprint`, cross-tenant RLS rejection (`public.current_company_id()`), append-only `inventory_ledger` stock math, and `order_items.unit_cost_snapshot` locking.
- **Integration Tests:** Dio `AuthInterceptor` 401 force-refresh, `/api/auth/onboard` & `/api/devices/bind`, Airplane Mode offline checkout + `client_order_uuid` idempotency, negative-stock `needs_review = true` flagging, and cross-tenant `403` enforcement.
