import crypto from 'crypto';
import { request } from './test_helper';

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

async function completeMfaForToken(token: string): Promise<void> {
  const setup = await request('/api/v1/auth/mfa/setup', { method: 'POST', token });
  if (!setup.data?.success) {
    throw new Error('MFA setup failed: ' + JSON.stringify(setup.data));
  }
  const code = generateTotp(setup.data.data.secret);
  const verify = await request('/api/v1/auth/mfa/verify', {
    method: 'POST',
    token,
    body: { code },
  });
  if (!verify.data?.success) {
    throw new Error('MFA verify failed: ' + JSON.stringify(verify.data));
  }
}

export async function runE2ECmsTests() {
  console.log('\n========================================');
  console.log('--- EXECUTING E2E CMS & TENANT ISOLATION TESTS ---');
  console.log('========================================');

  const uniqueSuffix = Date.now().toString().slice(-5);
  const strongPassword = 'ChrysparStrong!2026';

  // 1. Register Owner Tenant A
  const regARes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Tenant Alpha ${uniqueSuffix}`,
      store_name: 'Outlet Alpha Dago',
      name: 'Owner Alpha',
      email: `alpha_${uniqueSuffix}@chryspar.test`,
      password: strongPassword,
    },
  });

  if (!regARes.data.success) {
    throw new Error('Register Tenant A failed: ' + JSON.stringify(regARes.data));
  }

  const tokenA = regARes.data.data.token;
  const storeAId = regARes.data.data.store.id;
  await completeMfaForToken(tokenA);

  // 2. Register Owner Tenant B
  const regBRes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Tenant Beta ${uniqueSuffix}`,
      store_name: 'Outlet Beta Riau',
      name: 'Owner Beta',
      email: `beta_${uniqueSuffix}@chryspar.test`,
      password: strongPassword,
    },
  });

  const tokenB = regBRes.data.data.token;
  await completeMfaForToken(tokenB);

  // 3. Login Owner A
  const loginRes = await request('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: `alpha_${uniqueSuffix}@chryspar.test`,
      password: strongPassword,
    },
  });

  const passedLogin = loginRes.status === 200 && loginRes.data.success;
  console.log('[E2E-01] Owner Registration & Authentication:', passedLogin ? 'PASSED' : 'FAILED');

  // 4. Create Category & Product for Tenant A
  const catRes = await request('/api/v1/categories', {
    method: 'POST',
    token: tokenA,
    body: { name: 'Kopi Signature' },
  });
  const catAId = catRes.data.data.id;

  const prodARes = await request('/api/v1/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Produk Alpha',
      barcode: `899${uniqueSuffix}11`,
      category_id: catAId,
      selling_price: 25000,
      min_stock: 5,
      initial_stock: 20,
      initial_cost: 15000,
      store_id: storeAId,
    },
  });
  const prodAId = prodARes.data.data.id;

  // 5. Create Product for Tenant B
  const prodBRes = await request('/api/v1/products', {
    method: 'POST',
    token: tokenB,
    body: {
      name: 'Produk Beta',
      barcode: `899${uniqueSuffix}22`,
      selling_price: 35000,
      min_stock: 2,
      initial_stock: 10,
      initial_cost: 20000,
    },
  });
  const prodBId = prodBRes.data.data.id;

  // 6. Cross-Tenant Data Isolation Check (ADR-003)
  const getProdsA = await request('/api/v1/products', { token: tokenA });
  const aContainsB = getProdsA.data.data.some((p: any) => p.id === prodBId);

  const crossTenantAccess = await request(`/api/v1/products/${prodBId}`, { token: tokenA });
  const isolationPassed = !aContainsB && crossTenantAccess.status === 404;

  console.log(
    '[E2E-02] ADR-003 Tenant Data Isolation Check:',
    isolationPassed ? 'PASSED (Tenant A cannot see or fetch Tenant B product - 404)' : 'FAILED'
  );

  if (!isolationPassed) throw new Error('ADR-003 Tenant Isolation Check Failed');

  return {
    tokenA,
    storeAId,
    catAId,
    prodAId,
    tokenB,
    storeBId: regBRes.data.data.store.id,
  };
}
