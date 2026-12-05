import { request, generateUUID } from './test_helper';

export async function runNegativeStockTests(
  token: string,
  storeId: string,
  categoryId: string,
  deviceFingerprint = ''
) {
  console.log('\n========================================');
  console.log('--- EXECUTING PILAR 3: INVENTORY LEDGER & NEGATIVE STOCK TESTS ---');
  console.log('========================================');

  // =========================================================================
  // T-INVN-01: Snapshot HPP Penjualan
  // Create product with restock unit_cost = 15000.
  // When sold, order_items.unit_cost_snapshot must lock at 15000.
  // =========================================================================
  const prodRes = await request('/api/v1/products', {
    method: 'POST',
    token,
    body: {
      name: 'Produk Uji HPP Snapshot',
      barcode: `899000${Date.now().toString().slice(-6)}`,
      category_id: categoryId,
      selling_price: 25000,
      min_stock: 5,
      initial_stock: 10,
      initial_cost: 15000,
      store_id: storeId,
    },
  });

  if (!prodRes.data.success) {
    throw new Error('Gagal membuat produk untuk T-INVN-01: ' + JSON.stringify(prodRes.data));
  }

  const productId = prodRes.data.data.id;
  const orderIdHpp = generateUUID();

  const syncHppRes = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: {
      shifts: [],
      orders: [
        {
          id: orderIdHpp,
          store_id: storeId,
          total_amount: 50000,
          payment_method: 'CASH',
          items: [{ product_id: productId, quantity: 2, unit_price: 25000 }],
        },
      ],
    },
  });

  if (!syncHppRes.data.success || !syncHppRes.data.accepted.includes(orderIdHpp)) {
    throw new Error('Gagal sync pesanan untuk T-INVN-01: ' + JSON.stringify(syncHppRes.data));
  }

  // Fetch the order item from GET /api/v1/orders/:id
  const getOrderHpp = await request(`/api/v1/orders/${orderIdHpp}`, { token });
  const itemHpp = getOrderHpp.data.data.items[0];

  const passedT1 =
    getOrderHpp.status === 200 &&
    itemHpp.unit_cost_snapshot === 15000 &&
    getOrderHpp.data.data.total_cogs === 30000;

  console.log(
    `[T-INVN-01] Snapshot HPP Locked at Server (Rp 15.000): ${
      passedT1 ? 'PASSED (unit_cost_snapshot: 15000, total_cogs: 30000)' : 'FAILED'
    }`,
    itemHpp
  );

  if (!passedT1) throw new Error('T-INVN-01 Failed');

  // =========================================================================
  // T-INVN-02: Deteksi Stok Negatif (Non-blocking Offline Sales, Flag needs_review)
  // Create product with only 2 pcs in stock.
  // Offline cashier sells 5 pcs.
  // Server accepts transaction, but flags order with needs_review = true.
  // =========================================================================
  const prod2Res = await request('/api/v1/products', {
    method: 'POST',
    token,
    body: {
      name: 'Produk Uji Stok Minus',
      barcode: `899111${Date.now().toString().slice(-6)}`,
      category_id: categoryId,
      selling_price: 10000,
      min_stock: 1,
      initial_stock: 2, // only 2 in stock!
      initial_cost: 6000,
      store_id: storeId,
    },
  });

  const product2Id = prod2Res.data.data.id;
  const orderIdNegative = generateUUID();

  const syncNegRes = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: {
      shifts: [],
      orders: [
        {
          id: orderIdNegative,
          store_id: storeId,
          total_amount: 50000,
          payment_method: 'CASH',
          items: [{ product_id: product2Id, quantity: 5, unit_price: 10000 }], // Sells 5 pcs (stock becomes -3)
        },
      ],
    },
  });

  const getOrderNeg = await request(`/api/v1/orders/${orderIdNegative}`, { token });
  const orderNegData = getOrderNeg.data.data;

  // Also verify GET /reports/needs-review lists this order
  const needsReviewListRes = await request('/api/v1/reports/needs-review', { token });
  const foundInReviewList = needsReviewListRes.data.data.some((o: any) => o.id === orderIdNegative);

  const passedT2 =
    syncNegRes.data.success &&
    syncNegRes.data.accepted.includes(orderIdNegative) &&
    orderNegData.needs_review === true &&
    foundInReviewList;

  console.log(
    `[T-INVN-02] Negative Stock Aggregated Flag (needs_review = true): ${
      passedT2 ? 'PASSED (Order Accepted, needs_review: true, Present in Needs Review Report)' : 'FAILED'
    }`,
    { orderId: orderIdNegative, needs_review: orderNegData.needs_review, inReport: foundInReviewList }
  );

  if (!passedT2) throw new Error('T-INVN-02 Failed');
}
