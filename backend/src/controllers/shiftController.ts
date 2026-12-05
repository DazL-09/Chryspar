import { Request, Response } from 'express';
import { pool } from '../config/db';
import { reconcileShift } from '../services/shiftService';

export async function getShifts(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeId = (req.query.store_id as string) || req.user!.storeId;
  const status = req.query.status as string;
  const fromDate = req.query.from as string;
  const toDate = req.query.to as string;

  try {
    let queryText = `
      SELECT cs.id, cs.company_id, cs.store_id, cs.user_id,
             cs.start_cash::text AS start_cash,
             cs.actual_cash::text AS actual_cash,
             cs.expected_cash::text AS expected_cash,
             cs.variance::text AS variance,
             cs.status, cs.opened_at, cs.closed_at,
             s.name AS store_name,
             u.name AS cashier_name,
             (SELECT COUNT(o.id) FROM orders o WHERE o.shift_id = cs.id AND o.status NOT IN ('VOID', 'VOIDED')) AS total_orders,
             (SELECT COALESCE(SUM(o.total_amount), 0)::text FROM orders o WHERE o.shift_id = cs.id AND o.status NOT IN ('VOID', 'VOIDED')) AS total_sales
      FROM cash_shifts cs
      JOIN stores s ON s.id = cs.store_id
      JOIN users u ON u.id = cs.user_id
      WHERE cs.company_id = $1
    `;

    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeId) {
      queryText += ` AND cs.store_id = $${paramIndex}`;
      params.push(storeId);
      paramIndex++;
    }

    if (status) {
      queryText += ` AND cs.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (fromDate) {
      queryText += ` AND cs.opened_at >= $${paramIndex}`;
      params.push(fromDate);
      paramIndex++;
    }

    if (toDate) {
      queryText += ` AND cs.opened_at <= $${paramIndex}`;
      params.push(toDate);
      paramIndex++;
    }

    queryText += ` ORDER BY cs.opened_at DESC`;

    const result = await pool.query(queryText, params);

    res.json({
      success: true,
      data: result.rows.map((row) => ({
        ...row,
        start_cash: parseInt(row.start_cash, 10),
        actual_cash: row.actual_cash !== null ? parseInt(row.actual_cash, 10) : null,
        expected_cash: row.expected_cash !== null ? parseInt(row.expected_cash, 10) : null,
        variance: row.variance !== null ? parseInt(row.variance, 10) : null,
        total_orders: parseInt(row.total_orders, 10),
        total_sales: parseInt(row.total_sales, 10),
      })),
    });
  } catch (error: any) {
    console.error('[ShiftController.getShifts] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data shift kasir' });
  }
}

export async function getShiftById(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;

  try {
    const shiftRes = await pool.query(
      `SELECT cs.id, cs.company_id, cs.store_id, cs.user_id,
              cs.start_cash::text AS start_cash,
              cs.actual_cash::text AS actual_cash,
              cs.expected_cash::text AS expected_cash,
              cs.variance::text AS variance,
              cs.status, cs.opened_at, cs.closed_at,
              s.name AS store_name,
              u.name AS cashier_name
       FROM cash_shifts cs
       JOIN stores s ON s.id = cs.store_id
       JOIN users u ON u.id = cs.user_id
       WHERE cs.id = $1 AND cs.company_id = $2`,
      [id, companyId]
    );

    if (shiftRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Shift tidak ditemukan' });
      return;
    }

    const shift = shiftRes.rows[0];

    const ordersRes = await pool.query(
      `SELECT o.id, o.invoice_number, o.total_amount::text AS total_amount,
              o.payment_method, o.status, o.created_at
       FROM orders o
       WHERE o.shift_id = $1
       ORDER BY o.created_at DESC`,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...shift,
        start_cash: parseInt(shift.start_cash, 10),
        actual_cash: shift.actual_cash !== null ? parseInt(shift.actual_cash, 10) : null,
        expected_cash: shift.expected_cash !== null ? parseInt(shift.expected_cash, 10) : null,
        variance: shift.variance !== null ? parseInt(shift.variance, 10) : null,
        orders: ordersRes.rows.map((o) => ({
          ...o,
          total_amount: parseInt(o.total_amount, 10),
        })),
      },
    });
  } catch (error: any) {
    console.error('[ShiftController.getShiftById] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail shift' });
  }
}

export async function reconcileShiftEndpoint(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { actual_cash } = req.body;

  if (actual_cash === undefined || actual_cash === null) {
    res.status(400).json({ success: false, message: 'Nilai kas aktual (actual_cash) wajib diisi' });
    return;
  }

  try {
    // Verify shift exists and belongs to company
    const checkRes = await pool.query(
      'SELECT id FROM cash_shifts WHERE id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (checkRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Shift tidak ditemukan' });
      return;
    }

    const result = await reconcileShift(id, actual_cash);

    res.json({
      success: true,
      message: 'Rekonsiliasi shift berhasil',
      data: result,
    });
  } catch (error: any) {
    console.error('[ShiftController.reconcileShiftEndpoint] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal merekonsiliasi shift: ' + error.message });
  }
}
