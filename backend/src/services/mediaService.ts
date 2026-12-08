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

export interface UploadMediaInput {
  companyId: string;
  folder: string;
  fileName?: string;
  contentType?: string;
  dataBase64: unknown;
}

export interface UploadMediaResult {
  image_url: string;
  bucket: 'product-images' | 'receipts';
  path: string;
}

function resolveBucket(folder: MediaFolder): 'product-images' | 'receipts' {
  return folder === 'qris-proofs' ? 'receipts' : 'product-images';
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

  if (config.supabaseUrl && config.supabaseServiceRoleKey) {
    const baseUrl = config.supabaseUrl.replace(/\/$/, '');
    const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;
    const uploadResp = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
        'Content-Type': mime,
        'x-upsert': 'true',
      },
      body: buffer,
    });

    if (!uploadResp.ok) {
      const errText = await uploadResp.text();
      throw new Error(`Supabase Storage upload failed (${uploadResp.status}): ${errText}`);
    }

    const publicUrl = `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
    return { image_url: publicUrl, bucket, path: objectPath };
  }

  // Local fallback when Supabase Storage is not configured (dev/test)
  const dir = path.resolve(process.cwd(), 'uploads', validFolder, companyId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, objectName), buffer);

  return {
    image_url: `/uploads/${validFolder}/${companyId}/${objectName}`,
    bucket,
    path: objectPath,
  };
}
