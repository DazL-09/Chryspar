import { Request, Response } from 'express';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { applyMovingAverageRestock, recordStockAdjustment } from '../services/inventoryService';
import { HttpError } from '../utils/httpError';

export async function getSummaryReport(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeIdParam = (req.query.store_id as string) || req.user!.storeId;
  const startDate = (req.query.from as string) || (req.query.start_date as string);
  const endDate = (req.query.to as string) || (req.query.end_date as string);

  try {
    // ADR-003 & T-REP-02: Verify store ownership if store_id is specified
    if (storeIdParam) {
      const storeCheck = await pool.query(
        'SELECT id, name FROM stores WHERE id = $1 AND company_id = $2',
        [storeIdParam, companyId]
      );
      if (storeCheck.rows.length === 0) {
        res.status(404).json({ success: false, message: 'Toko (Store) tidak ditemukan atau tidak memiliki akses' });
        return;
      }
    }

    let salesQuery = `
      SELECT COALESCE(SUM(total_amount), 0)::text AS total_sales,
             COALESCE(SUM(total_cogs), 0)::text AS total_cogs,
             COUNT(id)::text AS order_count
      FROM orders
      WHERE company_id = $1 AND status = 'COMPLETED'
    `;
    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeIdParam) {
      salesQuery += ` AND store_id = $${paramIndex}`;
      params.push(storeIdParam);
      paramIndex++;
    }

    if (startDate) {
      salesQuery += ` AND created_at >= $${paramIndex}`;
      params.push(startDate);
      paramIndex++;
    }

    if (endDate) {
      salesQuery += ` AND created_at <= $${paramIndex}`;
      params.push(endDate);
      paramIndex++;
    }

    const salesRes = await pool.query(salesQuery, params);
    const grossSales = parseInt(salesRes.rows[0].total_sales, 10);
    const totalCogs = parseInt(salesRes.rows[0].total_cogs, 10);
    const orderCount = parseInt(salesRes.rows[0].order_count, 10);
    const grossProfit = grossSales - totalCogs;
    const profitMarginPct = grossSales > 0 ? Number(((grossProfit / grossSales) * 100).toFixed(1)) : 0;

    // Payment methods breakdown
    let pmQuery = `
      SELECT payment_method,
             COUNT(id) AS count,
             COALESCE(SUM(total_amount), 0)::text AS total
      FROM orders
      WHERE company_id = $1 AND status = 'COMPLETED'
    `;
    const pmParams: any[] = [companyId];
    let pmIndex = 2;
    if (storeIdParam) {
      pmQuery += ` AND store_id = $${pmIndex}`;
      pmParams.push(storeIdParam);
      pmIndex++;
    }
    if (startDate) {
      pmQuery += ` AND created_at >= $${pmIndex}`;
      pmParams.push(startDate);
      pmIndex++;
    }
    if (endDate) {
      pmQuery += ` AND created_at <= $${pmIndex}`;
      pmParams.push(endDate);
      pmIndex++;
    }
    pmQuery += ` GROUP BY payment_method`;
    const pmRes = await pool.query(pmQuery, pmParams);

    // Top selling SKUs
    let topQuery = `
      SELECT p.id, p.name AS product_name, p.barcode,
             COALESCE(SUM(oi.quantity), 0)::text AS total_quantity,
             COALESCE(SUM(oi.subtotal), 0)::text AS total_revenue
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_id
      WHERE o.company_id = $1 AND o.status = 'COMPLETED'
    `;
    const topParams: any[] = [companyId];
    let topIndex = 2;
    if (storeIdParam) {
      topQuery += ` AND o.store_id = $${topIndex}`;
      topParams.push(storeIdParam);
      topIndex++;
    }
    if (startDate) {
      topQuery += ` AND o.created_at >= $${topIndex}`;
      topParams.push(startDate);
      topIndex++;
    }
    if (endDate) {
      topQuery += ` AND o.created_at <= $${topIndex}`;
      topParams.push(endDate);
      topIndex++;
    }
    topQuery += ` GROUP BY p.id, p.name, p.barcode ORDER BY SUM(oi.quantity) DESC LIMIT 5`;
    const topRes = await pool.query(topQuery, topParams);

    // Shifts variance summary
    let varQuery = `
      SELECT COALESCE(SUM(variance), 0)::text AS total_variance,
             COUNT(id) AS closed_shifts_count
      FROM cash_shifts
      WHERE company_id = $1 AND status = 'CLOSED'
    `;
    const varParams: any[] = [companyId];
    if (storeIdParam) {
      varQuery += ` AND store_id = $2`;
      varParams.push(storeIdParam);
    }
    const varRes = await pool.query(varQuery, varParams);

    // Negative stock orders count
    const needsReviewQuery = storeIdParam
      ? `SELECT COUNT(id) AS count FROM orders WHERE company_id = $1 AND store_id = $2 AND needs_review = true`
      : `SELECT COUNT(id) AS count FROM orders WHERE company_id = $1 AND needs_review = true`;
    const needsReviewCountRes = await pool.query(
      needsReviewQuery,
      storeIdParam ? [companyId, storeIdParam] : [companyId]
    );

    const cashTotal = pmRes.rows
      .filter((r) => r.payment_method === 'CASH')
      .reduce((sum, r) => sum + parseInt(r.total, 10), 0);
    const qrisTotal = pmRes.rows
      .filter((r) => r.payment_method === 'QRIS')
      .reduce((sum, r) => sum + parseInt(r.total, 10), 0);
    const pmGrandTotal = cashTotal + qrisTotal;

    res.json({
      success: true,
      data: {
        gross_sales: grossSales,
        totalSales: grossSales,
        total_cogs: totalCogs,
        totalCogs: totalCogs,
        gross_profit: grossProfit,
        grossProfit: grossProfit,
        profit_margin_pct: profitMarginPct,
        profitMarginPct: profitMarginPct,
        total_orders: orderCount,
        orderCount: orderCount,
        averageOrderValue: orderCount > 0 ? Math.round(grossSales / orderCount) : 0,
        totalVariance: parseInt(varRes.rows[0].total_variance, 10),
        closedShiftsCount: parseInt(varRes.rows[0].closed_shifts_count, 10),
        needsReviewCount: parseInt(needsReviewCountRes.rows[0].count, 10),
        payment_ratio: {
          cash_total: cashTotal,
          qris_total: qrisTotal,
          cash_pct: pmGrandTotal > 0 ? Number(((cashTotal / pmGrandTotal) * 100).toFixed(1)) : 0,
          qris_pct: pmGrandTotal > 0 ? Number(((qrisTotal / pmGrandTotal) * 100).toFixed(1)) : 0,
        },
        paymentMethods: pmRes.rows.map((r) => {
          const total = parseInt(r.total, 10);
          return {
            method: r.payment_method,
            count: parseInt(r.count, 10),
            total,
            percentage: grossSales > 0 ? Number(((total / grossSales) * 100).toFixed(1)) : 0,
          };
        }),
        topSellingProducts: topRes.rows.map((r) => ({
          id: r.id,
          product_name: r.product_name,
          barcode: r.barcode,
          total_quantity: parseInt(r.total_quantity, 10),
          total_revenue: parseInt(r.total_revenue, 10),
        })),
      },
    });
  } catch (error: any) {
    console.error('[ReportController.getSummaryReport] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data laporan ringkasan' });
  }
}

export async function getNeedsReviewOrders(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  try {
    const ordersRes = await pool.query(
      `SELECT o.id, o.store_id, o.invoice_number, o.total_amount::text AS total_amount,
              o.payment_method, o.status, o.created_at,
              s.name AS store_name,
              u.name AS cashier_name
       FROM orders o
       JOIN stores s ON s.id = o.store_id
       LEFT JOIN users u ON u.id = o.cashier_id
       WHERE o.company_id = $1 AND o.needs_review = true
       ORDER BY o.created_at DESC`,
      [companyId]
    );

    // For each order, fetch items and current inventory stock scoped strictly to o.store_id
    const ordersWithItems = [];
    for (const order of ordersRes.rows) {
      const itemsRes = await pool.query(
        `SELECT oi.id, oi.product_id, oi.quantity, oi.unit_price::text AS unit_price,
                p.name AS product_name, p.barcode, p.min_stock,
                COALESCE(psc.average_cost::text, '0') AS average_cost,
                COALESCE((
                  SELECT SUM(il.quantity)
                  FROM inventory_ledger il
                  WHERE il.product_id = oi.product_id AND il.store_id = $2
                ), 0) AS current_stock
         FROM order_items oi
         JOIN products p ON p.id = oi.product_id
         LEFT JOIN product_store_costs psc ON psc.product_id = oi.product_id AND psc.store_id = $2
         WHERE oi.order_id = $1`,
        [order.id, order.store_id]
      );

      ordersWithItems.push({
        ...order,
        total_amount: parseInt(order.total_amount, 10),
        items: itemsRes.rows.map((item) => ({
          ...item,
          unit_price: parseInt(item.unit_price, 10),
          min_stock: parseInt(item.min_stock, 10),
          average_cost: parseInt(item.average_cost, 10),
          current_stock: parseInt(item.current_stock, 10),
        })),
      });
    }

    res.json({
      success: true,
      data: ordersWithItems,
    });
  } catch (error: any) {
    console.error('[ReportController.getNeedsReviewOrders] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data review stok minus' });
  }
}

export async function resolveNeedsReviewOrder(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const userId = req.user!.userId;
  const { orderId } = req.params;
  const { action, reason, items } = req.body || {};

  const resolutionType = (action || 'ACKNOWLEDGE').toUpperCase();
  if (!['ADJUSTMENT', 'RESTOCK', 'ACKNOWLEDGE'].includes(resolutionType)) {
    res.status(400).json({ success: false, message: 'Tipe resolusi tidak valid (ADJUSTMENT, RESTOCK, ACKNOWLEDGE)' });
    return;
  }

  try {
    const { invoiceNumber, appliedMutations } = await withTransaction(async (client) => {
      const orderRes = await client.query(
        `SELECT id, store_id, invoice_number, needs_review
         FROM orders
         WHERE id = $1 AND company_id = $2
         FOR UPDATE`,
        [orderId, companyId]
      );

      if (orderRes.rows.length === 0) {
        throw new HttpError(404, 'Order tidak ditemukan');
      }

      const order = orderRes.rows[0];
      if (!order.needs_review) {
        throw new HttpError(400, 'Order ini sudah direkonsiliasi sebelumnya');
      }

      const mutations: any[] = [];
      if (Array.isArray(items) && items.length > 0) {
        for (const item of items) {
          if (!item.product_id) continue;

          if (resolutionType === 'RESTOCK' && Number(item.quantity) > 0) {
            const restockRes = await applyMovingAverageRestock(
              {
                companyId,
                storeId: order.store_id,
                productId: item.product_id,
                quantity: parseInt(item.quantity, 10),
                unitCost: Math.max(0, Math.round(Number(item.unit_cost) || 0)),
                userId,
                notes: item.reason || reason || `Restock resolusi Needs Review (${order.invoice_number})`,
              },
              client
            );
            mutations.push({ type: 'RESTOCK', product_id: item.product_id, ...restockRes });
          } else if (item.actual_quantity !== undefined || item.quantity_change !== undefined) {
            const adjRes = await recordStockAdjustment(
              {
                companyId,
                storeId: order.store_id,
                productId: item.product_id,
                actualQuantity: item.actual_quantity !== undefined ? parseInt(item.actual_quantity, 10) : undefined,
                quantityChange: item.quantity_change !== undefined ? parseInt(item.quantity_change, 10) : undefined,
                userId,
                reason: item.reason || reason || `Stock opname resolusi Needs Review (${order.invoice_number})`,
              },
              client
            );
            mutations.push({ type: 'ADJUSTMENT', product_id: item.product_id, ...adjRes });
          }
        }
      }

      await client.query(
        `UPDATE orders SET needs_review = false WHERE id = $1 AND company_id = $2`,
        [orderId, companyId]
      );

      await recordAuditLog(
        {
          companyId,
          userId,
          action: 'RESOLVE_NEEDS_REVIEW',
          entity: 'ORDERS',
          entityId: orderId,
          details: {
            store_id: order.store_id,
            invoice_number: order.invoice_number,
            resolution_type: resolutionType,
            reason: reason || 'Rekonsiliasi anomali stok selesai',
            mutations,
          },
        },
        client
      );

      return { invoiceNumber: order.invoice_number, appliedMutations: mutations };
    });

    res.json({
      success: true,
      message: `Anomali order ${invoiceNumber} berhasil diselesaikan`,
      data: {
        order_id: orderId,
        needs_review: false,
        mutations: appliedMutations,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ReportController.resolveNeedsReviewOrder] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export { getAuditLogs } from './auditController';
