---
status: accepted
---
# Cashier-Only Pairing Code, Role-Driven Mobile UI & 3-Strike PIN Escalation

Requiring the Owner to sign into Firebase + TOTP MFA on every Cashier phone exposes Owner credentials on shared store devices. We decided to replace Owner-led mobile pairing with a **one-time 6-digit / QR Pairing Code** generated in Web CMS, issuing a scoped `Device` token for POS/sync routes, while Mobile reads `role` (`OWNER` / `MANAGER` / `CASHIER`) from the synced Store staff list without a separate Owner login button.

## Considered Options

- **Owner logs in on every POS device:** Exposes Owner Firebase/TOTP session on store phones.
- **Store Code + Cashier PIN directly:** Allows unauthorized personal devices to pair without Owner approval.

## Consequences

- `backend/` adds `device_pairing_codes` (15-min TTL, single-use), `devices.device_token_hash`, `POST /api/v1/devices/pairing-codes` (CMS), and `POST /api/v1/devices/pair` (Mobile).
- `authenticateToken` accepts either Firebase ID Tokens (CMS) or active scoped `Device` tokens (`X-Device-Fingerprint` + `Bearer <device_token>`) restricted to Cashier/POS endpoints.
- Offline PIN policy escalates: 3 consecutive failures -> 15-min cooldown; >2 cooldowns -> banned (`is_banned = true`) until Owner resets/unlocks in Web CMS `StaffPage`.
