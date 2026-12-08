import { Request, Response } from 'express';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { recordLedgerMutation } from '../services/inventoryService';
import { reconcileShift, calculateShiftCashSales } from '../services/shiftService';

export async function getOrders(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeId = req.query.store_id as string || req.user!.storeId;
  const shiftId = req.query.shift_id as string;
  const status = req.query.status as string;
  const needsReview = req.query.needs_review as string;
  const from = req.query.from as string;
  const to = req.query.to as string;
  const search = (req.query.search as string || '').trim().toLowerCase();

  try {
    let queryText = `
      SELECT o.id, o.company_id, o.store_id, o.cashier_id, o.shift_id, o.device_id,
             o.invoice_number, o.total_amount::text AS total_amount,
             o.total_cogs::text AS total_cogs,
             o.payment_method, o.payment_amount::text AS payment_amount,
             o.change_amount::text AS change_amount,
             o.qris_proof_url,
             o.status, o.needs_review, o.void_reason, o.void_at, o.created_at,
             s.name AS store_name,
             u.name AS cashier_name,
             uv.name AS void_by_name,
             (SELECT COUNT(oi.id) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
      FROM orders o
      JOIN stores s ON s.id = o.store_id
      LEFT JOIN users u ON u.id = o.cashier_id
      LEFT JOIN users uv ON uv.id = o.void_by
      WHERE o.company_id = $1
    `;

    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeId) {
      queryText += ` AND o.store_id = $${paramIndex}`;
      params.push(storeId);
      paramIndex++;
    }

    if (shiftId) {
      queryText += ` AND o.shift_id = $${paramIndex}`;
      params.push(shiftId);
      paramIndex++;
    }

    if (status) {
      queryText += ` AND o.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (needsReview === 'true') {
      queryText += ` AND o.needs_review = true`;
    } else if (needsReview === 'false') {
      queryText += ` AND o.needs_review = false`;
    }

    if (from) {
      queryText += ` AND o.created_at >= $${paramIndex}`;
      params.push(from);
      paramIndex++;
    }

    if (to) {
      queryText += ` AND o.created_at <= $${paramIndex}`;
      params.push(to);
      paramIndex++;
    }

    if (search) {
      queryText += ` AND (LOWER(o.invoice_number) LIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    queryText += ` ORDER BY o.created_at DESC`;

    const result = await pool.query(queryText, params);

    res.json({
      success: true,
      data: result.rows.map((r) => ({
        ...r,
        total_amount: parseInt(r.total_amount, 10),
        total_cogs: parseInt(r.total_cogs, 10),
        payment_amount: parseInt(r.payment_amount, 10),
        change_amount: parseInt(r.change_amount, 10),
        item_count: parseInt(r.item_count, 10),
      })),
    });
  } catch (error: any) {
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
              o.invoice_number, o.total_amount::text AS total_amount,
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
    console.error('[OrderController.getOrderById] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail pesanan' });
  }
}

export async function voidOrder(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { reason, items, order_items, item_ids } = req.body || {};

  // Full-order reversal only: reject any partial void payload
  if (items !== undefined || order_items !== undefined || item_ids !== undefined) {
    res.status(400).json({
      success: false,
      message: 'Pembatalan parsial (partial void) tidak diizinkan. Void harus membatalkan seluruh pesanan.',
    });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Fetch Order and lock row
    const orderRes = await client.query(
      `SELECT id, store_id, shift_id, invoice_number, status, total_amount, payment_method
       FROM orders
       WHERE id = $1 AND company_id = $2
       FOR UPDATE`,
      [id, companyId]
    );

    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
      return;
    }

    const order = orderRes.rows[0];

    if (order.status === 'VOID' || order.status === 'VOIDED') {
      await client.query('ROLLBACK');
      res.status(400).json({ success: false, message: 'Pesanan sudah dibatalkan sebelumnya' });
      return;
    }

    // 1b. Reject void if associated Cash Shift is CLOSED
    let openShiftRow: { id: string; start_cash: string } | null = null;
    if (order.shift_id) {
      const shiftCheck = await client.query(
        'SELECT id, start_cash, status FROM cash_shifts WHERE id = $1 FOR UPDATE',
        [order.shift_id]
      );
      if (shiftCheck.rows.length > 0) {
        const shiftRow = shiftCheck.rows[0];
        if (shiftRow.status === 'CLOSED') {
          await client.query('ROLLBACK');
          res.status(409).json({
            success: false,
            message: 'Tidak dapat membatalkan pesanan pada shift kasir yang sudah ditutup (CLOSED)',
          });
          return;
        }
        openShiftRow = shiftRow;
      }
    }

    const voidReason = reason || 'Dibatalkan oleh Owner';

    // 2. Fetch order items
    const itemsRes = await client.query(
      `SELECT product_id, quantity, unit_cost_snapshot
       FROM order_items
       WHERE order_id = $1`,
      [id]
    );

    // 3. Mark status as VOIDED
    await client.query(
      `UPDATE orders
       SET status = 'VOIDED',
           void_reason = $1,
           void_by = $2,
           void_at = NOW()
       WHERE id = $3`,
      [voidReason, req.user!.userId, id]
    );

    // 4. Insert VOID_REVERSAL into inventory_ledger (ADR-004 & Tahap 4)
    const stockReversalEntries: Array<{
      ledger_id: string;
      product_id: string;
      quantity: number;
      unit_cost: number;
    }> = [];
    for (const item of itemsRes.rows) {
      const qty = parseInt(item.quantity, 10);
      const cost = parseInt(item.unit_cost_snapshot, 10);

      const ledgerId = await recordLedgerMutation(
        {
          companyId,
          storeId: order.store_id,
          productId: item.product_id,
          changeType: 'VOID_REVERSAL',
          quantity: qty, // positive quantity to restore stock
          unitCost: cost,
          referenceId: id,
          userId: req.user!.userId,
          notes: `Void pembalik transaksi pesanan #${order.invoice_number}`,
        },
        client
      );
      stockReversalEntries.push({
        ledger_id: ledgerId,
        product_id: item.product_id,
        quantity: qty,
        unit_cost: cost,
      });
    }

    // 5. Audit Log (ADR-002, VOID_ORDER)
    await recordAuditLog(
      {
        companyId,
        userId: req.user!.userId,
        action: 'VOID_ORDER',
        entity: 'ORDERS',
        entityId: id,
        details: {
          order_id: id,
          invoice_number: order.invoice_number,
          reason: voidReason,
          reversed_total: parseInt(order.total_amount, 10),
          stock_reversal_entries: stockReversalEntries,
        },
      },
      client
    );

    // 6. Update open Shift expected_cash for CASH orders
    if (openShiftRow && order.payment_method === 'CASH') {
      const activeCashSales = await calculateShiftCashSales(openShiftRow.id, client);
      const startCash = parseInt(openShiftRow.start_cash, 10);
      await client.query(
        'UPDATE cash_shifts SET expected_cash = $1 WHERE id = $2',
        [startCash + activeCashSales, openShiftRow.id]
      );
    }

    await client.query('COMMIT');

    res.json({
      success: true,
      message: `Pesanan #${order.invoice_number} berhasil dibatalkan (VOIDED). Stok persediaan telah dikembalikan.`,
      data: {
        id,
        status: 'VOIDED',
        void_reason: voidReason,
      },
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('[OrderController.voidOrder] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  } finally {
    client.release();
  }
}
