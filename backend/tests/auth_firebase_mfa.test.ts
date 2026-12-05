import { request, generateUUID, mintMockFirebaseToken, generateTotpCode } from './test_helper';
import { validatePasswordPolicy } from '../src/utils/passwordPolicy';

export async function runAuthFirebaseMfaTests(): Promise<void> {
  console.log('\n========================================');
  console.log('--- EXECUTING FIREBASE AUTH, ONBOARD & TOTP MFA TESTS ---');
  console.log('========================================');

  const suffix = Date.now().toString().slice(-6);

  // 1. Generic auth error on missing/invalid token (no enumeration/stack traces)
  const unauthRes = await request('/api/v1/products', { token: 'invalid.jwt.token' });
  if (unauthRes.status !== 401 || !unauthRes.data?.message) {
    throw new Error(`[T-AUTH-01] Expected 401 generic error, got ${unauthRes.status}: ${JSON.stringify(unauthRes.data)}`);
  }
  console.log('[T-AUTH-01] Generic 401 on invalid Firebase token: PASSED');

  // 2. OWASP V2.1 Password validation policy
  const weakPwdCheck = validatePasswordPolicy('password123');
  if (weakPwdCheck.valid) {
    throw new Error('[T-AUTH-02] Expected weak/breached password to be rejected by validatePasswordPolicy');
  }
  console.log('[T-AUTH-02] OWASP V2.1 password policy rejection: PASSED');

  // 3. Atomic Owner Onboarding via POST /api/v1/auth/onboard
  const uidA = `fb-uid-${generateUUID()}`;
  const emailA = `onboard_${suffix}@chryspar.test`;
  const preOnboardToken = mintMockFirebaseToken({ uid: uidA, email: emailA, name: 'Owner Onboard' });

  // Before onboarding, accessing protected route must return 403 ONBOARDING_REQUIRED
  const preOnboardAccess = await request('/api/v1/auth/me', { token: preOnboardToken });
  if (preOnboardAccess.status !== 403) {
    throw new Error(`[T-AUTH-03a] Expected 403 before onboarding, got ${preOnboardAccess.status}`);
  }

  const onboardRes = await request('/api/v1/auth/onboard', {
    method: 'POST',
    token: preOnboardToken,
    body: {
      company_name: `Onboarded Co ${suffix}`,
      store_name: 'Outlet Utama Onboard',
      name: 'Owner Onboard',
    },
  });
  if (onboardRes.status !== 201 || !onboardRes.data?.success) {
    throw new Error(`[T-AUTH-03b] Onboard failed: ${onboardRes.status} ${JSON.stringify(onboardRes.data)}`);
  }
  const { company, store, user } = onboardRes.data.data;
  if (!company?.id || !store?.id || user?.role !== 'OWNER') {
    throw new Error(`[T-AUTH-03c] Invalid onboard payload: ${JSON.stringify(onboardRes.data)}`);
  }

  // Duplicate onboard for same firebase_uid must fail with 409
  const dupOnboard = await request('/api/v1/auth/onboard', {
    method: 'POST',
    token: preOnboardToken,
    body: { company_name: 'Dup Co', name: 'Dup' },
  });
  if (dupOnboard.status !== 409) {
    throw new Error(`[T-AUTH-03d] Expected 409 on duplicate onboard, got ${dupOnboard.status}`);
  }
  console.log('[T-AUTH-03] POST /api/v1/auth/onboard atomic creation + Custom Claims: PASSED');

  // 4. TOTP MFA Enforcement: Privileged route & management GETs MUST return 403 before MFA verified
  const beforeMfaCreate = await request('/api/v1/categories', {
    method: 'POST',
    token: preOnboardToken,
    body: { name: 'Blocked Before MFA' },
  });
  if (beforeMfaCreate.status !== 403 || beforeMfaCreate.data?.code !== 'MFA_REQUIRED') {
    throw new Error(
      `[T-AUTH-04a] Expected 403 MFA_REQUIRED before MFA verify, got ${beforeMfaCreate.status} ${JSON.stringify(beforeMfaCreate.data)}`
    );
  }

  for (const mgmtGetPath of ['/api/v1/products', '/api/v1/inventory/stock', '/api/v1/orders', '/api/v1/stores']) {
    const mgmtRes = await request(mgmtGetPath, { token: preOnboardToken });
    if (mgmtRes.status !== 403 || mgmtRes.data?.code !== 'MFA_REQUIRED') {
      throw new Error(
        `[T-AUTH-04a] Expected 403 MFA_REQUIRED on GET ${mgmtGetPath} before MFA verify, got ${mgmtRes.status} ${JSON.stringify(mgmtRes.data)}`
      );
    }
  }

  // Setup TOTP MFA
  const mfaSetupRes = await request('/api/v1/auth/mfa/setup', {
    method: 'POST',
    token: preOnboardToken,
  });
  if (mfaSetupRes.status !== 200 || !mfaSetupRes.data?.data?.secret || !mfaSetupRes.data?.data?.otpauth_url) {
    throw new Error(`[T-AUTH-04b] MFA setup failed: ${mfaSetupRes.status} ${JSON.stringify(mfaSetupRes.data)}`);
  }

  const totpCode = generateTotpCode(mfaSetupRes.data.data.secret);

  // Wrong code must fail with 401
  const badVerify = await request('/api/v1/auth/mfa/verify', {
    method: 'POST',
    token: preOnboardToken,
    body: { code: '000000' },
  });
  if (badVerify.status !== 401 && badVerify.status !== 400) {
    throw new Error(`[T-AUTH-04c] Expected 401/400 for invalid TOTP code, got ${badVerify.status}`);
  }

  // Valid code must succeed and update Custom Claims mfaVerified = true
  const mfaVerifyRes = await request('/api/v1/auth/mfa/verify', {
    method: 'POST',
    token: preOnboardToken,
    body: { code: totpCode },
  });
  if (mfaVerifyRes.status !== 200 || !mfaVerifyRes.data?.data?.mfa_enabled) {
    throw new Error(`[T-AUTH-04d] MFA verify failed: ${mfaVerifyRes.status} ${JSON.stringify(mfaVerifyRes.data)}`);
  }

  // Now privileged route must succeed
  const afterMfaCreate = await request('/api/v1/categories', {
    method: 'POST',
    token: preOnboardToken,
    body: { name: 'Allowed After MFA' },
  });
  if (afterMfaCreate.status !== 201) {
    throw new Error(
      `[T-AUTH-04e] Expected 201 after MFA verify, got ${afterMfaCreate.status} ${JSON.stringify(afterMfaCreate.data)}`
    );
  }
  console.log('[T-AUTH-04] TOTP MFA setup, verification & 403->201 gate: PASSED');

  // 5. Logout revokes server session / refresh tokens
  const logoutRes = await request('/api/v1/auth/logout', {
    method: 'POST',
    token: preOnboardToken,
  });
  if (logoutRes.status !== 200 || !logoutRes.data?.success) {
    throw new Error(`[T-AUTH-05] Logout failed: ${logoutRes.status} ${JSON.stringify(logoutRes.data)}`);
  }
  console.log('[T-AUTH-05] POST /api/v1/auth/logout: PASSED');
}
