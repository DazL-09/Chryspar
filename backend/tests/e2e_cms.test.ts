import assert from 'assert';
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

  // 7. PATCH /api/v1/auth/me (Owner updates name, avatar_url, company_name)
  const updatedOwnerName = `Owner Alpha Updated ${uniqueSuffix}`;
  const updatedCompanyName = `Company Alpha Updated ${uniqueSuffix}`;
  const updatedAvatarUrl = 'https://example.com/avatar-alpha.png';
  const patchMeRes = await request('/api/v1/auth/me', {
    method: 'PATCH',
    token: tokenA,
    body: {
      name: updatedOwnerName,
      avatar_url: updatedAvatarUrl,
      company_name: updatedCompanyName,
    },
  });
  assert.strictEqual(patchMeRes.status, 200, `PATCH /api/v1/auth/me expected 200, got ${patchMeRes.status}`);
  assert.strictEqual(patchMeRes.data?.success, true);
  assert.strictEqual(patchMeRes.data?.data?.user?.name, updatedOwnerName);
  assert.strictEqual(patchMeRes.data?.data?.user?.avatar_url, updatedAvatarUrl);
  assert.strictEqual(patchMeRes.data?.data?.company?.name, updatedCompanyName);

  const meAfterPatch = await request('/api/v1/auth/me', { token: tokenA });
  assert.strictEqual(meAfterPatch.status, 200);
  assert.strictEqual(meAfterPatch.data?.data?.user?.name, updatedOwnerName);
  assert.strictEqual(meAfterPatch.data?.data?.user?.avatar_url, updatedAvatarUrl);
  assert.strictEqual(meAfterPatch.data?.data?.company?.name, updatedCompanyName);
  console.log('[E2E-03] PATCH /api/v1/auth/me profile & company update: PASSED');

  // 8. DELETE /api/v1/users/:id (self-delete blocked 400, staff delete succeeds + audit log)
  const selfDeleteRes = await request(`/api/v1/users/${ownerA.user.id}`, {
    method: 'DELETE',
    token: tokenA,
  });
  assert.strictEqual(selfDeleteRes.status, 400, `Self-delete expected 400, got ${selfDeleteRes.status}`);

  const createStaffRes = await request('/api/v1/users', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `Kasir Hapus ${uniqueSuffix}`,
      role: 'CASHIER',
      pin: '135790',
      store_id: storeAId,
    },
  });
  assert.strictEqual(createStaffRes.status, 201, `Create staff expected 201, got ${createStaffRes.status}`);
  const staffToDeleteId = createStaffRes.data.data.id;

  const deleteStaffRes = await request(`/api/v1/users/${staffToDeleteId}`, {
    method: 'DELETE',
    token: tokenA,
  });
  assert.strictEqual(deleteStaffRes.status, 200, `Delete staff expected 200, got ${deleteStaffRes.status}`);
  assert.strictEqual(deleteStaffRes.data?.success, true);
  assert.strictEqual(deleteStaffRes.data?.deleted, true);

  const usersAfterDelete = await request('/api/v1/users', { token: tokenA });
  assert.strictEqual(
    usersAfterDelete.data.data.some((u: any) => u.id === staffToDeleteId),
    false,
    'Deleted staff without FK references should be removed'
  );

  const auditAfterUserDelete = await request('/api/v1/audit-logs', { token: tokenA });
  assert.strictEqual(
    auditAfterUserDelete.data.data.some((a: any) => a.action === 'DELETE_USER' && a.entity_id === staffToDeleteId),
    true,
    'DELETE_USER audit log must be recorded'
  );
  console.log('[E2E-04] DELETE /api/v1/users/:id (self-delete 400, staff delete + audit): PASSED');

  // 9. DELETE /api/v1/auth/me (authenticated user deactivates own account)
  const ownerC = await onboardTestOwner({
    company_name: `Company Gamma ${uniqueSuffix}`,
    store_name: 'Store Gamma',
    name: 'Owner Gamma',
    email: `gamma_${uniqueSuffix}@chryspar.test`,
  });
  const deleteMeRes = await request('/api/v1/auth/me', {
    method: 'DELETE',
    token: ownerC.token,
  });
  assert.strictEqual(deleteMeRes.status, 200, `DELETE /api/v1/auth/me expected 200, got ${deleteMeRes.status}`);
  assert.strictEqual(deleteMeRes.data?.success, true);

  const meAfterDeleteRes = await request('/api/v1/auth/me', { token: ownerC.token });
  assert.strictEqual(
    meAfterDeleteRes.status,
    401,
    `Expected 401 after DELETE /api/v1/auth/me, got ${meAfterDeleteRes.status}`
  );
  console.log('[E2E-05] DELETE /api/v1/auth/me self-deactivation + token rejection: PASSED');

  // 10. POST /api/v1/users: creating 2+ Cashiers with empty string email: "" and no PIN
  const cashier1Res = await request('/api/v1/users', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `Kasir Satu ${uniqueSuffix}`,
      role: 'CASHIER',
      email: '',
      pin: '',
      store_id: '',
    },
  });
  assert.strictEqual(
    cashier1Res.status,
    201,
    `Expected 201 creating 1st cashier with empty email/pin, got ${cashier1Res.status}: ${JSON.stringify(cashier1Res.data)}`
  );
  assert.strictEqual(cashier1Res.data?.data?.email, null, '1st cashier email should be null');
  assert.strictEqual(cashier1Res.data?.data?.store_id, storeAId, '1st cashier should resolve default store');

  const cashier2Res = await request('/api/v1/users', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `Kasir Dua ${uniqueSuffix}`,
      role: 'CASHIER',
      email: '   ',
      pin: '',
      store_id: '',
    },
  });
  assert.strictEqual(
    cashier2Res.status,
    201,
    `Expected 201 creating 2nd cashier with empty email/pin (no 23505), got ${cashier2Res.status}: ${JSON.stringify(cashier2Res.data)}`
  );
  assert.strictEqual(cashier2Res.data?.data?.email, null, '2nd cashier email should be null');

  const managerRes = await request('/api/v1/users', {
    method: 'POST',
    token: tokenA,
    body: {
      name: `Manager Satu ${uniqueSuffix}`,
      role: 'MANAGER',
      email: `mgr_${uniqueSuffix}@chryspar.test`,
      store_id: storeAId,
    },
  });
  assert.strictEqual(
    managerRes.status,
    201,
    `Expected 201 creating manager without firebase_uid, got ${managerRes.status}: ${JSON.stringify(managerRes.data)}`
  );
  console.log('[E2E-06] POST /api/v1/users 2+ Cashiers (empty email/pin) & Manager: PASSED');

  return {
    tokenA,
    storeAId,
    catAId,
    prodAId,
    tokenB,
    storeBId: ownerB.store.id,
  };
}
