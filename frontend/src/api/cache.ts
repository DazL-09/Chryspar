import type { AxiosRequestConfig } from 'axios';
import api from './client';

const CACHE_PREFIX = 'chryspar_cache:';
const ACTIVE_COMPANY_STORAGE_KEY = 'chryspar_active_company_id';

let activeCompanyId: string | null = (() => {
  try {
    return localStorage.getItem(ACTIVE_COMPANY_STORAGE_KEY);
  } catch {
    return null;
  }
})();

export function getActiveCompanyId(): string | null {
  return activeCompanyId;
}

export function setActiveCompanyId(companyId: string | null): void {
  activeCompanyId = companyId || null;
  try {
    if (activeCompanyId) {
      localStorage.setItem(ACTIVE_COMPANY_STORAGE_KEY, activeCompanyId);
    } else {
      localStorage.removeItem(ACTIVE_COMPANY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g., private browsing / quota)
  }
}

export function buildCacheKey(url: string, params?: Record<string, unknown>): string {
  if (!params) return url;
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b));

  if (entries.length === 0) return url;
  const searchParams = new URLSearchParams(entries.map(([k, v]) => [k, String(v)]));
  return `${url}?${searchParams.toString()}`;
}

export function readCachedGet<T>(key: string): T | null {
  const companyId = getActiveCompanyId();
  if (!companyId) return null;

  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${companyId}:${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeCachedGet<T>(key: string, data: T): void {
  const companyId = getActiveCompanyId();
  if (!companyId) return;

  try {
    localStorage.setItem(`${CACHE_PREFIX}${companyId}:${key}`, JSON.stringify(data));
  } catch {
    // Ignore quota exceeded or serialization errors
  }
}

export function invalidateCacheByPrefix(prefix: string): void {
  const companyId = getActiveCompanyId();
  if (!companyId) return;

  const fullPrefix = `${CACHE_PREFIX}${companyId}:${prefix}`;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(fullPrefix)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearAllTenantCache(): void {
  activeCompanyId = null;
  try {
    localStorage.removeItem(ACTIVE_COMPANY_STORAGE_KEY);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export async function cachedGet<T>(
  url: string,
  onData: (data: T, fromCache: boolean) => void,
  config?: AxiosRequestConfig
): Promise<T | null> {
  const key = buildCacheKey(url, config?.params as Record<string, unknown> | undefined);
  const cached = readCachedGet<T>(key);
  if (cached !== null) {
    onData(cached, true);
  }

  const res = await api.get(url, config);
  if (res.data?.success) {
    const fresh = res.data.data as T;
    writeCachedGet(key, fresh);
    onData(fresh, false);
    return fresh;
  }

  return null;
}
