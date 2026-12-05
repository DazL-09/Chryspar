import { request } from './test_helper';

export async function runE2ECmsTests() {
  console.log('\n========================================');
  console.log('--- EXECUTING E2E CMS & TENANT ISOLATION TESTS ---');
  console.log('========================================');

  const uniqueSuffix = Date.now().toString().slice(-5);

  // 1. Register Owner Tenant A
  const regARes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Tenant Alpha ${uniqueSuffix}`,
      store_name: 'Outlet Alpha Dago',
      name: 'Owner Alpha',
      email: `alpha_${uniqueSuffix}@chryspar.test`,
      password: 'password123',
    },
  });

  if (!regARes.data.success) {
    throw new Error('Register Tenant A failed: ' + JSON.stringify(regARes.data));
  }

  const tokenA = regARes.data.data.token;
  const storeAId = regARes.data.data.store.id;

  // 2. Register Owner Tenant B
  const regBRes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Tenant Beta ${uniqueSuffix}`,
      store_name: 'Outlet Beta Riau',
      name: 'Owner Beta',
      email: `beta_${uniqueSuffix}@chryspar.test`,
      password: 'password123',
    },
  });

  const tokenB = regBRes.data.data.token;

  // 3. Login Owner A
  const loginRes = await request('/api/v1/auth/login', {
    method: 'POST',
    body: {
      email: `alpha_${uniqueSuffix}@chryspar.test`,
      password: 'password123',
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
