# Chryspar — Firebase & Vercel Setup Tutorial

A hands-on walkthrough that takes a fresh machine to:

- **Firebase** — owner authentication (Email/Password + Google), with the TOTP second factor handled by the Chryspar backend.
- **Supabase** — PostgreSQL, RLS and the Storage buckets.
- **Vercel** — two projects from this repo:
  - `chryspar-api` → Root Directory `backend/` (Express as a serverless function)
  - `chryspar-web` → Root Directory `frontend/` (Vite SPA)
- **Flutter mobile POS** — built against the Firebase project and the deployed API.

Budget roughly 45 minutes. Each step ends with a **Checkpoint**; do not continue until it passes.

> Two Vercel projects is the reliable way to run Express on Vercel. A single project
> mixing Express + Vite static builds is fragile, and it keeps the API and the SPA
> independently deployable.

---

## 0. Prerequisites

| Requirement | Why |
| --- | --- |
| A GitHub account with access to this repository | Vercel deploys from git |
| Firebase, Supabase and Vercel accounts (free tiers are enough) | The three services |
| Node.js **22** and npm | Backend build and scripts (`backend/package.json` pins `22.x`) |
| Flutter SDK (Dart 3.13+) and a device/emulator | Mobile client, Step 6 |
| `jq` | Minify the Firebase service-account JSON |
| `keytool` (ships with a JDK) | Android SHA-1 fingerprint for Google Sign-In |
| Optional: `vercel` CLI, `firebase-tools`, `flutterfire_cli` | Scriptable alternatives to the dashboards |

Nothing is deployed until Step 4. Firebase and Supabase are free to set up.

### What is already wired in the repo

| File | Purpose |
| --- | --- |
| `backend/api/[...all].ts` | Vercel serverless entry; forwards `/api/*` to the Express app |
| `backend/vercel.json` | Function config (`maxDuration`, `memory`) + `/health` rewrite |
| `backend/src/index.ts` | Skips `app.listen()` and migrations when `VERCEL=1` |
| `backend/src/services/firebaseAuthService.ts` | `FIREBASE_AUTH_MODE=firebase` verifies real Firebase ID tokens |
| `backend/src/services/totpService.ts`, `authController.ts` | TOTP enrolment/challenge stored in `users.totp_secret` |
| `backend/src/db/schema.sql` | All tables, RLS helper and storage buckets |
| `backend/.env.example`, `frontend/.env.example` | Environment variable reference |
| `frontend/src/config/firebase.ts` | Reads `VITE_FIREBASE_*` at build time |
| `frontend/vercel.json` | SPA rewrite `/(.*)` → `/index.html` |

Secrets are **never committed** — `.env` is gitignored. On Vercel they live in the dashboard.

---

## 1. Firebase project

The code defaults to the project id **`chyrspar`** (note the spelling — it is not
`chryspar`). You can use a different project, but then set `FIREBASE_PROJECT_ID`,
`VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` and
`mobile/lib/core/auth` config consistently.

### 1.1 Create the project

1. Open the [Firebase Console](https://console.firebase.google.com/) → **Add project**.
2. Project id: `chyrspar` → continue. Google Analytics is optional; this app does not use it.
3. Wait for provisioning, then stay in the project.

### 1.2 Enable the sign-in methods

1. **Build → Authentication → Get started**.
2. **Sign-in method → Email/Password** → Enable → Save.
3. **Sign-in method → Google** → Enable → pick a support email → Save.

TOTP needs no Firebase upgrade: Chryspar stores the owner's TOTP secret in
`users.totp_secret` and verifies codes through `POST /api/v1/auth/mfa/setup` and
`/auth/mfa/verify`, so any authenticator app (Google Authenticator, Authy, 1Password)
works and Identity Platform is not required.

### 1.3 Authorized domains

**Authentication → Settings → Authorized domains** already lists `localhost`.
Leave it for now; Step 5 adds your Vercel domain. Email/Password and Google sign-in
both fail with `auth/unauthorized-domain` on an unlisted host.

### 1.4 Register the Web app (for the web CMS)

1. **Project settings (gear) → General → Your apps → Web (`</>`)**.
2. Nickname `chryspar-web`, **do not** enable Hosting, register the app.
3. Copy the config values — you will paste these into Vercel in Step 5 and into
   `frontend/.env` for local development:

   ```js
   apiKey:            "AIza..."
   authDomain:        "chyrspar.firebaseapp.com"
   projectId:         "chyrspar"
   appId:             "1:1234567890:web:abcdef"
   ```

### 1.5 Register the Android app (for the mobile POS)

1. **Project settings → General → Your apps → Android (`</>`)**.
2. Android package name: `com.chryspar.chryspar_mobile` — it must match
   `applicationId` in `mobile/android/app/build.gradle.kts`.
3. App nickname `chryspar-mobile`. **Debug signing certificate SHA-1** is optional
   at registration; add it now so Google Sign-In works:
   ```bash
   keytool -list -v -alias androiddebugkey \
     -keystore ~/.android/debug.keystore \
     -storepass android -keypass android | grep SHA1
   ```
   Paste the SHA-1 into **Project settings → Your apps → chryspar-mobile → Add fingerprint**.
   For release builds add the release keystore's SHA-1 too.
4. Download `google-services.json` and place it at `mobile/android/app/google-services.json`.

### 1.6 Register the iOS app (only if you ship iOS)

1. **Project settings → Your apps → Add app → iOS**.
2. Bundle ID: use the one in `ios/Runner.xcodeproj` (Xcode → Runner → General →
   Bundle Identifier); register it exactly.
3. Download `GoogleService-Info.plist` into `mobile/ios/Runner/`, then confirm the
   `REVERSED_CLIENT_ID` value also appears as a URL scheme in
   `mobile/ios/Runner/Info.plist`, otherwise Google Sign-In returns to a blank screen.

### 1.7 Create the service account (backend credentials)

1. **Project settings → Service accounts → Generate new private key** → download the JSON.
2. Minify it to one line for the Vercel environment variable:
   ```bash
   jq -c . ~/Downloads/chyrspar-firebase-adminsdk-xxxxx.json > /tmp/firebase-sa.json
   wc -c /tmp/firebase-sa.json   # ~2-3 KB; fine for an env var
   ```
3. Store it somewhere safe. Never commit it; never paste it into chat.

**Checkpoint:** Authentication shows Email/Password and Google enabled, the Web app
exists, `google-services.json` is in `mobile/android/app/`, and the service-account
JSON is minified.

---

## 2. Database (Supabase)

1. [Supabase Dashboard](https://supabase.com/dashboard) → **New project** → region
   **`ap-southeast-1` (Singapore)** for proximity to Vercel's `sin1`.
2. **Project Settings → Database → Connection string (URI)**:
   - For Vercel serverless use the **Transaction Pooler**, port **`6543`**:
     ```
     postgresql://postgres.[PROJECT_REF]:[DB_PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
     ```
   - Keep `?sslmode=require` when Supabase shows it.
3. **Authentication → Sign In / Providers → Third-Party Auth → Add Provider → Firebase**
   → project id `chyrspar`. This lets RLS read the Firebase claims.
4. **SQL Editor → New query** → paste the entire contents of
   `backend/src/db/schema.sql` → **Run**. It creates the tables, the RLS helper
   `public.current_company_id()`, and the `product-images` + `receipts` buckets.
5. **Project Settings → API** → copy `SUPABASE_URL`
   (`https://[PROJECT_REF].supabase.co`) and the `service_role` key.

> Migrations do **not** run on Vercel (cold starts must stay fast), so `schema.sql`
> is applied by hand here for the initial setup. Re-running `schema.sql` is idempotent
> (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).

### Automated migrations (GitHub Actions)

`.github/workflows/migrate.yml` runs `npm run migrate` in `backend/` on every push to
`main` touching `backend/src/db/**` (and via manual `workflow_dispatch`).

1. Open GitHub **Settings → Secrets and variables → Actions → New repository secret**.
2. Add **`DATABASE_URL`** using the Supabase PostgreSQL connection string (direct or
   session pooler URI with `?sslmode=require`).

**Checkpoint:** the SQL editor reports success and **Table Editor** lists the
Chryspar tables.

---

## 3. Deploy the API (`chryspar-api`)

### 3.1 Import the repository

1. [Vercel dashboard](https://vercel.com/new) → import `DazL-09/Chryspar`.
2. Configure:
   - **Project Name**: `chryspar-api`
   - **Root Directory**: `backend` (Edit → select the folder)
   - **Framework Preset**: `Other`
   - **Build Command**: leave the default — Vercel compiles `api/[...all].ts`
   - **Output Directory**: leave empty

### 3.2 Environment variables

Add these for **Production and Preview**:

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase Transaction Pooler URI (port `6543`) |
| `JWT_SECRET` | long random string, e.g. `openssl rand -hex 32` |
| `JWT_REFRESH_SECRET` | a different long random string |
| `FIREBASE_PROJECT_ID` | `chyrspar` |
| `FIREBASE_AUTH_MODE` | `firebase` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | the minified service-account JSON from Step 1.7 |
| `SUPABASE_URL` | `https://[PROJECT_REF].supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key |

`SUPABASE_*` is not optional on Vercel: without it, product-image uploads fall back
to a local `/uploads` directory that serverless functions discard.

### 3.3 Deploy and verify

Press **Deploy**, then:

```bash
curl https://chryspar-api.vercel.app/health
# {"status":"healthy","database":"connected","timestamp":"..."}

curl https://chryspar-api.vercel.app/api/v1/health
# same body
```

Optionally set **Settings → Functions → Region** to `Singapore (sin1)`.

**Checkpoint:** `/health` returns `database: connected`. Anything else means the
pooler URI is wrong (see Troubleshooting).

---

## 4. Deploy the web CMS (`chryspar-web`)

1. **Add New Project** → import the **same** repository again.
2. Configure:
   - **Project Name**: `chryspar-web`
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Environment variables (Vite inlines them at build time, so redeploy after changing):

   | Key | Value |
   | --- | --- |
   | `VITE_API_BASE_URL` | `https://chryspar-api.vercel.app/api/v1` |
   | `VITE_FIREBASE_API_KEY` | Firebase web `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `chyrspar.firebaseapp.com` |
   | `VITE_FIREBASE_PROJECT_ID` | `chyrspar` |
   | `VITE_FIREBASE_APP_ID` | Firebase web `appId` |

4. **Deploy**. SPA routing comes from `frontend/vercel.json`.

**Checkpoint:** `https://chryspar-web.vercel.app/login` loads, and registering an
account creates a Firebase user (Authentication → Users).

---

## 5. Finish the Firebase ↔ Vercel wiring

1. **Authentication → Settings → Authorized domains → Add domain**:
   `chryspar-web.vercel.app` (plus any custom domain). Without this, Google sign-in
   and email-link flows fail on the deployed site.
2. Open the deployed site → register or sign in → complete onboarding.
3. Open **Authentication → Users** and confirm the new user, then confirm the
   backend set custom claims by checking a `GET /api/v1/auth/me` response (company,
   stores, role).
4. Upload a product image and confirm the URL starts with
   `https://[PROJECT_REF].supabase.co/storage/v1/object/public/product-images/`.
5. Watch the browser console for CORS errors on the first authenticated request
   (the backend enables CORS globally).

---

## 6. Connect the Flutter mobile POS

The app runs PIN-only when Firebase is missing, so this step is what actually turns
on owner sign-in.

### 6.1 Generate the Firebase config

```bash
dart pub global activate flutterfire_cli
cd mobile
flutterfire configure --project=chyrspar --platforms=android,ios
```

It writes `mobile/lib/firebase_options.dart` and downloads the platform config
files. `main.dart` calls `Firebase.initializeApp()` with no arguments, which uses
the native `google-services.json` / `GoogleService-Info.plist` — so Android and iOS
work without code changes.

For desktop or web targets, pass the generated options instead:

```dart
import 'firebase_options.dart';

await Firebase.initializeApp(
  options: DefaultFirebaseOptions.currentPlatform,
);
```

The `firebase_core` / `firebase_auth` versions in `pubspec.yaml` are already
compatible; let `flutterfire configure` add optional packages only if you want them.

### 6.2 Point the app at the deployed API

The app stores the API origin in secure storage on first sign-in, falling back to a
compile-time constant. Pairing used to ask for it; now you set it once:

`mobile/lib/core/constants/api_constants.dart`

```dart
static const String defaultBaseUrl = 'https://chryspar-api.vercel.app';
```

Use `http://10.0.2.2:8000` for the Android emulator against a local backend, and
`http://localhost:8000` for Linux desktop or iOS simulator. Set it **before**
building, because the value is persisted the first time an owner signs in.

### 6.3 Run it

```bash
cd mobile
flutter pub get
dart run build_runner build --delete-conflicting-outputs
flutter run
```

First run on a fresh install:

1. Splash routes to **Sign In** (the terminal has no owner session yet); use its
   "Belum punya akun? Daftar bisnis" link to reach **Sign Up**.
2. Fill in owner name, business name, optional outlet, email and password. One
   submit creates the Firebase account, onboards the business through
   `POST /auth/onboard`, and opens the TOTP enrolment screen.
3. Add the offered `otpauth://` secret to an authenticator app and enter a code.
   The terminal then reaches the PIN lock. A verification email is also sent;
   verifying it is recommended but is not required to sign in.
4. Choose a cashier and enter the 6-digit PIN. The POS works offline from here.

> **Known gap on a virgin terminal:** the lock screen lists only cashiers cached in
> secure storage, and the download of staff, PIN hashes and catalogue lives in
> **Perangkat & Outlet**, which is currently reachable only from **More** after a
> cashier session exists. A brand-new install therefore has no cashier to pick
> until that screen is opened once. Binding, staff download and the move-to-another-
> outlet flow all work from there; a follow-up should expose the screen from the lock
> screen too.

**Checkpoint:** after sign-up the terminal shows the real outlet on the lock screen,
and after sign-out + relaunch it still does.

---

## 7. Run locally against real Firebase (optional)

**Backend** (`backend/.env`):

```bash
cp .env.example .env
# set DATABASE_URL (local Docker Postgres is fine), FIREBASE_PROJECT_ID=chyrspar,
# FIREBASE_AUTH_MODE=firebase and FIREBASE_SERVICE_ACCOUNT_JSON=<minified JSON>
npm install && npm run migrate && npm run dev
```

**Web CMS** (`frontend/.env`):

```bash
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=chyrspar.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=chyrspar
VITE_FIREBASE_APP_ID=...
npm install && npm run dev
```

`localhost` is an authorized domain by default, so both sign-in methods work.
For the mobile client, point `defaultBaseUrl` at your machine (or `10.0.2.2` on the
Android emulator) and rebuild.

To run the whole stack locally instead:

```bash
docker compose up -d --build
docker compose exec app node dist/db/seed.js   # demo data
curl http://localhost:8000/health
```

Docker defaults to mock auth because no Firebase credentials are passed. To exercise
real Firebase there, add `FIREBASE_AUTH_MODE=firebase` and
`FIREBASE_SERVICE_ACCOUNT_JSON` to `docker-compose.yml`, and pass the `VITE_FIREBASE_*`
values as build args in the `Dockerfile` frontend stage.

---

## 8. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `401` on every API call; logs mention mock | `FIREBASE_AUTH_MODE` must be `firebase` (or `production`) and `FIREBASE_SERVICE_ACCOUNT_JSON` must be valid, single-line JSON. |
| `ECONNREFUSED`, `too many clients`, or connection timeouts | Use the Transaction Pooler on port `6543` for Vercel, not the direct `5432` host. |
| `relation "..." does not exist` | Run `backend/src/db/schema.sql` in the Supabase SQL editor; migrations do not run on Vercel. |
| Uploaded product image disappears | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` missing → ephemeral local `/uploads` fallback. |
| `auth/unauthorized-domain` or `invalid or expired token` right after login | Add the Vercel/custom domain in Firebase **Authorized domains**, then reload. |
| Google Sign-In fails on Android with `ApiException: 10` | The build's SHA-1 is not registered on the Firebase Android app (debug and release keystores differ). |
| Google Sign-In returns to a blank page on iOS | `REVERSED_CLIENT_ID` is missing from the URL schemes in `Info.plist`. |
| Mobile app starts straight at the PIN lock / no owner login | `Firebase.initializeApp()` failed: `google-services.json` or `GoogleService-Info.plist` is missing or the package/bundle id does not match. |
| Mobile app talks to `localhost` after deploy | `ApiConstants.defaultBaseUrl` was not changed before the build, or an old server URL is cached in secure storage — reinstall or clear app data. |
| Function timeout during a large sync | Raise `maxDuration` in `backend/vercel.json` (plan-dependent). |
| `chyrspar` vs `chryspar` | The Firebase project id is **`chyrspar`**; keep `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*` and the Flutter config consistent. |
