import assert from 'assert';
import crypto from 'crypto';
import { request, generateUUID } from './test_helper';

function generateTotp(base32Secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32Secret.replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export async function runDevicePinLockoutTests(
  tokenA: string,
  storeAId: string,
  tokenB: string,
  storeBId: string
): Promise<string> {
  console.log('\n========================================');
  console.log('--- EXECUTING DEVICE BINDING & OFFLINE PIN TESTS ---');
  console.log('========================================');

  const deviceFingerprint = `pos-fp-${generateUUID()}`;

  // T-DEV-01: POST /api/v1/devices/bind requires MFA-verified OWNER/MANAGER
  // First test unverified owner -> 403 MFA_REQUIRED
  const suffix = Date.now().toString().slice(-6);
  const unverifiedReg = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Unverified Dev Co ${suffix}`,
      store_name: 'Unverified Store',
      name: 'Unverified Owner',
      email: `unv_dev_${suffix}@chryspar.test`,
      password: 'ChrysparStrong!2026',
    },
  });
  assert.strictEqual(unverifiedReg.status, 201, 'Owner register should succeed');
  const unverifiedToken = unverifiedReg.data.data.token;

  const unverifiedBind = await request('/api/v1/devices/bind', {
    method: 'POST',
    token: unverifiedToken,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { device_name: 'Blocked Terminal', store_id: unverifiedReg.data.data.store.id },
  });
  assert.strictEqual(unverifiedBind.status, 403, 'Expected 403 MFA_REQUIRED for unverified owner');
  assert.strictEqual(unverifiedBind.data?.code, 'MFA_REQUIRED');

  // Complete MFA on Tenant B too if needed, or use tokenA (already MFA-verified)
  // Cross-tenant store binding must fail (Tenant A cannot bind to Tenant B's storeBId)
  const crossTenantBind = await request('/api/v1/devices/bind', {
    method: 'POST',
    token: tokenA,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { device_name: 'Cross Tenant Terminal', store_id: storeBId },
  });
  assert.ok(
    crossTenantBind.status === 403 || crossTenantBind.status === 404,
    `Expected 403/404 for cross-tenant store bind, got ${crossTenantBind.status}`
  );

  // Valid bind for Tenant A
  const bindRes = await request('/api/v1/devices/bind', {
    method: 'POST',
    token: tokenA,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { device_name: 'Kasir Utama Tablet', store_id: storeAId },
  });
  assert.strictEqual(bindRes.status, 201, `Expected 201 on device bind, got ${bindRes.status}: ${JSON.stringify(bindRes.data)}`);
  assert.strictEqual(bindRes.data?.data?.device_fingerprint, deviceFingerprint);
  assert.strictEqual(bindRes.data?.data?.store_id, storeAId);
  assert.strictEqual(bindRes.data?.data?.is_active, true);

  // Idempotent re-bind with same (company_id, device_fingerprint) updates device_name
  const rebindRes = await request('/api/v1/devices/bind', {
    method: 'POST',
    token: tokenA,
    body: {
      device_fingerprint: deviceFingerprint,
      device_name: 'Kasir Utama Tablet v2',
      store_id: storeAId,
    },
  });
  assert.ok(rebindRes.status === 200 || rebindRes.status === 201, `Expected 200/201 on re-bind, got ${rebindRes.status}`);
  assert.strictEqual(rebindRes.data?.data?.id, bindRes.data.data.id, 'Re-bind must upsert same device row');
  assert.strictEqual(rebindRes.data?.data?.device_name, 'Kasir Utama Tablet v2');

  console.log('[T-DEV-01] POST /api/v1/devices/bind (MFA gate, cross-tenant, upsert): PASSED');

  // T-DEV-02: Create Cashier with Argon2id PIN, fetch via GET /api/v1/stores/:storeId/staff,
  // and verify requireBoundDevice 403 on missing/unbound/inactive device
  const createCashierRes = await request('/api/v1/users', {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Kasir Budi',
      role: 'CASHIER',
      pin: '123456',
      store_id: storeAId,
    },
  });
  assert.strictEqual(
    createCashierRes.status,
    201,
    `Expected 201 creating cashier, got ${createCashierRes.status}: ${JSON.stringify(createCashierRes.data)}`
  );
  const cashierId = createCashierRes.data.data.id;

  // Missing X-Device-Fingerprint on GET /api/v1/stores/:storeId/staff -> 403
  const staffNoDevice = await request(`/api/v1/stores/${storeAId}/staff`, { token: tokenA });
  assert.strictEqual(staffNoDevice.status, 403, `Expected 403 without device header, got ${staffNoDevice.status}`);

  // Unbound X-Device-Fingerprint -> 403
  const staffUnboundDevice = await request(`/api/v1/stores/${storeAId}/staff`, {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': 'unbound-fp-999' },
  });
  assert.strictEqual(staffUnboundDevice.status, 403, `Expected 403 for unbound device, got ${staffUnboundDevice.status}`);

  // Bound X-Device-Fingerprint -> 200 with Argon2id pin_hash
  const staffRes = await request(`/api/v1/stores/${storeAId}/staff`, {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
  });
  assert.strictEqual(staffRes.status, 200, `Expected 200 for bound device staff sync, got ${staffRes.status}`);
  const staffList: any[] = staffRes.data?.data || [];
  const budi = staffList.find((u) => u.id === cashierId);
  assert.ok(budi, 'Cashier Budi must appear in store staff list');
  assert.ok(
    typeof budi.pin_hash === 'string' && budi.pin_hash.startsWith('$argon2id$'),
    `Expected Argon2id pin_hash, got: ${budi.pin_hash}`
  );
  assert.ok(budi.pin_updated_at, 'Expected pin_updated_at to be populated');
  assert.strictEqual(budi.failed_attempts, 0);
  assert.strictEqual(budi.locked_until, null);

  // Deactivate device -> 403 on mobile POS route, then reactivate via re-bind
  const deviceId = bindRes.data.data.id;
  const deactivateRes = await request(`/api/v1/devices/${deviceId}`, {
    method: 'PATCH',
    token: tokenA,
    body: { is_active: false },
  });
  assert.strictEqual(deactivateRes.status, 200);

  const syncInactiveRes = await request('/api/v1/sync/batch', {
    method: 'POST',
    token: tokenA,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { shifts: [], orders: [] },
  });
  assert.strictEqual(syncInactiveRes.status, 403, `Expected 403 for inactive device on sync, got ${syncInactiveRes.status}`);

  // Reactivate for subsequent tests
  await request(`/api/v1/devices/${deviceId}`, {
    method: 'PATCH',
    token: tokenA,
    body: { is_active: true },
  });

  console.log('[T-DEV-02] Argon2id PIN, /api/v1/stores/:storeId/staff & Device Middleware 403: PASSED');

  // T-DEV-03: 5-attempt / 15-min lockout + Owner/Manager override via PATCH /api/v1/users/:id
  for (let i = 1; i <= 5; i++) {
    const badPinRes = await request('/api/v1/auth/login-cashier', {
      method: 'POST',
      headers: { 'X-Device-Fingerprint': deviceFingerprint },
      body: { store_id: storeAId, cashier_id: cashierId, pin: '000000' },
    });
    assert.ok(
      badPinRes.status === 401 || badPinRes.status === 403,
      `Attempt ${i} expected 401/403, got ${badPinRes.status}`
    );
  }

  // 6th attempt even with CORRECT PIN must be blocked (403 PIN_LOCKED)
  const lockedAttempt = await request('/api/v1/auth/login-cashier', {
    method: 'POST',
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { store_id: storeAId, cashier_id: cashierId, pin: '123456' },
  });
  assert.strictEqual(lockedAttempt.status, 403, `Expected 403 PIN_LOCKED on 6th attempt, got ${lockedAttempt.status}`);
  assert.strictEqual(lockedAttempt.data?.code, 'PIN_LOCKED');

  // Verify staff endpoint reflects failed_attempts = 5 and locked_until ~15m in future
  const lockedStaffRes = await request(`/api/v1/stores/${storeAId}/staff`, {
    token: tokenA,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
  });
  const lockedBudi = (lockedStaffRes.data?.data || []).find((u: any) => u.id === cashierId);
  assert.strictEqual(lockedBudi.failed_attempts, 5);
  assert.ok(lockedBudi.locked_until, 'Expected locked_until to be set');
  const lockMs = new Date(lockedBudi.locked_until).getTime() - Date.now();
  assert.ok(lockMs > 10 * 60 * 1000 && lockMs <= 16 * 60 * 1000, `Expected ~15 min lockout, got ${lockMs}ms`);

  // Owner/Manager override via PATCH /api/v1/users/:id { unlock: true, pin: '654321' }
  const unlockRes = await request(`/api/v1/users/${cashierId}`, {
    method: 'PATCH',
    token: tokenA,
    body: { unlock: true, pin: '654321' },
  });
  assert.strictEqual(unlockRes.status, 200, `Expected 200 unlocking cashier, got ${unlockRes.status}`);

  // Now login with new PIN succeeds
  const unlockedLogin = await request('/api/v1/auth/login-cashier', {
    method: 'POST',
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { store_id: storeAId, cashier_id: cashierId, pin: '654321' },
  });
  assert.strictEqual(unlockedLogin.status, 200, `Expected 200 after Owner unlock, got ${unlockedLogin.status}`);

  console.log('[T-DEV-03] 5-Attempt / 15-Min Lockout & Owner/Manager Override: PASSED');

  return deviceFingerprint;
}
