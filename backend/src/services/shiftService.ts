import { PoolClient } from 'pg';
import { pool, withTransaction } from '../config/db';
import { HttpError } from '../utils/httpError';
import { recordAuditLog } from './auditService';

export interface ShiftInput {
  id?: string;
  company_id?: string;
  store_id?: string;
  user_id?: string;
  start_cash?: number;
  initial_cash?: number;
  actual_cash?: number | null;
  expected_cash?: number | null;
  variance?: number | null;
  opened_at?: string;
  closed_at?: string | null;
  status?: 'OPEN' | 'CLOSED';
}

export interface ShiftReconciliationResult {
  id: string;
  start_cash: number;
  total_cash_sales: number;
  expected_cash: number;
  actual_cash: number | null;
  variance: number | null;
  status: 'OPEN' | 'CLOSED';
}

export async function calculateShiftCashSales(
  shiftId: string,
  client?: PoolClient
): Promise<number> {
  const db = client || pool;
  const res = await db.query(
    `SELECT COALESCE(SUM(total_amount), 0) AS total_cash
     FROM orders
     WHERE shift_id = $1
       AND payment_method = 'CASH'
       AND status NOT IN ('VOID', 'VOIDED')`,
    [shiftId]
  );
  return parseInt(res.rows[0].total_cash, 10);
}

export async function reconcileShift(
  shiftId: string,
  actualCashInput?: number | null,
  closedAtInput?: string | null,
  client?: PoolClient
): Promise<ShiftReconciliationResult> {
  if (!client) {
    return withTransaction((txClient) => reconcileShift(shiftId, actualCashInput, closedAtInput, txClient));
  }
  const db = client;

  const shiftRes = await db.query(
    `SELECT id, start_cash, actual_cash, status
     FROM cash_shifts
     WHERE id = $1
     FOR UPDATE`,
    [shiftId]
  );

  if (shiftRes.rows.length === 0) {
    throw new Error(`Shift ${shiftId} tidak ditemukan`);
  }

  const shiftRow = shiftRes.rows[0];
  const startCash = parseInt(shiftRow.start_cash, 10);

  const actualCash =
    actualCashInput !== undefined && actualCashInput !== null
      ? Math.round(Number(actualCashInput))
      : shiftRow.actual_cash !== null
      ? parseInt(shiftRow.actual_cash, 10)
      : null;

  if (shiftRow.status === 'VOIDED') {
    throw new HttpError(409, 'Shift sudah di-void dan tidak dapat direkonsiliasi');
  }
  if (
    shiftRow.status === 'CLOSED' &&
    shiftRow.actual_cash !== null &&
    actualCash !== null &&
    actualCash !== parseInt(shiftRow.actual_cash, 10)
  ) {
    throw new HttpError(409, 'Shift sudah ditutup dengan kas aktual yang berbeda');
  }

  const totalCashSales = await calculateShiftCashSales(shiftId, client);
  const expectedCash = startCash + totalCashSales;
  const variance = actualCash !== null ? actualCash - expectedCash : null;
  const status: 'OPEN' | 'CLOSED' = actualCash !== null ? 'CLOSED' : shiftRow.status;
  const closedAt = actualCash !== null ? (closedAtInput || new Date().toISOString()) : null;

  await db.query(
    `UPDATE cash_shifts
     SET actual_cash = $1,
         expected_cash = $2,
         variance = $3,
         status = $4,
         closed_at = COALESCE($5, closed_at, NOW())
     WHERE id = $6`,
    [actualCash, expectedCash, variance, status, closedAt, shiftId]
  );

  return {
    id: shiftId,
    start_cash: startCash,
    total_cash_sales: totalCashSales,
    expected_cash: expectedCash,
    actual_cash: actualCash,
    variance: variance,
    status: status,
  };
}

export interface VoidEmptyShiftParams {
  shiftId: string;
  companyId: string;
  userId: string;
  reason: string;
}

export interface VoidEmptyShiftResult {
  id: string;
  status: 'VOIDED';
  void_reason: string;
  void_by: string;
}

export async function voidEmptyShift(
  params: VoidEmptyShiftParams,
  client?: PoolClient
): Promise<VoidEmptyShiftResult> {
  if (!client) {
    return withTransaction((txClient) => voidEmptyShift(params, txClient));
  }
  const db = client;
  const { shiftId, companyId, userId, reason } = params;

  const shiftRes = await db.query(
    `SELECT id, company_id, status
     FROM cash_shifts
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [shiftId, companyId]
  );

  if (shiftRes.rows.length === 0) {
    throw new HttpError(404, 'Shift tidak ditemukan');
  }

  if (shiftRes.rows[0].status === 'VOIDED') {
    throw new HttpError(400, 'Shift sudah berstatus VOIDED');
  }

  const ordersRes = await db.query(
    `SELECT COUNT(*)::int AS cnt
     FROM orders
     WHERE shift_id = $1 AND status NOT IN ('VOID', 'VOIDED')`,
    [shiftId]
  );

  const activeOrderCount = parseInt(ordersRes.rows[0]?.cnt ?? '0', 10);
  if (activeOrderCount > 0) {
    throw new HttpError(400, 'Shift yang sudah memiliki transaksi tidak dapat di-void');
  }

  await db.query(
    `UPDATE cash_shifts
     SET status = 'VOIDED',
         void_reason = $1,
         void_by = $2,
         void_at = NOW()
     WHERE id = $3 AND company_id = $4`,
    [reason, userId, shiftId, companyId]
  );

  await recordAuditLog(
    {
      companyId,
      userId,
      action: 'SHIFT_VOID',
      entity: 'CASH_SHIFTS',
      entityId: shiftId,
      details: {
        shift_id: shiftId,
        reason,
      },
    },
    db
  );

  return {
    id: shiftId,
    status: 'VOIDED',
    void_reason: reason,
    void_by: userId,
  };
}
