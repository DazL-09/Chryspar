import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';

function mockRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res as Response & { statusCode: number; body: any; headers: Record<string, string> };
}

test('Ticket #46: loginCashier rejects requests missing cashier_id with 400', async () => {
  const { loginCashier } = await import('../../src/controllers/authController.ts');
  const req = {
    body: { store_id: 'store-1', pin: '123456' },
  } as Request;
  const res = mockRes();

  await loginCashier(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body?.success, false);
});

test('Ticket #46: createRateLimiter blocks requests over max with 429', async () => {
  const { createRateLimiter } = await import('../../src/middleware/rateLimit.ts');
  const { config } = await import('../../src/config/env.ts');
  const prevNodeEnv = config.nodeEnv;
  config.nodeEnv = 'development';
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 3,
    keyGenerator: (req) => req.ip || 'unknown',
    message: 'Too many attempts',
  });

  try {
    let nextCalls = 0;
    for (let i = 0; i < 3; i++) {
      const res = mockRes();
      limiter({ ip: '1.2.3.4' } as Request, res, () => {
        nextCalls++;
      });
      assert.equal(res.statusCode, 200);
    }
    assert.equal(nextCalls, 3);

    const blockedRes = mockRes();
    limiter({ ip: '1.2.3.4' } as Request, blockedRes, () => {
      nextCalls++;
    });
    assert.equal(blockedRes.statusCode, 429);
    assert.equal(blockedRes.body?.success, false);
    assert.equal(nextCalls, 3);
  } finally {
    config.nodeEnv = prevNodeEnv;
  }
});

test('ADR-0006: deviceRoutes registers POST /pair and OWNER/MANAGER POST /pairing-codes', async () => {
  const deviceRoutesModule = await import('../../src/routes/deviceRoutes.ts');
  const router = deviceRoutesModule.default as any;
  const pairLayer = router.stack.find((l: any) => l.route?.path === '/pair' && l.route?.methods?.post);
  const codesLayer = router.stack.find((l: any) => l.route?.path === '/pairing-codes' && l.route?.methods?.post);
  assert.ok(pairLayer, 'POST /pair route must exist on deviceRoutes');
  assert.ok(codesLayer, 'POST /pairing-codes route must exist on deviceRoutes');

  const pairHandlerNames = pairLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(!pairHandlerNames.includes('authenticateToken'), 'POST /pair must be unauthenticated');
  assert.ok(pairHandlerNames.includes('pairDevice'), `Expected pairDevice on POST /pair, got ${pairHandlerNames.join(', ')}`);

  const codesHandlerNames = codesLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(codesHandlerNames.includes('authenticateToken'), `Expected authenticateToken on POST /pairing-codes, got ${codesHandlerNames.join(', ')}`);
  assert.ok(codesHandlerNames.includes('createPairingCode'), `Expected createPairingCode on POST /pairing-codes, got ${codesHandlerNames.join(', ')}`);

  const roleMiddleware = codesLayer.route.stack.find(
    (s: any) => s.handle?.name !== 'authenticateToken' && s.handle?.name !== 'createPairingCode'
  )?.handle;
  assert.ok(roleMiddleware, 'Expected requireRole middleware on POST /pairing-codes');

  const cashierRes = mockRes();
  let cashierNext = false;
  roleMiddleware({ user: { companyId: 'c1', userId: 'u1', role: 'CASHIER' } } as any, cashierRes, () => {
    cashierNext = true;
  });
  assert.equal(cashierNext, false);
  assert.equal(cashierRes.statusCode, 403);

  const managerRes = mockRes();
  let managerNext = false;
  roleMiddleware({ user: { companyId: 'c1', userId: 'u2', role: 'MANAGER' } } as any, managerRes, () => {
    managerNext = true;
  });
  assert.equal(managerNext, true);
});

test('Ticket #48: resolveJwtSecret throws in production when secret is missing', async () => {
  const { resolveJwtSecret } = await import('../../src/config/env.ts');
  assert.throws(
    () => resolveJwtSecret(undefined, 'dev-fallback', 'JWT_SECRET', 'production'),
    /JWT_SECRET is required in production/
  );
  assert.equal(resolveJwtSecret('real-secret', 'dev-fallback', 'JWT_SECRET', 'production'), 'real-secret');
  assert.equal(resolveJwtSecret(undefined, 'dev-fallback', 'JWT_SECRET', 'development'), 'dev-fallback');
});

test('Ticket #49: userRoutes GET / enforces authenticateToken', async () => {
  const userRoutesModule = await import('../../src/routes/userRoutes.ts');
  const router = userRoutesModule.default as any;
  const authLayer = router.stack.find((l: any) => !l.route && l.handle?.name === 'authenticateToken');
  assert.ok(authLayer, 'Expected authenticateToken middleware on userRoutes');
  const getUsersLayer = router.stack.find((l: any) => l.route?.path === '/' && l.route?.methods?.get);
  assert.ok(getUsersLayer, 'GET / route must exist on userRoutes');
  const handlerNames = getUsersLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(handlerNames.includes('getUsers'), `Expected getUsers on GET /users, got ${handlerNames.join(', ')}`);
});

test('Ticket #50: validateOrderPricing rejects tampered totals, underpayment, missing total, and catalog price mismatch', async () => {
  const { validateOrderPricing } = await import('../../src/services/syncService.ts');
  const catalog = new Map<string, number>([['prod-1', 25000]]);

  const ok = validateOrderPricing(
    [{ product_id: 'prod-1', quantity: 2, unit_price: 25000 }],
    catalog,
    50000,
    60000
  );
  assert.equal(ok.totalAmount, 50000);
  assert.equal(ok.changeAmount, 10000);

  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 2, unit_price: 25000 }], catalog, 1000, 1000),
    /Total pesanan/
  );

  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 1, unit_price: 25000 }], catalog, undefined, 25000),
    /wajib diisi/
  );

  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 2, unit_price: 25000 }], catalog, 50000, 20000),
    /Jumlah pembayaran/
  );

  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 1, unit_price: 1 }], catalog, 1, 1),
    /tidak sesuai katalog/
  );
});

test('Issue #100: resolveNeedsReviewOrder rejects products outside the order and outside the company', async () => {
  const { resolveNeedsReviewOrder } = await import('../../src/controllers/reportController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const orderProductId = '11111111-1111-4111-8111-111111111111';
  const foreignProductId = '22222222-2222-4222-8222-222222222222';
  const orderId = '33333333-3333-4333-8333-333333333333';

  let companyProductRows: any[] = [];
  const queries: string[] = [];
  const fakeClient = {
    query: async (sql: string, params: any[] = []) => {
      queries.push(sql);
      const t = sql.trim();
      if (t === 'BEGIN' || t === 'COMMIT' || t === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM orders') && sql.includes('FOR UPDATE')) {
        return {
          rows: [
            {
              id: orderId,
              store_id: '44444444-4444-4444-8444-444444444444',
              invoice_number: 'INV-1',
              needs_review: true,
            },
          ],
        };
      }
      if (sql.includes('FROM order_items')) {
        return { rows: [{ product_id: orderProductId }] };
      }
      if (sql.includes('FROM products')) {
        return { rows: companyProductRows };
      }
      return { rows: [] };
    },
    release: () => {},
  };

  const origConnect = pool.connect.bind(pool);
  (pool as any).connect = async () => fakeClient;

  const callResolve = async (productId: string) => {
    const res = mockRes();
    await resolveNeedsReviewOrder(
      {
        user: { companyId: 'comp-1', userId: 'user-1', role: 'OWNER' },
        params: { orderId },
        body: { action: 'ADJUSTMENT', items: [{ product_id: productId, quantity_change: 5 }] },
      } as any,
      res
    );
    return res;
  };

  try {
    queries.length = 0;
    const foreignRes = await callResolve(foreignProductId);
    assert.equal(foreignRes.statusCode, 400);
    assert.match(foreignRes.body?.message || '', /tidak ada pada order ini/);
    assert.ok(!queries.some((q) => q.includes('UPDATE orders SET needs_review = false')));
    assert.ok(!queries.some((q) => q.includes('INSERT INTO inventory_ledger')));

    queries.length = 0;
    companyProductRows = [];
    const otherCompanyRes = await callResolve(orderProductId);
    assert.equal(otherCompanyRes.statusCode, 400);
    assert.match(otherCompanyRes.body?.message || '', /tidak ditemukan pada company ini/);
    assert.ok(!queries.some((q) => q.includes('UPDATE orders SET needs_review = false')));
  } finally {
    (pool as any).connect = origConnect;
  }
});

test('Issue #100: createProduct rejects foreign store_id and category_id before writing rows', async () => {
  const { createProduct } = await import('../../src/controllers/productController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const validStoreId = '11111111-1111-4111-8111-111111111111';
  const foreignStoreId = '22222222-2222-4222-8222-222222222222';
  const validCategoryId = '33333333-3333-4333-8333-333333333333';
  const foreignCategoryId = '44444444-4444-4444-8444-444444444444';

  const queries: Array<{ sql: string; params: any[] }> = [];
  const fakeClient = {
    query: async (sql: string, params: any[] = []) => {
      queries.push({ sql, params });
      const t = sql.trim();
      if (t === 'BEGIN' || t === 'COMMIT' || t === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM stores')) {
        return { rows: params[0] === validStoreId ? [{ id: validStoreId }] : [] };
      }
      if (sql.includes('FROM categories')) {
        return { rows: params[0] === validCategoryId ? [{ id: validCategoryId }] : [] };
      }
      if (sql.includes('INSERT INTO products')) {
        return {
          rows: [
            {
              id: 'prod-new',
              company_id: params[0],
              category_id: params[1],
              barcode: params[2],
              name: params[3],
              description: params[4],
              selling_price: params[5],
              min_stock: params[6],
              image_url: params[7],
              is_active: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };
      }
      return { rows: [] };
    },
    release: () => {},
  };

  const origConnect = pool.connect.bind(pool);
  (pool as any).connect = async () => fakeClient;

  const callCreate = async (body: any) => {
    const res = mockRes();
    await createProduct(
      { user: { companyId: 'comp-1', userId: 'user-1', storeId: null, role: 'OWNER' }, body } as any,
      res
    );
    return res;
  };
  const baseBody = { name: 'Produk X', selling_price: 15000, initial_stock: 0 };

  try {
    queries.length = 0;
    const foreignStoreRes = await callCreate({ ...baseBody, store_id: foreignStoreId, category_id: validCategoryId });
    assert.equal(foreignStoreRes.statusCode, 404);
    assert.match(foreignStoreRes.body?.message || '', /Store tidak ditemukan/);
    assert.ok(!queries.some((q) => q.sql.includes('INSERT INTO products')));

    queries.length = 0;
    const foreignCategoryRes = await callCreate({ ...baseBody, store_id: validStoreId, category_id: foreignCategoryId });
    assert.equal(foreignCategoryRes.statusCode, 404);
    assert.match(foreignCategoryRes.body?.message || '', /Kategori tidak ditemukan/);
    assert.ok(!queries.some((q) => q.sql.includes('INSERT INTO products')));

    queries.length = 0;
    const okRes = await callCreate({ ...baseBody, store_id: validStoreId, category_id: validCategoryId });
    assert.equal(okRes.statusCode, 201);
    const insertQuery = queries.find((q) => q.sql.includes('INSERT INTO products'));
    assert.ok(insertQuery);
    assert.equal(insertQuery!.params[1], validCategoryId);
  } finally {
    (pool as any).connect = origConnect;
  }
});

test('Issue #101: setMyPin rejects device tokens and ignores body user_id for Firebase self-service', async () => {
  const { setMyPin } = await import('../../src/controllers/userController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const selfId = '11111111-1111-4111-8111-111111111111';
  const victimId = '22222222-2222-4222-8222-222222222222';

  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    if (sql.trim().startsWith('UPDATE users')) {
      return { rows: [{ id: params[1] }] };
    }
    return { rows: [] };
  };

  try {
    const deviceRes = mockRes();
    await setMyPin(
      {
        user: { companyId: 'comp-1', userId: 'device-1', role: 'CASHIER' },
        device: { id: 'device-1', companyId: 'comp-1', storeId: 'store-1', deviceFingerprint: 'fp-1', deviceName: 'POS' },
        body: { user_id: victimId, pin: '111111' },
      } as any,
      deviceRes
    );
    assert.equal(deviceRes.statusCode, 403);
    assert.equal(deviceRes.body?.code, 'USE_SETUP_STAFF_PIN');
    assert.equal(queries.filter((q) => q.sql.trim().startsWith('UPDATE users')).length, 0);

    queries.length = 0;
    const selfRes = mockRes();
    await setMyPin(
      {
        user: { companyId: 'comp-1', userId: selfId, role: 'OWNER' },
        body: { user_id: victimId, pin: '222222' },
      } as any,
      selfRes
    );
    assert.equal(selfRes.statusCode, 200);
    assert.equal(selfRes.body?.pin_set, true);
    const updateQuery = queries.find((q) => q.sql.trim().startsWith('UPDATE users'));
    assert.ok(updateQuery);
    assert.equal(updateQuery!.params[1], selfId);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #101: updateMyProfile rejects device tokens and ignores body user_id for Firebase self-service', async () => {
  const { updateMyProfile } = await import('../../src/controllers/userController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const selfId = '11111111-1111-4111-8111-111111111111';
  const victimId = '22222222-2222-4222-8222-222222222222';

  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    if (sql.trim().startsWith('UPDATE users')) {
      return { rows: [{ id: params[1], name: params[0] }] };
    }
    return { rows: [] };
  };

  try {
    const deviceRes = mockRes();
    await updateMyProfile(
      {
        user: { companyId: 'comp-1', userId: 'device-1', role: 'CASHIER' },
        device: { id: 'device-1', companyId: 'comp-1', storeId: 'store-1', deviceFingerprint: 'fp-1', deviceName: 'POS' },
        body: { user_id: victimId, name: 'Nama Jahat' },
      } as any,
      deviceRes
    );
    assert.equal(deviceRes.statusCode, 403);
    assert.equal(deviceRes.body?.code, 'DEVICE_TOKEN_FORBIDDEN');
    assert.equal(queries.filter((q) => q.sql.trim().startsWith('UPDATE users')).length, 0);

    queries.length = 0;
    const selfRes = mockRes();
    await updateMyProfile(
      {
        user: { companyId: 'comp-1', userId: selfId, role: 'CASHIER' },
        body: { user_id: victimId, name: 'Nama Baru' },
      } as any,
      selfRes
    );
    assert.equal(selfRes.statusCode, 200);
    const updateQuery = queries.find((q) => q.sql.trim().startsWith('UPDATE users'));
    assert.ok(updateQuery);
    assert.equal(updateQuery!.params[1], selfId);
    assert.ok(!updateQuery!.params.includes(victimId));
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #101: createUser restricts MANAGER to CASHIER accounts in own store', async () => {
  const { createUser } = await import('../../src/controllers/userController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const managerStoreId = '11111111-1111-4111-8111-111111111111';
  const otherStoreId = '22222222-2222-4222-8222-222222222222';

  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    if (sql.includes('FROM stores')) {
      return { rows: [{ id: params[0] || managerStoreId }] };
    }
    if (sql.includes('INSERT INTO users')) {
      return { rows: [{ id: 'new-user', name: params[3], role: params[9], store_id: params[1] }] };
    }
    return { rows: [] };
  };

  const managerUser = { companyId: 'comp-1', userId: 'mgr-1', role: 'MANAGER', storeId: managerStoreId };
  const ownerUser = { companyId: 'comp-1', userId: 'owner-1', role: 'OWNER', storeId: null };
  const userInserts = () => queries.filter((q) => q.sql.includes('INSERT INTO users'));

  try {
    queries.length = 0;
    const ownerCreateRes = mockRes();
    await createUser(
      { user: managerUser, body: { name: 'X', role: 'OWNER', store_id: managerStoreId } } as any,
      ownerCreateRes
    );
    assert.equal(ownerCreateRes.statusCode, 403);
    assert.equal(userInserts().length, 0);

    queries.length = 0;
    const otherStoreRes = mockRes();
    await createUser(
      { user: managerUser, body: { name: 'Y', role: 'CASHIER', store_id: otherStoreId } } as any,
      otherStoreRes
    );
    assert.equal(otherStoreRes.statusCode, 403);
    assert.equal(userInserts().length, 0);

    queries.length = 0;
    const ownStoreRes = mockRes();
    await createUser(
      { user: managerUser, body: { name: 'Z', role: 'CASHIER', store_id: managerStoreId } } as any,
      ownStoreRes
    );
    assert.equal(ownStoreRes.statusCode, 201);
    assert.equal(userInserts()[0]?.params[1], managerStoreId);
    assert.equal(userInserts()[0]?.params[9], 'CASHIER');

    queries.length = 0;
    const ownerOkRes = mockRes();
    await createUser(
      { user: ownerUser, body: { name: 'W', role: 'MANAGER', store_id: otherStoreId } } as any,
      ownerOkRes
    );
    assert.equal(ownerOkRes.statusCode, 201);
    assert.equal(userInserts()[0]?.params[1], otherStoreId);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #101: updateUser restricts MANAGER targets and preserves is_active when omitted', async () => {
  const { updateUser } = await import('../../src/controllers/userController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const managerStoreId = '11111111-1111-4111-8111-111111111111';
  const otherStoreId = '22222222-2222-4222-8222-222222222222';
  const targetId = '33333333-3333-4333-8333-333333333333';

  let targetRow: any = { id: targetId, role: 'OWNER', store_id: managerStoreId };
  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    if (sql.includes('FROM users')) {
      return { rows: [targetRow] };
    }
    if (sql.includes('FROM stores')) {
      return { rows: [{ id: params[0] || otherStoreId }] };
    }
    if (sql.trim().startsWith('UPDATE users')) {
      return { rows: [{ id: params[5], name: params[0], is_active: params[2] }] };
    }
    return { rows: [] };
  };

  const managerUser = { companyId: 'comp-1', userId: 'mgr-1', role: 'MANAGER', storeId: managerStoreId };
  const ownerUser = { companyId: 'comp-1', userId: 'owner-1', role: 'OWNER', storeId: null };
  const userUpdates = () => queries.filter((q) => q.sql.trim().startsWith('UPDATE users'));

  const callUpdate = async (user: any, body: any) => {
    const res = mockRes();
    await updateUser({ user, params: { id: targetId }, body } as any, res);
    return res;
  };

  try {
    queries.length = 0;
    targetRow = { id: targetId, role: 'OWNER', store_id: managerStoreId };
    const ownerTargetRes = await callUpdate(managerUser, { name: 'Baru' });
    assert.equal(ownerTargetRes.statusCode, 403);
    assert.equal(userUpdates().length, 0);

    queries.length = 0;
    targetRow = { id: targetId, role: 'CASHIER', store_id: otherStoreId };
    const otherStoreTargetRes = await callUpdate(managerUser, { name: 'Baru' });
    assert.equal(otherStoreTargetRes.statusCode, 403);
    assert.equal(userUpdates().length, 0);

    queries.length = 0;
    targetRow = { id: targetId, role: 'CASHIER', store_id: managerStoreId };
    const reassignRes = await callUpdate(managerUser, { name: 'Baru', store_id: otherStoreId });
    assert.equal(reassignRes.statusCode, 403);
    assert.equal(userUpdates().length, 0);

    queries.length = 0;
    targetRow = { id: targetId, role: 'CASHIER', store_id: otherStoreId };
    const preserveRes = await callUpdate(ownerUser, { name: 'Baru' });
    assert.equal(preserveRes.statusCode, 200);
    assert.strictEqual(userUpdates()[0]?.params[2], null);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Ticket #51: reconcileShift locks cash_shifts row with FOR UPDATE', async () => {
  const { reconcileShift } = await import('../../src/services/shiftService.ts');
  const queries: string[] = [];
  const fakeClient = {
    async query(sql: string) {
      queries.push(sql);
      if (sql.includes('FROM cash_shifts')) {
        return { rows: [{ id: 'shift-1', start_cash: '50000', actual_cash: null, status: 'OPEN' }] };
      }
      if (sql.includes('SUM(total_amount)')) {
        return { rows: [{ total_cash: '25000' }] };
      }
      return { rows: [] };
    },
  } as any;

  const result = await reconcileShift('shift-1', 75000, '2026-12-09T12:00:00Z', fakeClient);
  assert.equal(result.expected_cash, 75000);
  assert.equal(result.variance, 0);
  assert.ok(
    queries.some((q) => q.includes('FROM cash_shifts') && q.includes('FOR UPDATE')),
    `Expected FOR UPDATE lock on cash_shifts query, got: ${queries[0]}`
  );
});

test('Ticket #52: getWibDayBounds treats 01:30 WIB (18:30 UTC prev day) as current WIB day', async () => {
  const { getWibDayBounds } = await import('../../src/utils/timezone.ts');
  const now = new Date('2026-12-08T18:30:00Z');
  const bounds = getWibDayBounds(now);
  assert.equal(bounds.wibDate, '2026-12-09');
  assert.equal(bounds.startIso, '2026-12-09T00:00:00+07:00');
  assert.equal(bounds.endIso, '2026-12-09T23:59:59.999+07:00');
});

test('Ticket #56: buildOrderFilterClause builds parameterized SQL filters consistently', async () => {
  const { buildOrderFilterClause } = await import('../../src/controllers/reportController.ts');
  const { whereSql, params } = buildOrderFilterClause({
    companyId: 'comp-1',
    storeId: 'store-1',
    startDate: '2026-12-01T00:00:00+07:00',
    endDate: '2026-12-09T23:59:59+07:00',
    alias: 'o',
  });
  assert.equal(
    whereSql,
    "o.company_id = $1 AND o.status = 'COMPLETED' AND o.store_id = $2 AND o.created_at >= $3 AND o.created_at <= $4"
  );
  assert.deepEqual(params, ['comp-1', 'store-1', '2026-12-01T00:00:00+07:00', '2026-12-09T23:59:59+07:00']);
});

test('Issue #102: buildOrderFilterClause treats date-only bounds as whole WIB days', async () => {
  const { buildOrderFilterClause } = await import('../../src/controllers/reportController.ts');
  const { whereSql, params } = buildOrderFilterClause({
    companyId: 'comp-1',
    storeId: 'store-1',
    startDate: '2026-12-01',
    endDate: '2026-12-09',
    alias: 'o',
  });
  assert.equal(
    whereSql,
    "o.company_id = $1 AND o.status = 'COMPLETED' AND o.store_id = $2 AND (o.created_at AT TIME ZONE 'Asia/Jakarta') >= ($3::date)::timestamp AND (o.created_at AT TIME ZONE 'Asia/Jakarta') < (($4::date) + 1)::timestamp"
  );
  assert.deepEqual(params, ['comp-1', 'store-1', '2026-12-01', '2026-12-09']);
});

test('Issue #102: getSummaryReport applies the same WIB date range to sales, trend, and shift variance', async () => {
  const { getSummaryReport } = await import('../../src/controllers/reportController.ts');
  const { pool } = await import('../../src/config/db.ts');

  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    if (sql.includes('to_char')) {
      return { rows: [] };
    }
    if (sql.includes('GROUP BY payment_method')) {
      return { rows: [] };
    }
    if (sql.includes('FROM order_items')) {
      return { rows: [] };
    }
    if (sql.includes('FROM cash_shifts')) {
      return { rows: [{ total_variance: '0', closed_shifts_count: 0 }] };
    }
    if (sql.includes('needs_review = true')) {
      return { rows: [{ count: 0 }] };
    }
    if (sql.includes('SUM(total_amount)')) {
      return { rows: [{ total_sales: '1000', total_cogs: '400', order_count: '2' }] };
    }
    return { rows: [] };
  };

  try {
    const res = mockRes();
    await getSummaryReport(
      {
        user: { companyId: 'comp-1', userId: 'owner-1', role: 'OWNER', storeId: null },
        query: { from: '2026-12-01', to: '2026-12-09' },
      } as any,
      res
    );
    assert.equal(res.statusCode, 200);

    const salesQuery = queries.find((q) => q.sql.includes('SUM(total_amount)') && !q.sql.includes('GROUP BY'));
    assert.ok(salesQuery);
    assert.ok(salesQuery!.sql.includes("(created_at AT TIME ZONE 'Asia/Jakarta') >= ($2::date)::timestamp"));
    assert.ok(salesQuery!.sql.includes("(created_at AT TIME ZONE 'Asia/Jakarta') < (($3::date) + 1)::timestamp"));

    const varianceQuery = queries.find((q) => q.sql.includes('FROM cash_shifts'));
    assert.ok(varianceQuery);
    assert.ok(varianceQuery!.sql.includes("(COALESCE(closed_at, opened_at) AT TIME ZONE 'Asia/Jakarta') >= ($2::date)::timestamp"));
    assert.ok(varianceQuery!.sql.includes("(COALESCE(closed_at, opened_at) AT TIME ZONE 'Asia/Jakarta') < (($3::date) + 1)::timestamp"));
    assert.deepEqual(varianceQuery!.params, ['comp-1', '2026-12-01', '2026-12-09']);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #63: getFirebaseAuthService throws in production when mock or non-production mode is configured', async () => {
  const { config } = await import('../../src/config/env.ts');
  const { getFirebaseAuthService, setFirebaseAuthService } = await import('../../src/services/firebaseAuthService.ts');

  const prevNodeEnv = config.nodeEnv;
  const prevMode = config.firebaseAuthMode;
  const prevSaJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const prevGac = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  try {
    setFirebaseAuthService(null);
    config.nodeEnv = 'production';
    config.firebaseAuthMode = 'mock';
    assert.throws(() => getFirebaseAuthService(), /production/i);

    setFirebaseAuthService(null);
    config.firebaseAuthMode = 'auto';
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    assert.throws(() => getFirebaseAuthService(), /production/i);
  } finally {
    setFirebaseAuthService(null);
    config.nodeEnv = prevNodeEnv;
    config.firebaseAuthMode = prevMode;
    if (prevSaJson !== undefined) process.env.FIREBASE_SERVICE_ACCOUNT_JSON = prevSaJson;
    if (prevGac !== undefined) process.env.GOOGLE_APPLICATION_CREDENTIALS = prevGac;
  }
});

test('Issue #63: MockFirebaseAuthService.verifyIdToken returns authTime from numeric auth_time claim', async () => {
  const jwt = (await import('jsonwebtoken')).default;
  const { config } = await import('../../src/config/env.ts');
  const { MockFirebaseAuthService } = await import('../../src/services/mockFirebaseAuthService.ts');

  const svc = new MockFirebaseAuthService();
  const withAuthTime = jwt.sign({ uid: 'u-1', auth_time: 1733788800 }, config.jwtSecret);
  const withoutAuthTime = jwt.sign({ uid: 'u-2', auth_time: 'not-a-number' }, config.jwtSecret);

  const verified1 = await svc.verifyIdToken(withAuthTime);
  assert.equal(verified1.authTime, 1733788800);

  const verified2 = await svc.verifyIdToken(withoutAuthTime);
  assert.equal(verified2.authTime, undefined);
});

test('Issue #63: shiftRoutes enforces authenticateToken on read routes and requireRole on reconcile', async () => {
  const shiftRoutesModule = await import('../../src/routes/shiftRoutes.ts');
  const router = shiftRoutesModule.default as any;

  const authLayer = router.stack.find((l: any) => !l.route && l.handle?.name === 'authenticateToken');
  assert.ok(authLayer, 'Expected authenticateToken middleware on shiftRoutes');

  const getListLayer = router.stack.find((l: any) => l.route?.path === '/' && l.route?.methods?.get);
  assert.ok(getListLayer, 'GET / route must exist on shiftRoutes');
  const getListHandlers = getListLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(getListHandlers.includes('getShifts'), `Expected getShifts on GET /shifts, got ${getListHandlers.join(', ')}`);

  const getByIdLayer = router.stack.find((l: any) => l.route?.path === '/:id' && l.route?.methods?.get);
  assert.ok(getByIdLayer, 'GET /:id route must exist on shiftRoutes');
  const getByIdHandlers = getByIdLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(getByIdHandlers.includes('getShiftById'), `Expected getShiftById on GET /shifts/:id, got ${getByIdHandlers.join(', ')}`);

  const reconcileLayer = router.stack.find((l: any) => l.route?.path === '/:id/reconcile' && l.route?.methods?.post);
  assert.ok(reconcileLayer, 'POST /:id/reconcile route must exist on shiftRoutes');
  const reconcileHandlers = reconcileLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(reconcileHandlers.includes('reconcileShiftEndpoint'), `Expected reconcileShiftEndpoint on POST /shifts/:id/reconcile, got ${reconcileHandlers.join(', ')}`);
  assert.ok(reconcileHandlers.some((n: string) => n !== 'reconcileShiftEndpoint'), 'Expected requireRole middleware on POST /shifts/:id/reconcile');
});

test('Issue #63: inventoryService locks product row with FOR UPDATE before restock and adjustment', async () => {
  const { applyMovingAverageRestock, recordStockAdjustment } = await import('../../src/services/inventoryService.ts');

  const restockQueries: string[] = [];
  const fakeClient1 = {
    async query(sql: string) {
      restockQueries.push(sql);
      if (sql.includes('AS stock')) return { rows: [{ stock: '10' }] };
      if (sql.includes('FROM product_store_costs')) return { rows: [{ average_cost: '5000' }] };
      if (sql.includes('INSERT INTO inventory_ledger')) return { rows: [{ id: 'ledger-1' }] };
      return { rows: [] };
    },
  } as any;

  await applyMovingAverageRestock(
    { companyId: 'c1', storeId: 's1', productId: 'p1', quantity: 5, unitCost: 6000 },
    fakeClient1
  );
  assert.ok(
    restockQueries[0]?.includes('FROM products') && restockQueries[0]?.includes('FOR UPDATE'),
    `Expected first query in applyMovingAverageRestock to lock products row, got: ${restockQueries[0]}`
  );

  const adjustQueries: string[] = [];
  const fakeClient2 = {
    async query(sql: string) {
      adjustQueries.push(sql);
      if (sql.includes('AS stock')) return { rows: [{ stock: '10' }] };
      if (sql.includes('FROM product_store_costs')) return { rows: [{ average_cost: '5000' }] };
      if (sql.includes('INSERT INTO inventory_ledger')) return { rows: [{ id: 'ledger-1' }] };
      return { rows: [] };
    },
  } as any;

  await recordStockAdjustment(
    { companyId: 'c1', storeId: 's1', productId: 'p1', actualQuantity: 8, userId: 'u1' },
    fakeClient2
  );
  assert.ok(
    adjustQueries[0]?.includes('FROM products') && adjustQueries[0]?.includes('FOR UPDATE'),
    `Expected first query in recordStockAdjustment to lock products row, got: ${adjustQueries[0]}`
  );
});

test('Issue #68: errorHandler masks 5xx details in production and includes request_id', async () => {
  const { errorHandler, requestIdMiddleware } = await import('../../src/middleware/errorHandler');
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    const req: any = { method: 'POST', originalUrl: '/api/v1/sync/batch', headers: {} };
    const headers: Record<string, string> = {};
    const res: any = {
      statusCode: 200,
      body: null as any,
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: any) {
        this.body = payload;
        return this;
      },
    };
    requestIdMiddleware(req, res, () => {});
    assert.ok(headers['X-Request-Id'], 'Expected X-Request-Id header');

    process.env.NODE_ENV = 'production';
    errorHandler(new Error('relation "cash_shifts" violates foreign key'), req, res, () => {});
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.message, 'Terjadi kesalahan internal server.');
    assert.equal(res.body.stack, undefined);
    assert.equal(res.body.request_id, headers['X-Request-Id']);

    process.env.NODE_ENV = 'development';
    errorHandler(new Error('dev sql detail'), req, res, () => {});
    assert.equal(res.body.message, 'dev sql detail');
    assert.ok(typeof res.body.stack === 'string' && res.body.stack.length > 0);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
  }
});

test('Empty Shift Void: shiftRoutes POST /:id/void enforces requireRole', async () => {
  const shiftRoutesModule = await import('../../src/routes/shiftRoutes.ts');
  const router = shiftRoutesModule.default as any;

  const voidLayer = router.stack.find((l: any) => l.route?.path === '/:id/void' && l.route?.methods?.post);
  assert.ok(voidLayer, 'POST /:id/void route must exist on shiftRoutes');
  const handlers = voidLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(handlers.includes('voidShift'), `Expected voidShift on POST /shifts/:id/void, got ${handlers.join(', ')}`);
  assert.ok(
    handlers.some((n: string) => n !== 'voidShift'),
    'Expected requireRole middleware on POST /shifts/:id/void'
  );
});

test('Empty Shift Void: voidEmptyShift rejects shifts with active orders and voids empty shifts', async () => {
  const { voidEmptyShift } = await import('../../src/services/shiftService.ts');

  const fakeClientWithOrders = {
    async query(sql: string) {
      if (sql.includes('FROM cash_shifts')) {
        return { rows: [{ id: 'shift-1', company_id: 'comp-1', status: 'OPEN' }] };
      }
      if (sql.includes('FROM orders')) {
        return { rows: [{ cnt: 2 }] };
      }
      return { rows: [] };
    },
  } as any;

  await assert.rejects(
    () =>
      voidEmptyShift(
        { shiftId: 'shift-1', companyId: 'comp-1', userId: 'user-1', reason: 'Buka tidak sengaja' },
        fakeClientWithOrders
      ),
    (err: any) => err?.statusCode === 400 && /transaksi/i.test(err?.message)
  );

  const executedQueries: Array<{ sql: string; params: any[] }> = [];
  const fakeClientEmpty = {
    async query(sql: string, params: any[] = []) {
      executedQueries.push({ sql, params });
      if (sql.includes('FROM cash_shifts')) {
        return { rows: [{ id: 'shift-2', company_id: 'comp-1', status: 'OPEN' }] };
      }
      if (sql.includes('FROM orders')) {
        return { rows: [{ cnt: 0 }] };
      }
      return { rows: [] };
    },
  } as any;

  const result = await voidEmptyShift(
    { shiftId: 'shift-2', companyId: 'comp-1', userId: 'user-1', reason: 'Salah buka shift' },
    fakeClientEmpty
  );

  assert.deepEqual(result, {
    id: 'shift-2',
    status: 'VOIDED',
    void_reason: 'Salah buka shift',
    void_by: 'user-1',
  });
  assert.ok(
    executedQueries.some((q) => q.sql.includes('FROM cash_shifts') && q.sql.includes('FOR UPDATE')),
    'Expected FOR UPDATE lock on cash_shifts'
  );
  assert.ok(
    executedQueries.some((q) => q.sql.includes("UPDATE cash_shifts") && q.sql.includes("status = 'VOIDED'")),
    'Expected UPDATE cash_shifts to VOIDED'
  );
  assert.ok(
    executedQueries.some(
      (q) => q.sql.includes('INSERT INTO audit_logs') && q.params.includes('SHIFT_VOID')
    ),
    'Expected SHIFT_VOID audit log insert'
  );
});

test('Empty Shift Void: voidShift controller validates UUID id and non-empty reason', async () => {
  const { voidShift } = await import('../../src/controllers/shiftController.ts');

  const badIdReq = {
    user: { companyId: 'comp-1', userId: 'user-1' },
    params: { id: 'not-a-uuid' },
    body: { reason: 'Test' },
  } as unknown as Request;
  const badIdRes = mockRes();
  await voidShift(badIdReq, badIdRes);
  assert.equal(badIdRes.statusCode, 400);
  assert.equal(badIdRes.body?.success, false);

  const emptyReasonReq = {
    user: { companyId: 'comp-1', userId: 'user-1' },
    params: { id: '11111111-1111-1111-1111-111111111111' },
    body: { reason: '   ' },
  } as unknown as Request;
  const emptyReasonRes = mockRes();
  await voidShift(emptyReasonReq, emptyReasonRes);
  assert.equal(emptyReasonRes.statusCode, 400);
  assert.equal(emptyReasonRes.body?.success, false);
});

test('Issue #73: pairDemoDevice fails closed when reviewer demo env vars are unset and rejects non-reviewer users', async () => {
  const { config } = await import('../../src/config/env.ts');
  const { pairDemoDevice } = await import('../../src/controllers/deviceController.ts');
  const deviceRoutesModule = await import('../../src/routes/deviceRoutes.ts');

  const prevEmail = config.reviewerDemoEmail;
  const prevStoreId = config.reviewerDemoStoreId;

  try {
    config.reviewerDemoEmail = '';
    config.reviewerDemoStoreId = '';
    const unsetReq = {
      headers: { 'x-device-fingerprint': 'fp-demo' },
      user: {
        userId: '11111111-1111-1111-1111-111111111111',
        firebaseUid: 'fb-reviewer',
        companyId: 'comp-1',
        role: 'CASHIER',
        email: 'reviewer@chryspar.app',
        name: 'Reviewer',
      },
      body: { device_fingerprint: 'fp-demo', device_name: 'POS Demo' },
    } as unknown as Request;
    const unsetRes = mockRes();
    await pairDemoDevice(unsetReq, unsetRes);
    assert.equal(unsetRes.statusCode, 403);
    assert.equal(unsetRes.body?.success, false);

    config.reviewerDemoEmail = 'reviewer@chryspar.app';
    config.reviewerDemoStoreId = '22222222-2222-2222-2222-222222222222';
    const nonReviewerReq = {
      headers: { 'x-device-fingerprint': 'fp-demo' },
      user: {
        userId: '11111111-1111-1111-1111-111111111111',
        firebaseUid: 'fb-other',
        companyId: 'comp-1',
        role: 'CASHIER',
        email: 'other@example.com',
        name: 'Other User',
      },
      body: { device_fingerprint: 'fp-demo', device_name: 'POS Demo' },
    } as unknown as Request;
    const nonReviewerRes = mockRes();
    await pairDemoDevice(nonReviewerReq, nonReviewerRes);
    assert.equal(nonReviewerRes.statusCode, 403);
    assert.equal(nonReviewerRes.body?.success, false);

    const router = deviceRoutesModule.default as any;
    const pairDemoLayer = router.stack.find((l: any) => l.route?.path === '/pair-demo' && l.route?.methods?.post);
    assert.ok(pairDemoLayer, 'POST /pair-demo route must exist on deviceRoutes');
    const handlers = pairDemoLayer.route.stack.map((s: any) => s.handle?.name);
    assert.ok(handlers.includes('authenticateToken'), `Expected authenticateToken on POST /pair-demo, got ${handlers.join(', ')}`);
  } finally {
    config.reviewerDemoEmail = prevEmail;
    config.reviewerDemoStoreId = prevStoreId;
  }
});

test('Issue #76: userRoutes PATCH /me uses authenticateToken without requireMfa or requireRole and precedes /:id', async () => {
  const userRoutesModule = await import('../../src/routes/userRoutes.ts');
  const router = userRoutesModule.default as any;

  const authLayerIdx = router.stack.findIndex(
    (l: any) => !l.route && l.handle?.name === 'authenticateToken'
  );
  const patchMeIdx = router.stack.findIndex(
    (l: any) => l.route?.path === '/me' && l.route?.methods?.patch
  );
  const patchIdIdx = router.stack.findIndex(
    (l: any) => l.route?.path === '/:id' && l.route?.methods?.patch
  );

  assert.ok(authLayerIdx !== -1, 'Expected authenticateToken middleware on userRoutes');
  assert.ok(patchMeIdx !== -1, 'PATCH /me route must exist on userRoutes');
  assert.ok(patchIdIdx !== -1, 'PATCH /:id route must exist on userRoutes');
  assert.ok(authLayerIdx < patchMeIdx, 'Expected authenticateToken before PATCH /me');
  assert.ok(patchMeIdx < patchIdIdx, 'Expected PATCH /me to be registered before PATCH /:id');

  const patchMeHandlers = router.stack[patchMeIdx].route.stack.map((s: any) => s.handle?.name);
  assert.deepEqual(patchMeHandlers, ['updateMyProfile']);
});

test('Issue #76: updateMyProfile only updates name and avatar_url and never modifies role, company_id, store_id, or email', async () => {
  const { updateMyProfile } = await import('../../src/controllers/userController.ts');
  const { pool } = await import('../../src/config/db.ts');

  const origQuery = pool.query.bind(pool);
  const executedQueries: Array<{ sql: string; params: any[] }> = [];

  (pool as any).query = async (sql: string, params: any[] = []) => {
    executedQueries.push({ sql, params });
    return {
      rows: [
        {
          id: 'user-1',
          name: 'Kasir Updated',
          email: 'kasir@example.com',
          role: 'CASHIER',
          store_id: 'store-1',
          company_id: 'comp-1',
          avatar_url: 'https://example.com/avatar.png',
        },
      ],
    };
  };

  try {
    const emptyNameReq = {
      user: { userId: 'user-1', companyId: 'comp-1', role: 'CASHIER' },
      body: { name: '   ' },
    } as unknown as Request;
    const emptyNameRes = mockRes();
    await updateMyProfile(emptyNameReq, emptyNameRes);
    assert.equal(emptyNameRes.statusCode, 400);
    assert.equal(emptyNameRes.body?.success, false);
    assert.equal(executedQueries.length, 0);

    const forbiddenOnlyReq = {
      user: { userId: 'user-1', companyId: 'comp-1', role: 'CASHIER' },
      body: { role: 'OWNER', company_id: 'comp-2', store_id: 'store-2', email: 'hack@example.com' },
    } as unknown as Request;
    const forbiddenOnlyRes = mockRes();
    await updateMyProfile(forbiddenOnlyReq, forbiddenOnlyRes);
    assert.equal(forbiddenOnlyRes.statusCode, 400);
    assert.equal(forbiddenOnlyRes.body?.success, false);
    assert.equal(executedQueries.length, 0);

    const validReq = {
      user: { userId: 'user-1', companyId: 'comp-1', role: 'CASHIER' },
      body: {
        name: '  Kasir Updated  ',
        avatar_url: 'https://example.com/avatar.png',
        role: 'OWNER',
        company_id: 'comp-2',
        store_id: 'store-2',
        email: 'hack@example.com',
      },
    } as unknown as Request;
    const validRes = mockRes();
    await updateMyProfile(validReq, validRes);

    assert.equal(validRes.statusCode, 200);
    assert.equal(validRes.body?.success, true);
    assert.equal(executedQueries.length, 1);

    const { sql, params } = executedQueries[0];
    const setPart = sql.split('WHERE')[0];
    assert.ok(setPart.includes('name = $1'), `Expected name update in SQL: ${sql}`);
    assert.ok(setPart.includes('avatar_url = $2'), `Expected avatar_url update in SQL: ${sql}`);
    assert.ok(!setPart.includes('role'), `SQL SET must not touch role: ${sql}`);
    assert.ok(!setPart.includes('company_id'), `SQL SET must not touch company_id: ${sql}`);
    assert.ok(!setPart.includes('store_id'), `SQL SET must not touch store_id: ${sql}`);
    assert.ok(!setPart.includes('email'), `SQL SET must not touch email: ${sql}`);
    assert.deepEqual(params, ['Kasir Updated', 'https://example.com/avatar.png', 'user-1', 'comp-1']);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('ADR-0006: deviceRoutes removes /login-bind and /resume', async () => {
  const deviceRoutesModule = await import('../../src/routes/deviceRoutes.ts');
  const router = deviceRoutesModule.default as any;
  assert.equal(router.stack.find((l: any) => l.route?.path === '/login-bind'), undefined);
  assert.equal(router.stack.find((l: any) => l.route?.path === '/resume'), undefined);
});

test('Issue #89: requireRole allows authenticated OWNER', async () => {
  const { requireRole } = await import('../../src/middleware/auth.ts');
  let nextCalled = false;
  const res = mockRes();
  requireRole(['OWNER'])(
    { user: { companyId: 'c1', userId: 'u1', role: 'OWNER' } } as any,
    res,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, 200);
});

test('Issue #90: deviceRoutes POST /setup-staff-pin registers authenticateToken and setupStaffPin', async () => {
  const deviceRoutesModule = await import('../../src/routes/deviceRoutes.ts');
  const router = deviceRoutesModule.default as any;
  const layer = router.stack.find((l: any) => l.route?.path === '/setup-staff-pin' && l.route?.methods?.post);
  assert.ok(layer, 'POST /setup-staff-pin route must exist on deviceRoutes');
  const handlerNames = layer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(
    handlerNames.includes('authenticateToken'),
    `Expected authenticateToken on POST /setup-staff-pin, got ${handlerNames.join(', ')}`
  );
  assert.ok(
    handlerNames.includes('setupStaffPin'),
    `Expected setupStaffPin on POST /setup-staff-pin, got ${handlerNames.join(', ')}`
  );
});

function stubSetupStaffPinPool(pool: any, state: any) {
  const queries: Array<{ sql: string; params: any[] }> = [];
  const clientQuery = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    const trimmed = sql.trim();
    if (trimmed === 'BEGIN' || trimmed === 'COMMIT' || trimmed === 'ROLLBACK') {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM device_pairing_codes') && sql.includes('code = $1')) {
      return { rows: state.activationCode ? [state.activationCode] : [] };
    }
    if (sql.includes('FROM device_pairing_codes') && sql.includes('used_by_device_id = $1')) {
      return { rows: state.boundCode ? [state.boundCode] : [] };
    }
    if (sql.includes('UPDATE device_pairing_codes')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM devices')) {
      return { rows: state.deviceRegisteredBy ? [{ registered_by: state.deviceRegisteredBy }] : [] };
    }
    if (sql.includes('FROM users')) {
      return { rows: state.user && params[0] === state.user.id ? [state.user] : [] };
    }
    if (trimmed.startsWith('UPDATE users')) {
      return { rows: [], rowCount: 1 };
    }
    return { rows: [] };
  };
  (pool as any).connect = async () => ({ query: clientQuery, release: () => {} });
  return queries;
}

test('Issue #90: setupStaffPin rejects arbitrary user_id, accepts only device-bound/legacy registered_by user', async () => {
  const { setupStaffPin } = await import('../../src/controllers/deviceController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const validUserId = '11111111-1111-4111-8111-111111111111';
  const otherUserId = '22222222-2222-4222-8222-222222222222';
  const device = {
    id: 'dev-1',
    companyId: 'comp-1',
    storeId: 'store-1',
    deviceFingerprint: 'fp-1',
    deviceName: 'POS 1',
  };

  const noDeviceRes = mockRes();
  await setupStaffPin({ body: { user_id: validUserId, pin: '123456' } } as any, noDeviceRes);
  assert.equal(noDeviceRes.statusCode, 403);
  assert.equal(noDeviceRes.body?.success, false);

  const state: any = {
    user: { id: validUserId, company_id: 'comp-1', store_id: 'store-1', pin_hash: null },
    boundCode: null,
    activationCode: null,
    deviceRegisteredBy: otherUserId,
  };
  const origConnect = pool.connect.bind(pool);
  const queries = stubSetupStaffPinPool(pool, state);
  const userUpdates = () => queries.filter((q) => q.sql.trim().startsWith('UPDATE users'));

  try {
    const arbitraryRes = mockRes();
    await setupStaffPin({ device, body: { user_id: validUserId, pin: '123456' } } as any, arbitraryRes);
    assert.equal(arbitraryRes.statusCode, 403);
    assert.equal(arbitraryRes.body?.code, 'ACTIVATION_REQUIRED');
    assert.equal(userUpdates().length, 0);

    state.deviceRegisteredBy = validUserId;
    queries.length = 0;
    const legacyRes = mockRes();
    await setupStaffPin({ device, body: { user_id: validUserId, pin: '654321' } } as any, legacyRes);
    assert.equal(legacyRes.statusCode, 200);
    assert.equal(legacyRes.body?.success, true);
    assert.equal(legacyRes.body?.message, 'PIN kasir berhasil diatur.');

    const updateQuery = userUpdates()[0];
    assert.ok(updateQuery, 'Expected UPDATE users query');
    assert.ok(updateQuery!.sql.includes('pin_updated_at = NOW()'), 'Expected pin_updated_at set on PIN setup');
    assert.ok(updateQuery!.params[0].startsWith('$argon2id$'), 'Expected argon2id hashed PIN');
    assert.equal(updateQuery!.params[1], validUserId);
    assert.equal(updateQuery!.params[2], 'comp-1');
  } finally {
    (pool as any).connect = origConnect;
  }
});

test('Targeted activation: setupStaffPin resolves user from token bound to device, burns token on PIN set', async () => {
  const { setupStaffPin } = await import('../../src/controllers/deviceController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const validUserId = '11111111-1111-4111-8111-111111111111';
  const otherUserId = '22222222-2222-4222-8222-222222222222';
  const device = {
    id: 'dev-1',
    companyId: 'comp-1',
    storeId: 'store-1',
    deviceFingerprint: 'fp-1',
    deviceName: 'POS 1',
  };
  const future = new Date(Date.now() + 300_000).toISOString();
  const past = new Date(Date.now() - 1000).toISOString();

  const state: any = {
    user: { id: validUserId, company_id: 'comp-1', store_id: 'store-1', pin_hash: null },
    boundCode: { id: 'pair-1', target_user_id: validUserId, expires_at: future },
    activationCode: null,
    deviceRegisteredBy: null,
  };
  const origConnect = pool.connect.bind(pool);
  const queries = stubSetupStaffPinPool(pool, state);
  const userUpdates = () => queries.filter((q) => q.sql.trim().startsWith('UPDATE users'));
  const burnUpdates = () => queries.filter((q) => q.sql.includes('UPDATE device_pairing_codes') && q.sql.includes('pin_setup_at'));

  const reset = (overrides: any = {}) => {
    state.user = { id: validUserId, company_id: 'comp-1', store_id: 'store-1', pin_hash: null };
    state.boundCode = { id: 'pair-1', target_user_id: validUserId, expires_at: future };
    state.activationCode = null;
    state.deviceRegisteredBy = null;
    Object.assign(state, overrides);
    queries.length = 0;
  };

  try {
    reset({ user: { id: validUserId, company_id: 'comp-1', store_id: 'store-1', pin_hash: '$argon2id$existing' } });
    const conflictRes = mockRes();
    await setupStaffPin({ device, body: { pin: '123456' } } as any, conflictRes);
    assert.equal(conflictRes.statusCode, 409);
    assert.equal(conflictRes.body?.message, 'PIN kasir sudah diatur. Hubungi Manager untuk reset PIN.');
    assert.equal(userUpdates().length, 0);

    reset();
    const mismatchRes = mockRes();
    await setupStaffPin({ device, body: { user_id: otherUserId, pin: '123456' } } as any, mismatchRes);
    assert.equal(mismatchRes.statusCode, 403);
    assert.equal(mismatchRes.body?.code, 'ACTIVATION_USER_MISMATCH');
    assert.equal(userUpdates().length, 0);

    reset();
    const boundOkRes = mockRes();
    await setupStaffPin({ device, body: { pin: '123456' } } as any, boundOkRes);
    assert.equal(boundOkRes.statusCode, 200);
    assert.equal(userUpdates()[0]?.params[1], validUserId);
    assert.equal(burnUpdates().length, 1);
    assert.ok(!burnUpdates()[0].sql.includes('used_at = NOW()'), 'Device-bound token burn must only set pin_setup_at');

    reset({ boundCode: { id: 'pair-1', target_user_id: validUserId, expires_at: past } });
    const boundExpiredRes = mockRes();
    await setupStaffPin({ device, body: { pin: '123456' } } as any, boundExpiredRes);
    assert.equal(boundExpiredRes.statusCode, 400);
    assert.equal(boundExpiredRes.body?.code, 'INVALID_ACTIVATION_TOKEN');
    assert.equal(userUpdates().length, 0);

    reset({
      boundCode: null,
      activationCode: {
        id: 'pair-2',
        target_user_id: validUserId,
        company_id: 'comp-1',
        store_id: 'store-1',
        used_at: null,
        used_by_device_id: null,
        expires_at: future,
        pin_setup_at: null,
      },
    });
    const activationOkRes = mockRes();
    await setupStaffPin({ device, body: { activation_token: 'activation-token-123456', pin: '123456' } } as any, activationOkRes);
    assert.equal(activationOkRes.statusCode, 200);
    assert.equal(userUpdates()[0]?.params[1], validUserId);
    assert.equal(burnUpdates().length, 1);
    assert.ok(burnUpdates()[0].sql.includes('used_at = NOW()'), 'Activation token burn must set used_at');
    assert.ok(burnUpdates()[0].sql.includes('used_by_device_id = $1'), 'Activation token burn must bind device');
    assert.equal(burnUpdates()[0].params[0], 'dev-1');

    reset({
      boundCode: null,
      activationCode: {
        id: 'pair-2',
        target_user_id: validUserId,
        company_id: 'comp-1',
        store_id: 'store-1',
        used_at: null,
        used_by_device_id: null,
        expires_at: past,
        pin_setup_at: null,
      },
    });
    const activationExpiredRes = mockRes();
    await setupStaffPin({ device, body: { activation_token: 'activation-token-123456', pin: '123456' } } as any, activationExpiredRes);
    assert.equal(activationExpiredRes.statusCode, 400);
    assert.equal(activationExpiredRes.body?.code, 'INVALID_ACTIVATION_TOKEN');
    assert.equal(userUpdates().length, 0);

    reset({
      boundCode: null,
      activationCode: {
        id: 'pair-2',
        target_user_id: validUserId,
        company_id: 'comp-1',
        store_id: 'store-1',
        used_at: new Date().toISOString(),
        used_by_device_id: 'dev-other',
        expires_at: future,
        pin_setup_at: null,
      },
    });
    const activationForeignRes = mockRes();
    await setupStaffPin({ device, body: { activation_token: 'activation-token-123456', pin: '123456' } } as any, activationForeignRes);
    assert.equal(activationForeignRes.statusCode, 400);
    assert.equal(activationForeignRes.body?.code, 'INVALID_ACTIVATION_TOKEN');
    assert.equal(userUpdates().length, 0);
  } finally {
    (pool as any).connect = origConnect;
  }
});

test('Targeted pairing code: createPairingCode invalidates previous link for same target and rejects PIN-ready/other-store staff', async () => {
  const { createPairingCode } = await import('../../src/controllers/deviceController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const targetUserId = '22222222-2222-4222-8222-222222222222';
  const storeId = '11111111-1111-4111-8111-111111111111';
  const otherStoreId = '33333333-3333-4333-8333-333333333333';

  let targetRow: any = { id: targetUserId, store_id: storeId, role: 'CASHIER', is_active: true, pin_hash: null };
  const events: string[] = [];
  let insertParams: any[] = [];

  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    if (sql.includes('FROM users')) {
      return { rows: targetRow ? [targetRow] : [] };
    }
    if (sql.includes('FROM stores')) {
      return { rows: [{ id: params[0] || storeId }] };
    }
    if (sql.includes('UPDATE device_pairing_codes') && sql.includes('target_user_id')) {
      events.push(`invalidate:${params[1]}`);
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO device_pairing_codes')) {
      events.push('insert');
      insertParams = params;
      return {
        rows: [
          {
            id: 'pair-1',
            company_id: 'comp-1',
            store_id: params[1],
            target_user_id: params[4] ?? null,
            expires_at: new Date(Date.now() + 300_000).toISOString(),
            created_at: new Date().toISOString(),
          },
        ],
      };
    }
    return { rows: [] };
  };

  const req = (body: any) =>
    ({ user: { companyId: 'comp-1', userId: '11111111-1111-4111-8111-111111111111', role: 'OWNER', storeId }, body } as any);

  try {
    const okRes = mockRes();
    await createPairingCode(req({ store_id: storeId, target_user_id: targetUserId }), okRes);
    assert.equal(okRes.statusCode, 201);
    assert.equal(okRes.body?.data?.target_user_id, targetUserId);
    assert.equal(insertParams[4], targetUserId);
    assert.deepEqual(events, [`invalidate:${targetUserId}`, 'insert']);

    events.length = 0;
    insertParams = [];
    targetRow = { id: targetUserId, store_id: storeId, role: 'CASHIER', is_active: true, pin_hash: '$argon2id$existing' };
    const pinReadyRes = mockRes();
    await createPairingCode(req({ store_id: storeId, target_user_id: targetUserId }), pinReadyRes);
    assert.equal(pinReadyRes.statusCode, 409);
    assert.equal(insertParams.length, 0);

    events.length = 0;
    insertParams = [];
    targetRow = { id: targetUserId, store_id: storeId, role: 'CASHIER', is_active: true, pin_hash: null };
    const wrongStoreRes = mockRes();
    await createPairingCode(req({ store_id: otherStoreId, target_user_id: targetUserId }), wrongStoreRes);
    assert.equal(wrongStoreRes.statusCode, 400);
    assert.equal(insertParams.length, 0);

    const unknownRes = mockRes();
    targetRow = null;
    await createPairingCode(req({ store_id: storeId, target_user_id: targetUserId }), unknownRes);
    assert.equal(unknownRes.statusCode, 404);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Targeted pairing: pairDevice returns needs_pin_setup for target staff without PIN', async () => {
  const { pairDevice } = await import('../../src/controllers/deviceController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const targetUserId = '22222222-2222-4222-8222-222222222222';
  const storeId = '11111111-1111-4111-8111-111111111111';

  const origConnect = pool.connect.bind(pool);
  (pool as any).connect = async () => ({
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('UPDATE device_pairing_codes') && sql.includes('FOR UPDATE SKIP LOCKED')) {
        return {
          rows: [
            {
              id: 'pair-1',
              company_id: 'comp-1',
              store_id: storeId,
              created_by: '11111111-1111-4111-8111-111111111111',
              target_user_id: targetUserId,
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO devices')) {
        return {
          rows: [
            {
              id: 'dev-1',
              company_id: 'comp-1',
              store_id: storeId,
              device_fingerprint: params[2],
              device_name: params[3],
              is_active: true,
              last_sync_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (sql.includes('FROM stores s')) {
        return { rows: [{ id: storeId, name: 'Outlet Utama', company_id: 'comp-1', company_name: 'Chryspar Co' }] };
      }
      if (sql.includes('FROM users')) {
        return { rows: [{ id: targetUserId, name: 'Rian', role: 'CASHIER', pin_hash: null }] };
      }
      return { rows: [] };
    },
    release: () => {},
  });

  try {
    const pairRes = mockRes();
    await pairDevice(
      {
        headers: { 'x-device-fingerprint': 'device-fp-123456' },
        body: { code: 'targeted-token-1234567890' },
      } as any,
      pairRes
    );
    assert.equal(pairRes.statusCode, 200);
    assert.equal(pairRes.body?.data?.needs_pin_setup, true);
    assert.equal(pairRes.body?.data?.current_user?.id, targetUserId);
    assert.equal(pairRes.body?.data?.current_user?.pin_set, false);
  } finally {
    (pool as any).connect = origConnect;
  }
});

test('Audit: requireBoundDevice rejects unbound device even for OWNER without auto-registering', async () => {
  const { requireBoundDevice } = await import('../../src/middleware/auth.ts');
  const { pool } = await import('../../src/config/db.ts');

  const origQuery = pool.query.bind(pool);
  const queries: string[] = [];
  (pool as any).query = async (sql: string) => {
    queries.push(sql);
    return { rows: [] };
  };

  try {
    let nextCalled = false;
    const res = mockRes();
    await requireBoundDevice(
      {
        user: { companyId: 'comp-1', userId: 'u-1', firebaseUid: 'fb-1', role: 'OWNER', storeId: 'store-1' },
        headers: { 'x-device-fingerprint': 'unbound-fp-123456' },
      } as any,
      res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body?.code, 'DEVICE_TOKEN_REQUIRED');
    assert.equal(queries.some((q) => q.includes('INSERT INTO devices')), false);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #103: requireBoundDevice passes only with a device token scoped to the requested store', async () => {
  const { requireBoundDevice } = await import('../../src/middleware/auth.ts');
  const { pool } = await import('../../src/config/db.ts');
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async () => ({ rows: [] });
  const device = {
    id: 'dev-1',
    companyId: 'comp-1',
    storeId: 'store-1',
    deviceFingerprint: 'fp-1',
    deviceName: 'POS',
  };
  const baseUser = {
    companyId: 'comp-1',
    userId: 'dev-1',
    firebaseUid: 'device:dev-1',
    role: 'CASHIER',
    storeId: 'store-1',
  };

  try {
    let nextOk = false;
    await requireBoundDevice(
      { user: baseUser, device, params: { storeId: 'store-1' }, headers: {} } as any,
      mockRes(),
      () => {
        nextOk = true;
      }
    );
    assert.equal(nextOk, true);

    let nextMismatch = false;
    const res = mockRes();
    await requireBoundDevice(
      { user: baseUser, device, params: { storeId: 'store-2' }, headers: {} } as any,
      res,
      () => {
        nextMismatch = true;
      }
    );
    assert.equal(nextMismatch, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body?.code, 'DEVICE_STORE_MISMATCH');
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #103: authenticateToken loads role and store from the database, not token claims', async () => {
  const { authenticateToken } = await import('../../src/middleware/auth.ts');
  const { getFirebaseAuthService } = await import('../../src/services/firebaseAuthService.ts');
  const { pool } = await import('../../src/config/db.ts');

  const origQuery = pool.query.bind(pool);
  const firebaseAuth = getFirebaseAuthService();
  const origVerify = firebaseAuth.verifyIdToken.bind(firebaseAuth);
  (firebaseAuth as any).verifyIdToken = async () => ({
    uid: 'fb-1',
    companyId: 'comp-1',
    role: 'OWNER',
    storeId: 'claim-store',
    email: 'user@chryspar.test',
    name: 'Claim Name',
    userId: '',
  });
  (pool as any).query = async () => ({
    rows: [{ id: 'user-1', name: 'DB Name', role: 'CASHIER', store_id: 'db-store', is_active: true }],
  });

  try {
    const req: any = { headers: { authorization: 'Bearer fake-firebase-jwt' } };
    let nextCalled = false;
    await authenticateToken(req, mockRes(), () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.user.role, 'CASHIER');
    assert.equal(req.user.storeId, 'db-store');
    assert.equal(req.user.userId, 'user-1');
  } finally {
    (pool as any).query = origQuery;
    (firebaseAuth as any).verifyIdToken = origVerify;
  }
});

test('Issue #103: getDevices hides fingerprints and scopes MANAGER; getStoreStaff pin_hash only for devices; getUsers scopes MANAGER', async () => {
  const { getDevices } = await import('../../src/controllers/deviceController.ts');
  const { getStoreStaff } = await import('../../src/controllers/storeController.ts');
  const { getUsers } = await import('../../src/controllers/userController.ts');
  const { pool } = await import('../../src/config/db.ts');

  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    if (sql.includes('FROM stores')) {
      return { rows: [{ id: 'store-1', name: 'Store' }] };
    }
    return { rows: [] };
  };

  try {
    await getDevices(
      {
        user: { companyId: 'comp-1', userId: 'mgr-1', role: 'MANAGER', storeId: 'store-1' },
        query: { store_id: 'store-2' },
      } as any,
      mockRes()
    );
    const devicesQuery = queries[queries.length - 1];
    assert.ok(!devicesQuery.sql.includes('device_fingerprint'));
    assert.deepEqual(devicesQuery.params, ['comp-1', 'store-1']);

    queries.length = 0;
    await getStoreStaff(
      {
        user: { companyId: 'comp-1', userId: 'dev-1', role: 'CASHIER', storeId: 'store-1' },
        params: { storeId: 'store-1' },
      } as any,
      mockRes()
    );
    const staffNoDeviceSql = queries.map((q) => q.sql).join('\n');
    assert.ok(!staffNoDeviceSql.includes('pin_hash'));

    queries.length = 0;
    await getStoreStaff(
      {
        user: { companyId: 'comp-1', userId: 'dev-1', role: 'CASHIER', storeId: 'store-1' },
        device: { id: 'dev-1', companyId: 'comp-1', storeId: 'store-1', deviceFingerprint: 'fp-1', deviceName: 'POS' },
        params: { storeId: 'store-1' },
      } as any,
      mockRes()
    );
    const staffDeviceSql = queries.map((q) => q.sql).join('\n');
    assert.ok(staffDeviceSql.includes('pin_hash,'));

    queries.length = 0;
    await getUsers(
      { user: { companyId: 'comp-1', userId: 'mgr-1', role: 'MANAGER', storeId: 'store-1' } } as any,
      mockRes()
    );
    const usersQuery = queries[queries.length - 1];
    assert.deepEqual(usersQuery.params, ['comp-1', 'store-1']);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #103: authRoutes POST /login-cashier requires authenticateToken and requireBoundDevice', async () => {
  const authRoutesModule = await import('../../src/routes/authRoutes.ts');
  const router = authRoutesModule.default as any;
  const layer = router.stack.find((l: any) => l.route?.path === '/login-cashier' && l.route?.methods?.post);
  assert.ok(layer, 'POST /login-cashier route must exist on authRoutes');
  const handlerNames = layer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(
    handlerNames.includes('authenticateToken'),
    `Expected authenticateToken on POST /login-cashier, got ${handlerNames.join(', ')}`
  );
  assert.ok(
    handlerNames.includes('requireBoundDevice'),
    `Expected requireBoundDevice on POST /login-cashier, got ${handlerNames.join(', ')}`
  );
  assert.ok(
    handlerNames.includes('loginCashier'),
    `Expected loginCashier on POST /login-cashier, got ${handlerNames.join(', ')}`
  );
});

test('Issue #106: recordStockAdjustment rejects adjustments that drive stock below zero', async () => {
  const { recordStockAdjustment } = await import('../../src/services/inventoryService.ts');
  const queries: string[] = [];
  const fakeClient = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql.includes('FROM inventory_ledger')) {
        return { rows: [{ stock: '5' }] };
      }
      if (sql.includes('FROM products')) {
        return { rows: [{ id: 'prod-1' }] };
      }
      return { rows: [] };
    },
    release: () => {},
  };

  await assert.rejects(
    recordStockAdjustment(
      {
        companyId: 'comp-1',
        storeId: 'store-1',
        productId: 'prod-1',
        quantityChange: -10,
        userId: 'user-1',
      },
      fakeClient as any
    ),
    /tidak boleh negatif/
  );
  assert.ok(!queries.some((q) => q.includes('INSERT INTO inventory_ledger')));
});

test('Issue #106: reconcileShift rejects re-close with a different amount and VOIDED shifts', async () => {
  const { reconcileShift } = await import('../../src/services/shiftService.ts');
  let shiftRow: any = { id: 'shift-1', start_cash: '50000', actual_cash: '70000', status: 'CLOSED' };
  const fakeClient = {
    query: async (sql: string) => {
      if (sql.includes('FROM cash_shifts')) {
        return { rows: [shiftRow] };
      }
      if (sql.includes('FROM orders')) {
        return { rows: [{ total_cash: '25000' }] };
      }
      return { rows: [] };
    },
    release: () => {},
  };

  await assert.rejects(reconcileShift('shift-1', 60000, null, fakeClient as any), /sudah ditutup/);

  const sameAmount = await reconcileShift('shift-1', 70000, null, fakeClient as any);
  assert.equal(sameAmount.variance, -5000);
  assert.equal(sameAmount.status, 'CLOSED');

  shiftRow = { id: 'shift-1', start_cash: '50000', actual_cash: null, status: 'VOIDED' };
  await assert.rejects(reconcileShift('shift-1', 70000, null, fakeClient as any), /di-void/);
});

test('Issue #106: resolveNeedsReviewOrder requires at least one applied mutation for RESTOCK/ADJUSTMENT', async () => {
  const { resolveNeedsReviewOrder } = await import('../../src/controllers/reportController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const productId = '11111111-1111-4111-8111-111111111111';
  const orderId = '22222222-2222-4222-8222-222222222222';

  const queries: string[] = [];
  const fakeClient = {
    query: async (sql: string) => {
      queries.push(sql);
      const t = sql.trim();
      if (t === 'BEGIN' || t === 'COMMIT' || t === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM orders')) {
        return {
          rows: [
            {
              id: orderId,
              store_id: 'store-1',
              invoice_number: 'INV-1',
              needs_review: true,
            },
          ],
        };
      }
      if (sql.includes('FROM order_items')) {
        return { rows: [{ product_id: productId }] };
      }
      if (sql.includes('FROM products')) {
        return { rows: [{ id: productId }] };
      }
      return { rows: [] };
    },
    release: () => {},
  };

  const origConnect = pool.connect.bind(pool);
  (pool as any).connect = async () => fakeClient;

  try {
    queries.length = 0;
    const restockZeroRes = mockRes();
    await resolveNeedsReviewOrder(
      {
        user: { companyId: 'comp-1', userId: 'user-1', role: 'OWNER' },
        params: { orderId },
        body: { action: 'RESTOCK', items: [{ product_id: productId, quantity: 0 }] },
      } as any,
      restockZeroRes
    );
    assert.equal(restockZeroRes.statusCode, 400);
    assert.match(restockZeroRes.body?.message || '', /Tidak ada mutasi/);
    assert.ok(!queries.some((q) => q.includes('UPDATE orders SET needs_review = false')));

    queries.length = 0;
    const ackRes = mockRes();
    await resolveNeedsReviewOrder(
      {
        user: { companyId: 'comp-1', userId: 'user-1', role: 'OWNER' },
        params: { orderId },
        body: { action: 'ACKNOWLEDGE' },
      } as any,
      ackRes
    );
    assert.equal(ackRes.statusCode, 200);
    assert.ok(queries.some((q) => q.includes('UPDATE orders SET needs_review = false')));
  } finally {
    (pool as any).connect = origConnect;
  }
});

test('Issue #107: getProducts unpaginated path reports truncation meta instead of silently capping at 500', async () => {
  const { getProducts } = await import('../../src/controllers/productController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string) => {
    if (sql.includes('COUNT(*)::int AS total')) {
      return { rows: [{ total: 501 }] };
    }
    return {
      rows: [
        {
          id: 'prod-1',
          company_id: 'comp-1',
          category_id: null,
          category_name: null,
          barcode: null,
          name: 'Produk Uji',
          description: null,
          selling_price: '1000',
          min_stock: 0,
          image_url: null,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          average_cost: '0',
          current_stock: '3',
        },
      ],
    };
  };

  try {
    const res = mockRes();
    await getProducts(
      { user: { companyId: 'comp-1', userId: 'owner-1', role: 'OWNER', storeId: null }, query: {} } as any,
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body?.data?.length, 1);
    assert.equal(res.body?.meta?.total, 501);
    assert.equal(res.body?.meta?.page_size, 500);
    assert.equal(res.body?.meta?.truncated, true);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Issue #109: getDashboardSummary forces MANAGER into own store and rejects unassigned managers', async () => {
  const { getDashboardSummary } = await import('../../src/controllers/dashboardController.ts');
  const { pool } = await import('../../src/config/db.ts');
  const managerStoreId = '11111111-1111-4111-8111-111111111111';
  const otherStoreId = '22222222-2222-4222-8222-222222222222';

  const queries: Array<{ sql: string; params: any[] }> = [];
  const origQuery = pool.query.bind(pool);
  (pool as any).query = async (sql: string, params: any[] = []) => {
    queries.push({ sql, params });
    return {
      rows: [
        {
          count: '0',
          total_sales: '0',
          total_cogs: '0',
          order_count: '0',
          total_qty: '0',
          last_sync_at: null,
        },
      ],
    };
  };

  try {
    const managerRes = mockRes();
    await getDashboardSummary(
      {
        user: { companyId: 'comp-1', userId: 'mgr-1', role: 'MANAGER', storeId: managerStoreId },
        query: { store_id: otherStoreId },
      } as any,
      managerRes
    );
    assert.equal(managerRes.statusCode, 200);
    assert.ok(queries.length > 0);
    for (const q of queries) {
      if (q.params.length > 1) {
        assert.ok(q.params.includes(managerStoreId), `Expected manager store in params of: ${q.sql}`);
      }
    }

    queries.length = 0;
    const unassignedRes = mockRes();
    await getDashboardSummary(
      {
        user: { companyId: 'comp-1', userId: 'mgr-2', role: 'MANAGER', storeId: null },
        query: {},
      } as any,
      unassignedRes
    );
    assert.equal(unassignedRes.statusCode, 403);
    assert.equal(queries.length, 0);
  } finally {
    (pool as any).query = origQuery;
  }
});

test('Audit: authenticateToken rejects Firebase user missing from users table', async () => {
  const { authenticateToken } = await import('../../src/middleware/auth.ts');
  const { getFirebaseAuthService } = await import('../../src/services/firebaseAuthService.ts');
  const { pool } = await import('../../src/config/db.ts');

  const origQuery = pool.query.bind(pool);
  const firebaseAuth = getFirebaseAuthService();
  const origVerify = firebaseAuth.verifyIdToken.bind(firebaseAuth);

  (firebaseAuth as any).verifyIdToken = async () => ({
    uid: 'deleted-fb-uid',
    companyId: 'comp-1',
    role: 'OWNER',
  });
  (pool as any).query = async () => ({ rows: [] });

  try {
    let nextCalled = false;
    const res = mockRes();
    await authenticateToken(
      { headers: { authorization: 'Bearer fake-firebase-jwt' } } as any,
      res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  } finally {
    (pool as any).query = origQuery;
    (firebaseAuth as any).verifyIdToken = origVerify;
  }
});

test('Issue #94: createPairingCode stores SHA-256 hash of opaque token and pairDevice verifies by hash with POS Kasir default', async () => {
  const { createPairingCode, pairDevice, hashDeviceToken } = await import('../../src/controllers/deviceController.ts');
  const { pool } = await import('../../src/config/db.ts');

  const origQuery = pool.query.bind(pool);
  const origConnect = pool.connect.bind(pool);
  let storedCodeHash = '';
  let storedDeviceName = '';

  (pool as any).query = async (sql: string, params: any[]) => {
    if (sql.includes('FROM stores')) {
      return { rows: [{ id: '11111111-1111-4111-8111-111111111111' }] };
    }
    if (sql.includes('INSERT INTO device_pairing_codes')) {
      storedCodeHash = params[2];
      return {
        rows: [
          {
            id: 'pair-id-1',
            company_id: 'comp-1',
            store_id: '11111111-1111-4111-8111-111111111111',
            expires_at: new Date(Date.now() + 3600_000).toISOString(),
            created_at: new Date().toISOString(),
          },
        ],
      };
    }
    return { rows: [] };
  };

  (pool as any).connect = async () => ({
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('UPDATE device_pairing_codes') && sql.includes('FOR UPDATE SKIP LOCKED')) {
        if (params[0] === storedCodeHash) {
          return {
            rows: [
              {
                id: 'pair-id-1',
                company_id: 'comp-1',
                store_id: '11111111-1111-4111-8111-111111111111',
                created_by: 'u-1',
              },
            ],
          };
        }
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO devices')) {
        storedDeviceName = params[3];
        return {
          rows: [
            {
              id: 'dev-1',
              company_id: 'comp-1',
              store_id: '11111111-1111-4111-8111-111111111111',
              device_fingerprint: params[2],
              device_name: params[3],
              is_active: true,
              last_sync_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (sql.includes('FROM stores s')) {
        return {
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              name: 'Outlet Utama',
              company_id: 'comp-1',
              company_name: 'Chryspar Co',
            },
          ],
        };
      }
      return { rows: [] };
    },
    release: () => {},
  });

  try {
    const createRes = mockRes();
    await createPairingCode(
      {
        user: { companyId: 'comp-1', userId: 'u-1', role: 'OWNER', storeId: '11111111-1111-4111-8111-111111111111' },
        body: { store_id: '11111111-1111-4111-8111-111111111111' },
      } as any,
      createRes
    );
    assert.equal(createRes.statusCode, 201);
    const rawToken = createRes.body?.data?.code;
    assert.equal(typeof rawToken, 'string');
    assert.ok(rawToken.length >= 24);
    assert.notEqual(storedCodeHash, rawToken);
    assert.equal(storedCodeHash, hashDeviceToken(rawToken));

    const pairRes = mockRes();
    await pairDevice(
      {
        headers: { 'x-device-fingerprint': 'device-fp-123456' },
        body: { code: rawToken },
      } as any,
      pairRes
    );
    assert.equal(pairRes.statusCode, 200);
    assert.equal(pairRes.body?.success, true);
    assert.equal(storedDeviceName, 'POS Kasir');
  } finally {
    (pool as any).query = origQuery;
    (pool as any).connect = origConnect;
  }
});







