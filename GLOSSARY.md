# Chryspar

Hybrid multi-tenant retail Mini ERP with offline-first mobile POS clients for UMKM.

## Tenancy & Organization

**Company**:
The root business tenant that owns catalogs, staff, and financial records in strict isolation.
_Avoid_: Tenant, account, organization

**Store**:
A physical retail or F&B outlet belonging to a single Company.
_Avoid_: Branch, outlet, warehouse

**Device**:
A physical POS terminal bound to a specific Company and Store before offline operation is permitted.
_Avoid_: Terminal, machine, client

## People & Access

**Owner**:
The Company founder with full authority over all Stores, catalogs, staff, Devices, and financial reports.
_Avoid_: Admin, superadmin

**Manager**:
A privileged Store operator who oversees inventory, restocks, anomalies, and Device binding.
_Avoid_: Supervisor, lead

**Cashier**:
A Store operator restricted to Shift management and POS checkout using a local PIN on a bound Device.
_Avoid_: Staff, clerk, operator

## Catalog & Inventory

**Product**:
A single-SKU sellable item with a uniform selling price across the Company and no variants.
_Avoid_: SKU, item, variant

**Inventory Ledger**:
An append-only log of physical stock movements per Store and Product; current stock is the sum of its entries.
_Avoid_: Stock table, stock count

**Moving Average Cost**:
The weighted average unit cost of a Product at a specific Store, recalculated on each restock and locked onto Order line items at sale time.
_Avoid_: HPP, COGS, purchase price

**Needs Review**:
An anomaly flag on an Order whose offline sale caused a Store's aggregate stock to drop below zero upon sync.
_Avoid_: Stock error, conflict

## Sales & Cash Control

**Cash Shift**:
A Cashier's bounded cash-drawer session from opening float to blind physical cash count at close.
_Avoid_: Budget, session, register

**Blind Count**:
Closing a Cash Shift by reporting physical cash on hand without seeing the system's expected cash total.
_Avoid_: Cash reconciliation, drawer check

**Order**:
A completed customer sale at a Store, containing one or more line items and a single payment method (`CASH` or static `QRIS`).
_Avoid_: Transaction, purchase, invoice

**Void**:
A full-order reversal (`VOIDED`) that restores stock via the Inventory Ledger and adjusts an open Cash Shift; partial voids and voids after shift close are not permitted.
_Avoid_: Cancel, refund, delete
