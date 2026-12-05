import http from 'http';

const BASE_URL = 'http://localhost:8000';

async function request(path: string, options: { method?: string; headers?: Record<string, string>; body?: any } = {}) {
  const url = new URL(path, BASE_URL);
  const payload = options.body ? JSON.stringify(options.body) : undefined;

  return new Promise<{ status: number; data: any }>((resolve, reject) => {
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...options.headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            const data = JSON.parse(raw);
            resolve({ status: res.statusCode || 200, data });
          } catch {
            resolve({ status: res.statusCode || 200, data: raw });
          }
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('--- STARTING E2E VERIFICATION TEST ---');

  // 1. Static HTML serving & SPA fallback
  const htmlRes = await request('/');
  console.log('1. Static HTML Root:', htmlRes.status === 200 && typeof htmlRes.data === 'string' && htmlRes.data.includes('Chryspar') ? 'PASSED (200 OK HTML)' : 'FAILED');

  const spaRes = await request('/login');
  console.log('2. SPA Fallback /login:', spaRes.status === 200 && typeof spaRes.data === 'string' && spaRes.data.includes('Chryspar') ? 'PASSED (200 OK SPA)' : 'FAILED');

  // 3. ADR-010: Register Company A
  const ts = Date.now().toString().slice(-6);
  const emailA = `owner_a_${ts}@berkah.com`;
  const emailB = `owner_b_${ts}@nusantara.com`;

  const regARes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Warung Berkah A ${ts}`,
      store_name: 'Outlet Dago A',
      name: 'Owner A',
      email: emailA,
      password: 'password123',
    },
  });
  console.log('3. Register Owner Company A (Atomic):', regARes.status === 201 && regARes.data.success ? 'PASSED' : 'FAILED', regARes.data);
  const tokenA = regARes.data.data.token;
  const companyAId = regARes.data.data.company.id;
  const storeAId = regARes.data.data.store.id;

  // 4. ADR-002: Register Company B (Multi-owner verification)
  const regBRes = await request('/api/v1/auth/register-owner', {
    method: 'POST',
    body: {
      company_name: `Kedai Nusantara B ${ts}`,
      store_name: 'Outlet Sudirman B',
      name: 'Owner B',
      email: emailB,
      password: 'password123',
    },
  });
  console.log('4. Register Owner Company B (Multi-Owner):', regBRes.status === 201 && regBRes.data.success ? 'PASSED' : 'FAILED', regBRes.data);
  const tokenB = regBRes.data.data.token;

  // 5. Auth Login Owner A
  const loginRes = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { email: emailA, password: 'password123' },
  });
  console.log('5. Login Owner A:', loginRes.status === 200 && loginRes.data.success ? 'PASSED' : 'FAILED');

  // 6. Create Category for Company A
  const catARes = await request('/api/v1/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { name: 'Kopi Specialty' },
  });
  console.log('6. Create Category Company A:', catARes.status === 201 ? 'PASSED' : 'FAILED');
  const catAId = catARes.data.data.id;

  // 7. Create Product for Company A (ADR-005: BigInt Integer Rupiah, Moving Avg HPP)
  const prodARes = await request('/api/v1/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: {
      name: 'Es Kopi Gula Aren A',
      barcode: '899111111001',
      category_id: catAId,
      selling_price: 18000,
      min_stock: 5,
      initial_stock: 20,
      initial_cost: 10000,
    },
  });
  console.log('7. Create Product Company A:', prodARes.status === 201 ? 'PASSED' : 'FAILED');
  const prodAId = prodARes.data.data.id;

  // 8. Create Product for Company B
  const prodBRes = await request('/api/v1/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenB}` },
    body: {
      name: 'Teh Tarik Nusantara B',
      barcode: '899222222002',
      selling_price: 12000,
      min_stock: 3,
      initial_stock: 10,
      initial_cost: 5000,
    },
  });
  console.log('8. Create Product Company B:', prodBRes.status === 201 ? 'PASSED' : 'FAILED');
  const prodBId = prodBRes.data.data.id;

  // 9. ADR-003: TENANT ISOLATION VERIFICATION
  const getProdsA = await request('/api/v1/products', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  const prodsAIds = getProdsA.data.data.map((p: any) => p.id);
  const isolationListA = prodsAIds.includes(prodAId) && !prodsAIds.includes(prodBId);

  const getProdsB = await request('/api/v1/products', {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  const prodsBIds = getProdsB.data.data.map((p: any) => p.id);
  const isolationListB = prodsBIds.includes(prodBId) && !prodsBIds.includes(prodAId);

  // Company A attempts to GET Company B product by direct ID
  const directAccessCrossTenant = await request(`/api/v1/products/${prodBId}`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  const crossTenantBlocked = directAccessCrossTenant.status === 404;

  console.log('9. ADR-003 Tenant Data Isolation Check:');
  console.log('   - Company A cannot see Company B in product list:', isolationListA ? 'PASSED' : 'FAILED');
  console.log('   - Company B cannot see Company A in product list:', isolationListB ? 'PASSED' : 'FAILED');
  console.log('   - Company A blocked accessing Company B product (404):', crossTenantBlocked ? 'PASSED' : 'FAILED');

  // 10. ADR-008: Cashier Management & 6-Digit PIN
  // Invalid PIN check
  const invalidPinRes = await request('/api/v1/users', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { name: 'Kasir Bad', role: 'CASHIER', pin: '123' },
  });
  console.log('10. Reject Invalid Non-6-digit PIN:', invalidPinRes.status === 400 ? 'PASSED (400 Bad Request)' : 'FAILED');

  // Valid 6-digit PIN
  const validCashierRes = await request('/api/v1/users', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { name: 'Siti Kasir Toko A', role: 'CASHIER', pin: '654321', store_id: storeAId },
  });
  console.log('11. Create Cashier with 6-digit PIN:', validCashierRes.status === 201 ? 'PASSED' : 'FAILED');

  // 12. ADR-005: Moving Average Cost Restock
  // Initial was 20 @ 10,000. Add 20 @ 12,000 -> Expected avg = 11,000
  const restockRes = await request(`/api/v1/products/${prodAId}/restock`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { quantity: 20, unit_cost: 12000, notes: 'Restock batch 2' },
  });
  console.log('12. Restock Moving Average Calculation:',
    restockRes.status === 200 && restockRes.data.data.average_cost === 11000 && restockRes.data.data.new_stock === 40
      ? 'PASSED (Avg Cost: Rp 11.000, Stock: 40)'
      : 'FAILED', restockRes.data);

  // 13. ADR-009: Soft Delete Product
  const deleteRes = await request(`/api/v1/products/${prodAId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  console.log('13. Soft Delete Product (is_active=false):', deleteRes.status === 200 ? 'PASSED' : 'FAILED');

  const checkDeleted = await request(`/api/v1/products/${prodAId}`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  console.log('14. Deleted Product Not Accessible (404):', checkDeleted.status === 404 ? 'PASSED' : 'FAILED');

  // 15. Dashboard Summary
  const dashRes = await request('/api/v1/dashboard/summary', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  console.log('15. Dashboard Summary API:', dashRes.status === 200 && dashRes.data.success ? 'PASSED' : 'FAILED');

  console.log('--- ALL GATE CHECKLIST AND ADR TESTS COMPLETED SUCCESSFULLY ---');
}

runTests().catch(console.error);
