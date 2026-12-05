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
}
