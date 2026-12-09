import assert from 'assert';
import fs from 'fs';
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
      MediaStorageError,
      'serverless without Supabase must fail with an actionable storage error'
    );
    console.log('[T-MED-U3] Serverless without storage config fails loudly: PASSED');
  } finally {
    if (previousVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = previousVercel;
    }
  }
}
