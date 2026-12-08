import assert from 'assert';
import { generateUUID, request } from './test_helper';

const staffPath = (storeId: string) => `/api/v1/stores/${storeId}/staff`;

async function devicesFor(storeId: string, token: string): Promise<any[]> {
  const res = await request(`/api/v1/devices?store_id=${storeId}`, { token });
  assert.strictEqual(res.status, 200, `Expected 200 listing devices, got ${res.status}`);
  return res.data?.data || [];
}

/**
 * T-DEV-04..T-DEV-06: ADR-0003 makes an authenticated OWNER/MANAGER request the
 * moment a device row appears for its fingerprint. Inactive devices and devices
 * bound to a different outlet still fail as before.
 */
export async function runDeviceAutoRegisterTests(
  tokenA: string,
  storeAId: string,
  storeBId: string
): Promise<void> {
  console.log('\n========================================');
  console.log('--- EXECUTING DEVICE AUTO-REGISTRATION TESTS ---');
  console.log('========================================');

  // T-DEV-04: unknown fingerprint registers itself on the first authenticated request
  const freshFp = `auto-fp-${generateUUID()}`;
  const first = await request(staffPath(storeAId), {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': freshFp },
  });
  assert.strictEqual(
    first.status,
    200,
    `Expected first authenticated request to auto-register the device, got ${first.status}: ${JSON.stringify(first.data)}`
  );

  const afterFirst = (await devicesFor(storeAId, tokenA)).filter((d) => d.device_fingerprint === freshFp);
  assert.strictEqual(afterFirst.length, 1, 'Expected exactly one device row for the new fingerprint');
  assert.strictEqual(afterFirst[0].store_id, storeAId, 'Device must be registered to the claim store');
  assert.strictEqual(afterFirst[0].is_active, true, 'Auto-registered device must be active');

  // Repeat request is a no-op: same row, no duplicate
  const repeat = await request(staffPath(storeAId), {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': freshFp },
  });
  assert.strictEqual(repeat.status, 200, `Expected repeat request to pass, got ${repeat.status}`);
  const afterRepeat = (await devicesFor(storeAId, tokenA)).filter((d) => d.device_fingerprint === freshFp);
  assert.strictEqual(afterRepeat.length, 1, 'Repeat request must not create a second device row');
  assert.strictEqual(afterRepeat[0].id, afterFirst[0].id, 'Repeat request must keep the same device row');

  console.log('[T-DEV-04] Unknown fingerprint auto-registers once, repeat is a no-op: PASSED');

  // T-DEV-05: two concurrent first requests still produce one row
  const raceFp = `race-fp-${generateUUID()}`;
  const [raceA, raceB] = await Promise.all([
    request(staffPath(storeAId), { token: tokenA, headers: { 'X-Device-Fingerprint': raceFp } }),
    request(staffPath(storeAId), { token: tokenA, headers: { 'X-Device-Fingerprint': raceFp } }),
  ]);
  assert.strictEqual(raceA.status, 200, `Expected concurrent request A to pass, got ${raceA.status}`);
  assert.strictEqual(raceB.status, 200, `Expected concurrent request B to pass, got ${raceB.status}`);

  const afterRace = (await devicesFor(storeAId, tokenA)).filter((d) => d.device_fingerprint === raceFp);
  assert.strictEqual(afterRace.length, 1, 'Concurrent first requests must produce exactly one device row');

  console.log('[T-DEV-05] Concurrent first requests produce one device row: PASSED');

  // T-DEV-06: inactive and mismatched devices are still refused
  const inactiveFp = `inactive-fp-${generateUUID()}`;
  const inactiveRegister = await request(staffPath(storeAId), {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': inactiveFp },
  });
  assert.strictEqual(inactiveRegister.status, 200, 'Setup: expected auto-registration to pass');
  const inactiveDevice = (await devicesFor(storeAId, tokenA)).find(
    (d) => d.device_fingerprint === inactiveFp
  );
  assert.ok(inactiveDevice, 'Setup: expected the inactive device row to exist');

  const deactivate = await request(`/api/v1/devices/${inactiveDevice.id}`, {
    method: 'PATCH',
    token: tokenA,
    body: { is_active: false },
  });
  assert.strictEqual(deactivate.status, 200, 'Setup: expected device deactivation to succeed');

  const inactiveUse = await request(staffPath(storeAId), {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': inactiveFp },
  });
  assert.strictEqual(inactiveUse.status, 403, `Expected 403 for inactive device, got ${inactiveUse.status}`);
  assert.strictEqual(inactiveUse.data?.code, 'DEVICE_NOT_BOUND', 'Inactive device must stay refused');

  const mismatchUse = await request(staffPath(storeBId), {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': freshFp },
  });
  assert.strictEqual(mismatchUse.status, 403, `Expected 403 for store mismatch, got ${mismatchUse.status}`);
  assert.strictEqual(
    mismatchUse.data?.code,
    'DEVICE_STORE_MISMATCH',
    'Device bound to another outlet must report a store mismatch'
  );

  console.log('[T-DEV-06] Inactive and mismatched devices are still refused: PASSED');
}
