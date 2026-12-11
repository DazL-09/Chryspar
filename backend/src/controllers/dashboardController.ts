import { Request, Response } from 'express';
import { pool } from '../config/db';
import { resolveStoreForCompany } from '../services/storeService';
import { getWibDayBounds } from '../utils/timezone';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getDashboardSummary(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const isManager = req.user!.role === 'MANAGER';
  const storeId = isManager ? req.user!.storeId || null : ((req.query.store_id as string) || '').trim() || null;

  if (isManager && !storeId) {
    res.status(403).json({ success: false, message: 'Manager tidak memiliki store assignment' });
    return;
  }

  if (storeId && !UUID_RE.test(storeId)) {
    res.status(400).json({ success: false, message: 'Parameter store_id tidak valid' });
    return;
  }

  try {
    if (storeId) {
      const { forbidden } = await resolveStoreForCompany(companyId, storeId);
      if (forbidden) {
        res.status(403).json({ success: false, message: 'Toko tidak ditemukan atau bukan milik akun ini' });
        return;
      }
    }

    const prodCountRes = await pool.query(
      'SELECT COUNT(id) AS count FROM products WHERE company_id = $1 AND is_active = true',
      [companyId]
    );
    const totalProducts = parseInt(prodCountRes.rows[0].count, 10);

    const staffCountRes = await pool.query(
      "SELECT COUNT(id) AS count FROM users WHERE company_id = $1 AND is_active = true AND role IN ('CASHIER', 'MANAGER') AND ($2::uuid IS NULL OR store_id = $2)",
      [companyId, storeId]
    );
    const totalStaff = parseInt(staffCountRes.rows[0].count, 10);

    const storeCountRes = await pool.query(
      'SELECT COUNT(id) AS count FROM stores WHERE company_id = $1 AND ($2::uuid IS NULL OR id = $2)',
      [companyId, storeId]
    );
    const totalStores = parseInt(storeCountRes.rows[0].count, 10);

    const { startIso: wibTodayStartIso } = getWibDayBounds();

    const todaySalesRes = await pool.query(
      `SELECT COALESCE(SUM(COALESCE(subtotal, total_amount - COALESCE(tax_amount, 0))), 0) AS total_sales,
              COALESCE(SUM(COALESCE(tax_amount, 0)), 0) AS total_tax,
              COUNT(id) AS order_count
       FROM orders
       WHERE company_id = $1 AND status = 'COMPLETED'
         AND ($2::uuid IS NULL OR store_id = $2)
         AND created_at >= $3::timestamptz`,
      [companyId, storeId, wibTodayStartIso]
    );
    const todaySales = parseInt(todaySalesRes.rows[0].total_sales, 10);
    const todayTax = parseInt(todaySalesRes.rows[0].total_tax, 10);
    const todayOrders = parseInt(todaySalesRes.rows[0].order_count, 10);

    const lowStockRes = await pool.query(
      `SELECT p.id, p.name, p.barcode, p.min_stock,
              COALESCE(SUM(il.quantity), 0) AS current_stock
       FROM products p
       LEFT JOIN inventory_ledger il ON il.product_id = p.id
         AND ($2::uuid IS NULL OR il.store_id = $2)
       WHERE p.company_id = $1 AND p.is_active = true
       GROUP BY p.id
       HAVING COALESCE(SUM(il.quantity), 0) <= p.min_stock
       ORDER BY current_stock ASC
       LIMIT 5`,
      [companyId, storeId]
    );

    const recentOrdersRes = await pool.query(
      `SELECT o.id, o.invoice_number, o.total_amount, o.payment_method, o.status, o.created_at,
              s.name AS store_name, u.name AS cashier_name
       FROM orders o
       JOIN stores s ON s.id = o.store_id
       LEFT JOIN users u ON u.id = o.cashier_id
       WHERE o.company_id = $1
         AND ($2::uuid IS NULL OR o.store_id = $2)
       ORDER BY o.created_at DESC
       LIMIT 5`,
      [companyId, storeId]
    );

    const pendingShiftsRes = await pool.query(
      `SELECT COUNT(id) AS count
       FROM cash_shifts
       WHERE company_id = $1
         AND ($2::uuid IS NULL OR store_id = $2)
         AND (status = 'OPEN' OR (variance IS NOT NULL AND variance <> 0))`,
      [companyId, storeId]
    );
    const pendingShiftsCount = parseInt(pendingShiftsRes.rows[0].count, 10);

    const needsReviewRes = await pool.query(
      `SELECT COUNT(id) AS count
       FROM orders
       WHERE company_id = $1
         AND needs_review = true
         AND ($2::uuid IS NULL OR store_id = $2)`,
      [companyId, storeId]
    );
    const needsReviewCount = parseInt(needsReviewRes.rows[0].count, 10);

    const trendRes = await pool.query(
      `WITH wib_today AS (
         SELECT (NOW() AT TIME ZONE 'Asia/Jakarta')::date AS today_wib
       )
       SELECT to_char(d::date, 'YYYY-MM-DD') AS date,
              COALESCE(SUM(o.total_amount), 0) AS total_sales,
              COUNT(o.id) AS order_count
       FROM wib_today,
            generate_series(wib_today.today_wib - INTERVAL '6 days', wib_today.today_wib, '1 day') AS d
       LEFT JOIN orders o
         ON o.company_id = $1
         AND o.status = 'COMPLETED'
         AND ($2::uuid IS NULL OR o.store_id = $2)
         AND o.created_at >= (d::date AT TIME ZONE 'Asia/Jakarta')
         AND o.created_at < ((d::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Jakarta')
       GROUP BY d::date
       ORDER BY d::date ASC`,
      [companyId, storeId]
    );

    const topProductRes = await pool.query(
      `SELECT p.name, SUM(oi.quantity) AS total_qty
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       WHERE o.company_id = $1
         AND o.status = 'COMPLETED'
         AND ($2::uuid IS NULL OR o.store_id = $2)
         AND o.created_at >= $3::timestamptz
       GROUP BY p.id, p.name
       ORDER BY total_qty DESC
       LIMIT 1`,
      [companyId, storeId, wibTodayStartIso]
    );
    const topProductToday = topProductRes.rows[0]
      ? {
          name: String(topProductRes.rows[0].name),
          qty: parseInt(topProductRes.rows[0].total_qty, 10),
        }
      : null;

    const lastSyncRes = await pool.query(
      `SELECT MAX(created_at) AS last_sync_at
       FROM orders
       WHERE company_id = $1
         AND ($2::uuid IS NULL OR store_id = $2)`,
      [companyId, storeId]
    );
    const lastSyncAt = lastSyncRes.rows[0]?.last_sync_at || null;

    res.json({
      success: true,
      data: {
        totalProducts,
        totalStaff,
        totalStores,
        todaySales,
        todayTax,
        todayOrders,
        pendingShiftsCount,
        needsReviewCount,
        topProductToday,
        lastSyncAt,
        salesTrend7Days: trendRes.rows.map(r => ({
          date: r.date,
          total_sales: parseInt(r.total_sales, 10),
          order_count: parseInt(r.order_count, 10),
        })),
        lowStockItems: lowStockRes.rows.map(r => ({
          ...r,
          current_stock: parseInt(r.current_stock, 10),
        })),
        recentOrders: recentOrdersRes.rows.map(r => ({
          ...r,
          total_amount: parseInt(r.total_amount, 10),
        })),
      },
    });
  } catch (error: any) {
    console.error('[DashboardController.getDashboardSummary] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data ringkasan dashboard' });
  }
}
