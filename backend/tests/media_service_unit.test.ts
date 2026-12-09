import assert from 'assert';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { config } from '../src/config/env';
import {
  MediaStorageError,
  MediaValidationError,
  uploadMedia,
} from '../src/services/mediaService';

// Minimal 1x1 transparent PNG
const SAMPLE_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/**
 * Pure service-level regression test for the media uploader. Does not need a
 * running API or database. Covers validation, the dev local fallback, and the
 * serverless guard that caused the production 500.
 */
export async function runMediaServiceUnitTests(): Promise<void> {
  console.log('\n========================================');
  console.log('--- EXECUTING MEDIA SERVICE UNIT TESTS ---');
  console.log('========================================');

  await assert.rejects(
    uploadMedia({ companyId: 'unit', folder: 'invalid', contentType: 'image/png', dataBase64: SAMPLE_PNG_BASE64 }),
    MediaValidationError,
    'invalid folder must be rejected'
  );

  await assert.rejects(
    uploadMedia({ companyId: 'unit', folder: 'products', contentType: 'image/gif', dataBase64: SAMPLE_PNG_BASE64 }),
    MediaValidationError,
    'unsupported content type must be rejected'
  );

  await assert.rejects(
    uploadMedia({ companyId: 'unit', folder: 'products', contentType: 'image/png', dataBase64: '' }),
    MediaValidationError,
    'empty base64 must be rejected'
  );
  console.log('[T-MED-U1] Invalid folder/type/empty payload rejected: PASSED');

  if (config.supabaseUrl && config.supabaseServiceRoleKey) {
    console.log('[T-MED-U2] Supabase configured; skipping local-fallback assertions.');
    return;
  }

  const previousVercel = process.env.VERCEL;
  delete process.env.VERCEL;

  try {
    const uploaded = await uploadMedia({
      companyId: 'unit-test-company',
      folder: 'products',
      fileName: 'unit product',
      contentType: 'image/png',
      dataBase64: SAMPLE_PNG_BASE64,
    });

    assert.ok(
      uploaded.image_url.startsWith('/uploads/products/unit-test-company/'),
      `expected local upload URL, got ${uploaded.image_url}`
    );
    const onDisk = path.resolve(process.cwd(), uploaded.image_url.replace(/^\//, ''));
    assert.ok(fs.existsSync(onDisk), `expected uploaded file at ${onDisk}`);
    console.log('[T-MED-U2] Local fallback writes a readable file: PASSED');

    fs.rmSync(path.resolve(process.cwd(), 'uploads', 'products', 'unit-test-company'), {
      recursive: true,
      force: true,
    });

    process.env.VERCEL = '1';
    await assert.rejects(
      uploadMedia({
        companyId: 'unit-test-company',
        folder: 'products',
        contentType: 'image/png',
        dataBase64: SAMPLE_PNG_BASE64,
      }),
      (err: any) => {
        assert.ok(err instanceof MediaStorageError);
        assert.strictEqual(err.message, 'Layanan penyimpanan media sedang tidak tersedia.');
        assert.ok(!/SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|Vercel/i.test(err.message));
        return true;
      },
      'serverless without Supabase must fail with sanitized MediaStorageError'
    );
    console.log('[T-MED-U3] Serverless without storage config fails with sanitized 503 message: PASSED');
  } finally {
    if (previousVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = previousVercel;
    }
  }

  // [T-MED-U4] Supabase Storage: private receipts bucket returns signed URL, public bucket returns public URL
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const recordedRequests: Array<{ method: string; url: string; body: string; apikey?: string; auth?: string }> = [];
  let signShouldFail = false;

  const stubServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      recordedRequests.push({
        method: req.method || '',
        url: req.url || '',
        body: bodyStr,
        apikey: req.headers['apikey'] as string | undefined,
        auth: req.headers['authorization'] as string | undefined,
      });

      if ((req.url || '').startsWith('/storage/v1/object/sign/')) {
        if (signShouldFail) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Internal sign failure' }));
          return;
        }
        const objectTail = (req.url || '').replace('/storage/v1/object/sign/', '');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ signedURL: `/object/sign/${objectTail}?token=signed-jwt-token` }));
        return;
      }

      if ((req.url || '').startsWith('/storage/v1/object/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Key: req.url }));
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });
  });

  await new Promise<void>((resolve) => stubServer.listen(0, '127.0.0.1', resolve));
  const stubAddr = stubServer.address() as { port: number };
  const stubBaseUrl = `http://127.0.0.1:${stubAddr.port}`;

  try {
    process.env.SUPABASE_URL = stubBaseUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

    // 4a. Public bucket (products)
    const pubRes = await uploadMedia({
      companyId: 'comp-1',
      folder: 'products',
      fileName: 'item.png',
      contentType: 'image/png',
      dataBase64: SAMPLE_PNG_BASE64,
    });
    assert.strictEqual(pubRes.bucket, 'product-images');
    assert.strictEqual(pubRes.image_url, `${stubBaseUrl}/storage/v1/object/public/product-images/${pubRes.path}`);
    assert.strictEqual(recordedRequests.length, 1, 'public upload should not call sign endpoint');

    // 4b. Private bucket (qris-proofs -> receipts)
    recordedRequests.length = 0;
    const privRes = await uploadMedia({
      companyId: 'comp-1',
      folder: 'qris-proofs',
      fileName: 'receipt.png',
      contentType: 'image/png',
      dataBase64: SAMPLE_PNG_BASE64,
    });
    assert.strictEqual(privRes.bucket, 'receipts');
    assert.strictEqual(recordedRequests.length, 2, 'private upload must upload then sign');
    assert.ok(recordedRequests[0].url.startsWith('/storage/v1/object/receipts/comp-1/qris-proofs/'));
    assert.ok(recordedRequests[1].url.startsWith('/storage/v1/object/sign/receipts/comp-1/qris-proofs/'));
    assert.strictEqual(recordedRequests[1].apikey, 'test-service-role-key');
    assert.strictEqual(recordedRequests[1].auth, 'Bearer test-service-role-key');
    assert.deepStrictEqual(JSON.parse(recordedRequests[1].body), { expiresIn: 60 * 60 * 24 * 7 });
    assert.strictEqual(
      privRes.image_url,
      `${stubBaseUrl}/storage/v1/object/sign/receipts/${privRes.path}?token=signed-jwt-token`
    );

    // 4c. Sign failure throws sanitized MediaStorageError
    signShouldFail = true;
    await assert.rejects(
      uploadMedia({
        companyId: 'comp-1',
        folder: 'qris-proofs',
        fileName: 'receipt-fail.png',
        contentType: 'image/png',
        dataBase64: SAMPLE_PNG_BASE64,
      }),
      (err: any) => {
        assert.ok(err instanceof MediaStorageError);
        assert.strictEqual(err.message, 'Layanan penyimpanan media sedang tidak tersedia.');
        assert.ok(!/SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|Vercel/i.test(err.message));
        return true;
      }
    );

    // 4d. Invalid SUPABASE_URL throws sanitized MediaStorageError
    process.env.SUPABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    await assert.rejects(
      uploadMedia({
        companyId: 'comp-1',
        folder: 'products',
        contentType: 'image/png',
        dataBase64: SAMPLE_PNG_BASE64,
      }),
      (err: any) => {
        assert.ok(err instanceof MediaStorageError);
        assert.strictEqual(err.message, 'Layanan penyimpanan media sedang tidak tersedia.');
        assert.ok(!/SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|Vercel/i.test(err.message));
        return true;
      }
    );

    console.log('[T-MED-U4] Private receipts signed URLs & sanitized errors: PASSED');
  } finally {
    stubServer.close();
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
}
