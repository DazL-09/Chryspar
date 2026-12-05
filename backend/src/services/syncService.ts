import { PoolClient } from 'pg';
import { pool } from '../config/db';
import { AuthPayload } from '../middleware/auth';
import { getMovingAverageCost, hasNegativeStock, recordLedgerMutation } from './inventoryService';
import { reconcileShift } from './shiftService';

export interface BatchSyncItem {
  id?: string;
  product_id: string;
  quantity: number;
  unit_price: number;
}

export interface BatchSyncOrder {
  id: string;
  store_id?: string;
  shift_id?: string;
  invoice_number?: string;
  total_amount: number;
  total_cogs?: number;
  payment_method?: string;
  payment_amount?: number;
  change_amount?: number;
  created_at_client?: string;
  created_at?: string;
  items: BatchSyncItem[];
}

export interface BatchSyncShift {
  id: string;
  store_id?: string;
  user_id?: string;
  start_cash?: number;
  initial_cash?: number;
  actual_cash?: number | null;
  expected_cash?: number | null;
  variance?: number | null;
  opened_at?: string;
  closed_at?: string | null;
  status?: 'OPEN' | 'CLOSED';
}

export interface BatchSyncPayload {
  shifts?: BatchSyncShift[];
  orders?: BatchSyncOrder[];
}

export interface BatchSyncResponse {
  success: boolean;
  processed: number;
  accepted: string[];
  duplicate: string[];
  rejected: Array<{ id: string; reason: string }>;
}

/**
 * ADR-003: Strictly resolve and enforce store context.
 * If user JWT has storeId claim, it strictly overrides client input.
 * If user has no storeId claim (e.g. multi-outlet Owner), verify that
 * client-supplied store_id belongs to user's company_id before use.
 */
async function resolveStoreContext(
  client: PoolClient,
  companyId: string,
  userStoreId: string | null | undefined,
  clientStoreId: string | undefined,
  defaultStoreId: string
): Promise<string> {
  if (userStoreId) {
    return userStoreId;
  }
  if (clientStoreId) {
    const storeRes = await client.query(
      'SELECT id FROM stores WHERE id = $1 AND company_id = $2',
      [clientStoreId, companyId]
    );
    if (storeRes.rows.length > 0) {
      return clientStoreId;
    }
  }
  return defaultStoreId;
}

/**
 * Handles individual shift record within a savepoint.
 */
async function processShiftRecord(
  client: PoolClient,
  user: AuthPayload,
  s: BatchSyncShift,
  defaultStoreId: string
): Promise<{ status: 'accepted' | 'duplicate'; id: string; needsReconciliation: boolean }> {
  if (!s.id) {
    throw new Error('Shift ID (UUID) wajib diisi');
  }

  const companyId = user.companyId;
  const storeId = await resolveStoreContext(client, companyId, user.storeId, s.store_id, defaultStoreId);
  const startCash = Math.max(0, Math.round(Number(s.start_cash ?? s.initial_cash ?? 0)));
  const userId = user.userId; // ADR-003: strictly overwrite with verified JWT userId
  const openedAt = s.opened_at || new Date().toISOString();

  // Check existing shift
  const existingShift = await client.query(
    'SELECT id, company_id, status, actual_cash FROM cash_shifts WHERE id = $1',
    [s.id]
  );

  let needsReconciliation = false;
  let resultStatus: 'accepted' | 'duplicate' = 'accepted';

  if (existingShift.rows.length === 0) {
    // Insert new shift
    await client.query(
      `INSERT INTO cash_shifts (
         id, company_id, store_id, user_id, start_cash, status, opened_at, closed_at, actual_cash
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        s.id,
        companyId,
        storeId,
        userId,
        startCash,
        s.status || (s.actual_cash !== undefined && s.actual_cash !== null ? 'CLOSED' : 'OPEN'),
        openedAt,
        s.closed_at || null,
        s.actual_cash !== undefined ? s.actual_cash : null,
      ]
    );
    resultStatus = 'accepted';
  } else {
    if (existingShift.rows[0].company_id !== companyId) {
      throw new Error(`Shift ID ${s.id} sudah digunakan oleh tenant lain`);
    }

    // If shift already exists and payload provides close details, update it
    if (s.actual_cash !== undefined && s.actual_cash !== null) {
      await client.query(
        `UPDATE cash_shifts
         SET actual_cash = $1,
             closed_at = COALESCE($2, closed_at, NOW()),
             status = 'CLOSED'
         WHERE id = $3 AND company_id = $4`,
        [s.actual_cash, s.closed_at || null, s.id, companyId]
      );
      resultStatus = 'accepted';
    } else {
      resultStatus = 'duplicate';
    }
  }

  if (s.actual_cash !== undefined && s.actual_cash !== null) {
    needsReconciliation = true;
  }

  return { status: resultStatus, id: s.id, needsReconciliation };
}

/**
 * Handles individual order record within a savepoint.
 */
async function processOrderRecord(
  client: PoolClient,
  user: AuthPayload,
  o: BatchSyncOrder,
  defaultStoreId: string
): Promise<{ status: 'accepted' | 'duplicate'; id: string; shiftId?: string }> {
  if (!o.id) {
    throw new Error('Order ID (UUID) wajib diisi');
  }

  const companyId = user.companyId;
  const storeId = await resolveStoreContext(client, companyId, user.storeId, o.store_id, defaultStoreId);
  if (!storeId) {
    throw new Error('Store ID tidak valid untuk tenant ini');
  }

  if (!o.items || !Array.isArray(o.items) || o.items.length === 0) {
    throw new Error('Order items tidak boleh kosong');
  }

  const invoiceNumber =
    o.invoice_number ||
    `INV/${new Date().toISOString().slice(0, 10).replace(/-/g, '')}/${o.id.substring(0, 8).toUpperCase()}`;

  const paymentMethod = o.payment_method || 'CASH';
  const totalAmount = Math.max(0, Math.round(Number(o.total_amount) || 0));
  const paymentAmount = Math.round(Number(o.payment_amount ?? totalAmount));
  const changeAmount = Math.round(Number(o.change_amount ?? (paymentAmount - totalAmount)));
  const createdAt = o.created_at_client || o.created_at || new Date().toISOString();

  // ADR-006: Atomic Insert with ON CONFLICT (id) DO NOTHING
  const insertRes = await client.query(
    `INSERT INTO orders (
       id, company_id, store_id, cashier_id, shift_id, invoice_number,
       total_amount, total_cogs, payment_method, payment_amount, change_amount,
       status, needs_review, created_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, 'COMPLETED', false, $11)
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [
      o.id,
      companyId,
      storeId,
      user.userId, // ADR-003: strictly overwrite with verified JWT userId
      o.shift_id || null,
      invoiceNumber,
      totalAmount,
      paymentMethod,
      paymentAmount,
      changeAmount,
      createdAt,
    ]
  );

  // If conflicting row, check tenant ownership and treat as duplicate
  if (insertRes.rows.length === 0) {
    const existing = await client.query('SELECT company_id FROM orders WHERE id = $1', [o.id]);
    if (existing.rows.length > 0 && existing.rows[0].company_id === companyId) {
      return { status: 'duplicate', id: o.id };
    } else {
      throw new Error(`Order ID ${o.id} sudah digunakan oleh tenant lain`);
    }
  }

  let orderTotalCogs = 0;
  let requiresReview = false;

  // Process order items & inventory ledger
  for (const item of o.items) {
    if (!item.product_id) {
      throw new Error('Product ID pada item pesanan wajib diisi');
    }
    const qty = parseInt(String(item.quantity), 10);
    if (isNaN(qty) || qty <= 0) {
      throw new Error(`Quantity item produk ${item.product_id} harus lebih dari 0`);
    }

    // Verify product belongs to tenant
    const prodRes = await client.query(
      'SELECT id, name FROM products WHERE id = $1 AND company_id = $2',
      [item.product_id, companyId]
    );

    if (prodRes.rows.length === 0) {
      throw new Error(`Produk dengan ID ${item.product_id} tidak ditemukan pada tenant ini`);
    }

    // ADR-005: Snapshot Moving Average HPP
    const unitCostSnapshot = await getMovingAverageCost(item.product_id, storeId, client);
    const unitPrice = Math.round(Number(item.unit_price) || 0);
    const subtotal = qty * unitPrice;
    const itemCogs = qty * unitCostSnapshot;
    orderTotalCogs += itemCogs;

    // Insert order_items
    await client.query(
      `INSERT INTO order_items (
         order_id, product_id, quantity, unit_price, subtotal, unit_cost_snapshot, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [o.id, item.product_id, qty, unitPrice, subtotal, unitCostSnapshot, createdAt]
    );

    // ADR-004: Append-Only inventory ledger (SALE with negative quantity)
    await recordLedgerMutation(
      {
        companyId,
        storeId,
        productId: item.product_id,
        changeType: 'SALE',
        quantity: -qty,
        unitCost: unitCostSnapshot,
        referenceId: o.id,
        notes: `Penjualan kasir #${invoiceNumber}`,
      },
      client
    );

    // ADR-004: Deteksi Stok Negatif Agregasi (Non-blocking sale, flag needs_review)
    const isNegative = await hasNegativeStock(item.product_id, storeId, client);
    if (isNegative) {
      requiresReview = true;
    }
  }

  // Update Order with final total_cogs and needs_review flag
  await client.query(
    `UPDATE orders
     SET total_cogs = $1,
         needs_review = $2
     WHERE id = $3`,
    [orderTotalCogs, requiresReview, o.id]
  );

  return { status: 'accepted', id: o.id, shiftId: o.shift_id };
}

export async function processBatchSync(
  user: AuthPayload,
  payload: BatchSyncPayload
): Promise<BatchSyncResponse> {
  const companyId = user.companyId;
  const client: PoolClient = await pool.connect();

  const accepted: string[] = [];
  const duplicate: string[] = [];
  const rejected: Array<{ id: string; reason: string }> = [];

  const shiftsToReconcile = new Set<string>();

  try {
    await client.query('BEGIN');

    // Default store fallback
    let defaultStoreId = user.storeId || '';
    if (!defaultStoreId) {
      const storeRes = await client.query(
        'SELECT id FROM stores WHERE company_id = $1 ORDER BY is_default DESC LIMIT 1',
        [companyId]
      );
      if (storeRes.rows.length > 0) {
        defaultStoreId = storeRes.rows[0].id;
      }
    }

    // 1. Process SHIFTS
    const shifts = Array.isArray(payload.shifts) ? payload.shifts : [];
    for (let i = 0; i < shifts.length; i++) {
      const s = shifts[i];
      const savepoint = `sp_shift_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);

      try {
        const result = await processShiftRecord(client, user, s, defaultStoreId);
        if (result.status === 'accepted') {
          accepted.push(result.id);
        } else {
          duplicate.push(result.id);
        }

        if (result.needsReconciliation) {
          shiftsToReconcile.add(result.id);
        }

        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (err: any) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        rejected.push({ id: s.id || `shift_${i}`, reason: err.message || 'Error processing shift' });
      }
    }

    // 2. Process ORDERS
    const orders = Array.isArray(payload.orders) ? payload.orders : [];
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      const savepoint = `sp_order_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);

      try {
        const result = await processOrderRecord(client, user, o, defaultStoreId);
        if (result.status === 'accepted') {
          accepted.push(result.id);
          if (result.shiftId) {
            shiftsToReconcile.add(result.shiftId);
          }
        } else {
          duplicate.push(result.id);
        }

        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (err: any) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        rejected.push({ id: o.id || `order_${i}`, reason: err.message || 'Error processing order' });
      }
    }

    // 3. Recalculate shifts affected by batch transactions
    for (const shiftId of shiftsToReconcile) {
      try {
        const checkShift = await client.query(
          'SELECT status, actual_cash FROM cash_shifts WHERE id = $1 AND company_id = $2',
          [shiftId, companyId]
        );
        if (checkShift.rows.length > 0) {
          const shift = checkShift.rows[0];
          if (shift.actual_cash !== null || shift.status === 'CLOSED') {
            await reconcileShift(shiftId, shift.actual_cash, null, client);
          }
        }
      } catch (e) {
        console.warn(`[SyncService] Warning reconciling shift ${shiftId}:`, e);
      }
    }

    await client.query('COMMIT');

    return {
      success: true,
      processed: shifts.length + orders.length,
      accepted,
      duplicate,
      rejected,
    };
  } catch (criticalError: any) {
    await client.query('ROLLBACK');
    throw criticalError;
  } finally {
    client.release();
  }
}
