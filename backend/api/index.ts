import type { IncomingMessage, ServerResponse } from 'http';
import app from '../src/index';
import { pool } from '../src/config/db';

let ensurePairingColumnsPromise: Promise<void> | null = null;

function ensurePairingColumns(): Promise<void> {
  if (!ensurePairingColumnsPromise) {
    ensurePairingColumnsPromise = pool
      .query(
        `ALTER TABLE device_pairing_codes ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
         ALTER TABLE device_pairing_codes ADD COLUMN IF NOT EXISTS pin_setup_at TIMESTAMPTZ;
         CREATE INDEX IF NOT EXISTS idx_device_pairing_codes_target_user_id ON device_pairing_codes(target_user_id) WHERE target_user_id IS NOT NULL;
         CREATE INDEX IF NOT EXISTS idx_device_pairing_codes_used_by_device_id ON device_pairing_codes(used_by_device_id) WHERE used_by_device_id IS NOT NULL;
         ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_rate_bps INT NOT NULL DEFAULT 0;
         ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_mode VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE';
         ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal BIGINT;
         ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_rate_bps INT NOT NULL DEFAULT 0;
         ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_mode VARCHAR(20) NOT NULL DEFAULT 'EXCLUSIVE';
         ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_amount BIGINT NOT NULL DEFAULT 0;`
      )
      .then(() => undefined)
      .catch((err) => {
        console.error('[Migration] ensure pairing columns failed:', err);
        ensurePairingColumnsPromise = null;
      });
  }
  return ensurePairingColumnsPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await ensurePairingColumns();
  app(req as any, res as any);
}
