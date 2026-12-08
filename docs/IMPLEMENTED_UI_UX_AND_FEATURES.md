# Chryspar — Implemented UI/UX and Features

This document describes what the Chryspar codebase actually implements today. It is derived from the current source in `frontend/`, `mobile/`, and `backend/`, not from the original specification. Where the implementation differs from the specification or leaves a gap, that is called out explicitly.

Last reviewed: 8 December 2026.

## 1. Product overview

Chryspar is a multi-tenant retail point-of-sale and back-office system with three clients:

| Client | Stack | Purpose |
|---|---|---|
| Web CMS (`frontend/`) | React 19, Vite, TypeScript, Tailwind CSS, Recharts, Firebase Auth | Back-office management for owners and managers |
| Mobile POS (`mobile/`) | Flutter, Riverpod, Drift (SQLite), Dio, Firebase Auth | Offline-first cashier terminal |
| API (`backend/`) | Express, TypeScript, PostgreSQL, Firebase Admin | Tenant-scoped REST API, inventory ledger, sync, reports |

The UI copy is primarily Indonesian. Currency is Indonesian Rupiah (IDR), formatted with `Intl.NumberFormat('id-ID')` on web and a shared `CurrencyFormatter` on mobile.

### Tenancy and roles

- Every record is scoped to a `company_id`.
- Stores belong to a company. Users belong to a company and optionally a store.
- Three roles exist: `OWNER`, `MANAGER`, `CASHIER`.
- Owners can create stores, delete products and users, and void orders. Managers can manage catalog, stock, and staff but cannot delete products/users or void orders. Cashiers operate the mobile POS.

### Authentication model

- Web and mobile authenticate against Firebase (Email/Password and Google).
- The backend verifies Firebase ID tokens and resolves the local user, company, store, and role.
- Owners and managers must complete TOTP MFA before MFA-protected routes are accessible.
- Cashiers do not use Firebase on the terminal. They log in with a 6-digit PIN that is verified offline against an Argon2id hash cached on the device.
- Mobile terminals are bound to a store through a device fingerprint; bound-device middleware protects sync and store-profile endpoints.

## 2. Web CMS

### 2.1 Application shell

`frontend/src/App.tsx` defines the public routes `/login` and `/register`, and protects all other routes with `Layout`. `Layout` shows a loading state while auth resolves, redirects unauthenticated users to `/login`, and renders the sidebar, navbar, and page outlet.

The navbar (`frontend/src/components/Navbar.tsx`) displays:

- Company badge (`company.name`).
- Active store badge (`store.name`).
- User name and role.
- Logout button.

The sidebar (`frontend/src/components/Sidebar.tsx`) is driven by `frontend/src/config/navigation.ts` and groups navigation as follows:

| Group | Items |
|---|---|
| IKHTISAR | Dashboard |
| TRANSAKSI & OPERASIONAL | Daftar Pesanan, Rekonsiliasi Shift, Review Stok Minus |
| KATALOG & PERSEDIAAN | Master Produk, Kategori |
| LAPORAN & AUDIT | Laporan Penjualan, Log Audit Sistem |
| PENGATURAN | Staf & Kasir, Toko & Cabang |

Implemented web routes: `/`, `/products`, `/categories`, `/staff`, `/stores`, `/shifts`, `/orders`, `/needs-review`, `/reports`, `/audit-logs`, plus `/login` and `/register`.

### 2.2 Login, registration, onboarding, and MFA

`frontend/src/pages/LoginPage.tsx`:

- Email/password form with error banner and loading state.
- Google sign-in button.
- If the authenticated Firebase identity has no Chryspar tenant, the same page switches to an onboarding form asking for company name and main store name.
- If the user is an owner or manager without verified MFA, the page renders `TotpMfaPanel` instead of the dashboard.

`frontend/src/pages/RegisterPage.tsx`:

- Collects company name, store name, owner name, email, and password.
- Enforces a minimum password length of 8 characters with an OWASP ASVS recommendation message.
- After registration, forces TOTP MFA setup and verification before entering the app.

`frontend/src/components/TotpMfaPanel.tsx`:

- Calls `POST /auth/mfa/setup` to obtain a TOTP secret and `otpauth://` URI.
- Displays the secret and URI for manual entry into an authenticator app.
- Accepts a 6-digit code and calls `POST /auth/mfa/verify`.
- Handles the case where MFA is already enabled.

`frontend/src/context/AuthContext.tsx` persists the session token, user, company, and store, refreshes `/auth/me`, and exposes `needsOnboarding` and `mfaRequired` flags. The Axios client (`frontend/src/api/client.ts`) attaches the Firebase ID token to every request and retries once with a forced refresh on HTTP 401.

### 2.3 Dashboard (`/`)

`frontend/src/pages/DashboardPage.tsx` calls `GET /dashboard/summary` and renders:

- Welcome banner with active tenant name and shortcuts to product and staff management.
- Four KPI cards: today's sales with transaction count, active product count, active staff count, and store count.
- Low-stock list with current stock, minimum stock, and color-coded severity.
- Recent orders list with invoice number, cashier, store, amount, and time.

The dashboard is read-only; all actions link to their respective pages.

### 2.4 Master Produk (`/products`)

`frontend/src/pages/ProductPage.tsx` is the catalog and stock workspace.

Implemented behavior:

- Product table with image thumbnail, name, barcode, category, selling price, moving-average cost (HPP), real-time stock with minimum-stock reference, and row actions.
- Search by name or barcode and filter by category.
- Create and edit modal with name, barcode, category, selling price, minimum stock, initial stock, initial cost, description, and image.
- Image upload through `POST /products/upload-image`; the returned URL is stored on the product.
- Restock modal with quantity, unit cost, and notes. Submitting calls `POST /products/:id/restock` and the UI explicitly states that moving-average HPP has been recalculated.
- Low-stock rows are visually flagged when `current_stock <= min_stock`.
- Delete action calls `DELETE /products/:id`; the backend restricts deletion to owners.

### 2.5 Kategori (`/categories`)

`frontend/src/pages/CategoryPage.tsx` provides:

- Category list with product counts.
- Inline create form.
- Inline rename.
- Delete with confirmation.
- Success and error banners.

Categories are company-scoped and do not require MFA on read, but writes require owner or manager role.

### 2.6 Staf & Kasir (`/staff`)

`frontend/src/pages/StaffPage.tsx` manages users and cashier credentials.

Implemented behavior:

- Staff list with name, email, role, store assignment, and active status. The API also returns PIN update time, failed attempts, and lockout state, but the table does not display those fields.
- Create modal with name, role (`CASHIER` or `MANAGER`), 6-digit PIN for cashiers, store assignment, and optional email/password.
- PIN is validated client-side with `/^\d{6}$/` before submission.
- Edit modal supports name, store, PIN reset, and active/inactive toggle.
- Backend hashes PINs with Argon2id and resets failed attempts and lockout when a PIN is changed or an unlock flag is sent.
- Delete action calls `DELETE /users/:id`; the backend restricts deletion to owners.

### 2.7 Toko & Cabang (`/stores`)

`frontend/src/pages/StorePage.tsx` lists stores with address, phone, default-store flag, staff count, and creation date. It provides a create form for new branches. Store creation is owner-only on the backend.

### 2.8 Rekonsiliasi Shift (`/shifts`)

`frontend/src/pages/ShiftsPage.tsx` shows cashier shifts and supports reconciliation.

Implemented behavior:

- Filters by store, status, and date range.
- Shift rows show cashier, store, open/close timestamps, opening cash, expected cash, actual cash, variance, order count, and total sales.
- Detail modal calls `GET /shifts/:id` and shows the shift summary and order list.
- Reconcile modal accepts actual cash and calls `POST /shifts/:id/reconcile`.
- Reconciliation computes expected cash from non-voided cash sales plus opening cash and stores the variance.
- The endpoint validates that the shift belongs to the caller's company. It does not block a second reconciliation of an already closed shift; a later submission overwrites the stored actual cash, expected cash, variance, and close time.
- Orders attached to a closed shift cannot be voided.

### 2.9 Daftar Pesanan (`/orders`)

`frontend/src/pages/OrdersPage.tsx` provides:

- Order list with invoice number, store, cashier, payment method, total, status, needs-review flag, and timestamp.
- Search and status filter.
- Detail modal with line items, totals, COGS, payment amounts, change, and void metadata.
- Void endpoint is owner-only. The UI renders the action for any user, but the backend rejects non-owners. The modal requires a reason and calls `POST /orders/:id/void`.
- Void is full-order only. The backend rejects partial void payloads and reverses inventory through the ledger.
- The UI surfaces backend errors such as an already-voided order or a closed shift.

### 2.10 Review Stok Minus (`/needs-review`)

`frontend/src/pages/NeedsReviewPage.tsx` handles two anomaly classes:

1. Orders flagged `needs_review = true`, typically because a sale drove stock negative.
2. Low-stock items returned by `GET /inventory/stock`.

For each flagged order, the resolution modal offers three actions:

- `ADJUSTMENT` — record a stock adjustment with actual quantity per item and a reason.
- `RESTOCK` — record incoming stock with quantity and unit cost per item.
- `ACKNOWLEDGE` — mark the anomaly as reviewed without changing stock.

Submitting calls `POST /reports/needs-review/:orderId/resolve`. The backend applies the chosen inventory mutation and clears the `needs_review` flag. The page also links to the product catalog for follow-up.

### 2.11 Laporan Penjualan (`/reports`)

`frontend/src/pages/ReportsPage.tsx` calls `GET /reports/summary` and renders:

- Store filter and quick ranges: today, 7 days, 30 days, or custom dates.
- KPI cards: gross sales, total COGS, gross profit, gross margin percentage, total orders, and average order value.
- Recharts bar chart comparing gross sales, COGS, and gross profit.
- Recharts pie chart of payment-method share.
- Payment-method breakdown table with count and total per method.
- Top five selling SKUs by quantity and revenue.
- Manual refresh button and error state.

The backend includes only `COMPLETED` orders, validates store ownership, and uses the locked `total_cogs` recorded on each order (derived from the inventory ledger at checkout).

### 2.12 Log Audit Sistem (`/audit-logs`)

`frontend/src/pages/AuditLogsPage.tsx` calls `GET /audit-logs`, which is owner-only.

Implemented behavior:

- Chronological log list with actor name, actor email, actor role, action, entity, entity ID, and timestamp.
- Search box and action filter.
- Expandable row showing the raw `details` JSON.
- Color-coded action badges: destructive actions in red, edits in blue, stock actions in amber, creates in green.
- Empty and error states.

## 3. Mobile POS

### 3.1 Startup, auth, and device outlet (`splash_screen.dart`, `sign_in_screen.dart`, `sign_up_screen.dart`, `device_screen.dart`)

Startup has no pairing ceremony. `SplashScreen` uses the store info seeded by `main()` and
routes a paired terminal to the PIN lock, while a first run without an owner session goes
to Sign In.

Implemented behavior:

- **Sign In:** Firebase email/password or native Google sign-in, then `GET /auth/me`. Owners and managers must pass TOTP: `/auth/mfa/setup` when MFA is not enabled, otherwise `/auth/mfa/verify` with a 6-digit code. On success the ID token, server URL and store info are cached and the PIN lock opens.
- **Sign Up:** creates the Firebase account, calls `POST /auth/onboard`, refreshes the token for the new claims, enrols TOTP, and caches the session and store info.
- Both screens keep failures inline: wrong password, bad TOTP code, weak password, invalid email, and unverified email (a fresh verification email is sent rather than ending the flow).
- Device registration is automatic: the first authenticated owner/manager request whose `X-Device-Fingerprint` has no row registers the device from the verified claims, so signing in no longer hits `DEVICE_NOT_BOUND`.
- **Perangkat & Outlet** (`device_screen.dart`) shows the bound outlet, company and the current device, and moves the terminal to another outlet of the company: `POST /devices/bind`, then the previous outlet's cashiers, store info, catalog, shifts, orders and outbox are cleared, the new outlet's staff and catalog are downloaded, and the PIN lock shows the new outlet.
- The legacy `setup_screen.dart` pairing surface and its re-pair wipe were removed.

### 3.2 PIN lock (`pin_lock_screen.dart`)

The PIN lock is the cashier entry point and the screen lock.

Implemented behavior:

- Lists cached active cashiers and lets the operator select one.
- Numeric keypad with 6-digit PIN entry, backspace, and clear.
- PIN verification is fully offline against the cached Argon2id hash, with bcrypt fallback for older hashes.
- Five failed attempts trigger a 15-minute device lockout with a live countdown.
- Remaining attempts are shown after each failure.
- Owner/manager override button calls `PATCH /users/:id` with `{ unlock: true }` and resets the local attempt counter. This requires an active owner/manager session and connectivity.
- On success, the cashier session is populated with the device token, store, and company, and the POS home screen opens.
- A lock button in the POS app bar logs the cashier out and returns to this screen.

### 3.3 POS home (`pos_home_screen.dart`)

The POS home is a two-pane cashier workspace.

App bar:

- Store name.
- Cashier name and shift status (`TERBUKA` / `BELUM BUKA`).
- Open/close shift action.
- Sync indicator with a badge showing the number of pending outbox records; tapping opens the sync status sheet.
- Owner/manager-only actions: analytics summary and stock opname.
- Lock screen action.

Left pane:

- Search field for product name or barcode.
- Camera barcode scanner button.
- Category filter chips.
- Product grid with name, price, and local stock.
- Only active products are shown.
- Tapping a product adds it to the cart.
- The cart does not block a quantity above local stock; overselling is allowed and is reconciled later through the needs-review flow.

Right pane:

- Cart line items with quantity controls and remove actions.
- Running total.
- Checkout button that opens the checkout dialog.
- Empty-cart state.

The catalog is read from the local Drift database, so browsing and cart building work without connectivity.

### 3.4 Barcode scanning

The scanner uses the device camera to read a barcode and resolves it against local products. A successful scan adds the matching product to the cart; an unknown barcode shows a not-found message. Manual search remains available as a fallback.

### 3.5 Checkout (`checkout_dialog.dart`)

Implemented behavior:

- Blocks checkout when no shift is open and shows "Shift kasir belum dibuka! Silakan buka shift terlebih dahulu."
- Payment methods: `CASH` and static `QRIS`.
- For cash, requires received amount to be at least the total; otherwise shows "Uang tunai yang diterima kurang dari total belanja!".
- Quick cash buttons: exact amount, Rp 50.000, and Rp 100.000.
- Computes and displays change.
- On confirmation, writes the order and items to the local database, decrements local stock, enqueues the order in the sync outbox, and clears the cart.
- Success screen shows invoice number, total, payment method, received amount, and change.
- Receipt actions: print and share as PDF.
- Receipt generation uses `pdf` and `printing`, with store name, cashier, invoice number, timestamp, line items, totals, payment method, and change.

### 3.6 Shift management (`shift_modal.dart`)

Open shift:

- Accepts opening cash (modal awal).
- Quick amount buttons.
- Creates a local open shift and enqueues it for sync.

Close shift:

- Blind count: the cashier enters actual physical cash without seeing expected cash.
- Creates a closed-shift record locally and enqueues reconciliation for the server.
- The success message explicitly states that reconciliation is waiting for synchronization.
- The backend computes expected cash from cash sales plus opening cash and stores the variance.

### 3.7 Sync status and offline behavior

`sync_status_sheet.dart` shows:

- Pending outbox count and a status message.
- Manual "sync now" action.
- Error and empty states.

`sync_worker.dart` and `sync_repository.dart` implement:

- Connectivity-aware automatic flushing when the device comes online.
- Batches of at most 50 outbox records.
- Ordering: open shifts, then orders, then closed shifts.
- Exponential backoff with jitter for HTTP 429 and 503.
- Maximum of 5 retries.
- Idempotency through client-generated UUIDs and the backend `client_order_uuid`.
- Delta pulls for products, categories, and stock using `updated_since`.
- Local persistence of pending orders and shifts.

The backend `POST /sync/batch` returns accepted, duplicate, and rejected IDs so the client can mark records accordingly.

### 3.8 Owner analytics (`owner_analytics_screen.dart`)

Available to owners and managers from the POS app bar. It calls the report summary endpoint and renders:

- Store-level revenue, COGS, and profit metrics.
- A bar chart comparing revenue, cost, and profit.
- Payment-method composition with a legend and percentages.
- Loading, error, and retry states.

### 3.9 Stock opname

Available to owners and managers from the POS app bar. The dialog:

- Refreshes stock from the server when online.
- Lists active local products with current stock.
- Accepts actual physical quantity and a reason, defaulting to "Stock opname mobile".
- Rejects negative quantities or empty reasons.
- Submits through `submitStockAdjustment`, which records the adjustment and updates local stock.
- Shows success and failure snackbars.

## 4. Backend API surface

All routes are mounted under `/api/v1`. Unless noted, routes require a bearer token.

### Authentication

| Method | Path | Access |
|---|---|---|
| POST | `/auth/onboard` | Firebase identity token |
| POST | `/auth/mfa/setup` | Authenticated |
| POST | `/auth/mfa/verify` | Authenticated |
| POST | `/auth/login-cashier` | Public, PIN-based |
| GET | `/auth/store-sync-profile` | Authenticated + bound device |
| POST | `/auth/logout` | Authenticated |
| GET | `/auth/me` | Authenticated |

### Catalog and inventory

| Method | Path | Access |
|---|---|---|
| GET | `/products` | MFA |
| POST | `/products/upload-image` | Owner, Manager |
| GET | `/products/:id` | MFA |
| POST | `/products` | Owner, Manager |
| PATCH/PUT | `/products/:id` | Owner, Manager |
| DELETE | `/products/:id` | Owner |
| POST | `/products/:id/restock` | Owner, Manager |
| POST | `/products/:id/adjust-stock` | Owner, Manager |
| GET | `/inventory/stock` | MFA |
| POST | `/inventory/restock` | Owner, Manager |
| POST | `/inventory/adjustments` | Owner, Manager |
| GET | `/categories` | Authenticated |
| POST | `/categories` | Owner, Manager |
| PATCH | `/categories/:id` | Owner, Manager |
| DELETE | `/categories/:id` | Owner, Manager |

### Operations

| Method | Path | Access |
|---|---|---|
| GET | `/dashboard/summary` | MFA |
| GET | `/orders` | MFA |
| GET | `/orders/:id` | MFA |
| POST | `/orders/:id/void` | Owner |
| GET | `/shifts` | Authenticated |
| GET | `/shifts/:id` | Authenticated |
| POST | `/shifts/:id/reconcile` | Authenticated |
| POST | `/sync/batch` | Authenticated + bound device |

### Reports and audit

| Method | Path | Access |
|---|---|---|
| GET | `/reports/summary` | MFA |
| GET | `/reports/needs-review` | MFA |
| POST | `/reports/needs-review/:orderId/resolve` | MFA + Owner/Manager |
| GET | `/reports/audit-logs` | MFA |
| GET | `/audit-logs` | Owner |

### Users, stores, devices

| Method | Path | Access |
|---|---|---|
| GET | `/users` | Authenticated |
| POST | `/users` | Owner, Manager |
| PATCH/PUT | `/users/:id` | Owner, Manager |
| DELETE | `/users/:id` | Owner |
| GET | `/stores` | MFA |
| POST | `/stores` | Owner |
| GET | `/stores/:storeId/staff` | MFA + bound device |
| GET | `/devices` | MFA + Owner/Manager |
| POST | `/devices/bind` | MFA + Owner/Manager |
| PATCH | `/devices/:id` | MFA + Owner/Manager |

Health checks are available at `/health`, `/api/health`, and `/api/v1/health`.

## 5. Cross-cutting behavior

### Inventory ledger

Stock is not stored as a mutable column. It is the sum of an append-only `inventory_ledger`:

- `SALE` decrements stock at checkout.
- `RESTOCK` increments stock and recalculates moving-average cost.
- `ADJUSTMENT` reconciles physical counts.
- `VOID_REVERSAL` restores stock when an order is voided.

Every mutation records the company, store, product, quantity, unit cost, reference, user, and notes. This makes COGS and stock history auditable.

### Moving-average cost

Restocking uses a weighted moving average: existing stock value plus incoming stock value divided by total quantity. The calculated cost is used for COGS and profit reporting. The product UI labels this as "HPP (Moving Avg)".

### Anomaly handling

If a sale would drive stock negative, the order is flagged `needs_review`. The back-office review page lets an owner or manager resolve the anomaly by adjustment, restock, or acknowledgement. The flag is cleared only after a resolution is recorded.

### Audit logging

Sensitive actions record an audit entry with actor, action, entity, entity ID, and JSON details. The audit page is owner-only. The backend also writes audit entries for voids and inventory adjustments.

### Multi-store behavior

- Store ownership is validated on report and inventory queries.
- Store-scoped users default to their assigned store when no store filter is supplied.
- A user without a store assignment gets company-wide results.
- Devices are bound to a specific store and must present the matching fingerprint.

### Offline-first guarantees

- The mobile catalog, stock, cashiers, and open shift are available locally.
- Sales and shifts are written locally first and synced later. Stock adjustments are sent directly to the server.
- The UI never blocks a sale on connectivity, but checkout does require an open shift.
- Sync is idempotent and ordered so that shift and order relationships remain valid.

## 6. Implemented feature matrix

| Area | Feature | Web | Mobile | Backend |
|---|---|---|---|---|
| Auth | Email/password | Yes | Yes (setup) | Firebase verification |
| Auth | Google sign-in | Yes | Yes (setup) | Firebase verification |
| Auth | TOTP MFA for Owner/Manager | Yes | Yes | Yes |
| Auth | 6-digit cashier PIN | Create/reset | Offline verify | Argon2id hash |
| Auth | Device binding | No UI | Yes | Yes |
| Catalog | Product CRUD | Yes | Read-only local | Yes |
| Catalog | Categories | Yes | Read-only local | Yes |
| Catalog | Image upload | Yes | No | Yes |
| Inventory | Real-time stock | Yes | Yes (local) | Ledger sum |
| Inventory | Restock with moving average | Yes | No | Yes |
| Inventory | Stock adjustment / opname | Yes | Yes | Yes |
| Inventory | Low-stock alerts | Yes | No | Yes |
| Sales | Cart and checkout | No | Yes | Yes |
| Sales | Cash and static QRIS | No | Yes | Yes |
| Sales | Receipt print/share | No | Yes | N/A |
| Sales | Order list/detail | Yes | Local only | Yes |
| Sales | Void order | Yes (Owner) | No | Yes |
| Shifts | Open shift with opening cash | No | Yes | Yes |
| Shifts | Blind-count close | Review | Yes | Yes |
| Shifts | Reconciliation and variance | Yes | Enqueue only | Yes |
| Sync | Outbox and batch sync | N/A | Yes | Yes |
| Sync | Delta pull | N/A | Yes | Yes |
| Reports | Sales/profit KPIs | Yes | Owner/Manager summary | Yes |
| Reports | Payment breakdown | Yes | Yes | Yes |
| Reports | Top SKUs | Yes | No | Yes |
| Review | Negative-stock anomaly resolution | Yes | No | Yes |
| Audit | Audit log viewer | Yes (Owner) | No | Yes |
| Admin | Staff CRUD | Yes | No | Yes |
| Admin | Store list/create | Yes | No | Yes |

## 7. Known gaps and limitations observed in the code

These are implementation observations, not requests for change.

1. **Web login/registration endpoints are not present in the backend router.** `frontend/src/context/AuthContext.tsx` calls `POST /auth/login` and `POST /auth/register-owner`, but `backend/src/routes/authRoutes.ts` exposes only `/auth/onboard`, `/auth/mfa/setup`, `/auth/mfa/verify`, `/auth/login-cashier`, `/auth/store-sync-profile`, `/auth/logout`, and `/auth/me`. Unless a deployment-level rewrite exists outside this repository, those two web flows will fail. The end-to-end test file still references `/auth/register-owner`, which reinforces that this is a real mismatch rather than an intentional omission.

2. **Dashboard summary is company-wide.** The navbar shows a single store badge, but the dashboard summary query is company-scoped. Reports and shifts expose their own store filters. The web UI does not offer a global store switcher.

3. **Audit log filtering is client-side.** `GET /audit-logs` returns the 100 most recent entries by default (maximum 200) and does not accept search or action parameters. The page filters in memory.

4. **Category reads do not require MFA.** Product and report reads do. This is an intentional-looking asymmetry, but it means category data is reachable with a valid token before MFA verification.

5. **Store creation has no edit or delete UI.** The backend exposes only list and create for stores. Branch details cannot be changed from the web app.

6. **Device management has no web UI.** The backend supports listing, binding, and updating devices, but the frontend does not expose a device page.

7. **Static QRIS only.** Checkout treats QRIS as a manually confirmed static payment method. There is no payment gateway integration, callback, or automatic settlement check.

8. **No partial void.** The backend explicitly rejects partial-order void payloads. Voiding always reverses the entire order.

9. **Receipt printing depends on platform support.** The mobile app generates a PDF and invokes the platform print/share sheet. There is no direct ESC/POS or Bluetooth thermal-printer integration.

10. **Sync conflict handling is last-write-wins at the record level.** The backend deduplicates by client UUID and returns rejected records, but there is no field-level merge or conflict resolution UI.

11. **Stock adjustments from mobile require connectivity.** The opname dialog refreshes stock from the server before submitting and calls the server directly; it is not queued in the offline outbox like sales and shifts.

12. **Analytics on mobile is a summary only.** The mobile owner analytics screen covers revenue, COGS, profit, and payment composition. Detailed top-SKU and date-range analysis remains web-only.

13. **Role gating is mostly server-side.** Several destructive controls render for every web user: the void button, product and staff delete actions, and the audit-log navigation item. The backend rejects unauthorized calls, but the UI does not hide or disable those controls.

14. **No automated UI tests were found.** The repository contains backend tests and an end-to-end script, but the frontend and mobile UI flows described here are not covered by automated UI tests.

## 8. Source map

| Concern | Primary files |
|---|---|
| Web routing and guards | `frontend/src/App.tsx`, `frontend/src/components/Layout.tsx` |
| Web navigation | `frontend/src/config/navigation.ts`, `frontend/src/components/Sidebar.tsx`, `frontend/src/components/Navbar.tsx` |
| Web auth | `frontend/src/context/AuthContext.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/RegisterPage.tsx`, `frontend/src/components/TotpMfaPanel.tsx` |
| Web pages | `frontend/src/pages/*.tsx` |
| Mobile startup and auth | `mobile/lib/presentation/screens/setup_screen.dart`, `mobile/lib/presentation/screens/pin_lock_screen.dart` |
| Mobile POS | `mobile/lib/presentation/screens/pos_home_screen.dart`, `checkout_dialog.dart`, `shift_modal.dart`, `sync_status_sheet.dart`, `owner_analytics_screen.dart` |
| Mobile state | `mobile/lib/presentation/providers/app_providers.dart` |
| Mobile local data | `mobile/lib/data/local/tables.dart`, `mobile/lib/data/local/database.dart` |
| Mobile sync | `mobile/lib/data/repositories/sync_repository.dart`, `mobile/lib/services/sync_worker.dart` |
| Mobile security | `mobile/lib/core/security/pin_security_service.dart` |
| Backend routing | `backend/src/index.ts`, `backend/src/routes/*.ts` |
| Backend auth | `backend/src/middleware/auth.ts`, `backend/src/controllers/authController.ts` |
| Backend inventory | `backend/src/services/inventoryService.ts`, `backend/src/controllers/inventoryController.ts`, `backend/src/controllers/productController.ts` |
| Backend sales and shifts | `backend/src/controllers/orderController.ts`, `backend/src/services/shiftService.ts`, `backend/src/controllers/shiftController.ts` |
| Backend reports and audit | `backend/src/controllers/reportController.ts`, `backend/src/controllers/auditController.ts` |
| Backend sync | `backend/src/services/syncService.ts`, `backend/src/routes/syncRoutes.ts` |
