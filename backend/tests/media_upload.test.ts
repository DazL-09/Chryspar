import assert from 'assert';
import http from 'http';
import express from 'express';
import { request, generateUUID } from './test_helper';
import { uploadMediaHandler } from '../src/controllers/mediaController';
import { config } from '../src/config/env';

// Minimal 1x1 transparent PNG
const SAMPLE_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export async function runMediaUploadTests(
  token: string,
  storeId: string,
  productId: string,
  foreignStoreId?: string
): Promise<void> {
  console.log('\n========================================');
  console.log('--- EXECUTING UNIFIED MEDIA UPLOAD & QRIS PROOF TESTS ---');
  console.log('========================================');

  // 1. POST /api/v1/media/upload for 'avatars'
  const avatarRes = await request('/api/v1/media/upload', {
    method: 'POST',
    token,
    body: {
      folder: 'avatars',
      file_name: 'owner-avatar.png',
      content_type: 'image/png',
      data_base64: SAMPLE_PNG_BASE64,
    },
  });
  assert.strictEqual(
    avatarRes.status,
    201,
    `Expected 201 for avatars upload, got ${avatarRes.status}: ${JSON.stringify(avatarRes.data)}`
  );
  assert.ok(avatarRes.data?.success, 'Expected success=true for avatars upload');
  assert.ok(
    avatarRes.data?.data?.image_url?.includes('avatars'),
    `Expected avatars in image_url, got ${avatarRes.data?.data?.image_url}`
  );
  assert.strictEqual(avatarRes.data?.data?.bucket, 'product-images');
  console.log('[T-MED-01] POST /api/v1/media/upload (avatars): PASSED');

  // 2. POST /api/v1/media/upload for 'products'
  const prodRes = await request('/api/v1/media/upload', {
    method: 'POST',
    token,
    body: {
      folder: 'products',
      file_name: 'kopi-latte.png',
      content_type: 'image/png',
      data_base64: SAMPLE_PNG_BASE64,
    },
  });
  assert.strictEqual(
    prodRes.status,
    201,
    `Expected 201 for products upload, got ${prodRes.status}: ${JSON.stringify(prodRes.data)}`
  );
  assert.ok(prodRes.data?.data?.image_url?.includes('products'));
  assert.strictEqual(prodRes.data?.data?.bucket, 'product-images');
  console.log('[T-MED-02] POST /api/v1/media/upload (products): PASSED');

  // 3. Pair a POS device and upload 'qris-proofs' using Device Token
  const pairingCodeRes = await request('/api/v1/devices/pairing-codes', {
    method: 'POST',
    token,
    body: { store_id: storeId },
  });
  assert.ok(
    pairingCodeRes.status === 200 || pairingCodeRes.status === 201,
    `Expected 200 or 201 creating pairing code, got ${pairingCodeRes.status}`
  );
  const code = pairingCodeRes.data.data.code;

  const deviceFp = `media-test-fp-${generateUUID()}`;
  const pairRes = await request('/api/v1/devices/pair', {
    method: 'POST',
    headers: { 'X-Device-Fingerprint': deviceFp },
    body: { code, device_name: 'Media POS Test' },
  });
  assert.strictEqual(pairRes.status, 200, 'Expected 200 pairing device');
  const deviceToken = pairRes.data.data.device_token;

  const qrisRes = await request('/api/v1/media/upload', {
    method: 'POST',
    token: deviceToken,
    headers: { 'X-Device-Fingerprint': deviceFp },
    body: {
      folder: 'qris-proofs',
      file_name: 'qris-receipt.png',
      content_type: 'image/png',
      data_base64: SAMPLE_PNG_BASE64,
    },
  });
  assert.strictEqual(
    qrisRes.status,
    201,
    `Expected 201 for qris-proofs upload via Device Token, got ${qrisRes.status}: ${JSON.stringify(qrisRes.data)}`
  );
  assert.ok(qrisRes.data?.data?.image_url?.includes('qris-proofs'));
  assert.strictEqual(qrisRes.data?.data?.bucket, 'receipts');
  console.log('[T-MED-03] POST /api/v1/media/upload (qris-proofs via Device Token): PASSED');

  // 4. Reject invalid folder
  const badFolderRes = await request('/api/v1/media/upload', {
    method: 'POST',
    token,
    body: {
      folder: 'invalid-folder',
      file_name: 'x.png',
      content_type: 'image/png',
      data_base64: SAMPLE_PNG_BASE64,
    },
  });
  assert.strictEqual(badFolderRes.status, 400, `Expected 400 for invalid folder, got ${badFolderRes.status}`);
  console.log('[T-MED-04] Reject invalid folder (400): PASSED');

  // 5. Legacy POST /api/v1/products/upload-image still delegates cleanly
  const legacyProdRes = await request('/api/v1/products/upload-image', {
    method: 'POST',
    token,
    body: {
      file_name: 'legacy-product.png',
      content_type: 'image/png',
      data_base64: SAMPLE_PNG_BASE64,
    },
  });
  assert.strictEqual(
    legacyProdRes.status,
    201,
    `Expected 201 for legacy /products/upload-image, got ${legacyProdRes.status}: ${JSON.stringify(legacyProdRes.data)}`
  );
  assert.ok(legacyProdRes.data?.data?.image_url);
  assert.strictEqual(legacyProdRes.data?.data?.bucket, 'product-images');
  console.log('[T-MED-05] Legacy POST /api/v1/products/upload-image delegation: PASSED');

  // 6. Save avatar_url via PATCH /api/v1/auth/me and verify zero-N+1 projection in /auth/me and /users
  const avatarUrl = avatarRes.data.data.image_url;
  const patchMeRes = await request('/api/v1/auth/me', {
    method: 'PATCH',
    token,
    body: { avatar_url: avatarUrl },
  });
  assert.strictEqual(patchMeRes.status, 200, 'Expected 200 patching /auth/me avatar_url');
  assert.strictEqual(patchMeRes.data?.data?.user?.avatar_url, avatarUrl);

  const getMeRes = await request('/api/v1/auth/me', { token });
  assert.strictEqual(getMeRes.status, 200);
  assert.strictEqual(getMeRes.data?.data?.user?.avatar_url, avatarUrl);

  const getUsersRes = await request('/api/v1/users', { token });
  assert.strictEqual(getUsersRes.status, 200);
  const meInUsers = getUsersRes.data?.data?.find((u: any) => u.id === getMeRes.data.data.user.id);
  assert.ok(meInUsers, 'Expected current user in GET /api/v1/users');
  assert.strictEqual(
    meInUsers.avatar_url,
    avatarUrl,
    `Expected avatar_url in GET /api/v1/users, got ${meInUsers.avatar_url}`
  );
  console.log('[T-MED-06] Avatar URL persisted & projected in /auth/me and /users: PASSED');

  // 7. Sync QRIS order with qris_proof_url via POST /api/v1/sync/batch & verify in GET /orders
  const qrisProofUrl = qrisRes.data.data.image_url;
  const orderId = generateUUID();
  const syncRes = await request('/api/v1/sync/batch', {
    method: 'POST',
    token,
    headers: { 'X-Device-Fingerprint': deviceFp },
    body: {
      orders: [
        {
          id: orderId,
          store_id: storeId,
          total_amount: 25000,
          payment_method: 'QRIS',
          payment_amount: 25000,
          change_amount: 0,
          qris_proof_url: qrisProofUrl,
          items: [{ product_id: productId, quantity: 1, unit_price: 25000 }],
        },
      ],
    },
  });
  assert.strictEqual(
    syncRes.status,
    200,
    `Expected 200 syncing QRIS order, got ${syncRes.status}: ${JSON.stringify(syncRes.data)}`
  );
  assert.ok(
    syncRes.data?.accepted?.includes(orderId),
    `Expected orderId in accepted, got ${JSON.stringify(syncRes.data)}`
  );

  const ordersRes = await request('/api/v1/orders', { token });
  assert.strictEqual(ordersRes.status, 200);
  const syncedOrder = ordersRes.data?.data?.find((o: any) => o.id === orderId);
  assert.ok(syncedOrder, 'Expected synced QRIS order in GET /api/v1/orders');
  assert.strictEqual(
    syncedOrder.qris_proof_url,
    qrisProofUrl,
    `Expected qris_proof_url in GET /api/v1/orders, got ${syncedOrder.qris_proof_url}`
  );

  const orderDetailRes = await request(`/api/v1/orders/${orderId}`, { token });
  assert.strictEqual(orderDetailRes.status, 200);
  assert.strictEqual(orderDetailRes.data?.data?.qris_proof_url, qrisProofUrl);
  console.log('[T-MED-07] QRIS Proof URL persisted via /sync/batch & returned in GET /orders: PASSED');

  // 8. PATCH /api/v1/auth/me accepts data:image/... and null avatar_url cleanly
  const patchDataUrlRes = await request('/api/v1/auth/me', {
    method: 'PATCH',
    token,
    body: { avatar_url: SAMPLE_PNG_BASE64 },
  });
  assert.strictEqual(patchDataUrlRes.status, 200, 'Expected 200 patching /auth/me with data URL');
  assert.strictEqual(patchDataUrlRes.data?.data?.user?.avatar_url, SAMPLE_PNG_BASE64);

  const patchNullRes = await request('/api/v1/auth/me', {
    method: 'PATCH',
    token,
    body: { avatar_url: null },
  });
  assert.strictEqual(patchNullRes.status, 200, 'Expected 200 patching /auth/me with null avatar_url');
  assert.strictEqual(patchNullRes.data?.data?.user?.avatar_url, null);
  console.log('[T-MED-08] PATCH /api/v1/auth/me accepts data URL & null avatar_url: PASSED');

  // 9. POST /api/v1/media/upload handles VERCEL=1 without EROFS 500 crash
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    const prevVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    const app = express();
    app.use(express.json());
    app.post('/api/v1/media/upload', (req, res) => {
      req.user = { userId: 'test-user', companyId: 'test-company', role: 'OWNER' } as any;
      return uploadMediaHandler(req, res);
    });

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = server.address() as { port: number };
      const resp = await fetch(`http://127.0.0.1:${addr.port}/api/v1/media/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder: 'avatars',
          file_name: 'vercel-avatar.png',
          content_type: 'image/png',
          data_base64: SAMPLE_PNG_BASE64,
        }),
      });
      const body = (await resp.json()) as any;
      assert.strictEqual(resp.status, 503, `Expected 503 under VERCEL=1 without Supabase, got ${resp.status}`);
      assert.strictEqual(body?.success, false);
      assert.strictEqual(body?.message, 'Layanan penyimpanan media sedang tidak tersedia.');
      assert.ok(!/SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|Vercel/i.test(body?.message || ''));
      console.log('[T-MED-09] POST /api/v1/media/upload handles VERCEL=1 without EROFS crash (sanitized 503): PASSED');
    } finally {
      server.close();
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  } else {
    console.log('[T-MED-09] Supabase configured; skipping VERCEL=1 missing-env 503 assertion.');
  }

  // 10. GET /api/v1/products?store_id=<foreign_store_id> returns 403
  if (foreignStoreId) {
    const foreignStoreRes = await request(`/api/v1/products?store_id=${encodeURIComponent(foreignStoreId)}`, {
      token,
    });
    assert.strictEqual(
      foreignStoreRes.status,
      403,
      `Expected 403 for foreign store_id in GET /api/v1/products, got ${foreignStoreRes.status}: ${JSON.stringify(foreignStoreRes.data)}`
    );
    assert.strictEqual(foreignStoreRes.data?.success, false);
    assert.strictEqual(
      foreignStoreRes.data?.message,
      'Akses ke toko ditolak atau toko tidak ditemukan'
    );
    console.log('[T-MED-10] GET /api/v1/products?store_id=<foreign_store_id> returns 403: PASSED');
  }

  const invalidStoreRes = await request('/api/v1/products?store_id=not-a-valid-uuid', { token });
  assert.strictEqual(
    invalidStoreRes.status,
    403,
    `Expected 403 for invalid store_id in GET /api/v1/products, got ${invalidStoreRes.status}: ${JSON.stringify(invalidStoreRes.data)}`
  );
  assert.strictEqual(invalidStoreRes.data?.success, false);
  console.log('[T-MED-11] GET /api/v1/products?store_id=invalid returns 403: PASSED');
}
