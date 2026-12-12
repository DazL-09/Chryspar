# Spec: Currency Per Toko (Website CMS, Backend, Mobile Team & Solo)

- Status: Draft spec (belum diimplementasikan)
- Keputusan produk:
  1. Currency dipilih **per toko** (bukan hardcode global).
  2. Mendukung currency **0 desimal dan 2 desimal sekaligus** mengikuti minor unit ISO 4217, memakai library formatter bawaan: `Intl.NumberFormat` (JS/TS) dan paket `intl` (Dart) yang sudah dipakai kedua sisi.
  3. Mobile **solo** memilih currency sendiri saat setup (tidak ada server), mobile **team** menerima currency dari pairing.
  4. Nilai uang di database **tidak dikonversi**. Jumlah selalu disimpan sebagai integer minor unit (subunit terkecil). Ganti currency pada toko = operator meninjau ulang harga, tampilan ditafsir ulang. Tidak ada FX conversion.

## 1. Kondisi Saat Ini (bukti kode)

| Area | Kondisi |
|---|---|
| Backend | Tidak ada konsep currency sama sekali. Semua nominal `BIGINT` Rupiah tanpa desimal (`docs/../SPEC.md` §7.1), kolom `stores` tidak punya currency. |
| Frontend (Website CMS) | `formatRupiah()` hardcode `Intl.NumberFormat('id-ID', {currency: 'IDR'})` di `frontend/src/lib/utils.ts:10`, dipakai 63 tempat. Input `rupiah-input.tsx` hardcode prefix `Rp`, label `(Rp)` tersebar di ProductFormModal, ProductStockModal, ShiftsPage, ReportsPage, NeedsReviewPage. |
| Mobile | `CurrencyFormatter` hardcode `id_ID` + simbol `Rp ` + `decimalDigits: 0` dan grouping manual pemisah `.` di `mobile/lib/core/utils/currency_formatter.dart`. 31 callsite formatter, 20 string `Rp` hardcode (prefix input checkout/shift, chip nominal cepat Rp 50.000–500.000, label harga inventory, teks dummy onboarding). |
| Mobile solo | `solo_setup_view.dart` hanya menyimpan nama toko/owner/PIN via `setupSoloStore`. Tidak ada field currency di `storeInfo`, `TerminalIdentity` hanya memuat pajak (`tax_rate_bps`, `tax_mode`, `taxes`). |
| Preseden pola per-toko | Pajak per toko sudah jadi pola baku yang tinggal diikuti currency: kolom `stores.tax_rate_bps/tax_mode` (`backend/src/db/schema.sql:21-29`, gaya `ADD COLUMN IF NOT EXISTS`), validasi + insert/update di `storeController.ts`, dikirim di response pairing/onboard (`authController.ts:521`, `deviceController.ts:336`), di-parse mobile di `TerminalIdentity.fromStoreInfo` (`app_providers.dart`), snapshot per order di backend `syncService.ts:550`. |

## 2. Model Data & Aturan Minor Unit

1. Semua nominal tetap `BIGINT` **minor unit** (tidak ada perubahan tipe/kolom nominal di tabel mana pun):
   - Currency 0 desimal (IDR, JPY): 1 minor = 1 unit. `15000` tampil `Rp 15.000`.
   - Currency 2 desimal (USD, MYR, SGD, EUR): 1 minor = 1 sen. `15000` tampil `$150.00`.
   - Tampilan: `major = minor / 10^exponent`, fraction digit sebanyak `exponent` (0 atau 2 di fase 1; tabel data mendukung 3 untuk KWD/BHD bila kelak ditambah).
2. Sumber kebenaran exponent & locale per currency adalah tabel data di kode (bukan dari input user):
   - Frontend/Backend (TS): map `CURRENCY_EXPONENTS: Record<string, number>` + locale map, atau `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`. Rekomendasi: map eksplisit per currency yang diizinkan (deterministik lintas Node/browser).
   - Backend (Node) cukup tabel `Record<string, { exponent: number; locale: string }>` untuk validasi dan tidak perlu memformat uang.
   - Mobile (Dart): paket `intl` yang sudah ada — `NumberFormat.currency(locale: ..., symbol: ..., decimalDigits: exponent)`. Separator ribuan/desimal ditentukan locale, bukan hardcode `.`/`,`.
3. Currency yang diizinkan (allowlist fase 1):

   | Code | Locale | Exponent | Contoh format minor `15000` |
   |---|---|---|---|
   | IDR (default) | `id_ID` | 0 | `Rp 15.000` |
   | USD | `en_US` | 2 | `$150.00` |
   | MYR | `ms_MY` | 2 | `RM150.00` |
   | SGD | `en_SG` | 2 | `$150.00` |
   | EUR | `en_IE` | 2 | `€150.00` |
   | JPY | `ja_JP` | 0 | `￥15,000` |

   Code lain ditolak validasi backend (400). Penambahan currency baru = tambah baris di tabel allowlist ketiga sisi, tanpa migrasi skema.
4. Snapshot per transaksi: `orders` menyimpan `currency_code` saat order dibuat (mengikuti pola snapshot `tax_rate_bps/tax_mode` di `orders`, schema.sql:264), supaya receipt & laporan historis tetap tampil dalam currency aslinya walau setting toko kelak diganti. Baca lama tanpa snapshot = pakai currency toko/default IDR.

## 3. Backend

1. Skema (`backend/src/db/schema.sql`): `ALTER TABLE stores ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'IDR';` + `ALTER TABLE orders ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'IDR';` DB lama otomatis IDR, perilaku tampil tidak berubah.
2. `storeController.ts`: validasi `currency_code` terhadap allowlist (400 bila tidak dikenal, pola sama dengan validasi `tax_mode`). Sertakan di INSERT, UPDATE (`COALESCE`), dan RETURNING semua response store.
3. Response onboarding & pairing: sertakan `store.currency_code` persis seperti `tax_rate_bps/tax_mode` di `authController.ts` (`buildPairResponseData` dan onboarding) dan `deviceController.ts` (pair + bind reviewer). Mobile lama mengabaikan field tak dikenal — kompatibel mundur.
4. `syncService.ts`: saat order diterima, snapshot `currency_code` milik store ke kolom order (bersama snapshot pajak yang sudah ada). Nominal order tetap divalidasi integer ≥ 0 seperti sekarang; tidak ada validasi nominal terhadap currency.
5. Tidak ada endpoint baru. Tidak ada konversi nilai di mana pun.

## 4. Website CMS (Frontend)

1. `frontend/src/lib/utils.ts`:
   - Ganti implementasi `formatRupiah(val)`, `formatRupiahInput`, `parseRupiahInput` menjadi generik `formatMoney(minor, currencyCode)`, `formatMoneyInput`, `parseMoneyInput` berbasis `Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: exponent })`.
   - `formatRupiah` dipertahankan sebagai wrapper IDR (deprecated) agar 63 callsite existing tidak pecah sekaligus; migrasi bertahap per halaman.
   - Parse input: buang pemisah ribuan sesuai locale, terima separator desimal locale, kembalikan minor unit integer (digit desimal di-pad ke `exponent`). Input `150.5` pada USD = 15050 sen; pada IDR desimal diabaikan/dibulatkan ke 0.
2. Sumber currency aktif: store yang sedang dipilih di CMS (`currency_code` dari data store). Semua halaman yang menampilkan uang memakai currency store aktif; tidak ada currency global di frontend.
3. `rupiah-input.tsx` → generik: prefix = simbol currency aktif (`Intl` parts / map simbol), grouping & desimal mengikuti exponent. Rename komponen `MoneyInput` (alias lama boleh sementara).
4. Hardcoded `(Rp)` / `Rp 0` di ProductFormModal, ProductStockModal, ShiftsPage, ReportsPage, NeedsReviewPage: ganti dengan simbol/formatter currency aktif.
5. Settings toko di CMS: dropdown currency (allowlist fase 1 dengan nama currency) hanya muncul saat membuat store baru. Currency terkunci saat store dibuat (lihat §13); form edit menampilkan currency sebagai badge read-only, dan backend mengabaikan `currency_code` pada update store.

## 5. Mobile — Mode Team

1. `TerminalIdentity` (`app_providers.dart`): tambah field `currencyCode` (default `'IDR'`), di-parse dari `storeInfo['currency_code']` di `fromStoreInfo`. `completePairingSession` menyimpan `currency_code` dari response pairing ke `saveStoreInfo` (mengikuti pola `tax_rate_bps` yang sudah ada).
2. `CurrencyFormatter` (`currency_formatter.dart`): tidak lagi statis hardcode `Rp/id_ID/0`. Formatter dibangun dari currency aktif:
   - `format`/`formatBigInt`: ubah minor `BigInt` ke tampilan via `intl.NumberFormat.currency(locale, symbol, decimalDigits: exponent)` dengan nilai `minor / 10^exponent`. Nominal praktik POS < 2^53 minor unit sehingga konversi ke `num` aman; pertahankan jalur grouping manual hanya bila diperlukan untuk `BigInt` raksasa, dengan separator dari locale currency aktif (bukan `.` hardcode).
   - `parse`/`parseBigInt`: terima input tampilan user (termasuk separator locale), kembalikan minor unit.
   - Kompatibilitas: untuk IDR exponent 0, output harus identik dengan hari ini (`Rp 1.000`, `Rp 0`) — dijaga test snapshot.
3. Touchpoint hardcode yang diganti menjadi dinamis currency aktif:
   - Prefix input uang: checkout-dialog “uang diterima”, shift-modal modal awal, inventory “Harga Jual”.
   - Chip nominal cepat: denominasi per currency dari tabel konfigurasi (IDR: 50rb/100rb/200rb/500rb seperti sekarang; USD: $10/$20/$50/$100; JPY: ¥1.000/¥5.000/¥10.000; dst).
   - Dialog shift-modal `Buka Shift dengan Modal Rp 0?` dan label `Harga Jual (Rp)`: pakai simbol currency aktif.
   - Teks harga dummy di onboarding: boleh tetap IDR (layar contoh sebelum setup) — tandai sebagai cosmetic, bukan fungsional.
4. Receipt (PDF + share text) dan semua tampilan nominal lain sudah lewat `CurrencyFormatter` (31 callsite) — otomatis ikut currency aktif. Perhitungan pajak `computeTax` (bps atas minor unit) tidak berubah karena berbasis bps, bukan desimal.
5. Amount yang tersimpan di outbox/sync tetap integer minor unit — tidak ada perubahan payload sync selain snapshot currency di sisi backend.

## 6. Mobile — Mode Solo (scope khusus)

1. **Setup solo**: `solo_setup_view.dart` tambah field pemilih currency (dropdown allowlist fase 1, default IDR), disimpan lewat `PinSecurityService.setupSoloStore(..., currencyCode)` ke `storeInfo['currency_code']`. `TerminalIdentity` membacanya seperti mode team.
2. **Currency solo dikunci saat setup**: currency hanya dipilih sekali saat setup solo dan tidak dapat diganti dari pengaturan setelahnya. Alasan: mengganti di tengah jalan (setelah ada transaksi) akan menafsir ulang semua harga dan histori dengan angka minor unit yang sama — membingungkan dan rawan salah. Satu-satunya jalur mengganti adalah mengulang setup (hapus data) atau restore backup yang membawa currency sendiri.
3. **Backup JSON**: `json_backup_service.dart` menyertakan `currency_code` toko pada export; restore backup lama tanpa field tersebut default ke IDR. Restore backup dengan currency berbeda dari currency aktif saat ini: ikuti currency dari backup (sumber data dipulihkan utuh).
4. Solo tidak tersentuh pajak (`computeTax` selalu 0 untuk solo) — perubahan ini tidak mengubah itu.
5. Semua tampilan uang solo memakai `CurrencyFormatter` yang sama dengan mode team (satu jalur kode, beda sumber config), termasuk receipt PDF solo.

## 7. Semantik Data & Migrasi

1. **Tanpa konversi nilai di mana pun.** Minor unit yang tersimpan tidak berubah angka. Mengganti currency toko dari IDR ke USD membuat harga tersimpan `15000` tampil dari `Rp 15.000` menjadi `$150.00`. Ini disengaja dan diperingatkan di UI; SKILL issue implementasi tidak boleh menambahkan konversi FX diam-diam.
2. Database & backup lama: semua store/order/backup tanpa `currency_code` diperlakukan sebagai IDR exponent 0 — identik dengan perilaku hari ini.
3. Receipt & laporan historis memakai snapshot `orders.currency_code` (backend) / currency pada order lokal bila ada; order lokal solo mengikuti currency yang dikunci saat setup (poin 6.2), sehingga histori solo tidak pernah berubah currency kecuali lewat restore backup.

## 8. Acceptance Criteria

Backend:
- [ ] Migrasi menambah `stores.currency_code` & `orders.currency_code` default `IDR`; data lama tidak berubah tampilan.
- [ ] Create/update store menolak code di luar allowlist dengan 400; code valid tersimpan & ikut di semua response store.
- [ ] Response onboarding & pairing (termasuk bind reviewer) memuat `store.currency_code`.
- [ ] Order sync menyimpan snapshot currency store aktif.

Frontend (Website CMS):
- [ ] Store settings dapat memilih currency fase 1; pergantian memunculkan dialog peringatan non-konversi.
- [ ] Semua nominal di halaman yang memakai store aktif tampil dalam currency tsb (IDR: format lama persis; USD: `$150.00` dari 15000; JPY: `￥15,000`).
- [ ] Input uang CMS menerima & mengembalikan minor unit yang benar untuk exponent 0 dan 2 (termasuk input desimal di USD, tanpa desimal di IDR/JPY).

Mobile team:
- [ ] Setelah pairing, terminal menampilkan mata uang dari store. Tanpa field (backend lama) default IDR.
- [ ] `CurrencyFormatter` IDR menghasilkan output identik dengan sebelum perubahan (snapshot test).
- [ ] Prefix input, chip nominal cepat, label harga dinamis mengikuti currency; receipt PDF memakai currency yang benar.

Mobile solo:
- [ ] Setup solo meminta pilihan currency (default IDR) dan menyimpannya; terminal solo langsung memakai currency tsb di semua layar.
- [ ] Currency solo hanya bisa dipilih saat setup; tidak ada menu ganti mata uang di pengaturan solo, dan nominal tersimpan tidak berubah angka.
- [ ] Export backup memuat `currency_code`; restore backup lama (tanpa field) tetap berfungsi sebagai IDR.

## 9. Rencana Pengujian

- Backend: unit test validasi allowlist (400 untuk code tak dikenal, 200 untuk IDR/USD/JPY), schema default, pairing/onboarding payload mengandung `currency_code`, sync order men-snapshot currency.
- Frontend: unit test formatter untuk IDR/USD/JPY (format minor→tampilan dan parse tampilan→minor, round-trip); komponen MoneyInput.
- Mobile: unit test `CurrencyFormatter` per currency (termasuk snapshot kompatibilitas IDR `Rp 1.000`/`Rp 0` dan kasus minus); widget test solo setup menyimpan currency; test backup/restore dengan dan tanpa field currency.
- Verifikasi manual: pairing device ke store USD menampilkan `$` di katalog, checkout, shift, receipt; toko IDR tidak berubah sama sekali.

## 10. Di Luar Scope

- Konversi nilai/FX antar currency (termasuk migrasi harga antar currency).
- Multi-currency dalam satu toko, mata uang per produk, atau pembayaran dengan currency campuran.
- Payment gateway & QRIS dinamis (tetap QRIS statis Cash/QRIS seperti sekarang).
- Locale selain tabel fase 1 dan currency exponent 3 (didukung model data, belum diizinkan di UI).

## 11. Pertanyaan Terbuka

1. Daftar final currency fase 1 cukup 6 di atas, atau tambah MYR/SGD sudah termasuk — perlu konfirmasi produk sebelum implementasi.
2. Locale untuk EUR: `en_IE` (titik desimal) vs `de_DE` (koma desimal) — pilih satu, jangan mengikuti locale device.
3. Apakah pergantian currency toko perlu audit log (mengikuti pola `audit_logs` untuk perubahan pajak/harga)? Rekomendasi spec: ya, catat perubahan `currency_code` per store.

## 12. Usulan Pemecahan Tiket (untuk issue tracker)

1. Backend: kolom `currency_code` stores+orders, validasi allowlist, response store/pairing/onboarding, snapshot sync.
2. Frontend: formatter generik + MoneyInput, threading currency store aktif, selector di store settings + dialog peringatan, bersihkan hardcode `(Rp)`.
3. Mobile team: `TerminalIdentity.currencyCode`, pairing menyimpan currency, `CurrencyFormatter` dinamis per currency, prefix/chip/label dinamis.
4. Mobile solo: selector currency di solo setup (terkunci setelahnya), backup/restore membawa `currency_code`.
5. Test & verifikasi: unit test ketiga sisi (§9), snapshot kompatibilitas IDR, smoke test pairing store non-IDR.

## 13. Keputusan Lanjutan (grill): Wizard Setup Company -> Store, Kunci Currency CMS, Logo Company

Diputuskan lewat sesi grilling setelah spec awal terbit:

1. **Currency CMS terkunci saat store dibuat** — sama seperti solo (§6.2). Selector hanya di form buat store baru (termasuk langkah Store pada wizard); form edit hanya menampilkan badge read-only. Backend `updateStore` mengabaikan `currency_code` sepenuhnya. Store yang sudah ada sebelum fitur ini terkunci di IDR default migrasi.
2. **Halaman wizard baru `Setup Company -> Store`** menggantikan onboarding lama: route `/setup` khusus `needsOnboarding`, wajib selesai (tidak bisa skip), tombol kembali antar-langkah saja. RegisterPage dipangkas jadi nama/email/password; wizard mengumpulkan sisanya. LoginPage tidak lagi punya branch onboarding inline. Jalur Google tetap bisa menautkan password lewat field opsional di langkah Company bila belum punya password provider.
3. **Kontrak backend tetap atomik**: `POST /auth/onboard` diperluas menerima `logo_url`, `address`, `phone`, `currency_code`, `tax_rate_bps`, `tax_mode` dalam satu transaksi company + store pertama.
4. **Logo company**: kolom `companies.logo_url`; upload lewat endpoint media yang ada dengan folder baru `companies` (bucket publik `product-images`). Logo opsional di wizard (gagal upload = lanjut tanpa logo), dapat ditambah/diganti/dihapus kapan saja dari Account Settings CMS (`PATCH /auth/company/logo`, OWNER). Logo dikirim di response pairing/onboarding/sync-profile/`/auth/me` dan tampil di mobile team (header Home + lingkaran profil More). Mobile solo tidak berubah (ikon generik).
