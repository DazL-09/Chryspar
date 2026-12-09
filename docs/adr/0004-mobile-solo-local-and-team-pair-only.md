---
status: accepted
---
# Mobile POS Modes: Solo UMKM (Local-Only + JSON Backup) vs Team Cashier (Pair-Only)

Mobile POS serves two distinct setups without mixing Owner/Manager back-office into the Cashier app: **Solo UMKM** (100% local-only on a single Device with JSON backup) and **Team Cashier** (Pair-Only to an existing Store via Web CMS). Owner and Manager back-office, business registration, staff management, and reporting live exclusively in Web CMS (`frontend/`).

## Context

Having both `0003-owner-signin-replaces-device-pairing.md` (Owner Firebase sign-in on Mobile) and `0003-cashier-pairing-code-and-pin-escalation.md` (Cashier pairing code) created conflicting Mobile auth flows (`SignInScreen`, `SignUpScreen`, `TotpFlow`, `AccountScreen`, `PairDeviceScreen`, and Manager `Reports` tab). Meanwhile:

- A **Team Cashier** Device should never require Firebase Email/Google sign-up or sign-in; a 6-digit / QR pairing code from Web CMS + Cashier PIN is faster and already hardened (`pairDeviceLimiter`, SHA-256 `chrdev_` Device token, `X-Device-Fingerprint`, 3-strike PIN escalation).
- A **Solo UMKM** Owner (single-person shop without a laptop or Web CMS) still needs to save Store data and edit Products/Inventory on one phone, without cloud, Firebase, or TOTP MFA overhead.

## Decision

1. **Remove Owner/Manager Auth & Back-Office from Mobile:**
   - Retire `SignInScreen`, `SignUpScreen`, `TotpFlow`, `AccountScreen`, and Manager `OwnerAnalyticsScreen` (Reports tab) from the Mobile flow.
   - Owner and Manager registration, login (Firebase + TOTP MFA), Staff PIN management, Pairing Code generation, and Reports stay in Web CMS (`frontend/`).

2. **First-Run Mode Selection (`SetupModeScreen`):**
   - `SplashScreen` routes configured Devices straight to `PinLockScreen` → `PosShell`.
   - Unconfigured Devices open `SetupModeScreen` with two paths:
     - **Solo UMKM (Local-Only):**
       - Setup collects Store Name, Owner Name, and a 6-digit local POS PIN (no Firebase, no TOTP, no cloud sync).
       - All Products, Categories, Stock adjustments, Cash Shifts, and Orders are stored in local Drift SQLite.
       - `InventoryScreen` unlocks local Product/Category CRUD and local Stock adjustments.
       - `MoreScreen` provides **JSON Export / Import Backup** for local data portability and recovery.
     - **Team Cashier (Sign In / Sign Up + Pair + Setup PIN):**
       - Routes to `SignInScreen` / `SignUpScreen` (Cashier Name, Email, Password + Firebase Email Verification link, or Google Sign-In — no Company/Store onboarding, no TOTP MFA).
       - Then `PairDeviceScreen` (6-digit or QR pairing code generated in Web CMS `POST /api/v1/devices/pairing-codes` → `POST /api/v1/devices/pair` with Firebase token), which auto-enrolls the Cashier in the Store (`role = CASHIER`) and routes to `SetupPinScreen` → `PinLockScreen` → `PosShell`.
       - `PinLockScreen` also offers **"Tambah / Daftar Kasir"** (`SignInScreen`) so a second Cashier can self-enroll on the same Store Device; re-pairing the same `storeId` preserves local Shifts, Orders, and `sync_outbox`.
       - `InventoryScreen` remains view-only; Orders and Cash Shifts sync via `sync_outbox` (`POST /api/v1/sync/batch`).
       - `MoreScreen` shows Store/Device status, **Re-pair Device** (`PairDeviceScreen`), and **Lock Screen** (`PinLockScreen`).

## Considered Options

- **Keep Firebase Sign-Up/Sign-In on Mobile for Cashiers:** Adds unnecessary friction and account management on shared Store Devices when Web CMS `StaffPage` + pairing code already handles Cashier enrollment.
- **Force Cloud Sync + Firebase + TOTP for Solo UMKM:** Too heavy for single-person UMKM operating offline on one phone.
- **Remove Solo UMKM from Mobile:** Forces every single-person shop to set up Web CMS first.

## Consequences

- `mobile/`: add `SetupModeScreen`, Solo local setup screen, local Mode state in `PinSecurityService` (`solo` vs `team`), local Product/Category/Stock CRUD in Drift/UI for Solo mode, and JSON export/import backup service; remove `SignInScreen`, `SignUpScreen`, `TotpFlow`, `AccountScreen`, and `OwnerAnalyticsScreen` from active navigation.
- `docs/adr/0003-owner-signin-replaces-device-pairing.md` is superseded by this ADR.
- `SPEC.md` updates Mobile auth/role sections to reflect Web CMS for Owner/Manager and Solo vs Team Pair-Only for Mobile.
