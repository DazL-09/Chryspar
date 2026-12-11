import { Request, Response } from 'express';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { applyMovingAverageRestock, recordStockAdjustment } from '../services/inventoryService';
import { assertStoreScope } from '../services/storeService';
import { HttpError } from '../utils/httpError';

function isDateOnlyParam(value: string): boolean {
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) && !isNaN(Date.parse(`${trimmed}T00:00:00Z`));
}

function buildDateBoundCondition(columnSql: string, direction: 'from' | 'to', paramIdx: number, rawValue: string): string {
  if (isDateOnlyParam(rawValue)) {
    return direction === 'from'
      ? `(${columnSql} AT TIME ZONE 'Asia/Jakarta') >= ($${paramIdx}::date)::timestamp`
      : `(${columnSql} AT TIME ZONE 'Asia/Jakarta') < (($${paramIdx}::date) + 1)::timestamp`;
  }
  return `${columnSql} ${direction === 'from' ? '>=' : '<='} $${paramIdx}`;
}

export function buildOrderFilterClause(opts: {
  companyId: string;
  storeId?: string | null;
  startDate?: string;
  endDate?: string;
  alias?: string;
}): { whereSql: string; params: any[] } {
  const prefix = opts.alias ? `${opts.alias}.` : '';
  const conditions = [`${prefix}company_id = $1`, `${prefix}status = 'COMPLETED'`];
  const params: any[] = [opts.companyId];
  let idx = 2;

  if (opts.storeId) {
    conditions.push(`${prefix}store_id = $${idx++}`);
    params.push(opts.storeId);
  }
  if (opts.startDate) {
    conditions.push(buildDateBoundCondition(`${prefix}created_at`, 'from', idx++, opts.startDate));
    params.push(opts.startDate);
  }
  if (opts.endDate) {
    conditions.push(buildDateBoundCondition(`${prefix}created_at`, 'to', idx++, opts.endDate));
    params.push(opts.endDate);
  }

  return { whereSql: conditions.join(' AND '), params };
}

export async function getSummaryReport(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const startDate = (req.query.from as string) || (req.query.start_date as string);
  const endDate = (req.query.to as string) || (req.query.end_date as string);

  try {
    const storeIdParam = assertStoreScope(req, req.query.store_id as string | undefined);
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

    const unaliasedFilter = buildOrderFilterClause({
      companyId,
      storeId: storeIdParam,
      startDate,
      endDate,
    });
    const aliasedFilter = buildOrderFilterClause({
      companyId,
      storeId: storeIdParam,
      startDate,
      endDate,
      alias: 'o',
    });

    const salesQuery = `
      SELECT COALESCE(SUM(COALESCE(subtotal, total_amount - COALESCE(tax_amount, 0))), 0)::text AS total_sales,
             COALESCE(SUM(COALESCE(tax_amount, 0)), 0)::text AS total_tax,
             COALESCE(SUM(total_cogs), 0)::text AS total_cogs,
             COUNT(id)::text AS order_count
      FROM orders
      WHERE ${unaliasedFilter.whereSql}
    `;
    const salesRes = await pool.query(salesQuery, unaliasedFilter.params);
    const grossSales = parseInt(salesRes.rows[0].total_sales, 10);
    const totalTax = parseInt(salesRes.rows[0].total_tax, 10);
    const totalCogs = parseInt(salesRes.rows[0].total_cogs, 10);
    const orderCount = parseInt(salesRes.rows[0].order_count, 10);
    const grossProfit = grossSales - totalCogs;
    const profitMarginPct = grossSales > 0 ? Number(((grossProfit / grossSales) * 100).toFixed(1)) : 0;

    const pmQuery = `
      SELECT payment_method,
             COUNT(id) AS count,
             COALESCE(SUM(total_amount), 0)::text AS total
      FROM orders
      WHERE ${unaliasedFilter.whereSql}
      GROUP BY payment_method
    `;
    const pmRes = await pool.query(pmQuery, unaliasedFilter.params);

    const topQuery = `
      SELECT p.id, p.name AS product_name, p.barcode,
             COALESCE(SUM(oi.quantity), 0)::text AS total_quantity,
             COALESCE(SUM(oi.subtotal), 0)::text AS total_revenue
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_id
      WHERE ${aliasedFilter.whereSql}
      GROUP BY p.id, p.name, p.barcode
      ORDER BY SUM(oi.quantity) DESC
      LIMIT 5
    `;
    const topRes = await pool.query(topQuery, aliasedFilter.params);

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
    if (startDate) {
      varQuery += ` AND ${buildDateBoundCondition('COALESCE(closed_at, opened_at)', 'from', varParams.length + 1, startDate)}`;
      varParams.push(startDate);
    }
    if (endDate) {
      varQuery += ` AND ${buildDateBoundCondition('COALESCE(closed_at, opened_at)', 'to', varParams.length + 1, endDate)}`;
      varParams.push(endDate);
    }
    const varRes = await pool.query(varQuery, varParams);

    const needsReviewQuery = storeIdParam
      ? `SELECT COUNT(id) AS count FROM orders WHERE company_id = $1 AND store_id = $2 AND needs_review = true`
      : `SELECT COUNT(id) AS count FROM orders WHERE company_id = $1 AND needs_review = true`;
    const needsReviewCountRes = await pool.query(
      needsReviewQuery,
      storeIdParam ? [companyId, storeIdParam] : [companyId]
    );

    const dailyTrendQuery = `
      SELECT to_char((created_at AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS date,
             COALESCE(SUM(COALESCE(subtotal, total_amount - COALESCE(tax_amount, 0))), 0)::text AS gross_sales,
             COALESCE(SUM(total_cogs), 0)::text AS total_cogs
      FROM orders
      WHERE ${unaliasedFilter.whereSql}
      GROUP BY (created_at AT TIME ZONE 'Asia/Jakarta')::date
      ORDER BY (created_at AT TIME ZONE 'Asia/Jakarta')::date ASC
    `;
    const dailyTrendRes = await pool.query(dailyTrendQuery, unaliasedFilter.params);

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
        total_tax: totalTax,
        totalTax: totalTax,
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
        dailyTrend: dailyTrendRes.rows.map((r) => {
          const daySales = parseInt(r.gross_sales, 10);
          const dayCogs = parseInt(r.total_cogs, 10);
          return {
            date: String(r.date),
            gross_sales: daySales,
            total_cogs: dayCogs,
            gross_profit: daySales - dayCogs,
          };
        }),
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ReportController.getSummaryReport] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data laporan ringkasan' });
  }
}

export async function getNeedsReviewOrders(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.page_size || '100'), 10) || 100));
  const offset = (page - 1) * pageSize;

  try {
    const scopedStoreId = assertStoreScope(req, req.query.store_id as string | undefined);
    const params: any[] = [companyId];
    let storeFilterSql = '';
    if (scopedStoreId) {
      params.push(scopedStoreId);
      storeFilterSql = ` AND o.store_id = $${params.length}`;
    }
    params.push(pageSize, offset);
    const ordersRes = await pool.query(
      `SELECT o.id, o.store_id, o.invoice_number, o.total_amount::text AS total_amount,
              o.payment_method, o.status, o.created_at,
              s.name AS store_name,
              u.name AS cashier_name
       FROM orders o
       JOIN stores s ON s.id = o.store_id
       LEFT JOIN users u ON u.id = o.cashier_id
       WHERE o.company_id = $1 AND o.needs_review = true${storeFilterSql}
       ORDER BY o.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    if (ordersRes.rows.length === 0) {
      res.json({
        success: true,
        data: [],
      });
      return;
    }

    const orderIds = ordersRes.rows.map((order) => order.id);
    const itemsRes = await pool.query(
      `WITH target_items AS (
         SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price::text AS unit_price,
                o.store_id
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.order_id = ANY($1::uuid[])
       ),
       stock_totals AS (
         SELECT il.product_id, il.store_id, SUM(il.quantity) AS current_stock
         FROM inventory_ledger il
         WHERE (il.product_id, il.store_id) IN (SELECT DISTINCT product_id, store_id FROM target_items)
         GROUP BY il.product_id, il.store_id
       )
       SELECT ti.id, ti.order_id, ti.product_id, ti.quantity, ti.unit_price,
              p.name AS product_name, p.barcode, p.min_stock,
              COALESCE(psc.average_cost::text, '0') AS average_cost,
              COALESCE(st.current_stock, 0)::text AS current_stock
       FROM target_items ti
       JOIN products p ON p.id = ti.product_id
       LEFT JOIN product_store_costs psc ON psc.product_id = ti.product_id AND psc.store_id = ti.store_id
       LEFT JOIN stock_totals st ON st.product_id = ti.product_id AND st.store_id = ti.store_id`,
      [orderIds]
    );

    const itemsByOrderId = new Map<string, any[]>();
    for (const item of itemsRes.rows) {
      const list = itemsByOrderId.get(item.order_id) || [];
      list.push({
        id: item.id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: parseInt(item.unit_price, 10),
        product_name: item.product_name,
        barcode: item.barcode,
        min_stock: parseInt(item.min_stock, 10),
        average_cost: parseInt(item.average_cost, 10),
        current_stock: parseInt(item.current_stock, 10),
      });
      itemsByOrderId.set(item.order_id, list);
    }

    const ordersWithItems = ordersRes.rows.map((order) => ({
      ...order,
      total_amount: parseInt(order.total_amount, 10),
      items: itemsByOrderId.get(order.id) || [],
    }));

    res.json({
      success: true,
      data: ordersWithItems,
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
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
      const scopedStoreId = assertStoreScope(req, order.store_id);
      if (scopedStoreId && order.store_id !== scopedStoreId) {
        throw new HttpError(403, 'Akses ditolak: order milik store lain');
      }
      if (!order.needs_review) {
        throw new HttpError(400, 'Order ini sudah direkonsiliasi sebelumnya');
      }

      const suppliedProductIds = Array.isArray(items)
        ? items.map((item: any) => (item?.product_id ? String(item.product_id) : '')).filter(Boolean)
        : [];
      if (suppliedProductIds.length > 0) {
        const orderItemsRes = await client.query(
          `SELECT DISTINCT product_id FROM order_items WHERE order_id = $1`,
          [orderId]
        );
        const orderProductIds = new Set(orderItemsRes.rows.map((r: any) => r.product_id));
        for (const pid of suppliedProductIds) {
          if (!orderProductIds.has(pid)) {
            throw new HttpError(400, `Produk ${pid} tidak ada pada order ini`);
          }
        }
        const productsRes = await client.query(
          `SELECT id FROM products WHERE id = ANY($1::uuid[]) AND company_id = $2`,
          [Array.from(new Set(suppliedProductIds)), companyId]
        );
        const companyProductIds = new Set(productsRes.rows.map((r: any) => r.id));
        for (const pid of suppliedProductIds) {
          if (!companyProductIds.has(pid)) {
            throw new HttpError(400, `Produk ${pid} tidak ditemukan pada company ini`);
          }
        }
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

      if ((resolutionType === 'RESTOCK' || resolutionType === 'ADJUSTMENT') && mutations.length === 0) {
        throw new HttpError(400, 'Tidak ada mutasi stok yang diterapkan untuk resolusi ini');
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
