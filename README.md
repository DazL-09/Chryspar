# Chryspar

**Sistem Mini ERP Ritel Hybrid (Multi-Tenant SaaS dengan Klien Offline-First) untuk UMKM.**

Chryspar menggabungkan tiga modul inti untuk operasional toko ritel dan F&B:
1. **Point of Sale (POS)** — Transaksi kasir 100% offline di SQLite lokal (`Drift`), pemindaian barcode kamera, pembayaran tunai & QRIS statis, serta struk digital PDF.
2. **Inventory Ledger** — Pencatatan stok append-only per `Store` untuk katalog single-SKU, kalkulasi otomatis **Moving Average Cost**, serta penandaan `needs_review` saat stok minus akibat transaksi offline paralel.
3. **Keuangan Operasional** — Rekonsiliasi **Cash Shift** dengan metode **Blind Count**, pembatalan pesanan penuh (**Void**) dengan jejak audit (`audit_logs`), dan laporan laba kotor.

---

## Arsitektur & Teknologi

- **Mobile App (`mobile/`)**: Flutter / Dart, Drift (SQLite offline + `sync_outbox`), `connectivity_plus`, `mobile_scanner`, `pdf` / `printing` / `share_plus`, `fl_chart`, Firebase Auth & Google Sign-In, serta verifikasi PIN kasir offline **Argon2id**.
- **Web CMS (`frontend/`)**: React + Vite + TypeScript, Tailwind CSS, Axios, Recharts, dan Firebase Auth (Email/Password + Google Sign-In + TOTP MFA).
- **Backend API (`backend/`)**: Node.js + Express.js (`/api/v1/*`), `firebase-admin` (Custom Claims & verifikasi token), `helmet`, `pg`, dan batch sync engine dengan SQL `SAVEPOINT`.
- **Database & Storage**: PostgreSQL 15+ (Supabase Cloud dengan Row Level Security / lokal Docker) serta bucket `product-images` & `receipts`.

---

## Fitur Keamanan & Integritas Data

- **Isolasi Multi-Tenant**: Seluruh kueri difilter berdasarkan `company_id` dari klaim JWT terverifikasi (`companyId`), didukung PostgreSQL RLS sebagai *defense-in-depth*.
- **OWASP ASVS Level 2**:
  - Kebijakan kata sandi minimal 12 karakter (atau ≥ 8 karakter dengan pengecekan kata sandi bocor).
  - Wajib **TOTP MFA** untuk peran `OWNER` dan `MANAGER`.
  - **Device Binding** (`X-Device-Fingerprint`) dan lockout otomatis setelah 5 kali gagal PIN kasir (cooldown 15 menit).
- **Ordered Batch Sync**: Antrean offline (`sync_outbox`, maks 50 record/batch) diproses berurutan `shifts (OPEN)` → `orders` → `shifts (CLOSED)` menggunakan `SAVEPOINT` per record dan idempotensi `client_order_uuid`.

---

## Cara Menjalankan

### 1. Docker Full Stack (PostgreSQL + Backend + Web CMS)
Menjalankan database PostgreSQL (`5432`) serta backend + Web CMS hasil build (`8000`):

```bash
docker compose up -d --build

# Opsional: isi data demo awal
docker compose exec app node dist/db/seed.js
```
- **API & Web CMS**: `http://localhost:8000`
- **Health Check**: `GET http://localhost:8000/health`

### 2. Mode Pengembangan Lokal (Hot Reload)

**Database:**
```bash
docker compose up -d db
```

**Backend (`backend/` — port `8000`):**
```bash
cd backend
cp .env.example .env
npm install
npm run migrate
npm run seed        # opsional
npm run dev
```

**Frontend Web CMS (`frontend/` — port `5173`):**
Atur konfigurasi Firebase pada `frontend/.env` (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID=chyrspar`, `VITE_FIREBASE_APP_ID`, `VITE_API_BASE_URL=http://localhost:8000/api/v1`):
```bash
cd frontend
npm install
npm run dev
```

**Mobile POS (`mobile/`):**
Pastikan Flutter SDK dan berkas konfigurasi Firebase (`google-services.json` / `GoogleServiceInfo.plist`) sudah tersedia:
```bash
cd mobile
flutter pub get
dart run build_runner build --delete-conflicting-outputs
flutter run
```
*(Untuk Android Emulator, atur `ApiConstants.defaultBaseUrl` ke `http://10.0.2.2:8000` sebelum build; lihat [DEPLOYMENT.md](DEPLOYMENT.md).)*

---

## Pengujian

Pastikan container database berjalan (`docker compose up -d db`), lalu jalankan suite verifikasi pilar backend:

```bash
cd backend
npm run test:pillars
```

---

## Dokumentasi Teknis

- [DEPLOYMENT.md](DEPLOYMENT.md) — Tutorial setup Firebase, Supabase, dan deployment Vercel (termasuk konfigurasi Firebase untuk mobile)
- [SPEC.md](SPEC.md) — Spesifikasi sistem lengkap
- [GLOSSARY.md](GLOSSARY.md) — Istilah domain kanonis
- [ADR-0001](docs/adr/0001-firebase-auth-express-gateway.md) — Firebase Auth + Express Gateway & Supabase RLS
- [ADR-0002](docs/adr/0002-append-only-ledger-needs-review.md) — Append-Only Inventory Ledger & `needs_review`
