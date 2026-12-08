import assert from 'assert';
import { Pool } from 'pg';
import { request, generateUUID, onboardTestOwner, mintMockFirebaseToken } from './test_helper';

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
  const unverifiedOwner = await onboardTestOwner({
    company_name: `Unverified Dev Co ${suffix}`,
    store_name: 'Unverified Store',
    name: 'Unverified Owner',
    email: `unv_dev_${suffix}@chryspar.test`,
    completeMfa: false,
  });

  const unverifiedBind = await request('/api/v1/devices/bind', {
    method: 'POST',
    token: unverifiedOwner.token,
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    body: { device_name: 'Blocked Device', store_id: unverifiedOwner.store.id },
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

  // No header at all is still rejected; an unregistered fingerprint now
  // auto-registers (T-DEV-04 covers that path).
  const staffNoDevice = await request(`/api/v1/stores/${storeAId}/staff`, { token: tokenA });
  assert.strictEqual(staffNoDevice.status, 403, `Expected 403 without device header, got ${staffNoDevice.status}`);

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

  // T-DEV-03: 3-Strike PIN Escalation (3 fails -> 15-min cooldown x2 -> 3rd cycle BANNED) + Owner/Manager unlock
  const dbPool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    // Cycle 1: 3 failed attempts -> 15-min cooldown (cooldown_count = 1)
    for (let i = 1; i <= 3; i++) {
      const badPinRes = await request('/api/v1/auth/login-cashier', {
        method: 'POST',
        headers: { 'X-Device-Fingerprint': deviceFingerprint },
        body: { store_id: storeAId, cashier_id: cashierId, pin: '000000' },
      });
      if (i < 3) {
        assert.strictEqual(badPinRes.status, 401, `Cycle 1 attempt ${i} expected 401, got ${badPinRes.status}`);
      } else {
        assert.strictEqual(badPinRes.status, 403, `Cycle 1 attempt 3 expected 403 PIN_LOCKED, got ${badPinRes.status}`);
        assert.strictEqual(badPinRes.data?.code, 'PIN_LOCKED');
      }
    }

    // Attempt during cooldown even with CORRECT PIN must be blocked (403 PIN_LOCKED)
    const lockedAttempt = await request('/api/v1/auth/login-cashier', {
      method: 'POST',
      headers: { 'X-Device-Fingerprint': deviceFingerprint },
      body: { store_id: storeAId, cashier_id: cashierId, pin: '123456' },
    });
    assert.strictEqual(lockedAttempt.status, 403, `Expected 403 PIN_LOCKED during cooldown, got ${lockedAttempt.status}`);
    assert.strictEqual(lockedAttempt.data?.code, 'PIN_LOCKED');

    // Verify staff endpoint reflects cooldown_count = 1 and locked_until ~15m in future
    const lockedStaffRes = await request(`/api/v1/stores/${storeAId}/staff`, {
      token: tokenA,
      headers: { 'X-Device-Fingerprint': deviceFingerprint },
    });
    const lockedBudi = (lockedStaffRes.data?.data || []).find((u: any) => u.id === cashierId);
    assert.strictEqual(lockedBudi.cooldown_count, 1, `Expected cooldown_count = 1, got ${lockedBudi.cooldown_count}`);
    assert.strictEqual(lockedBudi.is_banned, false);
    assert.ok(lockedBudi.locked_until, 'Expected locked_until to be set');
    const lockMs = new Date(lockedBudi.locked_until).getTime() - Date.now();
    assert.ok(lockMs > 10 * 60 * 1000 && lockMs <= 16 * 60 * 1000, `Expected ~15 min lockout, got ${lockMs}ms`);

    // Simulate cooldown expiry & Cycle 2: 3 failed attempts -> cooldown_count = 2
    await dbPool.query("UPDATE users SET locked_until = NOW() - INTERVAL '1 second' WHERE id = $1", [cashierId]);
    for (let i = 1; i <= 3; i++) {
      const badPinRes = await request('/api/v1/auth/login-cashier', {
        method: 'POST',
        headers: { 'X-Device-Fingerprint': deviceFingerprint },
        body: { store_id: storeAId, cashier_id: cashierId, pin: '000000' },
      });
      if (i < 3) {
        assert.strictEqual(badPinRes.status, 401, `Cycle 2 attempt ${i} expected 401, got ${badPinRes.status}`);
      } else {
        assert.strictEqual(badPinRes.status, 403, `Cycle 2 attempt 3 expected 403 PIN_LOCKED, got ${badPinRes.status}`);
        assert.strictEqual(badPinRes.data?.code, 'PIN_LOCKED');
      }
    }

    // Simulate cooldown expiry & Cycle 3 (>2 cooldowns): 3 failed attempts -> is_banned = true (403 PIN_BANNED)
    await dbPool.query("UPDATE users SET locked_until = NOW() - INTERVAL '1 second' WHERE id = $1", [cashierId]);
    for (let i = 1; i <= 3; i++) {
      const badPinRes = await request('/api/v1/auth/login-cashier', {
        method: 'POST',
        headers: { 'X-Device-Fingerprint': deviceFingerprint },
        body: { store_id: storeAId, cashier_id: cashierId, pin: '000000' },
      });
      if (i < 3) {
        assert.strictEqual(badPinRes.status, 401, `Cycle 3 attempt ${i} expected 401, got ${badPinRes.status}`);
      } else {
        assert.strictEqual(badPinRes.status, 403, `Cycle 3 attempt 3 expected 403 PIN_BANNED, got ${badPinRes.status}`);
        assert.strictEqual(badPinRes.data?.code, 'PIN_BANNED');
      }
    }

    // Even with CORRECT PIN, banned user gets 403 PIN_BANNED
    const bannedAttempt = await request('/api/v1/auth/login-cashier', {
      method: 'POST',
      headers: { 'X-Device-Fingerprint': deviceFingerprint },
      body: { store_id: storeAId, cashier_id: cashierId, pin: '123456' },
    });
    assert.strictEqual(bannedAttempt.status, 403, `Expected 403 PIN_BANNED, got ${bannedAttempt.status}`);
    assert.strictEqual(bannedAttempt.data?.code, 'PIN_BANNED');

    // Owner/Manager override via PATCH /api/v1/users/:id { unlock: true, pin: '654321' }
    const unlockRes = await request(`/api/v1/users/${cashierId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { unlock: true, pin: '654321' },
    });
    assert.strictEqual(unlockRes.status, 200, `Expected 200 unlocking cashier, got ${unlockRes.status}`);
    assert.strictEqual(unlockRes.data?.data?.is_banned, false);
    assert.strictEqual(unlockRes.data?.data?.cooldown_count, 0);

    // Now login with new PIN succeeds
    const unlockedLogin = await request('/api/v1/auth/login-cashier', {
      method: 'POST',
      headers: { 'X-Device-Fingerprint': deviceFingerprint },
      body: { store_id: storeAId, cashier_id: cashierId, pin: '654321' },
    });
    assert.strictEqual(unlockedLogin.status, 200, `Expected 200 after Owner unlock, got ${unlockedLogin.status}`);

    console.log('[T-DEV-03] 3-Strike PIN Escalation (Cooldown x2 -> Banned) & Owner/Manager Unlock: PASSED');
  } finally {
    await dbPool.end();
  }

  // T-DEV-05: Cashier Pairing Code (POST /api/v1/devices/pairing-codes) & Device Pair (POST /api/v1/devices/pair)
  const unverifiedPairingRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: unverifiedOwner.token,
    body: { store_id: unverifiedOwner.store.id },
  });
  assert.strictEqual(unverifiedPairingRes.status, 403, `Expected 403 MFA_REQUIRED for unverified pairing-codes, got ${unverifiedPairingRes.status}`);

  const pairingCodeRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: tokenA,
    body: { store_id: storeAId },
  });
  assert.strictEqual(
    pairingCodeRes.status,
    201,
    `Expected 201 creating pairing code, got ${pairingCodeRes.status}: ${JSON.stringify(pairingCodeRes.data)}`
  );
  const pairingData = pairingCodeRes.data?.data;
  assert.ok(pairingData?.code && /^\d{6}$/.test(pairingData.code), `Expected 6-digit numeric code, got ${pairingData?.code}`);
  assert.strictEqual(pairingData.store_id, storeAId);
  assert.ok(pairingData.expires_at, 'Expected expires_at');
  assert.ok(pairingData.qr_payload, 'Expected qr_payload');

  const pairedFingerprint = `paired-fp-${generateUUID()}`;
  const pairRes = await request('/api/v1/devices/pair', {
    method: 'POST',
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
    body: { code: pairingData.code, device_name: 'Kasir Pairing Test' },
  });
  assert.strictEqual(
    pairRes.status,
    200,
    `Expected 200 on device pair, got ${pairRes.status}: ${JSON.stringify(pairRes.data)}`
  );
  assert.ok(pairRes.data?.data?.device_token, 'Expected device_token in pair response');
  assert.strictEqual(pairRes.data?.data?.device?.device_fingerprint, pairedFingerprint);
  assert.strictEqual(pairRes.data?.data?.store?.id, storeAId);
  assert.ok(pairRes.data?.data?.company?.id, 'Expected company in pair response');

  // Single-use: reusing same code must fail with 400/404/409
  const reusePairRes = await request('/api/v1/devices/pair', {
    method: 'POST',
    headers: { 'X-Device-Fingerprint': `other-fp-${generateUUID()}` },
    body: { code: pairingData.code, device_name: 'Reuse Attempt' },
  });
  assert.ok(
    reusePairRes.status === 400 || reusePairRes.status === 404 || reusePairRes.status === 409,
    `Expected 400/404/409 on single-use pairing code reuse, got ${reusePairRes.status}`
  );

  console.log('[T-DEV-05] Pairing Code Generation & Single-Use Device Pair: PASSED');

  // T-DEV-06: Scoped Device Token Auth & Store Staff (OWNER/MANAGER/CASHIER with PIN)
  const deviceToken = pairRes.data.data.device_token;
  const pairedDeviceId = pairRes.data.data.device.id;

  // Create a MANAGER with a 6-digit PIN so we verify non-CASHIER roles with PIN are synced
  const createMgrRes = await request('/api/v1/users', {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Manager Sari',
      role: 'MANAGER',
      pin: '112233',
      store_id: storeAId,
    },
  });
  assert.strictEqual(createMgrRes.status, 201, `Expected 201 creating manager with PIN, got ${createMgrRes.status}`);
  const managerId = createMgrRes.data.data.id;

  const devStaffRes = await request(`/api/v1/stores/${storeAId}/staff`, {
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
  });
  assert.strictEqual(devStaffRes.status, 200, `Expected 200 on staff sync with Device Token, got ${devStaffRes.status}`);
  const devStaff: any[] = devStaffRes.data?.data || [];
  const syncedMgr = devStaff.find((u) => u.id === managerId);
  assert.ok(syncedMgr, 'Manager with PIN must appear in store staff list');
  assert.strictEqual(syncedMgr.role, 'MANAGER');
  assert.strictEqual(syncedMgr.cooldown_count, 0);
  assert.strictEqual(syncedMgr.is_banned, false);

  const devProductsRes = await request('/api/v1/products', {
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
  });
  assert.strictEqual(devProductsRes.status, 200, `Expected 200 on products with Device Token, got ${devProductsRes.status}`);

  const devCatsRes = await request('/api/v1/categories', {
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
  });
  assert.strictEqual(devCatsRes.status, 200, `Expected 200 on categories with Device Token, got ${devCatsRes.status}`);

  const devSyncRes = await request('/api/v1/sync/batch', {
    method: 'POST',
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
    body: { shifts: [], orders: [] },
  });
  assert.strictEqual(devSyncRes.status, 200, `Expected 200 on sync/batch with Device Token, got ${devSyncRes.status}`);

  // Management routes must reject Device Token with 403
  const devCreateUserRes = await request('/api/v1/users', {
    method: 'POST',
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
    body: { name: 'Hacker', role: 'CASHIER', pin: '999999', store_id: storeAId },
  });
  assert.strictEqual(devCreateUserRes.status, 403, `Expected 403 on POST /users with Device Token, got ${devCreateUserRes.status}`);

  const devPairingRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
    body: { store_id: storeAId },
  });
  assert.strictEqual(devPairingRes.status, 403, `Expected 403 on POST /devices/pairing-codes with Device Token, got ${devPairingRes.status}`);

  // Deactivated device must reject Device Token
  await request(`/api/v1/devices/${pairedDeviceId}`, {
    method: 'PATCH',
    token: tokenA,
    body: { is_active: false },
  });
  const deactivatedProductsRes = await request('/api/v1/products', {
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': pairedFingerprint },
  });
  assert.ok(
    deactivatedProductsRes.status === 401 || deactivatedProductsRes.status === 403,
    `Expected 401/403 when device is_active = false, got ${deactivatedProductsRes.status}`
  );

  console.log('[T-DEV-06] Scoped Device Token Auth & Role-Aware Store Staff Sync: PASSED');

  // T-DEV-07: Reusable Pairing Code (returns active code unless force_new: true)
  const firstCodeRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: tokenA,
    body: { store_id: storeAId },
  });
  assert.strictEqual(firstCodeRes.status, 201, `Expected 201 on first pairing code, got ${firstCodeRes.status}`);
  const firstCode = firstCodeRes.data?.data?.code;
  assert.ok(firstCode && /^\d{6}$/.test(firstCode), 'Expected 6-digit pairing code');

  const reusedCodeRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: tokenA,
    body: { store_id: storeAId },
  });
  assert.strictEqual(reusedCodeRes.status, 200, `Expected 200 on reused pairing code, got ${reusedCodeRes.status}`);
  assert.strictEqual(reusedCodeRes.data?.data?.code, firstCode, 'Expected same active pairing code to be reused');
  assert.strictEqual(reusedCodeRes.data?.data?.reused, true, 'Expected reused: true on reused pairing code');

  const forcedCodeRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: tokenA,
    body: { store_id: storeAId, force_new: true },
  });
  assert.strictEqual(forcedCodeRes.status, 201, `Expected 201 on force_new pairing code, got ${forcedCodeRes.status}`);
  assert.notStrictEqual(forcedCodeRes.data?.data?.code, firstCode, 'Expected force_new: true to generate a new code');
  assert.strictEqual(forcedCodeRes.data?.data?.reused, false, 'Expected reused: false on force_new pairing code');

  console.log('[T-DEV-07] Reusable Pairing Code & force_new: PASSED');

  // T-DEV-08: Auto-Staff Enrollment on Pair (Firebase User) & Self-Service PIN Setup (POST /api/v1/users/me/pin)
  const newCashierUid = `fb-cashier-${generateUUID()}`;
  const newCashierEmail = `cashier_${Date.now()}@chryspar.test`;
  const cashierFbToken = mintMockFirebaseToken({
    uid: newCashierUid,
    email: newCashierEmail,
    name: 'Kasir Mandiri',
  });

  const enrollFp = `enroll-fp-${generateUUID()}`;
  const enrollPairRes = await request('/api/v1/devices/pair', {
    method: 'POST',
    token: cashierFbToken,
    headers: { 'X-Device-Fingerprint': enrollFp },
    body: { code: forcedCodeRes.data.data.code, device_name: 'HP Kasir Mandiri' },
  });
  assert.strictEqual(
    enrollPairRes.status,
    200,
    `Expected 200 on Firebase-authenticated device pair, got ${enrollPairRes.status}: ${JSON.stringify(enrollPairRes.data)}`
  );
  assert.strictEqual(enrollPairRes.data?.data?.needs_pin_setup, true, 'Expected needs_pin_setup: true for new cashier');
  assert.strictEqual(enrollPairRes.data?.data?.current_user?.role, 'CASHIER', 'Expected auto-enrolled role CASHIER');
  assert.strictEqual(enrollPairRes.data?.data?.current_user?.pin_set, false, 'Expected pin_set: false before setup');
  const enrolledUserId = enrollPairRes.data?.data?.current_user?.id;
  const enrollDeviceToken = enrollPairRes.data?.data?.device_token;
  assert.ok(enrolledUserId && enrollDeviceToken, 'Expected enrolled current_user.id and device_token');

  // Invalid PIN rejected (400)
  const badSelfPinRes = await request('/api/v1/users/me/pin', {
    method: 'POST',
    token: enrollDeviceToken,
    headers: { 'X-Device-Fingerprint': enrollFp },
    body: { user_id: enrolledUserId, pin: '123' },
  });
  assert.strictEqual(badSelfPinRes.status, 400, `Expected 400 for non-6-digit PIN, got ${badSelfPinRes.status}`);

  // Valid self-service PIN setup via Device Token
  const selfPinRes = await request('/api/v1/users/me/pin', {
    method: 'POST',
    token: enrollDeviceToken,
    headers: { 'X-Device-Fingerprint': enrollFp },
    body: { user_id: enrolledUserId, pin: '246810' },
  });
  assert.strictEqual(
    selfPinRes.status,
    200,
    `Expected 200 on POST /api/v1/users/me/pin, got ${selfPinRes.status}: ${JSON.stringify(selfPinRes.data)}`
  );
  assert.strictEqual(selfPinRes.data?.pin_set, true);

  // Verify enrolled cashier appears in store staff sync and can log in with the new PIN
  const enrolledStaffRes = await request(`/api/v1/stores/${storeAId}/staff`, {
    token: enrollDeviceToken,
    headers: { 'X-Device-Fingerprint': enrollFp },
  });
  assert.strictEqual(enrolledStaffRes.status, 200);
  const syncedEnrolled = (enrolledStaffRes.data?.data || []).find((u: any) => u.id === enrolledUserId);
  assert.ok(syncedEnrolled, 'Auto-enrolled cashier must appear in store staff list after setting PIN');

  const enrolledLoginRes = await request('/api/v1/auth/login-cashier', {
    method: 'POST',
    headers: { 'X-Device-Fingerprint': enrollFp },
    body: { store_id: storeAId, cashier_id: enrolledUserId, pin: '246810' },
  });
  assert.strictEqual(enrolledLoginRes.status, 200, `Expected 200 logging in with self-service PIN, got ${enrolledLoginRes.status}`);

  // Existing Owner pairing preserves OWNER role & can set PIN via Firebase token
  const ownerPairCodeRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token: tokenA,
    body: { store_id: storeAId, force_new: true },
  });
  assert.strictEqual(ownerPairCodeRes.status, 201);
  const ownerPairRes = await request('/api/v1/devices/pair', {
    method: 'POST',
    token: tokenA,
    headers: { 'X-Device-Fingerprint': `owner-fp-${generateUUID()}` },
    body: { code: ownerPairCodeRes.data.data.code, device_name: 'HP Owner' },
  });
  assert.strictEqual(ownerPairRes.status, 200);
  assert.strictEqual(ownerPairRes.data?.data?.current_user?.role, 'OWNER', 'Existing Owner role must be preserved');

  const ownerSelfPinRes = await request('/api/v1/users/me/pin', {
    method: 'POST',
    token: tokenA,
    body: { pin: '135790' },
  });
  assert.strictEqual(ownerSelfPinRes.status, 200, `Expected 200 for Owner self-service PIN, got ${ownerSelfPinRes.status}`);

  console.log('[T-DEV-08] Auto-Staff Enrollment on Pair & Self-Service PIN Setup: PASSED');

  return deviceFingerprint;
}
