import { Request } from 'express';

export function toAbsoluteMediaUrl(req: Request, url: string): string {
  if (!url || !url.startsWith('/')) return url;
  return `${req.protocol}://${req.get('host')}${url}`;
}
