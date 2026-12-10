---
status: superseded by ADR-0006
---
# Owner-Managed Staff Login (No Pairing Codes), Simplified Mobile Entry, and Optional/Removed CMS TOTP Gate

Team POS Devices authenticate via Owner-provisioned staff credentials (`POST /api/v1/devices/login-bind`) or Firebase identity (`POST /api/v1/devices/resume`) with automatic `X-Device-Fingerprint` binding—removing 6-digit/QR pairing codes completely. Web CMS drops the mandatory TOTP MFA gate, and Mobile removes intermediate transition screens while adding direct `.json` file restore for Solo mode.

## Context

1. **Pairing codes added friction without extra safety:** Requiring Cashiers to generate a 6-digit/QR pairing code in Web CMS *and* sign in on Mobile created two separate steps when the Owner already creates staff accounts (`email` + `password`) in Web CMS `StaffPage`.
2. **Repeated re-pairing after logout/reinstall:** Previously, `SignInScreen` unconditionally routed to `PairDeviceScreen` even when `device_fingerprint` already belonged to the `company_id`.
3. **Transition screen bloat:** `SplashScreen` (2.2s delay), `SoloModeEntryScreen`, and `TeamModeEntryScreen` added 3 extra screens before reaching `SoloSetupScreen` or `SignInScreen`, and `PinLockScreen` blocked freshly logged-in cashiers right after `SetupPinScreen`.
4. **Mandatory TOTP MFA friction in Web CMS:** Forcing TOTP setup/verification (`requireMfa`) on every Owner/Manager login slowed down daily store and staff management.

## Decision

1. **Remove Code-Based Pairing (`POST /devices/pair`, `POST /devices/pairing-codes`):**
   - Retire `createPairingCode`, `pairDevice`, `PairDeviceScreen`, and CMS `PairingCodeModal`.
   - Only accounts provisioned by the Owner in Web CMS (`users`) can bind a Mobile POS Device.
   - **Email + Password (`POST /api/v1/devices/login-bind`, rate-limited):** verifies `users.email` + `password_hash`, automatically upserts `(company_id, device_fingerprint)` in `devices`, issues a `chrdev_` Device token, and returns Store + `needs_pin_setup`.
   - **Firebase / Google Sign-In (`POST /api/v1/devices/resume`, rate-limited + `authenticateFirebaseIdentity`):** looks up the active `users` row (`firebase_uid` or `LOWER(email)`), auto-binds the Device if registered, or returns `403 ACCOUNT_NOT_REGISTERED` if the Owner has not added that user in Web CMS.
   - After `SetupPinScreen` (or login when PIN already exists), Mobile routes directly into `PosShell`.

2. **Streamline Mobile Entry & Solo Restore:**
   - Remove `SplashScreen`, `SoloModeEntryScreen`, and `TeamModeEntryScreen`.
   - `main.dart` opens directly to `PinLockScreen` (when already configured) or `OnboardingScreen`.
   - `SetupModeScreen` routes **Solo** directly to `SoloSetupScreen` (supporting both new Store creation and direct `.json` file upload restore via `file_picker`) and **Team** directly to `SignInScreen`.

3. **Remove Mandatory TOTP MFA Gate in Web CMS & Backend:**
   - `assertMfaVerified` / `requireMfa` no longer blocks authenticated `OWNER` / `MANAGER` requests without `mfaVerified`.
   - Frontend `AuthContext` no longer forces MFA setup/verification redirects on login.

4. **Mobile Tablet Responsive Layout:**
   - `PosShell` switches to `NavigationRail` at width `>= 600dp` and Split-Screen Kasir (Catalog grid + embedded `BasketScreen`) at `>= 720dp`, with multi-column grids on `PosCatalogScreen`, `InventoryScreen`, `HistoryScreen`, and `HomeDashboardScreen`, plus `ResponsiveCenter` constraints on auth/setup/modal screens.

## Consequences

- `docs/adr/0003-cashier-pairing-code-and-pin-escalation.md` (pairing code section) and `docs/adr/0004-mobile-solo-local-and-team-pair-only.md` (Team Pair-Only + TOTP MFA + Splash/Entry screens) are superseded by this ADR.
- Owners must create staff accounts in Web CMS (`StaffPage`) before cashiers can log in on Mobile; self-service QR pairing is no longer available.
- `mobile/pubspec.yaml` adds `file_picker` for Solo `.json` file restore.
