import { Request } from 'express';

/**
 * Turn a relative media path (local `/uploads/...` fallback) into an absolute URL.
 * Clients on another origin (CMS, mobile) cannot resolve relative paths against
 * their own origin, so the API must hand back a fully-qualified URL.
 */
export function toAbsoluteMediaUrl(req: Request, url: string): string {
  if (!url || !url.startsWith('/')) return url;
  return `${req.protocol}://${req.get('host')}${url}`;
}
