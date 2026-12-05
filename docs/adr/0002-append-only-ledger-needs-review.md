---
status: accepted
---
# Append-Only Inventory Ledger with `needs_review` Negative-Stock Acceptance

Offline POS terminals can sell the same physical inventory concurrently before syncing. Instead of maintaining a mutable `stock` column with `CHECK (stock >= 0)` or rejecting synced offline sales, all stock mutations append to `inventory_ledger` and any synced sale that drives Store stock below zero is accepted and flagged `orders.needs_review = true`.

## Considered Options

- **Mutable `stock` column with `>= 0` check:** Causes `SAVEPOINT` rejections on batch sync for orders already handed to customers.
- **Pessimistic stock reservation:** Impossible during offline operation.

## Consequences

- Current stock is always derived as `SUM(quantity_change)` from `inventory_ledger` per `(store_id, product_id)`.
- Future engineers must never add a `stock >= 0` constraint that rejects `SALE` entries during sync.
- `OWNER` / `MANAGER` must periodically review `/api/v1/reports/needs-review` and post `ADJUSTMENT` or `RESTOCK` entries.
