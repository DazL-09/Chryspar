import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { request, generateUUID } from './test_helper';
import { config } from '../src/config/env';

function mintTestFirebaseToken(payload: {
  uid: string;
  email: string;
  name?: string;
  companyId?: string;
  storeId?: string;
  role?: 'OWNER' | 'MANAGER' | 'CASHIER';
  mfaVerified?: boolean;
}): string {
  return jwt.sign(
    {
      sub: payload.uid,
      uid: payload.uid,
      email: payload.email,
      name: payload.name || 'Test User',
      ...(payload.companyId ? { companyId: payload.companyId } : {}),
      ...(payload.storeId ? { storeId: payload.storeId } : {}),
      ...(payload.role ? { role: payload.role } : {}),
      ...(payload.mfaVerified !== undefined ? { mfaVerified: payload.mfaVerified } : {}),
    },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
}

function generateTotpCode(base32Secret: string, timestampMs = Date.now()): string {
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
  const counter = Math.floor(timestampMs / 1000 / 30);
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

  // 2. OWASP V2.1 Password validation on email/password signup
  const weakPwdRes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Weak Pwd Co ${suffix}`,
      name: 'Weak Owner',
      email: `weak_${suffix}@chryspar.test`,
      password: 'password123',
    },
  });
  if (weakPwdRes.status !== 400) {
    throw new Error(`[T-AUTH-02] Expected 400 for breached/weak password, got ${weakPwdRes.status}`);
  }
  console.log('[T-AUTH-02] OWASP V2.1 password policy rejection: PASSED');

  // 3. Atomic Owner Onboarding via POST /api/v1/auth/onboard
  const uidA = `fb-uid-${generateUUID()}`;
  const emailA = `onboard_${suffix}@chryspar.test`;
  const preOnboardToken = mintTestFirebaseToken({ uid: uidA, email: emailA, name: 'Owner Onboard' });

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

  // 4. TOTP MFA Enforcement: Privileged route MUST return 403 before MFA verified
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
