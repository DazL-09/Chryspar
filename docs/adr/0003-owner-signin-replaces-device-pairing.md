---
status: superseded by ADR-0004
---
# Owner Sign-In Replaces the Pairing Ceremony, and Logout Keeps the Outlet Bound

> **Superseded:** Replaced by [ADR-0004](0004-mobile-solo-local-and-team-pair-only.md) and [ADR-0003 (Cashier Pairing)](0003-cashier-pairing-code-and-pin-escalation.md). Mobile no longer hosts Owner/Manager Firebase sign-in or TOTP MFA.

## Context

The mobile terminal currently starts with a pairing ritual (`SetupScreen`): enter the
server URL, sign in as OWNER/MANAGER with Firebase email, verify TOTP MFA, then
`POST /api/v1/devices/bind` with the device fingerprint, download staff PIN hashes and
catalog, cache a device token and store info, and only then reach the PIN screen.

Two problems follow from that:

1. Pairing is a second, product-specific login that duplicates owner sign-in. Every
   reinstall or terminal swap requires the full ceremony before a cashier can work.
2. `FirebaseAuthRepository.logout()` calls `pinSecurityService.clearAll()` and
   `database.clearLocalSessionData()`. That deletes store info, device token, cached
   cashier PIN hashes, catalog, orders and outbox. The outlet name reverts to
   `Outlet`, and the PIN screen can no longer authenticate anyone. The backend
   `devices` row is untouched, so the binding did not change on the server; it was
   deleted locally.

The product wants one flow: Splash -> Sign In / Sign Up -> Account -> PIN -> Home, with
the backend as the single source of truth for identity. Auth stays on Firebase
(ADR-0001); only the device-pairing step and the logout blast radius change.

## Decision

1. **Remove the pairing UI and its steps.** No server-URL entry, no explicit "Pairing &
   Unduh Data" action, no `devices/bind` call triggered by an operator. The API base URL
   comes from build configuration (`ApiConstants.defaultBaseUrl` / `--dart-define`).

2. **Keep the device registry and its enforcement.** `devices`,
   `X-Device-Fingerprint` and `requireBoundDevice` stay. A device is registered
   automatically and idempotently on the first authenticated OWNER/MANAGER request from
   a fingerprint that is not yet recorded for that company/store. The server derives
   company and store from the verified Firebase claims, never from client-supplied ids
   in that path. Owner-initiated `POST /devices/bind` remains available for
   provisioning and for binding a device to another store.

3. **Flow:** paired terminal -> Splash -> PIN -> Home. Unpaired terminal or first run ->
   Splash -> Sign In / Sign Up -> Account (terminal status) -> PIN -> Home. Cashier PIN
   login does not need the owner session once PIN hashes are cached.

4. **Logout clears the owner session only.** `FirebaseAuthRepository.logout()` revokes the
   server session and clears the cached Firebase token plus the in-memory cashier state.
   It must not delete store info, device fingerprint/registration, catalog, cached cashier
   PIN hashes, orders, shifts or outbox. The outlet shown by the terminal is read from the
   persisted store info, so it survives logout and app restart.

## Considered Options

- **Remove device binding entirely.** Simplest backend, but any valid Firebase token could
  sync from any machine; a cloned terminal or replayed token would pass. Rejected.
- **Keep the pairing screen but prefill it.** Still two logins and still a manual
  provisioning step; does not fix the logout data loss. Rejected.
- **Replace Firebase with a custom server session.** Full control, but it supersedes the
  auth stack chosen in ADR-0001 (Firebase Email/Google + mandatory TOTP) and needs new
  token rotation and MFA work. Out of scope; rejected for now.

## Consequences

- Backend: `/auth/me` (or a dedicated self-registration helper called by it) upserts the
  `devices` row for the authenticated company/store when the fingerprint header is present
  and absent from the table. `requireBoundDevice` behaviour is unchanged, and OWNER can
  still deactivate a device through the existing device endpoints.
- Mobile: new Sign In and Sign Up screens call `FirebaseAuthRepository` directly and own
  the explicit TOTP gate (it stays mandatory for OWNER/MANAGER). `SetupScreen` was deleted
  once the pairing flow was retired; see the amendment below.
- Mobile: `PinSecurityService.clearAll()` is no longer called on logout. Add a narrower
  `clearSessionToken()`; keep `saveStoreInfo`/`getStoreInfo`, cashier records and
  `getOrCreateDeviceFingerprint()` intact.
- Mobile: outlet identity for Home, History, Inventory, More and Account must be read from
  persisted store info (seeded into a provider) instead of only from the in-memory
  `cashierProvider`, otherwise the outlet still appears to reset.
- Security: logout no longer wipes PIN hashes, so a stolen unlocked terminal can still
  verify cached PINs offline until the device is deactivated server-side or the PIN is
  rotated. Device deactivation and PIN rotation remain the revocation tools.
- Sync: after owner logout there is no valid Firebase ID token, so pending outbox entries
  wait until the next owner sign-in. Acceptable for a server-dependent deployment; if
  unattended overnight sync is needed, a device-scoped refresh token is a separate ADR.
- Cashier logout (Lock Screen) is unaffected; it never cleared secure storage.

## Amendment (2026-12-08)

Implemented across tickets #9–#14, with these refinements to the decisions above:

- **Sign-out is session-only** (#9). `PinSecurityService.clearSessionToken()` deletes only
  the cached Firebase ID token. `clearAll()` was renamed `clearTerminalData()` for the
  destructive case, and `logout()` no longer calls `database.clearLocalSessionData()`.
- **The outlet survives restarts** (#11). Store info is read in `main()` and seeded into
  `terminalIdentityProvider` before the first frame. Home, History, Inventory, More,
  Account, receipts and the PIN lock read outlet and company from that provider, and an
  unpaired terminal shows an explicit unpaired state instead of a stand-in name.
- **Registration is claim-driven** (#12). `requireBoundDevice` inserts the missing `devices`
  row from the verified `companyId`/`storeId` claims for an OWNER/MANAGER request, using
  `ON CONFLICT (company_id, device_fingerprint) DO NOTHING` plus a re-read so concurrent
  first requests still produce one row. Inactive devices and store mismatches are refused
  as before.
- **Auth screens replace pairing** (#13). Splash routes an unpaired first run to Sign In /
  Sign Up. Sign-up creates the Firebase account, onboards the business and enrols TOTP;
  sign-in challenges the second factor before persisting the session and store info.
- **Pairing is gone** (#14). `SetupScreen`, the automatic re-pair wipe
  (`TerminalPairingService`) and their tests were deleted. An owner moves this terminal to
  another outlet from **Perangkat & Outlet** (`DeviceScreen`): `POST /devices/bind` runs
  first, then the previous outlet's staff, store info, catalog, shifts, orders and outbox
  are discarded, the new outlet's staff and catalog are downloaded, and the PIN lock shows
  the new outlet.
- **SPEC** §6 was amended to match: item 4 documents claim-driven registration and the
  owner-driven move, and item 5 (formerly "Secure Session Cleanup") now distinguishes
  sign-out (session only) from moving the terminal to another outlet.

The security consequence below still stands: a stolen unlocked terminal can verify cached
PINs offline until the device is deactivated server-side or the PIN is rotated.
