import { PoolClient } from 'pg';
import { pool, withTransaction } from '../config/db';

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

/**
 * Calculates total CASH sales for a given shift, excluding VOID/VOIDED orders.
 */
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

/**
 * Reconciles a shift (Blind Shift Count).
 * expected_cash = start_cash + total_cash_sales
 * variance = actual_cash - expected_cash
 */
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

  // Actual cash physically counted by cashier (or already stored)
  const actualCash =
    actualCashInput !== undefined && actualCashInput !== null
      ? Math.round(Number(actualCashInput))
      : shiftRow.actual_cash !== null
      ? parseInt(shiftRow.actual_cash, 10)
      : null;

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
