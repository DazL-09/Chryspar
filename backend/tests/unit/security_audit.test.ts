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
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 3,
    keyGenerator: (req) => req.ip || 'unknown',
    message: 'Too many attempts',
  });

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
});

test('Ticket #47: pairDevice rejects invalid store_id format with 400', async () => {
  const { pairDevice } = await import('../../src/controllers/deviceController.ts');
  const req = {
    headers: { 'x-device-fingerprint': 'fp-123' },
    body: { code: '123456', store_id: 'not-a-uuid' },
  } as unknown as Request;
  const res = mockRes();

  await pairDevice(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body?.success, false);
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

test('Ticket #49: userRoutes GET / enforces requireMfa', async () => {
  const userRoutesModule = await import('../../src/routes/userRoutes.ts');
  const router = userRoutesModule.default as any;
  const getUsersLayer = router.stack.find((l: any) => l.route?.path === '/' && l.route?.methods?.get);
  assert.ok(getUsersLayer, 'GET / route must exist on userRoutes');
  const handlerNames = getUsersLayer.route.stack.map((s: any) => s.handle?.name);
  assert.ok(handlerNames.includes('requireMfa'), `Expected requireMfa on GET /users, got ${handlerNames.join(', ')}`);
});

test('Ticket #50: validateOrderPricing rejects tampered totals, underpayment, missing total, and catalog price mismatch', async () => {
  const { validateOrderPricing } = await import('../../src/services/syncService.ts');
  const catalog = new Map<string, number>([['prod-1', 25000]]);

  // Valid matching order
  const ok = validateOrderPricing(
    [{ product_id: 'prod-1', quantity: 2, unit_price: 25000 }],
    catalog,
    50000,
    60000
  );
  assert.equal(ok.totalAmount, 50000);
  assert.equal(ok.changeAmount, 10000);

  // Tampered total_amount (claims 1000 for 2x 25000)
  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 2, unit_price: 25000 }], catalog, 1000, 1000),
    /Total pesanan/
  );

  // Missing total_amount
  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 1, unit_price: 25000 }], catalog, undefined, 25000),
    /wajib diisi/
  );

  // Underpayment
  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 2, unit_price: 25000 }], catalog, 50000, 20000),
    /Jumlah pembayaran/
  );

  // Catalog price mismatch (tampered unit_price) -> rejected
  assert.throws(
    () => validateOrderPricing([{ product_id: 'prod-1', quantity: 1, unit_price: 1 }], catalog, 1, 1),
    /tidak sesuai harga katalog/
  );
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
  // 2026-12-09 01:30:00 WIB == 2026-12-08 18:30:00 UTC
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





