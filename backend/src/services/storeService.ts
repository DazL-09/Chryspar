import { Request } from 'express';
import { pool } from '../config/db';
import { HttpError } from '../utils/httpError';

export interface ResolvedStoreResult {
  storeId: string | null;
  forbidden: boolean;
}

export function assertStoreScope(req: Request, requestedStoreId?: string | null): string | null {
  const trimmed = typeof requestedStoreId === 'string' ? requestedStoreId.trim() : '';
  const isRestricted = Boolean(req.device) || req.user?.role === 'MANAGER';
  if (isRestricted) {
    const assignedStoreId = req.device?.storeId || req.user?.storeId || null;
    if (!assignedStoreId) {
      throw new HttpError(403, 'Akun atau perangkat tidak memiliki store assignment');
    }
    if (trimmed && trimmed !== assignedStoreId) {
      throw new HttpError(403, 'Akses ditolak: store_id di luar cakupan Anda');
    }
    return assignedStoreId;
  }
  return trimmed || req.user?.storeId || null;
}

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
