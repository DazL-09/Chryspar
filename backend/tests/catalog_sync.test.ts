import { request } from './test_helper';

export async function runCatalogSyncTests(tokenA: string, storeAId: string, catAId: string) {
  console.log('\n========================================');
  console.log('--- EXECUTING CATALOG, BARCODE & DELTA SYNC TESTS ---');
  console.log('========================================');

  const suffix = Date.now().toString().slice(-6);
  const barcode1 = `899100${suffix}`;
  const barcode2 = `899200${suffix}`;

  // 1. Create Product 1 with barcode1
  const createRes = await request('/api/v1/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Kopi Tubruk Delta',
      barcode: barcode1,
      category_id: catAId,
      selling_price: 15000,
      min_stock: 5,
      initial_stock: 10,
      initial_cost: 8000,
      store_id: storeAId,
      image_url: 'https://example.supabase.co/storage/v1/object/public/product-images/kopi.png',
    },
  });
  if (createRes.status !== 201 || !createRes.data?.success) {
    throw new Error('Failed to create product for catalog sync test: ' + JSON.stringify(createRes.data));
  }
  const prodId = createRes.data.data.id;

  // 2. Active barcode uniqueness: creating a 2nd product with same barcode1 must return 409
  const dupBarcodeRes = await request('/api/v1/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Kopi Duplikat Barcode',
      barcode: barcode1,
      category_id: catAId,
      selling_price: 16000,
      min_stock: 2,
    },
  });
  if (dupBarcodeRes.status !== 409) {
    throw new Error(`Expected 409 for duplicate active barcode, got ${dupBarcodeRes.status}: ${JSON.stringify(dupBarcodeRes.data)}`);
  }
  console.log('[T-PROD-01a] Active Barcode Uniqueness (409 on duplicate): PASSED');

  // Record timestamp before PATCH
  await new Promise((r) => setTimeout(r, 50));
  const sinceBeforePatch = new Date().toISOString();
  await new Promise((r) => setTimeout(r, 50));

  // 3. PATCH /api/v1/products/:id updates selling_price and writes old_value / new_value to audit_logs
  const patchRes = await request(`/api/v1/products/${prodId}`, {
    method: 'PATCH',
    token: tokenA,
    body: {
      name: 'Kopi Tubruk Delta Updated',
      barcode: barcode2,
      category_id: catAId,
      selling_price: 18000,
      min_stock: 7,
      image_url: createRes.data.data.image_url,
    },
  });
  if (patchRes.status !== 200 || !patchRes.data?.success) {
    throw new Error(`Expected 200 on PATCH /api/v1/products/${prodId}, got ${patchRes.status}: ${JSON.stringify(patchRes.data)}`);
  }

  const auditRes = await request('/api/v1/reports/audit-logs', { token: tokenA });
  const priceLog = auditRes.data?.data?.find(
    (log: any) => log.action === 'PRICE_CHANGE' && log.entity_id === prodId
  );
  if (
    !priceLog ||
    priceLog.details?.old_value !== 15000 ||
    priceLog.details?.new_value !== 18000
  ) {
    throw new Error(`Expected PRICE_CHANGE audit log with old_value=15000, new_value=18000, got: ${JSON.stringify(priceLog)}`);
  }
  console.log('[T-PROD-01b] PATCH /api/v1/products/:id + Price Audit (old_value/new_value): PASSED');

  // 4. GET /api/v1/products?updated_since= returns updated product, excludes older unchanged ones
  const deltaRes = await request(`/api/v1/products?updated_since=${encodeURIComponent(sinceBeforePatch)}`, {
    token: tokenA,
  });
  if (deltaRes.status !== 200 || !deltaRes.data?.success) {
    throw new Error(`Expected 200 on delta sync, got ${deltaRes.status}`);
  }
  const deltaIds = (deltaRes.data.data as any[]).map((p) => p.id);
  if (!deltaIds.includes(prodId)) {
    throw new Error(`Delta sync did not include updated product ${prodId}`);
  }

  // Invalid updated_since must return 400
  const badDeltaRes = await request('/api/v1/products?updated_since=not-a-date', { token: tokenA });
  if (badDeltaRes.status !== 400) {
    throw new Error(`Expected 400 for invalid updated_since, got ${badDeltaRes.status}`);
  }
  console.log('[T-PROD-01c] GET /api/v1/products?updated_since= Delta Sync: PASSED');

  // 5. Soft delete allows barcode reuse + delta sync includes soft-deleted product (is_active = false)
  const sinceBeforeDelete = new Date().toISOString();
  await new Promise((r) => setTimeout(r, 50));

  const delRes = await request(`/api/v1/products/${prodId}`, {
    method: 'DELETE',
    token: tokenA,
  });
  if (delRes.status !== 200 || !delRes.data?.success) {
    throw new Error(`Expected 200 on DELETE product, got ${delRes.status}`);
  }

  const deltaAfterDel = await request(`/api/v1/products?updated_since=${encodeURIComponent(sinceBeforeDelete)}`, {
    token: tokenA,
  });
  const deletedInDelta = (deltaAfterDel.data.data as any[]).find((p) => p.id === prodId);
  if (!deletedInDelta || deletedInDelta.is_active !== false) {
    throw new Error(`Expected soft-deleted product in delta sync with is_active=false, got: ${JSON.stringify(deletedInDelta)}`);
  }

  const reuseBarcodeRes = await request('/api/v1/products', {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Kopi Reuse Barcode2',
      barcode: barcode2,
      category_id: catAId,
      selling_price: 19000,
      min_stock: 3,
    },
  });
  if (reuseBarcodeRes.status !== 201) {
    throw new Error(`Expected 201 when reusing barcode of soft-deleted product, got ${reuseBarcodeRes.status}`);
  }
  console.log('[T-PROD-01d] Soft Delete Delta Sync & Barcode Reuse: PASSED');

  // 6. Category PATCH & ?updated_since= delta sync (T-CAT-01)
  const catCreateRes = await request('/api/v1/categories', {
    method: 'POST',
    token: tokenA,
    body: { name: `Kategori Awal ${suffix}` },
  });
  if (catCreateRes.status !== 201 || !catCreateRes.data?.data?.id) {
    throw new Error('Failed to create category: ' + JSON.stringify(catCreateRes.data));
  }
  const newCatId = catCreateRes.data.data.id;

  await new Promise((r) => setTimeout(r, 50));
  const sinceCat = new Date().toISOString();
  await new Promise((r) => setTimeout(r, 50));

  const catPatchRes = await request(`/api/v1/categories/${newCatId}`, {
    method: 'PATCH',
    token: tokenA,
    body: { name: `Kategori Updated ${suffix}` },
  });
  if (catPatchRes.status !== 200 || catPatchRes.data?.data?.name !== `Kategori Updated ${suffix}`) {
    throw new Error(`Expected 200 on PATCH /api/v1/categories/${newCatId}, got ${catPatchRes.status}: ${JSON.stringify(catPatchRes.data)}`);
  }

  const catDeltaRes = await request(`/api/v1/categories?updated_since=${encodeURIComponent(sinceCat)}`, {
    token: tokenA,
  });
  if (catDeltaRes.status !== 200 || !catDeltaRes.data?.success) {
    throw new Error(`Expected 200 on categories delta sync, got ${catDeltaRes.status}`);
  }
  const catDeltaIds = (catDeltaRes.data.data as any[]).map((c) => c.id);
  if (!catDeltaIds.includes(newCatId) || catDeltaIds.includes(catAId)) {
    throw new Error(`Expected only updated category ${newCatId} in delta sync, got: ${JSON.stringify(catDeltaIds)}`);
  }
  console.log('[T-CAT-01] PATCH /api/v1/categories/:id & ?updated_since= Delta Sync: PASSED');

  // 7. Product image upload endpoint (T-PROD-02)
  const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const uploadRes = await request('/api/v1/products/upload-image', {
    method: 'POST',
    token: tokenA,
    body: {
      file_name: 'test-sku.png',
      content_type: 'image/png',
      data_base64: tinyPngBase64,
    },
  });
  if (uploadRes.status !== 201 || !uploadRes.data?.data?.image_url) {
    throw new Error(`Expected 201 with image_url on POST /api/v1/products/upload-image, got ${uploadRes.status}: ${JSON.stringify(uploadRes.data)}`);
  }
  console.log('[T-PROD-02] POST /api/v1/products/upload-image: PASSED');
}
