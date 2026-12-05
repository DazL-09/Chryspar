import assert from 'assert';
import { request, generateUUID } from './test_helper';

export async function runInventoryLedgerTests(
  token: string,
  storeId: string,
  categoryId: string,
  tokenB: string,
  storeBId: string,
  deviceFingerprint = ''
) {
  console.log('\n========================================');
  console.log('--- EXECUTING INVENTORY LEDGER & ANOMALY REVIEW TESTS (ISSUE #6) ---');
  console.log('========================================');

  // Create a product with initial_stock = 10, initial_cost = 10000, min_stock = 12
  // (so initial stock 10 <= min_stock 12 -> low_stock_alert = true)
  const prodRes = await request('/api/v1/products', {
    method: 'POST',
    token,
    body: {
      name: 'Produk Uji Moving Avg #6',
      barcode: `899600${Date.now().toString().slice(-6)}`,
      category_id: categoryId,
      selling_price: 30000,
      min_stock: 12,
      initial_stock: 10,
      initial_cost: 10000,
      store_id: storeId,
    },
  });
  assert.strictEqual(prodRes.status, 201, `Create product failed: ${JSON.stringify(prodRes.data)}`);
  const productId = prodRes.data.data.id;

  // 1. GET /api/v1/inventory/stock?store_id=... should show current_stock = 10, low_stock_alert = true
  const stockRes1 = await request(`/api/v1/inventory/stock?store_id=${storeId}`, { token });
  assert.strictEqual(stockRes1.status, 200, `Expected 200 from GET /inventory/stock, got ${stockRes1.status}`);
  const stockItem1 = stockRes1.data.data.find((item: any) => item.product_id === productId);
  assert(stockItem1, 'Product must be present in GET /api/v1/inventory/stock');
  assert.strictEqual(stockItem1.current_stock, 10, 'Initial stock must be 10');
  assert.strictEqual(stockItem1.average_cost, 10000, 'Initial average_cost must be 10000');
  assert.strictEqual(stockItem1.min_stock, 12, 'min_stock must be 12');
  assert.strictEqual(stockItem1.low_stock_alert, true, 'low_stock_alert must be true when 10 <= 12');

  // Cross-tenant store_id check
  const crossStockRes = await request(`/api/v1/inventory/stock?store_id=${storeBId}`, { token });
  assert(
    crossStockRes.status === 403 || crossStockRes.status === 404,
    `Cross-tenant store_id must be rejected with 403/404, got ${crossStockRes.status}`
  );
  console.log('[T-INVN-03a] GET /api/v1/inventory/stock & min_stock alert + tenant isolation: PASSED');

  // 2. POST /api/v1/inventory/restock: restock 10 @ 20000 -> avg_cost = (10*10000 + 10*20000)/20 = 15000, stock = 20
  const beforeRestockIso = new Date(Date.now() - 1000).toISOString();
  const restockRes = await request('/api/v1/inventory/restock', {
    method: 'POST',
    token,
    body: {
      product_id: productId,
      store_id: storeId,
      quantity: 10,
      unit_cost: 20000,
      notes: 'Restock batch #2',
    },
  });
  assert.strictEqual(restockRes.status, 200, `Expected 200 from POST /inventory/restock, got ${restockRes.status}`);
  assert.strictEqual(restockRes.data.data.new_stock, 20);
  assert.strictEqual(restockRes.data.data.average_cost, 15000);

  // Verify GET /api/v1/inventory/stock?store_id=...&updated_since=...
  const deltaStockRes = await request(
    `/api/v1/inventory/stock?store_id=${storeId}&updated_since=${encodeURIComponent(beforeRestockIso)}`,
    { token }
  );
  assert.strictEqual(deltaStockRes.status, 200);
  const deltaItem = deltaStockRes.data.data.find((item: any) => item.product_id === productId);
  assert(deltaItem, 'Restocked product must appear in updated_since delta stock query');
  assert.strictEqual(deltaItem.current_stock, 20);
  assert.strictEqual(deltaItem.average_cost, 15000);
  assert.strictEqual(deltaItem.low_stock_alert, false, 'low_stock_alert must be false when 20 > 12');

  // Sync a sale of 2 units -> unit_cost_snapshot must lock at 15000 even if we restock again at 30000
  const orderId = generateUUID();
  const syncRes = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: {
      shifts: [],
      orders: [
        {
          id: orderId,
          store_id: storeId,
          total_amount: 60000,
          payment_method: 'CASH',
          items: [{ product_id: productId, quantity: 2, unit_price: 30000 }],
        },
      ],
    },
  });
  assert(syncRes.data.accepted.includes(orderId), 'Sale order must be accepted');

  // Restock 18 @ 30000 after sale
  await request('/api/v1/inventory/restock', {
    method: 'POST',
    token,
    body: {
      product_id: productId,
      store_id: storeId,
      quantity: 18,
      unit_cost: 30000,
    },
  });

  const orderCheck = await request(`/api/v1/orders/${orderId}`, { token });
  assert.strictEqual(orderCheck.data.data.items[0].unit_cost_snapshot, 15000, 'unit_cost_snapshot must remain locked at 15000');
  console.log('[T-INVN-03b] POST /api/v1/inventory/restock & Moving Avg HPP snapshot lock: PASSED');

  // 3. POST /api/v1/inventory/adjustments (quantity_change = -5, reason recorded in audit_logs)
  // Current stock after 10 + 10 - 2 + 18 = 36
  const adjustRes = await request('/api/v1/inventory/adjustments', {
    method: 'POST',
    token,
    body: {
      product_id: productId,
      store_id: storeId,
      quantity_change: -5,
      reason: 'Barang rusak di rak',
    },
  });
  assert.strictEqual(adjustRes.status, 200, `Expected 200 from POST /inventory/adjustments, got ${adjustRes.status}`);
  assert.strictEqual(adjustRes.data.data.oldStock, 36);
  assert.strictEqual(adjustRes.data.data.newStock, 31);
  assert.strictEqual(adjustRes.data.data.delta, -5);

  const auditRes = await request('/api/v1/reports/audit-logs', { token });
  const adjLog = auditRes.data.data.find(
    (l: any) => l.action === 'STOCK_ADJUSTMENT' && l.entity_id === productId && l.details?.reason === 'Barang rusak di rak'
  );
  assert(adjLog, 'STOCK_ADJUSTMENT audit log with reason must be recorded');
  console.log('[T-INVN-03c] POST /api/v1/inventory/adjustments & audit trail: PASSED');

  // 4. Multi-store getNeedsReviewOrders isolation
  const store2Res = await request('/api/v1/stores', {
    method: 'POST',
    token,
    body: {
      name: 'Outlet Alpha Cabang 2',
      address: 'Jl. Riau No. 99',
      phone: '081299998888',
    },
  });
  assert.strictEqual(store2Res.status, 201, `Create 2nd store failed: ${JSON.stringify(store2Res.data)}`);
  const store2Id = store2Res.data.data.id;

  const multiProdRes = await request('/api/v1/products', {
    method: 'POST',
    token,
    body: {
      name: 'Produk Multi-Store NeedsReview',
      barcode: `899700${Date.now().toString().slice(-6)}`,
      category_id: categoryId,
      selling_price: 15000,
      min_stock: 2,
      initial_stock: 1,
      initial_cost: 8000,
      store_id: storeId,
    },
  });
  assert.strictEqual(multiProdRes.status, 201);
  const multiProdId = multiProdRes.data.data.id;

  // Restock 50 units at Store 2 of the SAME company
  const restockS2 = await request('/api/v1/inventory/restock', {
    method: 'POST',
    token,
    body: {
      product_id: multiProdId,
      store_id: store2Id,
      quantity: 50,
      unit_cost: 8000,
    },
  });
  assert.strictEqual(restockS2.status, 200);

  // Sync offline sale of 4 units at Store 1 -> Store 1 stock becomes 1 - 4 = -3
  const negOrderId = generateUUID();
  const syncNeg = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: {
      shifts: [],
      orders: [
        {
          id: negOrderId,
          store_id: storeId,
          total_amount: 60000,
          payment_method: 'CASH',
          items: [{ product_id: multiProdId, quantity: 4, unit_price: 15000 }],
        },
      ],
    },
  });
  assert(syncNeg.data.accepted.includes(negOrderId), 'Negative stock order must be accepted');

  const reviewRes = await request('/api/v1/reports/needs-review', { token });
  assert.strictEqual(reviewRes.status, 200);
  const reviewOrder = reviewRes.data.data.find((o: any) => o.id === negOrderId);
  assert(reviewOrder, 'negOrderId must appear in /reports/needs-review');
  assert.strictEqual(
    reviewOrder.items[0].current_stock,
    -3,
    `Expected Store 1 current_stock = -3 (isolated from Store 2 +50), got ${reviewOrder.items[0].current_stock}`
  );
  console.log('[T-INVN-04a] Multi-store getNeedsReviewOrders isolation (current_stock = -3): PASSED');

  // 5. Resolve needs_review Order via POST /api/v1/reports/needs-review/:orderId/resolve
  const resolveRes = await request(`/api/v1/reports/needs-review/${negOrderId}/resolve`, {
    method: 'POST',
    token,
    body: {
      action: 'ADJUSTMENT',
      reason: 'Rekonsiliasi opname fisik',
      items: [
        {
          product_id: multiProdId,
          actual_quantity: 5,
          reason: 'Stock opname ditemukan 5 pcs',
        },
      ],
    },
  });
  assert.strictEqual(resolveRes.status, 200, `Expected 200 from resolve, got ${resolveRes.status}`);

  const orderAfterResolve = await request(`/api/v1/orders/${negOrderId}`, { token });
  assert.strictEqual(orderAfterResolve.data.data.needs_review, false, 'needs_review must be false after resolve');

  const reviewResAfter = await request('/api/v1/reports/needs-review', { token });
  assert(
    !reviewResAfter.data.data.some((o: any) => o.id === negOrderId),
    'Resolved order must not appear in /reports/needs-review'
  );

  const stockAfterResolve = await request(`/api/v1/inventory/stock?store_id=${storeId}`, { token });
  const resolvedItem = stockAfterResolve.data.data.find((i: any) => i.product_id === multiProdId);
  assert.strictEqual(resolvedItem.current_stock, 5, 'Store 1 stock must be adjusted to 5');

  const auditRes2 = await request('/api/v1/reports/audit-logs', { token });
  const resolveAudit = auditRes2.data.data.find(
    (l: any) => l.action === 'RESOLVE_NEEDS_REVIEW' && l.entity_id === negOrderId
  );
  assert(resolveAudit, 'RESOLVE_NEEDS_REVIEW audit log must be recorded');
  console.log('[T-INVN-04b] POST /api/v1/reports/needs-review/:orderId/resolve & audit log: PASSED');
}
