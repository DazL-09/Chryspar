import { request, generateUUID } from './test_helper';

export async function runBlindShiftTests(
  token: string,
  storeId: string,
  productId: string,
  deviceFingerprint = ''
) {
  console.log('\n========================================');
  console.log('--- EXECUTING PILAR 2: BLIND SHIFT RECONCILIATION TESTS ---');
  console.log('========================================');

  // =========================================================================
  // T-SHFT-01: Blind Shift Selisih Pas
  // Modal: Rp 100.000. Penjualan CASH: 2 order @ Rp 200.000 = Rp 400.000
  // Fisik disetor: Rp 500.000. Expected: 500.000, Variance: 0.
  // =========================================================================
  const shiftId1 = generateUUID();
  const orderId1A = generateUUID();
  const orderId1B = generateUUID();

  const payloadShift1 = {
    shifts: [
      {
        id: shiftId1,
        store_id: storeId,
        start_cash: 100000,
        actual_cash: 500000, // Blind count submission from cashier
        status: 'CLOSED',
        opened_at: new Date(Date.now() - 3600000).toISOString(),
        closed_at: new Date().toISOString(),
      },
    ],
    orders: [
      {
        id: orderId1A,
        store_id: storeId,
        shift_id: shiftId1,
        total_amount: 200000,
        payment_method: 'CASH',
        items: [{ product_id: productId, quantity: 2, unit_price: 100000 }],
      },
      {
        id: orderId1B,
        store_id: storeId,
        shift_id: shiftId1,
        total_amount: 200000,
        payment_method: 'CASH',
        items: [{ product_id: productId, quantity: 2, unit_price: 100000 }],
      },
    ],
  };

  const syncRes1 = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadShift1,
  });

  if (!syncRes1.data.success) {
    throw new Error('Gagal sync batch T-SHFT-01: ' + JSON.stringify(syncRes1.data));
  }

  // Verify shift in database via GET /shifts/:id
  const getShift1 = await request(`/api/v1/shifts/${shiftId1}`, { token });
  const shiftData1 = getShift1.data.data;

  const passedT1 =
    getShift1.status === 200 &&
    shiftData1.start_cash === 100000 &&
    shiftData1.expected_cash === 500000 &&
    shiftData1.actual_cash === 500000 &&
    shiftData1.variance === 0 &&
    shiftData1.status === 'CLOSED';

  console.log(
    `[T-SHFT-01] Blind Shift Exact Match (Variance = 0): ${
      passedT1 ? 'PASSED (expected: 500000, variance: 0, status: CLOSED)' : 'FAILED'
    }`,
    shiftData1
  );

  if (!passedT1) throw new Error('T-SHFT-01 Failed');

  // =========================================================================
  // T-SHFT-02: Blind Shift Kas Kurang (Shortage / Kas Minus)
  // Modal: Rp 100.000. Penjualan CASH: Rp 400.000. Total expected: Rp 500.000
  // Fisik disetor: Rp 470.000. Expected variance: -30.000
  // =========================================================================
  const shiftId2 = generateUUID();
  const orderId2A = generateUUID();

  const payloadShift2 = {
    shifts: [
      {
        id: shiftId2,
        store_id: storeId,
        start_cash: 100000,
        actual_cash: 470000, // Shortage Rp 30.000
        status: 'CLOSED',
        opened_at: new Date(Date.now() - 7200000).toISOString(),
        closed_at: new Date().toISOString(),
      },
    ],
    orders: [
      {
        id: orderId2A,
        store_id: storeId,
        shift_id: shiftId2,
        total_amount: 400000,
        payment_method: 'CASH',
        items: [{ product_id: productId, quantity: 4, unit_price: 100000 }],
      },
    ],
  };

  const syncRes2 = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadShift2,
  });

  if (!syncRes2.data.success) {
    throw new Error('Gagal sync batch T-SHFT-02: ' + JSON.stringify(syncRes2.data));
  }

  const getShift2 = await request(`/api/v1/shifts/${shiftId2}`, { token });
  const shiftData2 = getShift2.data.data;

  const passedT2 =
    getShift2.status === 200 &&
    shiftData2.start_cash === 100000 &&
    shiftData2.expected_cash === 500000 &&
    shiftData2.actual_cash === 470000 &&
    shiftData2.variance === -30000 &&
    shiftData2.status === 'CLOSED';

  console.log(
    `[T-SHFT-02] Blind Shift Cash Shortage (Variance = -30000): ${
      passedT2 ? 'PASSED (expected: 500000, actual: 470000, variance: -30000)' : 'FAILED'
    }`,
    shiftData2
  );

  if (!passedT2) throw new Error('T-SHFT-02 Failed');
}
