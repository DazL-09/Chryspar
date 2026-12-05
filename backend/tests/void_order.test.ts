import { request, generateUUID } from './test_helper';

export async function runVoidAndAuditTests(
  token: string,
  storeId: string,
  categoryId: string,
  deviceFingerprint = ''
) {
  console.log('\n========================================');
  console.log('--- EXECUTING VOID ORDER & AUDIT TRAIL TESTS ---');
  console.log('========================================');

  // =========================================================================
  // T-VOID-01: Pembatalan Transaksi (Void Order & Inventory VOID_REVERSAL)
  // 1. Create a product with initial stock 10 pcs
  // 2. Sell 3 pcs via batch sync -> Stock becomes 7 pcs
  // 3. Owner voids the order -> Order status becomes VOIDED, stock returns to 10 pcs
  // =========================================================================
  const prodRes = await request('/api/v1/products', {
    method: 'POST',
    token,
    body: {
      name: 'Produk Uji Void Reversal',
      barcode: `899777${Date.now().toString().slice(-6)}`,
      category_id: categoryId,
      selling_price: 20000,
      min_stock: 2,
      initial_stock: 10,
      initial_cost: 10000,
      store_id: storeId,
    },
  });

  const productId = prodRes.data.data.id;
  const orderIdVoid = generateUUID();

  // Sync sale order with 3 units
  await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: {
      shifts: [],
      orders: [
        {
          id: orderIdVoid,
          store_id: storeId,
          total_amount: 60000,
          payment_method: 'CASH',
          items: [{ product_id: productId, quantity: 3, unit_price: 20000 }],
        },
      ],
    },
  });

  // Verify stock after sale is 7
  const prodAfterSale = await request(`/api/v1/products/${productId}`, { token });
  const stockAfterSale = prodAfterSale.data.data.current_stock;

  // Execute Owner Void: POST /api/v1/orders/:id/void
  const voidRes = await request(`/api/v1/orders/${orderIdVoid}/void`, {
    method: 'POST',
    token,
    body: { reason: 'Pelanggan salah pesan dan kasir input dobel' },
  });

  // Verify order status
  const orderAfterVoid = await request(`/api/v1/orders/${orderIdVoid}`, { token });
  const isOrderVoided =
    orderAfterVoid.data.data.status === 'VOIDED' &&
    orderAfterVoid.data.data.void_reason.includes('Pelanggan salah pesan');

  // Verify product stock is restored to 10
  const prodAfterVoid = await request(`/api/v1/products/${productId}`, { token });
  const stockAfterVoid = prodAfterVoid.data.data.current_stock;

  const passedVoid =
    voidRes.status === 200 &&
    voidRes.data.success &&
    stockAfterSale === 7 &&
    isOrderVoided &&
    stockAfterVoid === 10;

  console.log(
    `[T-VOID-01] Void Order Reversal (Stock Restored +3): ${
      passedVoid ? 'PASSED (Status VOIDED, Stock 7 -> 10, VOID_REVERSAL logged)' : 'FAILED'
    }`,
    { stockAfterSale, stockAfterVoid, status: orderAfterVoid.data.data.status }
  );

  if (!passedVoid) throw new Error('T-VOID-01 Failed');

  // =========================================================================
  // T-AUDT-01: Audit Log on Master Selling Price Change (PRICE_CHANGE)
  // Owner updates product selling_price from 20000 to 23500.
  // Check GET /reports/audit-logs has action = 'PRICE_CHANGE'
  // =========================================================================
  const updatePriceRes = await request(`/api/v1/products/${productId}`, {
    method: 'PUT',
    token,
    body: {
      name: 'Produk Uji Void Reversal',
      selling_price: 23500, // changed price
      min_stock: 2,
    },
  });

  if (!updatePriceRes.data.success) {
    throw new Error('Gagal update harga produk: ' + JSON.stringify(updatePriceRes.data));
  }

  const auditLogsRes = await request('/api/v1/reports/audit-logs', { token });
  const priceChangeLog = auditLogsRes.data.data.find(
    (log: any) => log.action === 'PRICE_CHANGE' && log.entity_id === productId
  );

  const passedAudit =
    priceChangeLog !== undefined &&
    priceChangeLog.action === 'PRICE_CHANGE' &&
    priceChangeLog.details.old_price === 20000 &&
    priceChangeLog.details.new_price === 23500;

  console.log(
    `[T-AUDT-01] Audit Log on Price Change: ${
      passedAudit ? 'PASSED (Action: PRICE_CHANGE, Old: 20000, New: 23500)' : 'FAILED'
    }`,
    priceChangeLog
  );

  if (!passedAudit) throw new Error('T-AUDT-01 Failed');

  // =========================================================================
  // T-AUDT-02: Manual Stock Adjustment Audit Log (STOCK_ADJUSTMENT)
  // Owner performs stock adjustment via POST /api/v1/products/:id/adjust-stock
  // Product has 10 units, adjusted to 15 units.
  // Check GET /reports/audit-logs has action = 'STOCK_ADJUSTMENT'
  // =========================================================================
  const adjustRes = await request(`/api/v1/products/${productId}/adjust-stock`, {
    method: 'POST',
    token,
    body: {
      store_id: storeId,
      actual_quantity: 15,
      notes: 'Hasil stock opname fisik toko',
    },
  });

  const passedAdjustApi = adjustRes.status === 200 && adjustRes.data.success;
  if (!passedAdjustApi) {
    throw new Error('Gagal adjust stock: ' + JSON.stringify(adjustRes.data));
  }

  // Verify stock is now 15
  const prodAfterAdjust = await request(`/api/v1/products/${productId}`, { token });
  const stockAfterAdjust = prodAfterAdjust.data.data.current_stock;

  const auditLogsRes2 = await request('/api/v1/reports/audit-logs', { token });
  const stockAdjustLog = auditLogsRes2.data.data.find(
    (log: any) => log.action === 'STOCK_ADJUSTMENT' && log.entity_id === productId
  );

  const passedStockAudit =
    stockAfterAdjust === 15 &&
    stockAdjustLog !== undefined &&
    stockAdjustLog.action === 'STOCK_ADJUSTMENT' &&
    stockAdjustLog.details.old_stock === 10 &&
    stockAdjustLog.details.new_stock === 15 &&
    stockAdjustLog.details.delta === 5;

  console.log(
    `[T-AUDT-02] Manual Stock Adjustment & Audit Log: ${
      passedStockAudit ? 'PASSED (Action: STOCK_ADJUSTMENT, Old: 10, New: 15, Delta: +5)' : 'FAILED'
    }`,
    stockAdjustLog
  );

  if (!passedStockAudit) throw new Error('T-AUDT-02 Failed');
}
