import { withTransaction } from '../config/db';
import { HttpError } from '../utils/httpError';
import { recordAuditLog } from './auditService';
import { recordLedgerMutation } from './inventoryService';
import { calculateShiftCashSales } from './shiftService';

export interface VoidOrderResult {
  id: string;
  invoiceNumber: string;
  status: 'VOIDED';
  voidReason: string;
}

export async function voidOrder(params: {
  companyId: string;
  userId: string;
  orderId: string;
  reason?: string;
}): Promise<VoidOrderResult> {
  const { companyId, userId, orderId, reason } = params;

  return withTransaction(async (client) => {
    const orderRes = await client.query(
      `SELECT id, store_id, shift_id, invoice_number, status, total_amount, payment_method
       FROM orders
       WHERE id = $1 AND company_id = $2
       FOR UPDATE`,
      [orderId, companyId]
    );

    if (orderRes.rows.length === 0) {
      throw new HttpError(404, 'Pesanan tidak ditemukan');
    }

    const order = orderRes.rows[0];

    if (order.status === 'VOID' || order.status === 'VOIDED') {
      throw new HttpError(400, 'Pesanan sudah dibatalkan sebelumnya');
    }

    let openShiftRow: { id: string; start_cash: string } | null = null;
    if (order.shift_id) {
      const shiftCheck = await client.query(
        'SELECT id, start_cash, status FROM cash_shifts WHERE id = $1 FOR UPDATE',
        [order.shift_id]
      );
      if (shiftCheck.rows.length > 0) {
        const shiftRow = shiftCheck.rows[0];
        if (shiftRow.status === 'CLOSED') {
          throw new HttpError(409, 'Tidak dapat membatalkan pesanan pada shift kasir yang sudah ditutup (CLOSED)');
        }
        openShiftRow = shiftRow;
      }
    }

    const voidReason = reason || 'Dibatalkan oleh Owner';

    const itemsRes = await client.query(
      `SELECT product_id, quantity, unit_cost_snapshot
       FROM order_items
       WHERE order_id = $1`,
      [orderId]
    );

    await client.query(
      `UPDATE orders
       SET status = 'VOIDED',
           void_reason = $1,
           void_by = $2,
           void_at = NOW()
       WHERE id = $3`,
      [voidReason, userId, orderId]
    );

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
          quantity: qty,
          unitCost: cost,
          referenceId: orderId,
          userId,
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

    await recordAuditLog(
      {
        companyId,
        userId,
        action: 'VOID_ORDER',
        entity: 'ORDERS',
        entityId: orderId,
        details: {
          order_id: orderId,
          invoice_number: order.invoice_number,
          reason: voidReason,
          reversed_total: parseInt(order.total_amount, 10),
          stock_reversal_entries: stockReversalEntries,
        },
      },
      client
    );

    if (openShiftRow && order.payment_method === 'CASH') {
      const activeCashSales = await calculateShiftCashSales(openShiftRow.id, client);
      const startCash = parseInt(openShiftRow.start_cash, 10);
      await client.query(
        'UPDATE cash_shifts SET expected_cash = $1 WHERE id = $2',
        [startCash + activeCashSales, openShiftRow.id]
      );
    }

    return {
      id: orderId,
      invoiceNumber: order.invoice_number,
      status: 'VOIDED',
      voidReason,
    };
  });
}
