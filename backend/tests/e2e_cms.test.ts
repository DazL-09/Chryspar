import { request, onboardTestOwner } from './test_helper';

export async function runE2ECmsTests() {
  console.log('\n========================================');
  console.log('--- EXECUTING E2E CMS & TENANT ISOLATION TESTS ---');
  console.log('========================================');

  const uniqueSuffix = Date.now().toString().slice(-5);

  // 1. Onboard Owner Company A + complete MFA
  const ownerA = await onboardTestOwner({
    company_name: `Company Alpha ${uniqueSuffix}`,
    store_name: 'Store Alpha Dago',
    name: 'Owner Alpha',
    email: `alpha_${uniqueSuffix}@chryspar.test`,
  });
  const tokenA = ownerA.token;
  const storeAId = ownerA.store.id;

  // 2. Onboard Owner Company B + complete MFA
  const ownerB = await onboardTestOwner({
    company_name: `Company Beta ${uniqueSuffix}`,
    store_name: 'Store Beta Riau',
    name: 'Owner Beta',
    email: `beta_${uniqueSuffix}@chryspar.test`,
  });
  const tokenB = ownerB.token;

  // 3. Verify authenticated profile via GET /api/v1/auth/me
  const meRes = await request('/api/v1/auth/me', { token: tokenA });
  const passedLogin = meRes.status === 200 && meRes.data.success;
  console.log('[E2E-01] Owner Onboarding & Authentication:', passedLogin ? 'PASSED' : 'FAILED');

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
    storeBId: ownerB.store.id,
  };
}
