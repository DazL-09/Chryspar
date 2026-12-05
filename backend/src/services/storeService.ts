import { pool } from '../config/db';

export interface ResolvedStoreResult {
  storeId: string | null;
  forbidden: boolean;
}

/**
 * Resolves a store ID belonging to `companyId`.
 * When `storeId` is provided, verifies it belongs to `companyId` (returns `forbidden: true` if not found).
 * When omitted, falls back to the company's default store.
 */
export async function resolveStoreForCompany(
  companyId: string,
  storeId?: string | null
): Promise<ResolvedStoreResult> {
  const candidate = storeId?.trim() || '';
  if (!candidate) {
    const defRes = await pool.query(
      'SELECT id FROM stores WHERE company_id = $1 ORDER BY is_default DESC, created_at ASC LIMIT 1',
      [companyId]
    );
    return { storeId: defRes.rows[0]?.id || null, forbidden: false };
  }

  const storeRes = await pool.query(
    'SELECT id FROM stores WHERE id = $1 AND company_id = $2',
    [candidate, companyId]
  );
  if (storeRes.rows.length === 0) {
    return { storeId: null, forbidden: true };
  }
  return { storeId: storeRes.rows[0].id, forbidden: false };
}
