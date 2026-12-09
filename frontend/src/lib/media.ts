const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/**
 * Resolve a media URL returned by the API.
 * The local-fallback uploader returns `/uploads/...`, which the browser would
 * otherwise resolve against the CMS origin instead of the API origin.
 */
export function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/') && /^https?:\/\//i.test(API_BASE_URL)) {
    return new URL(url, API_BASE_URL).toString();
  }
  return url;
}
