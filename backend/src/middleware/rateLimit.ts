import { Request, Response, NextFunction } from 'express';
import { pool } from '../config/db';
import { config } from '../config/env';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyGenerator?: (req: Request) => string;
  message?: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max, keyGenerator, message } = options;
  const buckets = new Map<string, Bucket>();

  const checkMemory = (key: string): { allowed: boolean; retryAfterSec: number } => {
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (buckets.size > 1000) {
        for (const [k, b] of buckets.entries()) {
          if (b.resetAt <= now) buckets.delete(k);
        }
      }
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= max) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };

  const sendBlocked = (res: Response, retryAfterSec: number) => {
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: message || 'Terlalu banyak percobaan. Coba lagi beberapa saat.',
    });
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown';

    if (config.nodeEnv !== 'production' && process.env.VERCEL !== '1') {
      const result = checkMemory(key);
      if (!result.allowed) {
        sendBlocked(res, result.retryAfterSec);
        return;
      }
      next();
      return;
    }

    const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
    pool
      .query(
        `INSERT INTO rate_limits (key, count, reset_at)
         VALUES ($1, 1, NOW() + ($2 || ' seconds')::interval)
         ON CONFLICT (key) DO UPDATE SET
           count = CASE
             WHEN rate_limits.reset_at <= NOW() THEN 1
             ELSE rate_limits.count + 1
           END,
           reset_at = CASE
             WHEN rate_limits.reset_at <= NOW() THEN NOW() + ($2 || ' seconds')::interval
             ELSE rate_limits.reset_at
           END
         RETURNING count, EXTRACT(EPOCH FROM (reset_at - NOW())) AS remaining_sec`,
        [key, String(windowSec)]
      )
      .then((dbRes) => {
        if (Math.random() < 0.01) {
          pool.query("DELETE FROM rate_limits WHERE reset_at < NOW() - INTERVAL '1 hour'").catch(() => {});
        }
        const row = dbRes.rows[0];
        const count = Number(row?.count ?? 1);
        if (count > max) {
          const retryAfterSec = Math.max(1, Math.ceil(Number(row?.remaining_sec ?? windowSec)));
          sendBlocked(res, retryAfterSec);
          return;
        }
        next();
      })
      .catch(() => {
        const result = checkMemory(key);
        if (!result.allowed) {
          sendBlocked(res, result.retryAfterSec);
          return;
        }
        next();
      });
  };
}
