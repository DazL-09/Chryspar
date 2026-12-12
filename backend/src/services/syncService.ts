import { PoolClient } from 'pg';
import { pool } from '../config/db';
import { AuthPayload } from '../middleware/auth';
import { getMovingAverageCost, hasNegativeStock, recordLedgerMutation } from './inventoryService';
import { reconcileShift } from './shiftService';
import { HttpError } from '../utils/httpError';
import { DEFAULT_CURRENCY_CODE, normalizeCurrencyCode } from '../utils/currency';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BATCH_ORDERS = 500;
const MAX_BATCH_SHIFTS = 100;

interface BatchPrefetch {
  catalogPrices: Map<string, number>;
  costsByStoreProduct: Map<string, number>;
  runningStockByStoreProduct: Map<string, number>;
}

export interface BatchSyncItem {
  id?: string;
  product_id: string;
  quantity: number;
  unit_price: number;
}

export interface BatchSyncOrder {
  id?: string;
  client_order_uuid?: string;
  store_id?: string;
  shift_id?: string;
  cashier_id?: string | null;
  invoice_number?: string;
  total_amount: number;
  total_cogs?: number;
  payment_method?: string;
  payment_amount?: number;
  change_amount?: number;
  qris_proof_url?: string | null;
  customer_name?: string | null;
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
  const trimmed = typeof clientStoreId === 'string' ? clientStoreId.trim() : '';
  if (trimmed) {
    if (!UUID_REGEX.test(trimmed)) {
      throw new Error('store_id harus berupa UUID yang valid');
    }
    const storeRes = await client.query(
      'SELECT id FROM stores WHERE id = $1 AND company_id = $2',
      [trimmed, companyId]
    );
    if (storeRes.rows.length > 0) {
      return trimmed;
    }
  }
  return defaultStoreId;
}

function isDeviceAuthenticated(user: AuthPayload, deviceId: string | null): boolean {
  return user.firebaseUid.startsWith('device:') || (deviceId !== null && user.userId === deviceId);
}

async function validateCompanyUser(
  client: PoolClient,
  userId: string,
  companyId: string
): Promise<string> {
  const res = await client.query(
    'SELECT id FROM users WHERE id = $1 AND company_id = $2',
    [userId, companyId]
  );
  if (res.rows.length === 0) {
    throw new Error(`User ID ${userId} tidak ditemukan pada Company ini`);
  }
  return res.rows[0].id;
}

async function getDeviceRegisteredBy(
  client: PoolClient,
  deviceId: string | null,
  companyId: string
): Promise<string | null> {
  if (!deviceId) {
    return null;
  }
  const res = await client.query(
    'SELECT registered_by FROM devices WHERE id = $1 AND company_id = $2',
    [deviceId, companyId]
  );
  return res.rows[0]?.registered_by || null;
}

async function resolveShiftUserId(
  client: PoolClient,
  user: AuthPayload,
  clientUserId: string | undefined,
  deviceId: string | null
): Promise<string> {
  const companyId = user.companyId;
  if (clientUserId) {
    return validateCompanyUser(client, clientUserId, companyId);
  }
  if (isDeviceAuthenticated(user, deviceId)) {
    const effectiveDeviceId = deviceId || (user.firebaseUid.startsWith('device:') ? user.firebaseUid.slice(7) : null);
    const registeredBy = await getDeviceRegisteredBy(client, effectiveDeviceId, companyId);
    if (!registeredBy) {
      throw new Error('User ID untuk shift tidak tersedia pada perangkat ini');
    }
    return registeredBy;
  }
  return user.userId;
}

async function resolveOrderCashierId(
  client: PoolClient,
  user: AuthPayload,
  clientCashierId: string | null | undefined,
  deviceId: string | null
): Promise<string | null> {
  const companyId = user.companyId;
  if (clientCashierId) {
    return validateCompanyUser(client, clientCashierId, companyId);
  }
  if (isDeviceAuthenticated(user, deviceId)) {
    return null;
  }
  return user.userId;
}

async function processShiftRecord(
  client: PoolClient,
  user: AuthPayload,
  s: BatchSyncShift,
  defaultStoreId: string,
  phase: 'OPEN' | 'CLOSE',
  deviceId: string | null = null
): Promise<{ status: 'accepted' | 'duplicate'; id: string; needsReconciliation: boolean }> {
  if (!s.id) {
    throw new Error('Shift ID (UUID) wajib diisi');
  }

  const companyId = user.companyId;
  const storeId = await resolveStoreContext(client, companyId, user.storeId, s.store_id, defaultStoreId);
  const startCash = Math.max(0, Math.round(Number(s.start_cash ?? s.initial_cash ?? 0)));
  const userId = await resolveShiftUserId(client, user, s.user_id, deviceId);
  const openedAt = s.opened_at || new Date().toISOString();

  const existingShift = await client.query(
    'SELECT id, company_id, status, actual_cash FROM cash_shifts WHERE id = $1',
    [s.id]
  );

  let needsReconciliation = false;
  let resultStatus: 'accepted' | 'duplicate' = 'accepted';

  if (phase === 'OPEN') {
    if (existingShift.rows.length === 0) {
      await client.query(
        `INSERT INTO cash_shifts (
           id, company_id, store_id, user_id, start_cash, status, opened_at
         )
         VALUES ($1, $2, $3, $4, $5, 'OPEN', $6)`,
        [s.id, companyId, storeId, userId, startCash, openedAt]
      );
      resultStatus = 'accepted';
    } else {
      if (existingShift.rows[0].company_id !== companyId) {
        throw new Error(`Shift ID ${s.id} sudah digunakan oleh Company lain`);
      }
      resultStatus = 'duplicate';
    }
    return { status: resultStatus, id: s.id, needsReconciliation: false };
  }

  const actualCash =
    s.actual_cash !== undefined && s.actual_cash !== null
      ? Math.round(Number(s.actual_cash))
      : null;

  if (existingShift.rows.length === 0) {
    await client.query(
      `INSERT INTO cash_shifts (
         id, company_id, store_id, user_id, start_cash, status, opened_at, closed_at, actual_cash
       )
       VALUES ($1, $2, $3, $4, $5, 'CLOSED', $6, $7, $8)`,
      [
        s.id,
        companyId,
        storeId,
        userId,
        startCash,
        openedAt,
        s.closed_at || new Date().toISOString(),
        actualCash,
      ]
    );
    resultStatus = 'accepted';
    needsReconciliation = true;
  } else {
    if (existingShift.rows[0].company_id !== companyId) {
      throw new Error(`Shift ID ${s.id} sudah digunakan oleh Company lain`);
    }

    const prev = existingShift.rows[0];
    if (
      prev.status === 'CLOSED' &&
      prev.actual_cash !== null &&
      actualCash !== null &&
      Number(prev.actual_cash) === actualCash
    ) {
      resultStatus = 'duplicate';
    } else {
      await client.query(
        `UPDATE cash_shifts
         SET actual_cash = COALESCE($1, actual_cash),
             closed_at = COALESCE($2, closed_at, NOW()),
             status = 'CLOSED'
         WHERE id = $3 AND company_id = $4`,
        [actualCash, s.closed_at || null, s.id, companyId]
      );
      resultStatus = 'accepted';
      needsReconciliation = true;
    }
  }

  return { status: resultStatus, id: s.id, needsReconciliation };
}

export type TaxMode = 'EXCLUSIVE' | 'INCLUSIVE';

export interface TaxRuleInput {
  id?: string;
  name: string;
  rate_bps: number;
  tax_mode: TaxMode;
}

export interface TaxBreakdownItem {
  id?: string;
  name: string;
  rate_bps: number;
  tax_mode: TaxMode;
  amount: number;
}

export interface StoreTaxConfig {
  taxRateBps: number;
  taxMode: TaxMode;
  taxes?: TaxRuleInput[];
}

export function calculateOrderTax(
  itemsTotal: number,
  taxRateBps: number,
  taxMode: TaxMode
): { subtotal: number; taxAmount: number; totalAmount: number } {
  const rate = Math.max(0, Math.min(10000, Math.round(Number(taxRateBps) || 0)));
  if (rate <= 0 || itemsTotal <= 0) {
    return { subtotal: itemsTotal, taxAmount: 0, totalAmount: itemsTotal };
  }
  if (taxMode === 'INCLUSIVE') {
    const subtotal = Math.round((itemsTotal * 10000) / (10000 + rate));
    return {
      subtotal,
      taxAmount: itemsTotal - subtotal,
      totalAmount: itemsTotal,
    };
  }
  const taxAmount = Math.round((itemsTotal * rate) / 10000);
  return {
    subtotal: itemsTotal,
    taxAmount,
    totalAmount: itemsTotal + taxAmount,
  };
}

export function calculateOrderTaxes(
  itemsTotal: number,
  taxes: TaxRuleInput[]
): { subtotal: number; taxAmount: number; totalAmount: number; breakdown: TaxBreakdownItem[] } {
  const active = taxes.filter((t) => Number(t.rate_bps) > 0);
  if (active.length === 0 || itemsTotal <= 0) {
    return { subtotal: itemsTotal, taxAmount: 0, totalAmount: itemsTotal, breakdown: [] };
  }
  const inclusive = active.filter((t) => t.tax_mode === 'INCLUSIVE');
  const exclusive = active.filter((t) => t.tax_mode !== 'INCLUSIVE');

  const inclusiveRateSum = inclusive.reduce((s, t) => s + Math.max(0, Math.round(Number(t.rate_bps) || 0)), 0);
  const dpp = inclusiveRateSum > 0
    ? Math.round((itemsTotal * 10000) / (10000 + inclusiveRateSum))
    : itemsTotal;
  const inclusiveTotal = itemsTotal - dpp;

  const breakdown: TaxBreakdownItem[] = [];
  let allocatedInclusive = 0;
  for (let i = 0; i < inclusive.length; i++) {
    const t = inclusive[i];
    const rate = Math.max(0, Math.round(Number(t.rate_bps) || 0));
    const amount = i === inclusive.length - 1
      ? inclusiveTotal - allocatedInclusive
      : Math.round((inclusiveTotal * rate) / inclusiveRateSum);
    allocatedInclusive += amount;
    breakdown.push({ id: t.id, name: t.name, rate_bps: rate, tax_mode: 'INCLUSIVE', amount });
  }

  let exclusiveTotal = 0;
  for (const t of exclusive) {
    const rate = Math.max(0, Math.round(Number(t.rate_bps) || 0));
    const amount = Math.round((dpp * rate) / 10000);
    exclusiveTotal += amount;
    breakdown.push({ id: t.id, name: t.name, rate_bps: rate, tax_mode: 'EXCLUSIVE', amount });
  }

  const totalAmount = itemsTotal + exclusiveTotal;
  const taxAmount = inclusiveTotal + exclusiveTotal;
  return {
    subtotal: dpp,
    taxAmount,
    totalAmount,
    breakdown,
  };
}

export function validateOrderPricing(
  items: any[],
  catalogPrices: Map<string, number>,
  clientTotalAmount: unknown,
  clientPaymentAmount: unknown,
  storeTax: StoreTaxConfig = { taxRateBps: 0, taxMode: 'EXCLUSIVE' }
): {
  subtotal: number;
  taxAmount: number;
  taxRateBps: number;
  taxMode: TaxMode;
  taxBreakdown: TaxBreakdownItem[];
  totalAmount: number;
  paymentAmount: number;
  changeAmount: number;
  normalizedItems: Array<{ product_id: string; quantity: number; unitPrice: number; subtotal: number }>;
} {
  let itemsTotal = 0;
  const normalizedItems: Array<{ product_id: string; quantity: number; unitPrice: number; subtotal: number }> = [];

  for (const item of items) {
    const productId = String(item.product_id || '');
    const qty = parseInt(String(item.quantity), 10);
    if (isNaN(qty) || qty <= 0) {
      throw new Error(`Quantity item produk ${productId} harus lebih dari 0`);
    }

    const catalogPrice = Math.round(Number(catalogPrices.get(productId) ?? 0));
    const hasClientPrice = item.unit_price !== undefined && item.unit_price !== null;
    if (hasClientPrice && Math.round(Number(item.unit_price)) !== catalogPrice) {
      throw new Error(`Harga satuan item produk ${productId} tidak sesuai katalog`);
    }
    const unitPrice = catalogPrice;
    if (isNaN(unitPrice) || unitPrice < 0) {
      throw new Error(`Harga satuan item produk ${productId} tidak valid`);
    }

    const lineSubtotal = qty * unitPrice;
    itemsTotal += lineSubtotal;
    normalizedItems.push({ product_id: productId, quantity: qty, unitPrice, subtotal: lineSubtotal });
  }

  const taxRateBps = Math.max(0, Math.min(10000, Math.round(Number(storeTax.taxRateBps) || 0)));
  const taxMode: TaxMode = storeTax.taxMode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE';
  const multi = storeTax.taxes && storeTax.taxes.length > 0
    ? calculateOrderTaxes(itemsTotal, storeTax.taxes)
    : null;
  const single = multi ?? calculateOrderTax(itemsTotal, taxRateBps, taxMode);
  const { subtotal, taxAmount, totalAmount } = single;
  const taxBreakdown = multi ? multi.breakdown : [];

  if (clientTotalAmount === undefined || clientTotalAmount === null) {
    throw new Error('Total pesanan (total_amount) wajib diisi');
  }
  const parsedTotal = Math.round(Number(clientTotalAmount));
  if (isNaN(parsedTotal) || parsedTotal !== totalAmount) {
    throw new Error(`Total pesanan (${clientTotalAmount}) tidak cocok dengan total setelah pajak (${totalAmount})`);
  }

  const paymentAmount = clientPaymentAmount !== undefined && clientPaymentAmount !== null
    ? Math.round(Number(clientPaymentAmount))
    : totalAmount;
  if (isNaN(paymentAmount) || paymentAmount < totalAmount) {
    throw new Error(`Jumlah pembayaran (${paymentAmount}) kurang dari total pesanan (${totalAmount})`);
  }

  return {
    subtotal,
    taxAmount,
    taxRateBps: multi ? 0 : taxRateBps,
    taxMode,
    taxBreakdown,
    totalAmount,
    paymentAmount,
    changeAmount: paymentAmount - totalAmount,
    normalizedItems,
  };
}

async function processOrderRecord(
  client: PoolClient,
  user: AuthPayload,
  o: BatchSyncOrder,
  defaultStoreId: string,
  deviceId: string | null = null,
  prefetch?: BatchPrefetch
): Promise<{ status: 'accepted' | 'duplicate'; id: string; shiftId?: string }> {
  const orderId = o.id || o.client_order_uuid;
  if (!orderId) {
    throw new Error('Order ID (UUID) wajib diisi');
  }
  if (!UUID_REGEX.test(String(orderId))) {
    throw new Error('Order ID harus berupa UUID yang valid');
  }

  const companyId = user.companyId;
  const existingOrderRes = await client.query('SELECT company_id FROM orders WHERE id = $1', [orderId]);
  if (existingOrderRes.rows.length > 0) {
    if (existingOrderRes.rows[0].company_id === companyId) {
      return { status: 'duplicate', id: orderId };
    }
    throw new Error(`Order ID ${orderId} sudah digunakan oleh Company lain`);
  }

  const storeId = await resolveStoreContext(client, companyId, user.storeId, o.store_id, defaultStoreId);
  if (!storeId) {
    throw new Error('Store ID tidak valid untuk Company ini');
  }

  if (!o.items || !Array.isArray(o.items) || o.items.length === 0) {
    throw new Error('Order items tidak boleh kosong');
  }

  const orderShiftId = o.shift_id ? String(o.shift_id).trim() : null;
  if (orderShiftId) {
    if (!UUID_REGEX.test(orderShiftId)) {
      throw new Error('shift_id tidak valid');
    }
    const shiftRes = await client.query(
      `SELECT id, status
       FROM cash_shifts
       WHERE id = $1 AND company_id = $2 AND store_id = $3
       FOR UPDATE`,
      [orderShiftId, companyId, storeId]
    );
    if (shiftRes.rows.length === 0) {
      throw new Error('Shift tidak ditemukan pada company/store ini');
    }
    if (shiftRes.rows[0].status !== 'OPEN') {
      throw new Error('Shift sudah tidak terbuka');
    }
  }

  const invoiceNumber =
    o.invoice_number ||
    `INV/${new Date().toISOString().slice(0, 10).replace(/-/g, '')}/${orderId.substring(0, 8).toUpperCase()}`;

  const paymentMethod = String(o.payment_method || 'CASH').trim().toUpperCase();
  if (paymentMethod !== 'CASH' && paymentMethod !== 'QRIS') {
    throw new Error(`Metode pembayaran ${paymentMethod} tidak valid`);
  }
  const qrisProofUrl = o.qris_proof_url ? String(o.qris_proof_url).trim() : null;
  const customerName = o.customer_name ? String(o.customer_name).trim() || null : null;
  const serverNow = new Date();
  const rawCreatedAt = o.created_at_client || o.created_at;
  let createdAt = serverNow.toISOString();
  if (rawCreatedAt) {
    const clientTime = new Date(rawCreatedAt);
    if (!isNaN(clientTime.getTime())) {
      if (clientTime.getTime() > serverNow.getTime() + 5 * 60 * 1000) {
        throw new Error('Waktu pesanan (created_at_client) terlalu jauh di masa depan');
      }
      createdAt = (clientTime.getTime() > serverNow.getTime() ? serverNow : clientTime).toISOString();
    }
  }

  const productIds = Array.from(
    new Set(
      o.items.map((item: any) => {
        if (!item.product_id) {
          throw new Error('Product ID pada item pesanan wajib diisi');
        }
        return String(item.product_id);
      })
    )
  );
  let catalogPrices: Map<string, number>;
  if (prefetch) {
    catalogPrices = prefetch.catalogPrices;
  } else {
    const catalogRes = await client.query(
      'SELECT id, name, selling_price FROM products WHERE id = ANY($1::uuid[]) AND company_id = $2 ORDER BY id FOR UPDATE',
      [productIds, companyId]
    );
    catalogPrices = new Map<string, number>();
    for (const row of catalogRes.rows) {
      catalogPrices.set(row.id, Math.round(Number(row.selling_price) || 0));
    }
  }
  for (const pid of productIds) {
    if (!catalogPrices.has(pid)) {
      throw new Error(`Produk dengan ID ${pid} tidak ditemukan pada Company ini`);
    }
  }

  const [storeTaxRes, storeTaxesRows] = await Promise.all([
    client.query(
      'SELECT tax_rate_bps, tax_mode, currency_code FROM stores WHERE id = $1 AND company_id = $2 LIMIT 1',
      [storeId, companyId]
    ),
    client.query(
      'SELECT id, name, rate_bps, tax_mode FROM store_taxes WHERE company_id = $1 AND store_id = $2 AND is_active = true ORDER BY created_at ASC',
      [companyId, storeId]
    ),
  ]);
  const storeTax: StoreTaxConfig = {
    taxRateBps: Number(storeTaxRes.rows[0]?.tax_rate_bps ?? 0),
    taxMode: storeTaxRes.rows[0]?.tax_mode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
    taxes: storeTaxesRows.rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      rate_bps: Number(r.rate_bps || 0),
      tax_mode: r.tax_mode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
    })),
  };

  const currencyCode = normalizeCurrencyCode(storeTaxRes.rows[0]?.currency_code) ?? DEFAULT_CURRENCY_CODE;
  const pricing = validateOrderPricing(o.items, catalogPrices, o.total_amount, o.payment_amount, storeTax);
  const { subtotal, taxAmount, taxRateBps, taxMode, taxBreakdown, totalAmount, paymentAmount, changeAmount, normalizedItems } = pricing;
  const cashierId = await resolveOrderCashierId(client, user, o.cashier_id, deviceId);

  const insertRes = await client.query(
    `INSERT INTO orders (
       id, company_id, store_id, cashier_id, shift_id, device_id, invoice_number,
       subtotal, tax_rate_bps, tax_mode, tax_amount, tax_breakdown,
       total_amount, total_cogs, payment_method, payment_amount, change_amount,
       qris_proof_url, customer_name, status, needs_review, created_at, currency_code
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 0, $14, $15, $16, $17, $18, 'COMPLETED', false, $19, $20)
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [
      orderId,
      companyId,
      storeId,
      cashierId,
      orderShiftId,
      deviceId,
      invoiceNumber,
      subtotal,
      taxRateBps,
      taxMode,
      taxAmount,
      taxBreakdown.length > 0 ? JSON.stringify(taxBreakdown) : null,
      totalAmount,
      paymentMethod,
      paymentAmount,
      changeAmount,
      qrisProofUrl,
      customerName,
      createdAt,
      currencyCode,
    ]
  );

  if (insertRes.rows.length === 0) {
    const existing = await client.query('SELECT company_id FROM orders WHERE id = $1', [orderId]);
    if (existing.rows.length > 0 && existing.rows[0].company_id === companyId) {
      return { status: 'duplicate', id: orderId };
    } else {
      throw new Error(`Order ID ${orderId} sudah digunakan oleh Company lain`);
    }
  }

  let orderTotalCogs = 0;
  let requiresReview = false;

  for (const item of normalizedItems) {
    const qty = item.quantity;
    const pairKey = `${storeId}|${item.product_id}`;

    const unitCostSnapshot = prefetch
      ? prefetch.costsByStoreProduct.get(pairKey) ?? 0
      : await getMovingAverageCost(item.product_id, storeId, client);
    const unitPrice = item.unitPrice;
    const subtotal = item.subtotal;
    const itemCogs = qty * unitCostSnapshot;
    orderTotalCogs += itemCogs;

    await client.query(
      `INSERT INTO order_items (
         order_id, product_id, quantity, unit_price, subtotal, unit_cost_snapshot, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [orderId, item.product_id, qty, unitPrice, subtotal, unitCostSnapshot, createdAt]
    );

    await recordLedgerMutation(
      {
        companyId,
        storeId,
        productId: item.product_id,
        changeType: 'SALE',
        quantity: -qty,
        unitCost: unitCostSnapshot,
        referenceId: orderId,
        notes: `Penjualan kasir #${invoiceNumber}`,
      },
      client
    );

    let isNegative: boolean;
    if (prefetch) {
      const nextStock = (prefetch.runningStockByStoreProduct.get(pairKey) ?? 0) - qty;
      prefetch.runningStockByStoreProduct.set(pairKey, nextStock);
      isNegative = nextStock < 0;
    } else {
      isNegative = await hasNegativeStock(item.product_id, storeId, client);
    }
    if (isNegative) {
      requiresReview = true;
    }
  }

  await client.query(
    `UPDATE orders
     SET total_cogs = $1,
         needs_review = $2
     WHERE id = $3`,
    [orderTotalCogs, requiresReview, orderId]
  );

  return { status: 'accepted', id: orderId, shiftId: orderShiftId || undefined };
}

export async function processBatchSync(
  user: AuthPayload,
  payload: BatchSyncPayload,
  deviceId: string | null = null
): Promise<BatchSyncResponse> {
  const companyId = user.companyId;
  const client: PoolClient = await pool.connect();

  const accepted: string[] = [];
  const duplicate: string[] = [];
  const rejected: Array<{ id: string; reason: string }> = [];

  const shiftsToReconcile = new Set<string>();
  const acceptedShiftIds = new Set<string>();
  const rejectedShiftIds = new Set<string>();

  try {
    const rawOrders = Array.isArray(payload.orders) ? payload.orders : [];
    const rawShifts = Array.isArray(payload.shifts) ? payload.shifts : [];
    if (rawOrders.length > MAX_BATCH_ORDERS || rawShifts.length > MAX_BATCH_SHIFTS) {
      throw new HttpError(
        413,
        `Batch terlalu besar: maksimal ${MAX_BATCH_ORDERS} order dan ${MAX_BATCH_SHIFTS} shift per batch`
      );
    }

    await client.query('BEGIN');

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

    const shifts = Array.isArray(payload.shifts) ? payload.shifts : [];
    const isClosedShift = (s: BatchSyncShift) =>
      s.status === 'CLOSED' || (s.actual_cash !== undefined && s.actual_cash !== null);

    const openShifts = shifts.filter((s) => !isClosedShift(s));
    const closedShifts = shifts.filter((s) => isClosedShift(s));
    const openShiftIds = new Set(openShifts.map((s) => s.id).filter(Boolean));

    for (let i = 0; i < openShifts.length; i++) {
      const s = openShifts[i];
      const savepoint = `sp_shift_open_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);

      try {
        const result = await processShiftRecord(client, user, s, defaultStoreId, 'OPEN', deviceId);
        if (result.status === 'accepted') {
          accepted.push(result.id);
          acceptedShiftIds.add(result.id);
        } else {
          duplicate.push(result.id);
        }

        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (err: any) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        if (s.id) rejectedShiftIds.add(s.id);
        rejected.push({ id: s.id || `shift_${i}`, reason: err.message || 'Error processing shift' });
      }
    }

    for (let i = 0; i < closedShifts.length; i++) {
      const s = closedShifts[i];
      if (!s.id || openShiftIds.has(s.id)) continue;

      const savepoint = `sp_shift_preopen_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);
      try {
        const result = await processShiftRecord(client, user, s, defaultStoreId, 'OPEN', deviceId);
        if (result.status === 'accepted') {
          accepted.push(result.id);
          acceptedShiftIds.add(result.id);
        }
        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (err: any) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        rejectedShiftIds.add(s.id);
        rejected.push({ id: s.id, reason: err.message || 'Error processing shift' });
      }
    }

    const orders = Array.isArray(payload.orders) ? payload.orders : [];

    const batchProductIds = new Set<string>();
    const batchPairs = new Map<string, { storeId: string; productId: string }>();
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (!o || !Array.isArray(o.items)) continue;
      let resolvedStoreId: string | null = null;
      const spPre = `sp_pre_${i}`;
      await client.query(`SAVEPOINT ${spPre}`);
      try {
        resolvedStoreId = await resolveStoreContext(client, companyId, user.storeId, o.store_id, defaultStoreId);
        await client.query(`RELEASE SAVEPOINT ${spPre}`);
      } catch {
        await client.query(`ROLLBACK TO SAVEPOINT ${spPre}`);
        resolvedStoreId = null;
      }
      if (!resolvedStoreId) continue;
      for (const item of o.items) {
        const pid = item?.product_id ? String(item.product_id) : '';
        if (!pid || !UUID_REGEX.test(pid)) continue;
        batchProductIds.add(pid);
        batchPairs.set(`${resolvedStoreId}|${pid}`, { storeId: resolvedStoreId, productId: pid });
      }
    }

    const batchPrefetch: BatchPrefetch = {
      catalogPrices: new Map<string, number>(),
      costsByStoreProduct: new Map<string, number>(),
      runningStockByStoreProduct: new Map<string, number>(),
    };
    if (batchProductIds.size > 0) {
      const lockRes = await client.query(
        'SELECT id, name, selling_price FROM products WHERE id = ANY($1::uuid[]) AND company_id = $2 ORDER BY id FOR UPDATE',
        [Array.from(batchProductIds), companyId]
      );
      for (const row of lockRes.rows) {
        batchPrefetch.catalogPrices.set(row.id, Math.round(Number(row.selling_price) || 0));
      }

      const pairStoreIds = Array.from(batchPairs.values()).map((p) => p.storeId);
      const pairProductIds = Array.from(batchPairs.values()).map((p) => p.productId);

      const costsRes = await client.query(
        `SELECT store_id, product_id, average_cost
         FROM product_store_costs
         WHERE company_id = $1
           AND (store_id, product_id) IN (SELECT unnest($2::uuid[]), unnest($3::uuid[]))`,
        [companyId, pairStoreIds, pairProductIds]
      );
      for (const row of costsRes.rows) {
        batchPrefetch.costsByStoreProduct.set(
          `${row.store_id}|${row.product_id}`,
          Math.round(Number(row.average_cost) || 0)
        );
      }

      const stocksRes = await client.query(
        `SELECT store_id, product_id, COALESCE(SUM(quantity), 0) AS stock
         FROM inventory_ledger
         WHERE company_id = $1
           AND (store_id, product_id) IN (SELECT unnest($2::uuid[]), unnest($3::uuid[]))
         GROUP BY store_id, product_id`,
        [companyId, pairStoreIds, pairProductIds]
      );
      for (const row of stocksRes.rows) {
        batchPrefetch.runningStockByStoreProduct.set(
          `${row.store_id}|${row.product_id}`,
          parseInt(row.stock, 10) || 0
        );
      }
    }

    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      const savepoint = `sp_order_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);

      try {
        const result = await processOrderRecord(client, user, o, defaultStoreId, deviceId, batchPrefetch);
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
        rejected.push({ id: o.id || o.client_order_uuid || `order_${i}`, reason: err.message || 'Error processing order' });
      }
    }

    for (let i = 0; i < closedShifts.length; i++) {
      const s = closedShifts[i];
      if (s.id && rejectedShiftIds.has(s.id)) continue;

      const savepoint = `sp_shift_close_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);

      try {
        const result = await processShiftRecord(client, user, s, defaultStoreId, 'CLOSE', deviceId);
        if (result.status === 'accepted') {
          if (!acceptedShiftIds.has(result.id)) {
            accepted.push(result.id);
            acceptedShiftIds.add(result.id);
          }
        } else if (!acceptedShiftIds.has(result.id)) {
          duplicate.push(result.id);
        }

        if (result.needsReconciliation) {
          shiftsToReconcile.add(result.id);
        }

        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (err: any) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        rejected.push({ id: s.id || `shift_close_${i}`, reason: err.message || 'Error closing shift' });
      }
    }

    let reconcileIndex = 0;
    for (const shiftId of shiftsToReconcile) {
      const savepoint = `sp_reconcile_${reconcileIndex++}`;
      await client.query(`SAVEPOINT ${savepoint}`);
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
        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (e: any) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        console.warn(`[SyncService] Warning reconciling shift ${shiftId}:`, e);
        rejected.push({ id: shiftId, reason: `Rekonsiliasi shift gagal: ${e?.message || 'error tidak diketahui'}` });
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
