---
status: accepted
---
# Use Firebase Auth + Express Gateway with Supabase RLS as Defense-in-Depth

The original prototype used custom JWT auth (`/api/v1/auth/*`) across 12 tables without device binding or MFA. We decided to migrate to Firebase Auth (Email/Password + Native Google Sign-In + mandatory TOTP MFA for `OWNER`/`MANAGER`) with Custom Claims (`companyId`, `storeId`, `role`), paired with Argon2id 6-digit offline PINs bound to registered `devices`, while routing **all** client reads and writes exclusively through the Express.js `/api/v1/*` gateway.

## Considered Options

- **Keep Custom JWT:** Simpler initial setup, but lacks native Google Sign-In, TOTP MFA, and Supabase Third-Party Auth integration required for OWASP ASVS Level 2.
- **Direct Flutter-to-Supabase PostgREST:** Eliminates backend hops for reads, but risks bypassing Express.js Moving Average Cost snapshots, `inventory_ledger` appends, and `audit_logs`.

## Consequences

- `backend/` must replace custom JWT issuance with `firebase-admin` token verification and Custom Claims injection.
- Supabase Row Level Security (`public.current_company_id()`) acts strictly as defense-in-depth, not a direct client API.
- All endpoints standardize on `/api/v1/*`.
