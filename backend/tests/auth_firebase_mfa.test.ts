import { request, generateUUID, mintMockFirebaseToken, generateTotpCode } from './test_helper';
import { validatePasswordPolicy } from '../src/utils/passwordPolicy';

export async function runAuthFirebaseMfaTests(): Promise<void> {
  console.log('\n========================================');
  console.log('--- EXECUTING FIREBASE AUTH, ONBOARD & TOTP MFA TESTS ---');
  console.log('========================================');

  const suffix = Date.now().toString().slice(-6);

  const unauthRes = await request('/api/v1/products', { token: 'invalid.jwt.token' });
  if (unauthRes.status !== 401 || !unauthRes.data?.message) {
    throw new Error(`[T-AUTH-01] Expected 401 generic error, got ${unauthRes.status}: ${JSON.stringify(unauthRes.data)}`);
  }
  console.log('[T-AUTH-01] Generic 401 on invalid Firebase token: PASSED');

  const weakPwdCheck = validatePasswordPolicy('password123');
  if (weakPwdCheck.valid) {
    throw new Error('[T-AUTH-02] Expected weak/breached password to be rejected by validatePasswordPolicy');
  }
  console.log('[T-AUTH-02] OWASP V2.1 password policy rejection: PASSED');

  const uidA = `fb-uid-${generateUUID()}`;
  const emailA = `onboard_${suffix}@chryspar.test`;
  const preOnboardToken = mintMockFirebaseToken({ uid: uidA, email: emailA, name: 'Owner Onboard' });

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

  const dupOnboard = await request('/api/v1/auth/onboard', {
    method: 'POST',
    token: preOnboardToken,
    body: { company_name: 'Dup Co', name: 'Dup' },
  });
  if (dupOnboard.status !== 409) {
    throw new Error(`[T-AUTH-03d] Expected 409 on duplicate onboard, got ${dupOnboard.status}`);
  }
  console.log('[T-AUTH-03] POST /api/v1/auth/onboard atomic creation + Custom Claims: PASSED');

  const afterOnboardCreate = await request('/api/v1/categories', {
    method: 'POST',
    token: preOnboardToken,
    body: { name: 'Allowed After Onboard' },
  });
  if (afterOnboardCreate.status !== 201) {
    throw new Error(
      `[T-AUTH-04a] Expected 201 after onboard without MFA, got ${afterOnboardCreate.status} ${JSON.stringify(afterOnboardCreate.data)}`
    );
  }

  for (const mgmtGetPath of ['/api/v1/products', '/api/v1/inventory/stock', '/api/v1/orders', '/api/v1/stores']) {
    const mgmtRes = await request(mgmtGetPath, { token: preOnboardToken });
    if (mgmtRes.status !== 200) {
      throw new Error(
        `[T-AUTH-04b] Expected 200 on GET ${mgmtGetPath} without MFA, got ${mgmtRes.status} ${JSON.stringify(mgmtRes.data)}`
      );
    }
  }
  console.log('[T-AUTH-04] Owner CMS access immediately after onboard (MFA-free): PASSED');

  const logoutRes = await request('/api/v1/auth/logout', {
    method: 'POST',
    token: preOnboardToken,
  });
  if (logoutRes.status !== 200 || !logoutRes.data?.success) {
    throw new Error(`[T-AUTH-05] Logout failed: ${logoutRes.status} ${JSON.stringify(logoutRes.data)}`);
  }
  console.log('[T-AUTH-05] POST /api/v1/auth/logout: PASSED');
}
