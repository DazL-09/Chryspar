import type { IncomingMessage, ServerResponse } from 'http';
import app from '../src/index';

/**
 * Vercel Serverless entry point for the Chryspar API.
 *
 * Every request under /api/* is handled by this catch-all function. Vercel
 * normally forwards the original URL (including the /api prefix); the guard
 * below only prepends the prefix when a rewrite has stripped it, so the
 * Express `/api/v1` gateway always matches.
 *
 * The Express app is imported (not started) — `backend/src/index.ts` only calls
 * `app.listen()` when `require.main === module` and `VERCEL !== '1'`.
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const originalUrl = req.url || '/';
  if (!/^\/api(\/|$)/.test(originalUrl)) {
    req.url = `/api${originalUrl.startsWith('/') ? '' : '/'}${originalUrl}`;
  }
  app(req as any, res as any);
}
