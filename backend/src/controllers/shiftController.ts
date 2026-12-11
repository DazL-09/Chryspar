import { Request, Response } from 'express';
import { pool } from '../config/db';
import { reconcileShift, voidEmptyShift } from '../services/shiftService';
import { assertStoreScope, resolveStoreForCompany } from '../services/storeService';
import { HttpError } from '../utils/httpError';

export async function getShifts(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const status = req.query.status as string;
  const fromDate = req.query.from as string;
  const toDate = req.query.to as string;

  try {
    const requestedStoreId = assertStoreScope(req, req.query.store_id as string | undefined);
    let storeId: string | undefined;
    if (requestedStoreId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedStoreId)) {
        res.status(400).json({ success: false, message: 'Parameter store_id tidak valid' });
        return;
      }
      const { storeId: resolvedStoreId, forbidden } = await resolveStoreForCompany(companyId, requestedStoreId);
      if (forbidden) {
        res.status(403).json({ success: false, message: 'Akses ditolak: Toko bukan milik perusahaan Anda' });
        return;
      }
      storeId = resolvedStoreId ?? undefined;
    }
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.page_size || '20'), 10) || 20));
    const offset = (page - 1) * pageSize;

    const filterConditions: string[] = ['cs.company_id = $1'];
    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeId) {
      filterConditions.push(`cs.store_id = $${paramIndex}`);
      params.push(storeId);
      paramIndex++;
    }

    if (status) {
      filterConditions.push(`cs.status = $${paramIndex}`);
      params.push(status);
      paramIndex++;
    }

    if (fromDate) {
      filterConditions.push(`cs.opened_at >= $${paramIndex}`);
      params.push(fromDate);
      paramIndex++;
    }

    if (toDate) {
      filterConditions.push(`cs.opened_at <= $${paramIndex}`);
      params.push(toDate);
      paramIndex++;
    }

    const whereClause = filterConditions.join(' AND ');
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM cash_shifts cs WHERE ${whereClause}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limitParam = `$${paramIndex}`;
    const offsetParam = `$${paramIndex + 1}`;
    const queryText = `
      WITH paged_shifts AS (
        SELECT cs.id, cs.company_id, cs.store_id, cs.user_id,
               cs.start_cash::text AS start_cash,
               cs.actual_cash::text AS actual_cash,
               cs.expected_cash::text AS expected_cash,
               cs.variance::text AS variance,
               cs.status, cs.opened_at, cs.closed_at,
               cs.void_reason, cs.void_at,
               s.name AS store_name,
               u.name AS cashier_name
        FROM cash_shifts cs
        JOIN stores s ON s.id = cs.store_id
        JOIN users u ON u.id = cs.user_id
        WHERE ${whereClause}
        ORDER BY cs.opened_at DESC
        LIMIT ${limitParam} OFFSET ${offsetParam}
      ),
      order_agg AS (
        SELECT o.shift_id,
               COUNT(o.id)::int AS total_orders,
               COALESCE(SUM(o.total_amount), 0)::text AS total_sales
        FROM orders o
        WHERE o.shift_id IN (SELECT id FROM paged_shifts)
          AND o.status NOT IN ('VOID', 'VOIDED')
        GROUP BY o.shift_id
      )
      SELECT ps.*,
             COALESCE(oa.total_orders, 0) AS total_orders,
             COALESCE(oa.total_sales, '0') AS total_sales
      FROM paged_shifts ps
      LEFT JOIN order_agg oa ON oa.shift_id = ps.id
      ORDER BY ps.opened_at DESC
    `;

    const result = await pool.query(queryText, [...params, pageSize, offset]);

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
      pagination: {
        page,
        page_size: pageSize,
        total,
        total_pages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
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
              cs.void_reason, cs.void_at,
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
    assertStoreScope(req, shift.store_id);

    const ordersPage = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const ordersPageSize = Math.min(500, Math.max(1, parseInt(String(req.query.page_size || '500'), 10) || 500));

    const ordersCountRes = await pool.query(
      'SELECT COUNT(*)::int AS total FROM orders o WHERE o.shift_id = $1',
      [id]
    );
    const ordersTotal = parseInt(ordersCountRes.rows[0]?.total ?? '0', 10);

    const ordersRes = await pool.query(
      `SELECT o.id, o.invoice_number, o.total_amount::text AS total_amount,
              o.payment_method, o.status, o.created_at
       FROM orders o
       WHERE o.shift_id = $1
       ORDER BY o.created_at DESC
       LIMIT $2 OFFSET $3`,
      [id, ordersPageSize, (ordersPage - 1) * ordersPageSize]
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
        orders_total: ordersTotal,
        orders_page: ordersPage,
        orders_page_size: ordersPageSize,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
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

  if (!Number.isFinite(Number(actual_cash)) || Number(actual_cash) < 0) {
    res.status(400).json({ success: false, message: 'actual_cash harus bilangan non-negatif' });
    return;
  }

  try {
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
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ShiftController.reconcileShiftEndpoint] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function voidShift(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const userId = req.user!.userId;
  const { id } = req.params;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    res.status(400).json({ success: false, message: 'Parameter id shift tidak valid' });
    return;
  }

  if (!reason) {
    res.status(400).json({ success: false, message: 'Alasan pembatalan shift (reason) wajib diisi' });
    return;
  }

  try {
    const result = await voidEmptyShift({
      shiftId: id,
      companyId,
      userId,
      reason,
    });

    res.json({
      success: true,
      message: 'Shift kosong berhasil di-void',
      data: result,
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ShiftController.voidShift] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}
