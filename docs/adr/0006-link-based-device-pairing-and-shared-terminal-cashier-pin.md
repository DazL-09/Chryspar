---
status: accepted
---
# Link-Based Device Pairing, First-Time Staff Self-Service PIN, and Shared-Terminal Cashier Identity

Shared Team POS terminals are activated once by the Owner using a one-time **Pairing Link** (deep link / WhatsApp-shareable URL) rather than requiring every Cashier to register or sign in with email and password on Mobile. Cashiers are provisioned by name in Web CMS (`StaffPage`), set their own 6-digit PIN on first unlock when `pin_hash IS NULL`, and switch shifts on the same device via [`PinLockScreen`](../../mobile/lib/presentation/screens/pin_lock_screen.dart).

## Context

1. **Cashiers take turns on a single shared phone:** In UMKM retail and F&B outlets, multiple Cashiers share one Store device across shifts. Requiring individual Firebase/email sign-up and login on the phone creates friction and leaks or conflates personal accounts on shared hardware.
2. **Owner controls the business account; Cashiers only need POS identity:** Consistent with industry POS patterns (Moka, Square Device Code, Toast), the Owner owns the business account in Web CMS, while Cashiers only need an attributable identity (`cashier_id`, `name`) for `Cash Shift` cash-drawer accountability, `Order` attribution, and per-Cashier PIN lockout.
3. **Cashier PIN privacy on first setup:** Owners want to create Cashier rosters in Web CMS (`StaffPage`) without knowing or dictating each Cashier's personal 6-digit PIN, while still preventing unauthorized PIN overwrites once set.

## Decision

1. **Link-Based Device Pairing (No Cashier Email Sign-Up on Shared POS):**
   - Web CMS generates an expiring, single-use **Pairing Link** (`https://chryspar.vercel.app/pair?code=<token>` / `chryspar://pair?code=<token>`) for a specific `Store`.
   - Tapping the link on Android (or pasting the link in [`PairDeviceScreen`](../../mobile/lib/presentation/screens/pair_device_screen.dart)) binds the `Device` to the `Store`, issues a `chrdev_` device token, and syncs the Store's Cashier roster (`GET /api/v1/stores/:storeId/staff`).
   - Standalone Cashier `SignUpScreen` / `EmailVerificationScreen` is not required for shared-terminal Cashiers.

2. **First-Time Staff Self-Service 6-Digit PIN (`pin_hash IS NULL` Guard):**
   - Owner creates Cashier records in Web CMS (`StaffPage`) with `name` (and optional `pin_hash`, which may be `NULL`).
   - On a paired terminal, any Cashier in the Store roster whose `pin_hash IS NULL` is prompted on [`PinLockScreen`](../../mobile/lib/presentation/screens/pin_lock_screen.dart) to set their own 6-digit PIN via [`SetupPinScreen`](../../mobile/lib/presentation/screens/setup_pin_screen.dart).
   - The backend endpoint accepting a device-scoped first-time PIN (`chrdev_` token + `user_id` belonging to the Store) **must strictly reject with `409 Conflict` if `pin_hash IS NOT NULL`**.
   - Once set, PIN changes require either the Cashier's authenticated session or an Owner/Manager PIN reset in Web CMS (*"Forgot Your Pin ? Contact Manager"*).

3. **Shared-Terminal Cashier Attribution & Shift Discipline:**
   - Every `Order` enqueued on Mobile (`saveAndEnqueueOrder`) includes `cashier_id` of the currently PIN-unlocked Cashier so backend `syncService` attributes `orders.cashier_id` accurately even when authenticating with a `chrdev_` device token.
   - `Cash Shift` remains 1 active `OPEN` shift per terminal; if Cashier B unlocks a terminal while Cashier A's shift is still `OPEN`, Mobile surfaces who owns the open shift and requires closing it before Cashier B opens a new shift.

## Consequences

- Supersedes the per-Cashier email/password login requirement in `docs/adr/0005-owner-managed-staff-login-and-simplified-auth.md` for shared Team POS terminals.
- Owners can onboard a remote branch phone by sending a single Pairing Link over WhatsApp/chat without sharing Owner credentials.
- Every `Order` and `Cash Shift` in Web CMS remains attributed to an individual `Cashier` (`users.id`), and per-Cashier PIN lockout remains isolated per `cashierId`.
