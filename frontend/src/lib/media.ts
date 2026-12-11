const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('file://') || trimmed.startsWith('/data/') || trimmed.startsWith('/storage/')) {
    return undefined;
  }
  if (/^(https?:)?\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && /^https?:\/\//i.test(API_BASE_URL)) {
    return new URL(trimmed, API_BASE_URL).toString();
  }
  return trimmed;
}
