import http from 'http';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../src/config/env';

export const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:8000';

export function generateUUID(): string {
  return crypto.randomUUID();
}

export function mintMockFirebaseToken(payload: {
  uid: string;
  email: string;
  name?: string;
  companyId?: string;
  storeId?: string;
  role?: 'OWNER' | 'MANAGER' | 'CASHIER';
  mfaVerified?: boolean;
}): string {
  return jwt.sign(
    {
      sub: payload.uid,
      uid: payload.uid,
      email: payload.email,
      name: payload.name || 'Test User',
      ...(payload.companyId ? { companyId: payload.companyId } : {}),
      ...(payload.storeId ? { storeId: payload.storeId } : {}),
      ...(payload.role ? { role: payload.role } : {}),
      ...(payload.mfaVerified !== undefined ? { mfaVerified: payload.mfaVerified } : {}),
    },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
}

export function generateTotpCode(base32Secret: string, timestampMs = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32Secret.replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  const key = Buffer.from(bytes);
  const counter = Math.floor(timestampMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, '0');
}

export async function onboardTestOwner(options: {
  company_name: string;
  store_name?: string;
  name: string;
  email: string;
  completeMfa?: boolean;
}): Promise<{ token: string; user: any; company: any; store: any }> {
  const uid = `mock-fb-${generateUUID()}`;
  const token = mintMockFirebaseToken({
    uid,
    email: options.email,
    name: options.name,
  });

  const onboardRes = await request('/api/v1/auth/onboard', {
    method: 'POST',
    token,
    body: {
      company_name: options.company_name,
      store_name: options.store_name,
      name: options.name,
    },
  });

  if (onboardRes.status !== 201 || !onboardRes.data?.success) {
    throw new Error('Owner onboard failed: ' + JSON.stringify(onboardRes.data));
  }

  if (options.completeMfa !== false) {
    const setup = await request('/api/v1/auth/mfa/setup', { method: 'POST', token });
    if (!setup.data?.success) {
      throw new Error('MFA setup failed: ' + JSON.stringify(setup.data));
    }
    const code = generateTotpCode(setup.data.data.secret);
    const verify = await request('/api/v1/auth/mfa/verify', {
      method: 'POST',
      token,
      body: { code },
    });
    if (!verify.data?.success) {
      throw new Error('MFA verify failed: ' + JSON.stringify(verify.data));
    }
  }

  return {
    token,
    user: onboardRes.data.data.user,
    company: onboardRes.data.data.company,
    store: onboardRes.data.data.store,
  };
}

export interface HttpResponse<T = any> {
  status: number;
  data: T;
}

export function request<T = any>(
  path: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: any;
  } = {}
): Promise<HttpResponse<T>> {
  const url = new URL(path, BASE_URL);
  const payload = options.body ? JSON.stringify(options.body) : undefined;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(payload ? { 'Content-Length': String(Buffer.byteLength(payload)) } : {}),
    ...options.headers,
  };

  return new Promise<HttpResponse<T>>((resolve, reject) => {
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            const data = JSON.parse(raw);
            resolve({ status: res.statusCode || 200, data });
          } catch {
            resolve({ status: res.statusCode || 200, data: raw as any });
          }
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
