import assert from 'assert';
import { PoolClient } from 'pg';
import { pool } from '../src/config/db';
import { AuthPayload } from '../src/middleware/auth';
import { processBatchSync, validateOrderPricing } from '../src/services/syncService';

interface QueryLog {
  sql: string;
  params?: any[];
}

function createMockClient(options: {
  companyId: string;
  storeId: string;
  registeredBy: string | null;
  validUserIds: Set<string>;
  catalogPrices: Map<string, number>;
  failReconcileUpdate?: boolean;
  validShiftIds?: Set<string>;
  closedShiftIds?: Set<string>;
  bulkStock?: string;
}) {
  const queries: QueryLog[] = [];
  const insertedShifts: Array<{ id: string; userId: string }> = [];
  const insertedOrders: Array<{
    id: string;
    cashierId: string | null;
    deviceId: string | null;
    paymentMethod: string | null;
    createdAt: string | null;
  }> = [];
  const savepoints: string[] = [];
  let aborted = false;

  const client = {
    query: async (sql: string, params?: any[]) => {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      queries.push({ sql: normalized, params });

      if (normalized === 'BEGIN') {
        aborted = false;
        return { rows: [] };
      }
      if (normalized === 'COMMIT' || normalized === 'ROLLBACK') {
        if (normalized === 'COMMIT' && aborted) {
          throw new Error('current transaction is aborted');
        }
        return { rows: [] };
      }
      if (normalized.startsWith('SAVEPOINT ')) {
        savepoints.push(normalized.slice('SAVEPOINT '.length));
        return { rows: [] };
      }
      if (normalized.startsWith('RELEASE SAVEPOINT ')) {
        const name = normalized.slice('RELEASE SAVEPOINT '.length);
        const idx = savepoints.lastIndexOf(name);
        if (idx !== -1) savepoints.splice(idx);
        return { rows: [] };
      }
      if (normalized.startsWith('ROLLBACK TO SAVEPOINT ')) {
        const name = normalized.slice('ROLLBACK TO SAVEPOINT '.length);
        const idx = savepoints.lastIndexOf(name);
        if (idx !== -1) savepoints.splice(idx);
        aborted = false;
        return { rows: [] };
      }

      if (aborted) {
        throw new Error('25P02: current transaction is aborted');
      }

      if (normalized.includes('ALTER TABLE')) {
        throw new Error('Runtime ALTER TABLE must not be executed');
      }

      if (normalized.startsWith('SELECT id FROM stores WHERE company_id')) {
        return { rows: [{ id: options.storeId }] };
      }
      if (normalized.startsWith('SELECT id FROM stores WHERE id')) {
        return { rows: params?.[0] === options.storeId ? [{ id: options.storeId }] : [] };
      }
      if (normalized.startsWith('SELECT id FROM users WHERE id = $1 AND company_id = $2')) {
        const uid = params?.[0];
        const cid = params?.[1];
        if (cid === options.companyId && options.validUserIds.has(uid)) {
          return { rows: [{ id: uid }] };
        }
        return { rows: [] };
      }
      if (normalized.startsWith('SELECT registered_by FROM devices WHERE id = $1 AND company_id = $2')) {
        return { rows: [{ registered_by: options.registeredBy }] };
      }
      if (normalized.startsWith('SELECT id, company_id, status, actual_cash FROM cash_shifts WHERE id = $1')) {
        return { rows: [] };
      }
      if (normalized.startsWith('INSERT INTO cash_shifts')) {
        insertedShifts.push({ id: params?.[0], userId: params?.[3] });
        return { rows: [] };
      }
      if (normalized.startsWith('SELECT id, name, selling_price FROM products')) {
        const ids: string[] = params?.[0] || [];
        return {
          rows: ids
            .filter((id) => options.catalogPrices.has(id))
            .map((id) => ({ id, name: 'Test Product', selling_price: options.catalogPrices.get(id) })),
        };
      }
      if (normalized.startsWith('INSERT INTO orders')) {
        insertedOrders.push({
          id: params?.[0],
          cashierId: params?.[3],
          deviceId: params?.[5],
          paymentMethod: params?.[13] ?? null,
          createdAt: params?.[18] ?? null,
        });
        return { rows: [{ id: params?.[0] }] };
      }
      if (normalized.includes('FROM product_store_costs')) {
        if (normalized.includes('unnest')) {
          const bulkStoreIds: string[] = params?.[1] || [];
          const bulkProductIds: string[] = params?.[2] || [];
          return {
            rows: bulkProductIds.map((pid, i) => ({
              store_id: bulkStoreIds[i],
              product_id: pid,
              average_cost: '0',
            })),
          };
        }
        return { rows: [{ average_cost: '0' }] };
      }
      if (normalized.startsWith('INSERT INTO order_items')) {
        return { rows: [] };
      }
      if (normalized.startsWith('INSERT INTO inventory_ledger')) {
        return { rows: [{ id: 'ledger-1' }] };
      }
      if (normalized.includes('FROM inventory_ledger')) {
        if (normalized.includes('GROUP BY store_id, product_id')) {
          const bulkStoreIds: string[] = params?.[1] || [];
          const bulkProductIds: string[] = params?.[2] || [];
          return {
            rows: bulkProductIds.map((pid, i) => ({
              store_id: bulkStoreIds[i],
              product_id: pid,
              stock: options.bulkStock ?? '10',
            })),
          };
        }
        return { rows: [{ current_stock: '10' }] };
      }
      if (normalized.startsWith('UPDATE orders SET total_cogs')) {
        return { rows: [] };
      }
      if (normalized.includes('FROM cash_shifts') && normalized.includes('company_id = $2 AND store_id = $3')) {
        const sid = params?.[0];
        if (options.closedShiftIds?.has(sid)) {
          return { rows: [{ id: sid, status: 'CLOSED' }] };
        }
        if (insertedShifts.some((s) => s.id === sid) || options.validShiftIds?.has(sid)) {
          return { rows: [{ id: sid, status: 'OPEN' }] };
        }
        return { rows: [] };
      }
      if (normalized.startsWith('SELECT status, actual_cash FROM cash_shifts WHERE id = $1 AND company_id = $2')) {
        return { rows: [{ status: 'CLOSED', actual_cash: 50000 }] };
      }
      if (normalized.includes('FROM cash_shifts WHERE id = $1 FOR UPDATE')) {
        return { rows: [{ id: params?.[0], start_cash: '50000', actual_cash: '50000', status: 'CLOSED' }] };
      }
      if (normalized.includes('FROM orders WHERE shift_id = $1')) {
        return { rows: [{ total_cash: '0' }] };
      }
      if (normalized.startsWith('UPDATE cash_shifts SET actual_cash = $1, expected_cash = $2')) {
        if (options.failReconcileUpdate) {
          aborted = true;
          throw new Error('Simulated reconcileShift DB error');
        }
        return { rows: [] };
      }

      return { rows: [] };
    },
    release: () => {},
  } as unknown as PoolClient;

  return { client, queries, insertedShifts, insertedOrders };
}

export async function runSyncServiceUnitTests(): Promise<void> {
  console.log('\n========================================');
  console.log('--- EXECUTING SYNC SERVICE UNIT TESTS ---');
  console.log('========================================');

  const freeProductId = '11111111-1111-1111-1111-111111111111';
  const paidProductId = '22222222-2222-2222-2222-222222222222';
  const catalogPrices = new Map<string, number>([
    [freeProductId, 0],
    [paidProductId, 15000],
  ]);

  const validZero = validateOrderPricing(
    [{ product_id: freeProductId, quantity: 2, unit_price: 0 }],
    catalogPrices,
    0,
    0
  );
  assert.strictEqual(validZero.totalAmount, 0);
  assert.strictEqual(validZero.changeAmount, 0);

  assert.throws(
    () =>
      validateOrderPricing(
        [{ product_id: freeProductId, quantity: 1, unit_price: 5000 }],
        catalogPrices,
        5000,
        5000
      ),
    /tidak sesuai katalog/
  );
  console.log('[T-SYNC-U1] Rp 0 catalogPrice validation (accepts 0, rejects client price 5000): PASSED');

  const companyId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const storeId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const deviceId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const registeredByUserId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  const cashierUserId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  const invalidUserId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

  const deviceAuthUser: AuthPayload = {
    userId: deviceId,
    firebaseUid: `device:${deviceId}`,
    companyId,
    storeId,
    role: 'CASHIER',
    name: 'POS Terminal 1',
  };

  const originalConnect = pool.connect.bind(pool);

  try {
    const mock1 = createMockClient({
      companyId,
      storeId,
      registeredBy: registeredByUserId,
      validUserIds: new Set([registeredByUserId, cashierUserId]),
      catalogPrices,
    });
    (pool as any).connect = async () => mock1.client;

    const shiftDefaultId = '10000000-0000-0000-0000-000000000001';
    const shiftExplicitId = '10000000-0000-0000-0000-000000000002';
    const shiftBadUserId = '10000000-0000-0000-0000-000000000003';
    const orderDefaultId = '20000000-0000-0000-0000-000000000001';
    const orderExplicitId = '20000000-0000-0000-0000-000000000002';
    const orderBadCashierId = '20000000-0000-0000-0000-000000000003';

    const res1 = await processBatchSync(
      deviceAuthUser,
      {
        shifts: [
          { id: shiftDefaultId, store_id: storeId, start_cash: 50000, status: 'OPEN' },
          { id: shiftExplicitId, store_id: storeId, user_id: cashierUserId, start_cash: 50000, status: 'OPEN' },
          { id: shiftBadUserId, store_id: storeId, user_id: invalidUserId, start_cash: 50000, status: 'OPEN' },
        ],
        orders: [
          {
            id: orderDefaultId,
            store_id: storeId,
            shift_id: shiftDefaultId,
            total_amount: 0,
            payment_method: 'CASH',
            items: [{ product_id: freeProductId, quantity: 1, unit_price: 0 }],
          },
          {
            id: orderExplicitId,
            store_id: storeId,
            shift_id: shiftExplicitId,
            cashier_id: cashierUserId,
            total_amount: 15000,
            payment_method: 'CASH',
            items: [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
          },
          {
            id: orderBadCashierId,
            store_id: storeId,
            shift_id: shiftDefaultId,
            cashier_id: invalidUserId,
            total_amount: 15000,
            payment_method: 'CASH',
            items: [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
          },
        ],
      },
      deviceId
    );

    assert.strictEqual(res1.success, true);
    assert.deepStrictEqual(res1.accepted, [shiftDefaultId, shiftExplicitId, orderDefaultId, orderExplicitId]);
    assert.strictEqual(res1.rejected.length, 2);
    assert.ok(res1.rejected.some((r) => r.id === shiftBadUserId));
    assert.ok(res1.rejected.some((r) => r.id === orderBadCashierId));

    const insertedDefaultShift = mock1.insertedShifts.find((s) => s.id === shiftDefaultId);
    const insertedExplicitShift = mock1.insertedShifts.find((s) => s.id === shiftExplicitId);
    assert.strictEqual(insertedDefaultShift?.userId, registeredByUserId);
    assert.strictEqual(insertedExplicitShift?.userId, cashierUserId);

    const insertedDefaultOrder = mock1.insertedOrders.find((o) => o.id === orderDefaultId);
    const insertedExplicitOrder = mock1.insertedOrders.find((o) => o.id === orderExplicitId);
    assert.strictEqual(insertedDefaultOrder?.cashierId, null);
    assert.strictEqual(insertedDefaultOrder?.deviceId, deviceId);
    assert.strictEqual(insertedExplicitOrder?.cashierId, cashierUserId);
    assert.strictEqual(insertedExplicitOrder?.deviceId, deviceId);

    assert.ok(!mock1.queries.some((q) => q.sql.includes('ALTER TABLE')));
    console.log('[T-SYNC-U2] chrdev_ device token user_id/cashier_id resolution & fallback: PASSED');

    const mock2 = createMockClient({
      companyId,
      storeId,
      registeredBy: registeredByUserId,
      validUserIds: new Set([registeredByUserId]),
      catalogPrices,
      failReconcileUpdate: true,
    });
    (pool as any).connect = async () => mock2.client;

    const closedShiftId = '30000000-0000-0000-0000-000000000001';
    const res2 = await processBatchSync(
      deviceAuthUser,
      {
        shifts: [
          {
            id: closedShiftId,
            store_id: storeId,
            start_cash: 50000,
            actual_cash: 50000,
            status: 'CLOSED',
          },
        ],
        orders: [],
      },
      deviceId
    );

    assert.strictEqual(res2.success, true);
    assert.ok(res2.accepted.includes(closedShiftId));
    assert.ok(mock2.queries.some((q) => q.sql === 'SAVEPOINT sp_reconcile_0'));
    assert.ok(mock2.queries.some((q) => q.sql === 'ROLLBACK TO SAVEPOINT sp_reconcile_0'));
    assert.ok(mock2.queries.some((q) => q.sql === 'COMMIT'));
    assert.ok(
      res2.rejected.some((r) => r.id === closedShiftId && /Rekonsiliasi shift gagal/.test(r.reason)),
      'Expected reconcile failure surfaced in rejected'
    );
    console.log('[T-SYNC-U3] reconcileShift SAVEPOINT isolation prevents outer COMMIT abort: PASSED');

    const mock3 = createMockClient({
      companyId,
      storeId,
      registeredBy: registeredByUserId,
      validUserIds: new Set([registeredByUserId, cashierUserId]),
      catalogPrices,
    });
    (pool as any).connect = async () => mock3.client;

    const mismatchOrderId = '40000000-0000-0000-0000-000000000001';
    const tamperedOrderId = '40000000-0000-0000-0000-000000000002';
    const res3 = await processBatchSync(
      deviceAuthUser,
      {
        shifts: [],
        orders: [
          {
            id: mismatchOrderId,
            store_id: storeId,
            cashier_id: cashierUserId,
            total_amount: 12000,
            payment_amount: 15000,
            payment_method: 'CASH',
            items: [{ product_id: paidProductId, quantity: 1, unit_price: 12000 }],
          },
          {
            id: tamperedOrderId,
            store_id: storeId,
            cashier_id: cashierUserId,
            total_amount: 1000,
            payment_amount: 1000,
            payment_method: 'CASH',
            items: [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
          },
        ],
      },
      deviceId
    );

    assert.strictEqual(res3.success, true);
    assert.deepStrictEqual(res3.accepted, []);
    assert.strictEqual(res3.rejected.length, 2);
    assert.strictEqual(res3.rejected[0].id, mismatchOrderId);
    assert.match(res3.rejected[0].reason, /tidak sesuai katalog/);
    assert.strictEqual(res3.rejected[1].id, tamperedOrderId);
    assert.match(res3.rejected[1].reason, /tidak cocok/);
    assert.strictEqual(mock3.insertedOrders.length, 0);
    assert.ok(
      mock3.queries.some(
        (q) =>
          q.sql.startsWith('SELECT id, name, selling_price FROM products') &&
          q.sql.includes('ORDER BY id FOR UPDATE')
      ),
      'Expected product rows locked with ORDER BY id FOR UPDATE'
    );
    console.log('[T-SYNC-U4] catalog price mismatch rejected, tampered total rejected, products locked FOR UPDATE: PASSED');

    const openShiftId = '60000000-0000-0000-0000-000000000001';
    const closedShiftIdMock = '60000000-0000-0000-0000-000000000002';
    const foreignShiftId = '60000000-0000-0000-0000-000000000099';
    const mock4 = createMockClient({
      companyId,
      storeId,
      registeredBy: registeredByUserId,
      validUserIds: new Set([registeredByUserId, cashierUserId]),
      catalogPrices,
      validShiftIds: new Set([openShiftId]),
      closedShiftIds: new Set([closedShiftIdMock]),
    });
    (pool as any).connect = async () => mock4.client;

    const baseOrder = {
      store_id: storeId,
      cashier_id: cashierUserId,
      total_amount: 15000,
      payment_amount: 15000,
      items: [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
    };
    const foreignShiftOrderId = '70000000-0000-0000-0000-000000000001';
    const closedShiftOrderId = '70000000-0000-0000-0000-000000000002';
    const badPaymentOrderId = '70000000-0000-0000-0000-000000000003';
    const futureOrderId = '70000000-0000-0000-0000-000000000004';
    const qrisLowerOrderId = '70000000-0000-0000-0000-000000000005';
    const validOrderId = '70000000-0000-0000-0000-000000000006';
    const res4 = await processBatchSync(
      deviceAuthUser,
      {
        shifts: [],
        orders: [
          { ...baseOrder, id: foreignShiftOrderId, shift_id: foreignShiftId, payment_method: 'CASH' },
          { ...baseOrder, id: closedShiftOrderId, shift_id: closedShiftIdMock, payment_method: 'CASH' },
          { ...baseOrder, id: badPaymentOrderId, shift_id: openShiftId, payment_method: 'TRANSFER' },
          {
            ...baseOrder,
            id: futureOrderId,
            shift_id: openShiftId,
            payment_method: 'CASH',
            created_at_client: new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString(),
          },
          {
            ...baseOrder,
            id: qrisLowerOrderId,
            shift_id: openShiftId,
            payment_method: 'qris',
            created_at_client: new Date(Date.now() + 60 * 1000).toISOString(),
          },
          { ...baseOrder, id: validOrderId, shift_id: openShiftId, payment_method: 'CASH' },
        ],
      },
      deviceId
    );

    assert.deepStrictEqual(res4.accepted, [qrisLowerOrderId, validOrderId]);
    const rejectedById = new Map(res4.rejected.map((r) => [r.id, r.reason]));
    assert.match(rejectedById.get(foreignShiftOrderId) || '', /Shift tidak ditemukan/);
    assert.match(rejectedById.get(closedShiftOrderId) || '', /sudah tidak terbuka/);
    assert.match(rejectedById.get(badPaymentOrderId) || '', /Metode pembayaran/);
    assert.match(rejectedById.get(futureOrderId) || '', /terlalu jauh/);
    const qrisInserted = mock4.insertedOrders.find((o) => o.id === qrisLowerOrderId);
    assert.strictEqual(qrisInserted?.paymentMethod, 'QRIS');
    assert.ok(
      qrisInserted?.createdAt && new Date(qrisInserted.createdAt).getTime() <= Date.now() + 5000,
      'Near-future client time must be clamped to server time'
    );
    assert.ok(
      mock4.queries.some(
        (q) => q.sql.includes('FROM cash_shifts') && q.sql.includes('company_id = $2 AND store_id = $3') && q.sql.includes('FOR UPDATE')
      ),
      'Expected shift row locked FOR UPDATE scoped by company/store'
    );
    assert.strictEqual(
      mock4.queries.filter((q) => q.sql.includes('FROM product_store_costs') && q.sql.includes('unnest')).length,
      1,
      'Expected one bulk cost query per batch'
    );
    assert.strictEqual(
      mock4.queries.filter((q) => q.sql.includes('GROUP BY store_id, product_id')).length,
      1,
      'Expected one bulk stock query per batch'
    );
    console.log('[T-SYNC-U5] shift ownership/status, payment method, and client timestamp validation: PASSED');

    const oversizedOrders = Array.from({ length: 501 }, (_, i) => ({
      id: `80000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      store_id: storeId,
      total_amount: 0,
      payment_method: 'CASH',
      items: [{ product_id: freeProductId, quantity: 1, unit_price: 0 }],
    }));
    await assert.rejects(
      processBatchSync(deviceAuthUser, { shifts: [], orders: oversizedOrders }, deviceId),
      /terlalu besar/
    );
    console.log('[T-SYNC-U6] batch size cap rejects oversized batches: PASSED');

    const openShiftId5 = '60000000-0000-0000-0000-000000000005';
    const mock5 = createMockClient({
      companyId,
      storeId,
      registeredBy: registeredByUserId,
      validUserIds: new Set([registeredByUserId, cashierUserId]),
      catalogPrices,
      validShiftIds: new Set([openShiftId5]),
      bulkStock: '1',
    });
    (pool as any).connect = async () => mock5.client;

    const firstStockOrderId = '70000000-0000-0000-0000-000000000007';
    const secondStockOrderId = '70000000-0000-0000-0000-000000000008';
    const res5 = await processBatchSync(
      deviceAuthUser,
      {
        shifts: [],
        orders: [
          {
            id: firstStockOrderId,
            store_id: storeId,
            shift_id: openShiftId5,
            cashier_id: cashierUserId,
            total_amount: 15000,
            payment_amount: 15000,
            payment_method: 'CASH',
            items: [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
          },
          {
            id: secondStockOrderId,
            store_id: storeId,
            shift_id: openShiftId5,
            cashier_id: cashierUserId,
            total_amount: 15000,
            payment_amount: 15000,
            payment_method: 'CASH',
            items: [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
          },
        ],
      },
      deviceId
    );

    assert.deepStrictEqual(res5.accepted, [firstStockOrderId, secondStockOrderId]);
    const firstUpdate = mock5.queries.find(
      (q) => q.sql.startsWith('UPDATE orders SET total_cogs') && q.params?.[2] === firstStockOrderId
    );
    const secondUpdate = mock5.queries.find(
      (q) => q.sql.startsWith('UPDATE orders SET total_cogs') && q.params?.[2] === secondStockOrderId
    );
    assert.strictEqual(firstUpdate?.params?.[1], false);
    assert.strictEqual(secondUpdate?.params?.[1], true);
    console.log('[T-SYNC-U7] batch running stock flags only the overselling order: PASSED');

    const exclusiveTax = validateOrderPricing(
      [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
      catalogPrices,
      16650,
      20000,
      { taxRateBps: 1100, taxMode: 'EXCLUSIVE' }
    );
    assert.strictEqual(exclusiveTax.subtotal, 15000);
    assert.strictEqual(exclusiveTax.taxAmount, 1650);
    assert.strictEqual(exclusiveTax.totalAmount, 16650);
    assert.strictEqual(exclusiveTax.changeAmount, 3350);

    const inclusiveTax = validateOrderPricing(
      [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
      catalogPrices,
      15000,
      15000,
      { taxRateBps: 1100, taxMode: 'INCLUSIVE' }
    );
    assert.strictEqual(inclusiveTax.totalAmount, 15000);
    assert.strictEqual(inclusiveTax.subtotal + inclusiveTax.taxAmount, 15000);
    assert.strictEqual(inclusiveTax.subtotal, 13514);
    assert.strictEqual(inclusiveTax.taxAmount, 1486);
    console.log('[T-SYNC-U8] Exclusive & Inclusive 11% PPN pricing calculation: PASSED');

    const multiTax = validateOrderPricing(
      [{ product_id: paidProductId, quantity: 1, unit_price: 15000 }],
      catalogPrices,
      17400,
      20000,
      {
        taxRateBps: 0,
        taxMode: 'EXCLUSIVE',
        taxes: [
          { name: 'PPN', rate_bps: 1100, tax_mode: 'EXCLUSIVE' },
          { name: 'Service Charge', rate_bps: 500, tax_mode: 'EXCLUSIVE' },
        ],
      }
    );
    assert.strictEqual(multiTax.subtotal, 15000);
    assert.strictEqual(multiTax.taxAmount, 2400);
    assert.strictEqual(multiTax.totalAmount, 17400);
    assert.strictEqual(multiTax.taxBreakdown.length, 2);
    console.log('[T-SYNC-U9] Multi-tax (PPN + Service Charge) pricing calculation: PASSED');
  } finally {
    (pool as any).connect = originalConnect;
  }
}

if (require.main === module) {
  runSyncServiceUnitTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
