import { request, generateUUID } from './test_helper';

export async function runBatchSyncTests(
  token: string,
  storeId: string,
  productIds: string[],
  deviceFingerprint = ''
) {
  console.log('\n========================================');
  console.log('--- EXECUTING PILAR 1: BATCH SYNC ENGINE TESTS ---');
  console.log('========================================');

  const p1 = productIds[0];
  const p2 = productIds[1];

  // =========================================================================
  // T-SYNC-01: Batch Sync Normal (1 shift + 5 orders valid)
  // =========================================================================
  const shiftIdT1 = generateUUID();
  const orderIdsT1 = [
    generateUUID(),
    generateUUID(),
    generateUUID(),
    generateUUID(),
    generateUUID(),
  ];

  const payloadT1 = {
    shifts: [
      {
        id: shiftIdT1,
        store_id: storeId,
        start_cash: 50000,
        status: 'OPEN',
      },
    ],
    orders: orderIdsT1.map((id, idx) => ({
      id,
      store_id: storeId,
      shift_id: shiftIdT1,
      total_amount: 30000,
      payment_method: 'CASH',
      items: [{ product_id: p1, quantity: 1, unit_price: 30000 }],
    })),
  };

  const resT1 = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadT1,
  });

  const passedT1 =
    resT1.status === 200 &&
    resT1.data.success &&
    resT1.data.accepted.length === 6 &&
    resT1.data.rejected.length === 0 &&
    resT1.data.accepted.includes(shiftIdT1) &&
    orderIdsT1.every((id) => resT1.data.accepted.includes(id));

  console.log(
    `[T-SYNC-01] Batch Sync Normal (1 Shift + 5 Valid Orders): ${
      passedT1 ? 'PASSED (200 OK, 6 Accepted: Shift & Orders)' : 'FAILED'
    }`,
    resT1.data
  );

  if (!passedT1) throw new Error('T-SYNC-01 Failed');

  // =========================================================================
  // T-SYNC-02: Idempotensi UUID (Kirim payload yang sama persis kedua kalinya)
  // =========================================================================
  const resT2 = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadT1,
  });

  const passedT2 =
    resT2.status === 200 &&
    resT2.data.success &&
    resT2.data.duplicate.length === 6 &&
    resT2.data.accepted.length === 0 &&
    resT2.data.duplicate.includes(shiftIdT1) &&
    orderIdsT1.every((id) => resT2.data.duplicate.includes(id));

  console.log(
    `[T-SYNC-02] UUID Idempotency (Re-send Same Batch): ${
      passedT2 ? 'PASSED (200 OK, 6 Duplicates Detected: Shift & Orders)' : 'FAILED'
    }`,
    resT2.data
  );

  if (!passedT2) throw new Error('T-SYNC-02 Failed');

  // =========================================================================
  // T-SYNC-03: Poison Pill Isolation (1 order rusak di antara 4 order valid)
  // =========================================================================
  const validOrderIdsT3 = [
    generateUUID(),
    generateUUID(),
    generateUUID(),
    generateUUID(),
  ];
  const corruptOrderIdT3 = generateUUID();
  const corruptProductId = 'ffffffff-ffff-ffff-ffff-ffffffffffff'; // Non-existent product

  const payloadT3 = {
    shifts: [],
    orders: [
      {
        id: validOrderIdsT3[0],
        store_id: storeId,
        total_amount: 25000,
        payment_method: 'CASH',
        items: [{ product_id: p2, quantity: 1, unit_price: 25000 }],
      },
      {
        id: validOrderIdsT3[1],
        store_id: storeId,
        total_amount: 25000,
        payment_method: 'CASH',
        items: [{ product_id: p2, quantity: 1, unit_price: 25000 }],
      },
      {
        // POISON PILL
        id: corruptOrderIdT3,
        store_id: storeId,
        total_amount: 99999,
        payment_method: 'CASH',
        items: [{ product_id: corruptProductId, quantity: 1, unit_price: 99999 }],
      },
      {
        id: validOrderIdsT3[2],
        store_id: storeId,
        total_amount: 25000,
        payment_method: 'CASH',
        items: [{ product_id: p2, quantity: 1, unit_price: 25000 }],
      },
      {
        id: validOrderIdsT3[3],
        store_id: storeId,
        total_amount: 25000,
        payment_method: 'CASH',
        items: [{ product_id: p2, quantity: 1, unit_price: 25000 }],
      },
    ],
  };

  const resT3 = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadT3,
  });

  const passedT3 =
    resT3.status === 200 &&
    resT3.data.success &&
    resT3.data.accepted.length === 4 &&
    resT3.data.rejected.length === 1 &&
    resT3.data.rejected[0].id === corruptOrderIdT3 &&
    validOrderIdsT3.every((id) => resT3.data.accepted.includes(id));

  console.log(
    `[T-SYNC-03] Poison Pill Isolation (SQL Savepoints): ${
      passedT3 ? 'PASSED (4 Accepted, 1 Rejected, Batch not aborted)' : 'FAILED'
    }`,
    resT3.data
  );

  if (!passedT3) throw new Error('T-SYNC-03 Failed');

  // =========================================================================
  // T-SYNC-04: Same-batch Dependency Ordering: shifts(OPEN) -> orders -> shifts(CLOSED) + device_id
  // Even if CLOSED shift event appears before OPEN shift event in payload.shifts,
  // server must process OPEN -> orders -> CLOSED without FK failure and reconcile cash.
  // =========================================================================
  const shiftIdT4 = generateUUID();
  const orderIdT4 = generateUUID();

  const payloadT4 = {
    shifts: [
      {
        id: shiftIdT4,
        store_id: storeId,
        start_cash: 100000,
        actual_cash: 155000,
        status: 'CLOSED',
        opened_at: new Date(Date.now() - 1800000).toISOString(),
        closed_at: new Date().toISOString(),
      },
      {
        id: shiftIdT4,
        store_id: storeId,
        start_cash: 100000,
        status: 'OPEN',
        opened_at: new Date(Date.now() - 1800000).toISOString(),
      },
    ],
    orders: [
      {
        id: orderIdT4,
        store_id: storeId,
        shift_id: shiftIdT4,
        total_amount: 50000,
        payment_method: 'CASH',
        items: [{ product_id: p2, quantity: 2, unit_price: 25000 }],
      },
    ],
  };

  const resT4 = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadT4,
  });

  const getShiftT4 = await request(`/api/v1/shifts/${shiftIdT4}`, { token });
  const getOrderT4 = await request(`/api/v1/orders/${orderIdT4}`, { token });

  const passedT4 =
    resT4.status === 200 &&
    resT4.data.success &&
    resT4.data.accepted.includes(shiftIdT4) &&
    resT4.data.accepted.includes(orderIdT4) &&
    resT4.data.rejected.length === 0 &&
    getShiftT4.status === 200 &&
    getShiftT4.data.data.status === 'CLOSED' &&
    getShiftT4.data.data.expected_cash === 150000 &&
    getShiftT4.data.data.variance === 5000 &&
    getOrderT4.status === 200 &&
    Boolean(getOrderT4.data.data.device_id);

  console.log(
    `[T-SYNC-04] Same-Batch Dependency Ordering (OPEN -> orders -> CLOSED) & device_id: ${
      passedT4 ? 'PASSED' : 'FAILED'
    }`,
    {
      sync: resT4.data,
      shift: getShiftT4.data?.data
        ? {
            status: getShiftT4.data.data.status,
            expected_cash: getShiftT4.data.data.expected_cash,
            variance: getShiftT4.data.data.variance,
          }
        : null,
      orderDeviceId: getOrderT4.data?.data?.device_id,
    }
  );

  if (!passedT4) throw new Error('T-SYNC-04 Failed');

  // =========================================================================
  // T-SYNC-05: client_order_uuid Idempotency (without id field)
  // =========================================================================
  const clientOrderUuid = generateUUID();
  const payloadT5 = {
    shifts: [],
    orders: [
      {
        client_order_uuid: clientOrderUuid,
        store_id: storeId,
        total_amount: 25000,
        payment_method: 'QRIS',
        items: [{ product_id: p2, quantity: 1, unit_price: 25000 }],
      },
    ],
  };

  const resT5First = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadT5,
  });

  const resT5Second = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: payloadT5,
  });

  const getOrderT5 = await request(`/api/v1/orders/${clientOrderUuid}`, { token });

  const passedT5 =
    resT5First.status === 200 &&
    resT5First.data.accepted.includes(clientOrderUuid) &&
    resT5Second.status === 200 &&
    resT5Second.data.duplicate.includes(clientOrderUuid) &&
    getOrderT5.status === 200 &&
    getOrderT5.data.data.payment_method === 'QRIS';

  console.log(
    `[T-SYNC-05] client_order_uuid Idempotency: ${passedT5 ? 'PASSED' : 'FAILED'}`,
    { first: resT5First.data, second: resT5Second.data }
  );

  if (!passedT5) throw new Error('T-SYNC-05 Failed');
}
