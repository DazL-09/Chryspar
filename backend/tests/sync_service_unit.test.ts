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
}) {
  const queries: QueryLog[] = [];
  const insertedShifts: Array<{ id: string; userId: string }> = [];
  const insertedOrders: Array<{ id: string; cashierId: string | null; deviceId: string | null }> = [];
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
        insertedOrders.push({ id: params?.[0], cashierId: params?.[3], deviceId: params?.[5] });
        return { rows: [{ id: params?.[0] }] };
      }
      if (normalized.includes('FROM product_store_costs')) {
        return { rows: [{ average_cost: '0' }] };
      }
      if (normalized.startsWith('INSERT INTO order_items')) {
        return { rows: [] };
      }
      if (normalized.startsWith('INSERT INTO inventory_ledger')) {
        return { rows: [{ id: 'ledger-1' }] };
      }
      if (normalized.includes('FROM inventory_ledger')) {
        return { rows: [{ current_stock: '10' }] };
      }
      if (normalized.startsWith('UPDATE orders SET total_cogs')) {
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
