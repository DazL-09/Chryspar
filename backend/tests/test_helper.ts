import http from 'http';
import crypto from 'crypto';

export const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:8000';

export function generateUUID(): string {
  return crypto.randomUUID();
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
