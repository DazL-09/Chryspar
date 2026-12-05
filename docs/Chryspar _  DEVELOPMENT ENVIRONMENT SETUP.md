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

**[2  Development Environment Setup	3](#2-development-environment-setup)**

[2.1  Creating the Chryspar Flutter Project	3](#2.1-creating-the-chryspar-flutter-project)

[2.2  Installing Required Flutter Packages	3](#2.2-installing-required-flutter-packages)

[2.3  Organizing the Flutter Project Structure	3](#2.3-organizing-the-flutter-project-structure)

[2.4  Configuring Environment Variables	3](#2.4-configuring-environment-variables)

[2.5  Setting Up Express.js Backend and React Cloud CMS (PERN Stack)	4](#2.5-setting-up-express.js-backend-and-react-cloud-cms-\(pern-stack\))

[2.6  Configuring Local Drift SQLite and Offline PIN Security	4](#2.6-configuring-local-drift-sqlite-and-offline-pin-security)

[2.7  Creating and Configuring the Supabase PostgreSQL Project	4](#2.7-creating-and-configuring-the-supabase-postgresql-project)

[2.8  Configuring Custom JWT Authentication and Multi-Tenant Isolation	5](#2.8-configuring-custom-jwt-authentication-and-multi-tenant-isolation)

[2.9  Preparing REST API and Batch Sync Configuration	5](#2.9-preparing-rest-api-and-batch-sync-configuration)

[2.10  Testing Development Environment	5](#2.10-testing-development-environment)

#  

# **2  Development Environment Setup** {#2-development-environment-setup}

Bagian ini mendokumentasikan langkah persiapan lingkungan pengembangan (development environment) sistem hybrid Chryspar yang mencakup aplikasi mobile kasir (Flutter), layanan backend terpusat (Node.js/Express.js), basis data cloud (PostgreSQL pada Supabase), serta portal web back-office (React SPA). Seluruh tahapan dirancang agar dapat direproduksi secara konsisten oleh tim pengembang.

## **2.1  Creating the Chryspar Flutter Project** {#2.1-creating-the-chryspar-flutter-project}

Proyek aplikasi mobile kasir dan manajemen toko diinisialisasi menggunakan Flutter CLI dengan application ID unik (com.lilylac.chryspar) serta dukungan lintas platform. Verifikasi kesiapan SDK Flutter, Android Toolchain, dan emulator/perangkat fisik dilakukan terlebih dahulu menggunakan flutter doctor.

Perintah inisialisasi proyek Flutter:

```sh
flutter doctor -v
flutter create --org com.chryspar --project-name chryspar_pos chryspar_pos
cd chryspar_pos
flutter run
```

## **2.2  Installing Required Flutter Packages** {#2.2-installing-required-flutter-packages}

Dependensi utama dan dev-dependencies dipasang melalui flutter pub add sesuai kebutuhan arsitektur offline-first Chryspar:

* **State Management & Networking:** provider (manajemen state UI dan sesi), http / dio (komunikasi REST API ke Express.js), connectivity\_plus (deteksi status jaringan untuk memicu worker sinkronisasi outbox).

* **Local Database :** drift, sqlite3\_flutter\_libs, path\_provider, path, serta dev-dependencies drift\_dev dan build\_runner untuk code generation skema SQLite lokal dan tabel sync\_outbox.

* **Security & Authentication:** flutter\_secure\_storage dan crypto .

* **POS Hardware, Receipt & Analytics:** mobile\_scanner (pemindaian barcode single-SKU via kamera), pdf dan printing (pembuatan struk digital format PDF), share\_plus (pembagian resi digital ke WhatsApp/pesan instan), uuid (pembuatan client-side UUID untuk idempotensi sinkronisasi), serta fl\_chart (visualisasi grafik omzet dan laba kotor pada mode mobile).

Perintah instalasi paket utama dan generator:

```sh
flutter pub add provider dio connectivity_plus drift sqlite3_flutter_libs path_provider path flutter_secure_storage crypto mobile_scanner pdf printing share_plus uuid fl_chart
flutter pub add --dev drift_dev build_runner
dart run build_runner build --delete-conflicting-outputs
```

Artefak pubspec.yaml dan pubspec.lock wajib dikomit ke repositori Git untuk mengunci versi dependensi saat pengujian.

## **2.3  Organizing the Flutter Project Structure** {#2.3-organizing-the-flutter-project-structure}

Struktur direktori kode sumber di dalam folder lib/ dipisahkan berdasarkan tanggung jawab (separation of concerns) untuk memisahkan antarmuka pengguna, manajemen state, akses penyimpanan lokal Drift, layanan REST API, dan worker sinkronisasi latar belakang:

```
lib/
  main.dart
  core/
    config/          # Konfigurasi environment (--dart-define), base URL, dan konstanta timeout
    security/        # Utilitas salted hash PIN kasir, lockout counter, dan secure storage wrapper
    utils/           # Formatter mata uang (BIGINT Rupiah), generator UUID, dan helper tanggal
  data/
    local/           # Definisi tabel Drift SQLite (products, orders, cash_shifts, sync_outbox) & DAO
    remote/          # API client Express.js, interceptor Bearer JWT, dan handler refresh token
    repositories/    # Abstraksi sumber data lokal-pertama (offline-first repository pattern)
  models/            # DTO & model domain (Company, Store, User, Product, Order, CashShift)
  providers/         # ChangeNotifier state management (AuthProvider, PosProvider, ShiftProvider, SyncProvider)
  services/
    sync_worker.dart # Pemrosesan antrean sync_outbox ke POST /api/v1/sync/batch
    receipt_service.dart # Generator struk PDF dan integrasi share_plus
  screens/
    auth/            # Layar login Owner (Email/Password) & Kasir (Username/PIN 6-digit)
    shift/           # Layar Buka Shift (modal awal) & Tutup Shift (blind count kas fisik)
    pos/             # Layar utama POS Terminal, keranjang belanja, dan scanner barcode
    owner/           # Layar manajemen produk (CRUD SKU) & penyesuaian stok mobile
  widgets/           # Komponen UI reusable adaptif (smartphone portrait & tablet landscape split-view)
```

## **2.4  Configuring Environment Variables** {#2.4-configuring-environment-variables}

Konfigurasi lingkungan pada aplikasi klien maupun backend dipisahkan secara ketat dari kode sumber menggunakan variabel lingkungan dan berkas .env yang dikecualikan melalui .gitignore. Pada aplikasi Flutter, parameter publik seperti alamat endpoint Express.js REST API dan mode lingkungan disuntikkan saat kompilasi menggunakan mekanisme \--dart-define. Kredensial administratif database (DATABASE\_URL Supabase dengan hak akses penuh) serta JWT\_SECRET hanya disimpan pada server Express.js dan dilarang keras dibundel ke dalam berkas APK maupun bundle React.

Contoh menjalankan Flutter dengan \--dart-define:

```sh
flutter run \
  --dart-define=APP_ENV=development \
  --dart-define=API_BASE_URL=http://10.0.2.2:4000/api/v1 \
  --dart-define=SYNC_INTERVAL_SEC=30
```

Catatan: 10.0.2.2 digunakan pada Android Emulator untuk mengakses localhost mesin pengembang, sedangkan perangkat fisik pada jaringan lokal yang sama menggunakan alamat IP LAN host server Express.js.

## **2.5  Setting Up Express.js Backend and React Cloud CMS (PERN Stack)** {#2.5-setting-up-express.js-backend-and-react-cloud-cms-(pern-stack)}

Selain aplikasi mobile Flutter, ekosistem Chryspar terdiri dari layanan backend Node.js/Express.js sebagai gerbang tunggal transaksi data dan portal web React SPA (Vite) untuk back-office Owner:

1. **Inisialisasi Backend REST API (chryspar-api):** Backend dibangun menggunakan Node.js dan Express.js dengan pustaka pg (node-postgres) atau ORM untuk koneksi ke PostgreSQL Supabase, jsonwebtoken dan bcryptjs untuk autentikasi dan hashing kredensial, zod untuk validasi skema payload batch sync, serta cors dan helmet untuk keamanan HTTP.

```sh
mkdir chryspar-api && cd chryspar-api
npm init -y
npm install express pg cors helmet dotenv jsonwebtoken bcryptjs zod uuid
npm install --save-dev nodemon
```

Konfigurasi variabel lingkungan backend pada berkas .env (tanpa menyertakan nilai rahasia asli pada repositori):

```
PORT=4000
NODE_ENV=development
DATABASE_URL=postgresql://postgres.[PROJECT_REF]:[DB_PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
JWT_ACCESS_SECRET=YOUR_ACCESS_TOKEN_SECRET
JWT_REFRESH_SECRET=YOUR_REFRESH_TOKEN_SECRET
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
```

2. **Inisialisasi React Cloud CMS (chryspar-cms):** Portal web Owner dibangun menggunakan Vite \+ React \+ TypeScript, Tailwind CSS untuk tata letak responsif, Axios/Fetch untuk konsumsi REST API Express.js, serta Recharts untuk visualisasi grafik omzet, HPP, dan laba kotor.

```sh
npm create vite@latest chryspar-cms -- --template react-ts
cd chryspar-cms
npm install axios react-router-dom lucide-react recharts
```

Konfigurasi berkas .env pada React CMS:

```
VITE_API_BASE_URL=http://localhost:4000/api/v1
```

## **2.6  Configuring Local Drift SQLite and Offline PIN Security** {#2.6-configuring-local-drift-sqlite-and-offline-pin-security}

Untuk menjamin ketersediaan operasional 100% tanpa koneksi internet, aplikasi mobile menyiapkan dua komponen penyimpanan lokal:

1. **Skema Basis Data Drift SQLite:** Mengonfigurasi tabel lokal local\_products, local\_categories, local\_cash\_shifts, local\_orders, local\_order\_items, dan sync\_outbox di dalam app\_database.dart. Seluruh nominal moneter disimpan dalam tipe integer (Int64 / BIGINT) untuk mencegah galat pembulatan floating-point, dan setiap transaksi lokal menghasilkan client\_uuid sebelum masuk ke sync\_outbox.

2. **Keamanan PIN Kasir Offline:** Saat kasir pertama kali berhasil login secara daring melalui POST /api/v1/auth/login, aplikasi menyimpan hash PIN 6-digit (menggunakan SHA-256 \+ salt acak per perangkat) ke dalam FlutterSecureStorage. Mekanisme counter kegagalan lokal diterapkan untuk mengunci akses login kasir sementara setelah 5 kali percobaan PIN yang salah secara beruntun.

## **2.7  Creating and Configuring the Supabase PostgreSQL Project** {#2.7-creating-and-configuring-the-supabase-postgresql-project}

Proyek basis data cloud dibuat pada platform Supabase dengan memilih region terdekat guna meminimalkan latensi sinkronisasi batch. Setelah proyek aktif:

1. Mengekstrak string koneksi PostgreSQL dari menu Project Settings \> Database untuk dikonfigurasi pada backend Express.js.

2. Mengeksekusi skrip migrasi DDL untuk membentuk seluruh tabel relasional inti sesuai rancangan ERD: companies, stores, users, refresh\_tokens, categories, products, product\_store\_costs, cash\_shifts, orders, order\_items, inventory\_ledger, dan audit\_logs.

3. Mengaktifkan Row Level Security (RLS) pada seluruh tabel publik dan membatasi akses klien langsung ke PostgREST, sehingga seluruh mutasi data wajib melalui validasi logika bisnis, perhitungan Moving Average HPP, dan SQL savepoint pada backend Express.js.

## **2.8  Configuring Custom JWT Authentication and Multi-Tenant Isolation** {#2.8-configuring-custom-jwt-authentication-and-multi-tenant-isolation}

Berbeda dengan arsitektur klien-ke-BaaS langsung, Chryspar menerapkan autentikasi terpusat berbasis Custom JWT :

1. **Payload Claims & Penerbitan Token:** Saat Owner (Email \+ Password) atau Kasir terautentikasi melalui POST /api/v1/auth/login, server menerbitkan Access Token JWT yang memuat klaim identitas terverifikasi: user\_id, company\_id, store\_id, dan role (OWNER atau CASHIER).

2. **Middleware Isolasi Multi-Tenant:** Setiap permintaan ke endpoint privat (/api/v1/\*) melewati middleware verifikasi JWT dan RBAC pada Express.js. Nilai company\_id dan store\_id diekstrak secara eksklusif dari token JWT yang telah terverifikasi—bukan dari parameter body atau query klien—untuk mencegah kebocoran data lintas tenant.

## **2.9  Preparing REST API and Batch Sync Configuration** {#2.9-preparing-rest-api-and-batch-sync-configuration}

Lapisan komunikasi HTTP pada aplikasi mobile dan web dikonfigurasi secara terpusat di luar komponen antarmuka:

1. **HTTP Interceptor & Pembaruan Token Otomatis:** Klien HTTP menyisipkan header Authorization: Bearer \<access\_token\> pada setiap permintaan. Apabila server merespons dengan status HTTP 401 Unauthorized akibat kedaluwarsa access token, interceptor secara otomatis memanggil POST /api/v1/auth/refresh menggunakan refresh token yang tersimpan di secure storage, lalu mengulang permintaan awal tanpa memutus sesi kasir.

2. **Konfigurasi Worker Batch Sync (POST /api/v1/sync/batch):** Worker latar belakang memantau perubahan konektivitas jaringan dan mengirimkan antrean record dari tabel sync\_outbox secara bertahap (maksimal 50 record per batch). Server Express.js memproses setiap record di dalam blok transaksi dengan SQL SAVEPOINT dan mengembalikan status granular (accepted, duplicate, atau rejected) agar aplikasi mobile hanya menandai record yang berhasil diproses sebagai tersinkronisasi.

## **2.10  Testing Development Environment** {#2.10-testing-development-environment}

Validasi kesiapan seluruh lingkungan pengembangan dilakukan melalui rangkaian pengujian integrasi dasar sebelum masuk ke tahap implementasi fitur penuh, dengan mendokumentasikan bukti eksekusi aktual:

1. **Validasi Mobile & Database Lokal:** Menjalankan flutter doctor tanpa galat pada toolchain target, memverifikasi hasil code generation Drift (\*.g.dart), menjalankan aplikasi pada emulator/perangkat Android, serta menguji penyimpanan transaksi dummy ke SQLite lokal dalam mode pesawat (airplane mode).

2. **Validasi Backend Express.js & Koneksi Supabase:** Menjalankan server pengembangan (npm run dev), menguji endpoint kesehatan sistem dan registrasi atomik POST /api/v1/auth/register-owner, serta memverifikasi terbentuknya record companies, stores, dan users di dashboard PostgreSQL Supabase.

3. **Validasi Siklus Autentikasi & Sinkronisasi Batch:** Menguji login Owner dan Kasir (POST /api/v1/auth/login), pengiriman payload uji ke POST /api/v1/sync/batch dengan header Bearer JWT, serta memastikan isolasi tenant menolak akses lintas company\_id dengan status HTTP 403/404.

[image1]: <data:image/png;base64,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>