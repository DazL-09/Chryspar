import { Request, Response } from 'express';
import { pool } from '../config/db';
import { voidOrder as voidOrderInService } from '../services/orderService';
import { assertStoreScope } from '../services/storeService';
import { HttpError } from '../utils/httpError';

export async function getOrders(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const shiftId = req.query.shift_id as string;
  const status = req.query.status as string;
  const needsReview = req.query.needs_review as string;
  const from = req.query.from as string;
  const to = req.query.to as string;
  const search = (req.query.search as string || '').trim().toLowerCase();
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(String(req.query.page_size || '50'), 10) || 50));
  const offset = (page - 1) * pageSize;

  try {
    const storeId = assertStoreScope(req, req.query.store_id as string | undefined);
    const filterConditions: string[] = ['o.company_id = $1'];
    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeId) {
      filterConditions.push(`o.store_id = $${paramIndex}`);
      params.push(storeId);
      paramIndex++;
    }

    if (shiftId) {
      filterConditions.push(`o.shift_id = $${paramIndex}`);
      params.push(shiftId);
      paramIndex++;
    }

    if (status) {
      filterConditions.push(`o.status = $${paramIndex}`);
      params.push(status);
      paramIndex++;
    }

    if (needsReview === 'true') {
      filterConditions.push(`o.needs_review = true`);
    } else if (needsReview === 'false') {
      filterConditions.push(`o.needs_review = false`);
    }

    if (from) {
      filterConditions.push(`o.created_at >= $${paramIndex}`);
      params.push(from);
      paramIndex++;
    }

    if (to) {
      filterConditions.push(`o.created_at <= $${paramIndex}`);
      params.push(to);
      paramIndex++;
    }

    if (search) {
      filterConditions.push(`(LOWER(o.invoice_number) LIKE $${paramIndex})`);
      params.push(`%${search}%`);
      paramIndex++;
    }

    const whereClause = filterConditions.join(' AND ');
    const queryText = `
      WITH filtered_orders AS (
        SELECT o.id, o.company_id, o.store_id, o.cashier_id, o.shift_id, o.device_id,
               o.void_by,
               o.invoice_number,
               COALESCE(o.subtotal, o.total_amount)::text AS subtotal,
               COALESCE(o.tax_rate_bps, 0) AS tax_rate_bps,
               COALESCE(o.tax_mode, 'EXCLUSIVE') AS tax_mode,
               COALESCE(o.currency_code, 'IDR') AS currency_code,
               COALESCE(o.tax_amount, 0)::text AS tax_amount,
               o.tax_breakdown,
               o.total_amount::text AS total_amount,
               o.total_cogs::text AS total_cogs,
               o.payment_method, o.payment_amount::text AS payment_amount,
               o.change_amount::text AS change_amount,
               o.qris_proof_url,
               o.status, o.needs_review, o.void_reason, o.void_at, o.created_at
        FROM orders o
        WHERE ${whereClause}
        ORDER BY o.created_at DESC
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
      )
      SELECT fo.id, fo.company_id, fo.store_id, fo.cashier_id, fo.shift_id, fo.device_id,
             fo.invoice_number, fo.subtotal, fo.tax_rate_bps, fo.tax_mode, fo.currency_code, fo.tax_amount, fo.tax_breakdown,
             fo.total_amount, fo.total_cogs,
             fo.payment_method, fo.payment_amount, fo.change_amount,
             fo.qris_proof_url,
             fo.status, fo.needs_review, fo.void_reason, fo.void_at, fo.created_at,
             s.name AS store_name,
             u.name AS cashier_name,
             uv.name AS void_by_name,
             COALESCE(oi.item_count, 0) AS item_count
      FROM filtered_orders fo
      JOIN stores s ON s.id = fo.store_id
      LEFT JOIN users u ON u.id = fo.cashier_id
      LEFT JOIN users uv ON uv.id = fo.void_by
      LEFT JOIN (
        SELECT order_id, COUNT(*)::int AS item_count
        FROM order_items
        WHERE order_id IN (SELECT id FROM filtered_orders)
        GROUP BY order_id
      ) oi ON oi.order_id = fo.id
      ORDER BY fo.created_at DESC
    `;

    const summaryQuery = `
      SELECT
        COUNT(*)::int AS total_count,
        COALESCE(SUM(CASE WHEN o.status NOT IN ('VOID', 'VOIDED') THEN o.total_amount ELSE 0 END), 0)::text AS completed_revenue,
        COUNT(CASE WHEN o.status NOT IN ('VOID', 'VOIDED') THEN 1 END)::int AS completed_count,
        COALESCE(SUM(CASE WHEN o.status IN ('VOID', 'VOIDED') THEN o.total_amount ELSE 0 END), 0)::text AS void_amount
      FROM orders o
      WHERE ${whereClause}
    `;

    const queryParams = [...params, pageSize, offset];
    const [result, summaryRes] = await Promise.all([
      pool.query(queryText, queryParams),
      pool.query(summaryQuery, params),
    ]);
    const includeItems = req.query.include_items === 'true';
    const itemsByOrderId = new Map<string, any[]>();
    if (includeItems && result.rows.length > 0) {
      const orderIds = result.rows.map((r) => r.id);
      const itemsRes = await pool.query(
        `SELECT oi.id, oi.order_id, oi.product_id, COALESCE(p.name, 'Produk') AS product_name,
                oi.quantity, oi.unit_price::text AS unit_price, oi.subtotal::text AS subtotal
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id = ANY($1::uuid[])`,
        [orderIds]
      );
      for (const item of itemsRes.rows) {
        const list = itemsByOrderId.get(item.order_id) ?? [];
        list.push({
          ...item,
          unit_price: parseInt(item.unit_price, 10),
          subtotal: parseInt(item.subtotal, 10),
        });
        itemsByOrderId.set(item.order_id, list);
      }
    }
    const sRow = summaryRes.rows[0] || {};
    const total = Number(sRow.total_count || 0);

    res.json({
      success: true,
      data: result.rows.map((r) => ({
        ...r,
        subtotal: parseInt(r.subtotal, 10),
        tax_rate_bps: Number(r.tax_rate_bps || 0),
        tax_amount: parseInt(r.tax_amount, 10),
        total_amount: parseInt(r.total_amount, 10),
        total_cogs: parseInt(r.total_cogs, 10),
        payment_amount: parseInt(r.payment_amount, 10),
        change_amount: parseInt(r.change_amount, 10),
        item_count: parseInt(r.item_count, 10),
        ...(includeItems ? { items: itemsByOrderId.get(r.id) ?? [] } : {}),
      })),
      summary: {
        completed_revenue: parseInt(sRow.completed_revenue || '0', 10),
        completed_count: Number(sRow.completed_count || 0),
        void_amount: parseInt(sRow.void_amount || '0', 10),
      },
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
    console.error('[OrderController.getOrders] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data pesanan' });
  }
}

export async function getOrderById(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;

  try {
    const orderRes = await pool.query(
      `SELECT o.id, o.company_id, o.store_id, o.cashier_id, o.shift_id, o.device_id,
              o.invoice_number,
              COALESCE(o.subtotal, o.total_amount)::text AS subtotal,
              COALESCE(o.tax_rate_bps, 0) AS tax_rate_bps,
              COALESCE(o.tax_mode, 'EXCLUSIVE') AS tax_mode,
              COALESCE(o.currency_code, 'IDR') AS currency_code,
              COALESCE(o.tax_amount, 0)::text AS tax_amount,
              o.tax_breakdown,
              o.total_amount::text AS total_amount,
              o.total_cogs::text AS total_cogs,
              o.payment_method, o.payment_amount::text AS payment_amount,
              o.change_amount::text AS change_amount,
              o.qris_proof_url,
              o.status, o.needs_review, o.void_reason, o.void_at, o.created_at,
              s.name AS store_name,
              u.name AS cashier_name,
              uv.name AS void_by_name
       FROM orders o
       JOIN stores s ON s.id = o.store_id
       LEFT JOIN users u ON u.id = o.cashier_id
       LEFT JOIN users uv ON uv.id = o.void_by
       WHERE o.id = $1 AND o.company_id = $2`,
      [id, companyId]
    );

    if (orderRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
      return;
    }

    const order = orderRes.rows[0];
    assertStoreScope(req, order.store_id);

    const itemsRes = await pool.query(
      `SELECT oi.id, oi.product_id, oi.quantity,
              oi.unit_price::text AS unit_price,
              oi.subtotal::text AS subtotal,
              oi.unit_cost_snapshot::text AS unit_cost_snapshot,
              p.name AS product_name, p.barcode
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = $1
       ORDER BY oi.created_at ASC`,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...order,
        subtotal: parseInt(order.subtotal, 10),
        tax_rate_bps: Number(order.tax_rate_bps || 0),
        tax_amount: parseInt(order.tax_amount, 10),
        total_amount: parseInt(order.total_amount, 10),
        total_cogs: parseInt(order.total_cogs, 10),
        payment_amount: parseInt(order.payment_amount, 10),
        change_amount: parseInt(order.change_amount, 10),
        items: itemsRes.rows.map((item) => ({
          ...item,
          unit_price: parseInt(item.unit_price, 10),
          subtotal: parseInt(item.subtotal, 10),
          unit_cost_snapshot: parseInt(item.unit_cost_snapshot, 10),
        })),
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[OrderController.getOrderById] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail pesanan' });
  }
}

export async function voidOrder(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { reason, items, order_items, item_ids } = req.body || {};

  if (items !== undefined || order_items !== undefined || item_ids !== undefined) {
    res.status(400).json({
      success: false,
      message: 'Pembatalan parsial (partial void) tidak diizinkan. Void harus membatalkan seluruh pesanan.',
    });
    return;
  }

  try {
    const result = await voidOrderInService({
      companyId,
      userId: req.user!.userId,
      orderId: id,
      reason,
    });

    res.json({
      success: true,
      message: `Pesanan #${result.invoiceNumber} berhasil dibatalkan (VOIDED). Stok persediaan telah dikembalikan.`,
      data: {
        id: result.id,
        status: result.status,
        void_reason: result.voidReason,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[OrderController.voidOrder] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}
