import { PoolClient } from 'pg';
import { pool } from '../config/db';

export type InventoryChangeType = 'SALE' | 'RESTOCK' | 'ADJUSTMENT' | 'VOID_REVERSAL';

export interface LedgerMutationParams {
  companyId: string;
  storeId: string;
  productId: string;
  changeType: InventoryChangeType;
  quantity: number;
  unitCost?: number;
  referenceId?: string | null;
  notes?: string | null;
}

export async function getCurrentStock(
  productId: string,
  storeId: string,
  client?: PoolClient
): Promise<number> {
  const db = client || pool;
  const res = await db.query(
    `SELECT COALESCE(SUM(quantity), 0) AS stock
     FROM inventory_ledger
     WHERE product_id = $1 AND store_id = $2`,
    [productId, storeId]
  );
  return parseInt(res.rows[0].stock, 10);
}

export async function getMovingAverageCost(
  productId: string,
  storeId: string,
  client?: PoolClient
): Promise<number> {
  const db = client || pool;
  const res = await db.query(
    `SELECT COALESCE(average_cost, 0) AS average_cost
     FROM product_store_costs
     WHERE product_id = $1 AND store_id = $2`,
    [productId, storeId]
  );
  if (res.rows.length === 0) return 0;
  return parseInt(res.rows[0].average_cost, 10);
}

export async function recordLedgerMutation(
  params: LedgerMutationParams,
  client?: PoolClient
): Promise<string> {
  const db = client || pool;
  const res = await db.query(
    `INSERT INTO inventory_ledger (
       company_id, store_id, product_id, change_type, quantity, unit_cost, reference_id, notes
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      params.companyId,
      params.storeId,
      params.productId,
      params.changeType,
      params.quantity,
      params.unitCost || 0,
      params.referenceId || null,
      params.notes || null,
    ]
  );
  return res.rows[0].id;
}

export async function hasNegativeStock(
  productId: string,
  storeId: string,
  client?: PoolClient
): Promise<boolean> {
  const stock = await getCurrentStock(productId, storeId, client);
  return stock < 0;
}

export async function applyMovingAverageRestock(
  params: {
    companyId: string;
    storeId: string;
    productId: string;
    quantity: number;
    unitCost: number;
    notes?: string | null;
  },
  client?: PoolClient
): Promise<{ newStock: number; newAvgCost: number }> {
  const db = client || pool;
  const currentStock = Math.max(0, await getCurrentStock(params.productId, params.storeId, client));
  const prevAvgCost = await getMovingAverageCost(params.productId, params.storeId, client);

  // Moving average formula: (currentStock * prevAvgCost + qty * cost) / (currentStock + qty)
  const newTotalStock = currentStock + params.quantity;
  const newAvgCost =
    newTotalStock > 0
      ? Math.round((currentStock * prevAvgCost + params.quantity * params.unitCost) / newTotalStock)
      : params.unitCost;

  await db.query(
    `INSERT INTO product_store_costs (company_id, store_id, product_id, average_cost, last_restock_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (store_id, product_id)
     DO UPDATE SET average_cost = EXCLUDED.average_cost, last_restock_at = NOW(), updated_at = NOW()`,
    [params.companyId, params.storeId, params.productId, newAvgCost]
  );

  await recordLedgerMutation(
    {
      companyId: params.companyId,
      storeId: params.storeId,
      productId: params.productId,
      changeType: 'RESTOCK',
      quantity: params.quantity,
      unitCost: params.unitCost,
      notes: params.notes || 'Restock persediaan',
    },
    client
  );

  return { newStock: newTotalStock, newAvgCost };
}

export async function recordStockAdjustment(
  params: {
    companyId: string;
    storeId: string;
    productId: string;
    actualQuantity: number;
    userId: string;
    notes?: string | null;
  },
  client?: PoolClient
): Promise<{ oldStock: number; newStock: number; delta: number }> {
  const db = client || pool;
  const currentStock = await getCurrentStock(params.productId, params.storeId, client);
  const delta = params.actualQuantity - currentStock;

  if (delta !== 0) {
    await recordLedgerMutation(
      {
        companyId: params.companyId,
        storeId: params.storeId,
        productId: params.productId,
        changeType: 'ADJUSTMENT',
        quantity: delta,
        unitCost: await getMovingAverageCost(params.productId, params.storeId, client),
        notes: params.notes || `Penyesuaian stok fisik: ${currentStock} -> ${params.actualQuantity}`,
      },
      client
    );
  }

  // Audit log for STOCK_ADJUSTMENT (Spec plan_antigravity.md:38)
  await db.query(
    `INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, details)
     VALUES ($1, $2, 'STOCK_ADJUSTMENT', 'PRODUCTS', $3, $4)`,
    [
      params.companyId,
      params.userId,
      params.productId,
      JSON.stringify({
        store_id: params.storeId,
        old_stock: currentStock,
        new_stock: params.actualQuantity,
        delta,
        notes: params.notes || null,
      }),
    ]
  );

  return {
    oldStock: currentStock,
    newStock: params.actualQuantity,
    delta,
  };
}
