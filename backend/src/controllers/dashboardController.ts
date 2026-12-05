import { Request, Response } from 'express';
import { pool } from '../config/db';

export async function getDashboardSummary(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  try {
    // 1. Total active products
    const prodCountRes = await pool.query(
      'SELECT COUNT(id) AS count FROM products WHERE company_id = $1 AND is_active = true',
      [companyId]
    );
    const totalProducts = parseInt(prodCountRes.rows[0].count, 10);

    // 2. Total active staff (cashiers + managers)
    const staffCountRes = await pool.query(
      "SELECT COUNT(id) AS count FROM users WHERE company_id = $1 AND is_active = true AND role IN ('CASHIER', 'MANAGER')",
      [companyId]
    );
    const totalStaff = parseInt(staffCountRes.rows[0].count, 10);

    // 3. Total stores
    const storeCountRes = await pool.query(
      'SELECT COUNT(id) AS count FROM stores WHERE company_id = $1',
      [companyId]
    );
    const totalStores = parseInt(storeCountRes.rows[0].count, 10);

    // 4. Today's sales & order count
    const todaySalesRes = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0) AS total_sales,
              COUNT(id) AS order_count
       FROM orders
       WHERE company_id = $1 AND status = 'COMPLETED'
         AND created_at >= CURRENT_DATE`,
      [companyId]
    );
    const todaySales = parseInt(todaySalesRes.rows[0].total_sales, 10);
    const todayOrders = parseInt(todaySalesRes.rows[0].order_count, 10);

    // 5. Low stock alerts (products where ledger sum <= min_stock)
    const lowStockRes = await pool.query(
      `SELECT p.id, p.name, p.barcode, p.min_stock,
              COALESCE(SUM(il.quantity), 0) AS current_stock
       FROM products p
       LEFT JOIN inventory_ledger il ON il.product_id = p.id
       WHERE p.company_id = $1 AND p.is_active = true
       GROUP BY p.id
       HAVING COALESCE(SUM(il.quantity), 0) <= p.min_stock
       ORDER BY current_stock ASC
       LIMIT 5`,
      [companyId]
    );

    // 6. Recent orders
    const recentOrdersRes = await pool.query(
      `SELECT o.id, o.invoice_number, o.total_amount, o.payment_method, o.status, o.created_at,
              s.name AS store_name, u.name AS cashier_name
       FROM orders o
       JOIN stores s ON s.id = o.store_id
       LEFT JOIN users u ON u.id = o.cashier_id
       WHERE o.company_id = $1
       ORDER BY o.created_at DESC
       LIMIT 5`,
      [companyId]
    );

    res.json({
      success: true,
      data: {
        totalProducts,
        totalStaff,
        totalStores,
        todaySales,
        todayOrders,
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
