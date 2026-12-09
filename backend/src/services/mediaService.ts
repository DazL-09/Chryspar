import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from '../config/env';

export type MediaFolder = 'avatars' | 'products' | 'qris-proofs';

const VALID_FOLDERS = new Set<MediaFolder>(['avatars', 'products', 'qris-proofs']);

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
};

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

/** Storage is reachable in principle but the deploy/env/bucket is misconfigured. */
export class MediaStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaStorageError';
  }
}

const GENERIC_STORAGE_ERROR_MESSAGE = 'Layanan penyimpanan media sedang tidak tersedia.';
const DEFAULT_SIGNED_URL_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 7;

function runsOnServerless(): boolean {
  return Boolean(process.env.VERCEL);
}

export interface UploadMediaInput {
  companyId: string;
  folder: string;
  fileName?: string;
  contentType?: string;
  dataBase64: unknown;
  expiresIn?: number;
}

export interface UploadMediaResult {
  image_url: string;
  bucket: 'product-images' | 'receipts';
  path: string;
}

function resolveBucket(folder: MediaFolder): 'product-images' | 'receipts' {
  return folder === 'qris-proofs' ? 'receipts' : 'product-images';
}

async function createSignedStorageUrl(
  baseUrl: string,
  serviceRoleKey: string,
  bucket: string,
  objectPath: string,
  expiresIn: number
): Promise<string> {
  const signUrl = `${baseUrl}/storage/v1/object/sign/${bucket}/${objectPath}`;
  let signResp: globalThis.Response;
  try {
    signResp = await fetch(signUrl, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn }),
    });
  } catch (err: any) {
    const detail = err?.cause?.code || err?.code || err?.message || 'network_error';
    console.error('[MediaService] Supabase Storage sign network error:', detail, err);
    throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
  }

  if (!signResp.ok) {
    const errText = await signResp.text().catch(() => '');
    console.error('[MediaService] Supabase Storage sign failed:', signResp.status, errText);
    throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
  }

  let signedData: any;
  try {
    signedData = await signResp.json();
  } catch (err: any) {
    console.error('[MediaService] Supabase Storage sign invalid JSON:', err);
    throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
  }

  const rawSignedUrl = typeof signedData?.signedURL === 'string'
    ? signedData.signedURL
    : typeof signedData?.signedUrl === 'string'
      ? signedData.signedUrl
      : '';

  if (!rawSignedUrl) {
    console.error('[MediaService] Supabase Storage sign missing signedURL:', signedData);
    throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
  }

  if (/^https?:\/\//i.test(rawSignedUrl)) {
    return rawSignedUrl;
  }
  if (rawSignedUrl.startsWith('/storage/v1/')) {
    return `${baseUrl}${rawSignedUrl}`;
  }
  return `${baseUrl}/storage/v1${rawSignedUrl.startsWith('/') ? '' : '/'}${rawSignedUrl}`;
}

/**
 * Shared media upload helper for avatars, product images, and QRIS proofs.
 * Uploads to Supabase Storage when configured, otherwise falls back to local `/uploads/<folder>/`.
 */
export async function uploadMedia(input: UploadMediaInput): Promise<UploadMediaResult> {
  const { companyId, folder, fileName, contentType, dataBase64 } = input;

  if (!VALID_FOLDERS.has(folder as MediaFolder)) {
    throw new MediaValidationError("Folder media tidak valid. Gunakan 'avatars', 'products', atau 'qris-proofs'");
  }
  const validFolder = folder as MediaFolder;

  if (!dataBase64 || typeof dataBase64 !== 'string') {
    throw new MediaValidationError('Data gambar (base64) wajib diisi');
  }

  const mime = (contentType || 'image/png').toLowerCase();
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) {
    throw new MediaValidationError('Format gambar harus PNG, JPEG, atau WebP');
  }

  const rawBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new MediaValidationError('Ukuran gambar harus antara 1 byte dan 5 MB');
  }

  const defaultBase = validFolder === 'avatars' ? 'avatar' : validFolder === 'qris-proofs' ? 'qris-proof' : 'product';
  const safeBase = (fileName || defaultBase).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || defaultBase;
  const objectName = `${safeBase}-${crypto.randomUUID().slice(0, 8)}${ext}`;
  const bucket = resolveBucket(validFolder);
  const objectPath = `${companyId}/${validFolder}/${objectName}`;

  const supabaseUrl = (process.env.SUPABASE_URL || config.supabaseUrl || '').trim();
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || config.supabaseServiceRoleKey || '').trim();

  if (supabaseUrl && supabaseServiceRoleKey) {
    if (!/^https?:\/\//i.test(supabaseUrl)) {
      console.error('[MediaService] Invalid SUPABASE_URL scheme (expected http/https)');
      throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
    }
    const baseUrl = supabaseUrl.replace(/\/$/, '');
    const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;
    let uploadResp: globalThis.Response;
    try {
      uploadResp = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          apikey: supabaseServiceRoleKey,
          Authorization: `Bearer ${supabaseServiceRoleKey}`,
          'Content-Type': mime,
          'x-upsert': 'true',
        },
        body: new Uint8Array(buffer),
      });
    } catch (err: any) {
      const detail = err?.cause?.code || err?.code || err?.message || 'network_error';
      console.error('[MediaService] Supabase Storage network error:', detail, err);
      throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
    }

    if (!uploadResp.ok) {
      const errText = await uploadResp.text().catch(() => '');
      console.error('[MediaService] Supabase Storage upload failed:', uploadResp.status, errText);
      throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
    }

    if (bucket === 'receipts') {
      const expiresIn =
        typeof input.expiresIn === 'number' && input.expiresIn > 0
          ? input.expiresIn
          : DEFAULT_SIGNED_URL_EXPIRES_IN_SECONDS;
      const signedUrl = await createSignedStorageUrl(
        baseUrl,
        supabaseServiceRoleKey,
        bucket,
        objectPath,
        expiresIn
      );
      return { image_url: signedUrl, bucket, path: objectPath };
    }

    const publicUrl = `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
    return { image_url: publicUrl, bucket, path: objectPath };
  }

  // Local fallback when Supabase Storage is not configured (dev/test).
  // Serverless filesystems (Vercel) are read-only/ephemeral, so never pretend it worked.
  if (runsOnServerless()) {
    console.error('[MediaService] Storage not configured on serverless runtime (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY)');
    throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
  }

  const dir = path.resolve(process.cwd(), 'uploads', validFolder, companyId);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, objectName), buffer);
  } catch (error: any) {
    console.error('[MediaService] Local upload write failed:', error);
    throw new MediaStorageError(GENERIC_STORAGE_ERROR_MESSAGE);
  }

  return {
    image_url: `/uploads/${validFolder}/${companyId}/${objectName}`,
    bucket,
    path: objectPath,
  };
}
