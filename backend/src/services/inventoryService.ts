import { PoolClient } from 'pg';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from './auditService';
import { resolveStoreForCompany } from './storeService';
import { HttpError } from '../utils/httpError';

export type InventoryChangeType = 'SALE' | 'RESTOCK' | 'ADJUSTMENT' | 'VOID_REVERSAL';

export interface LedgerMutationParams {
  companyId: string;
  storeId: string;
  productId: string;
  changeType: InventoryChangeType;
  quantity: number;
  unitCost?: number;
  referenceId?: string | null;
  userId?: string | null;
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
  const orderId =
    (params.changeType === 'SALE' || params.changeType === 'VOID_REVERSAL') && params.referenceId
      ? params.referenceId
      : null;
  const res = await db.query(
    `INSERT INTO inventory_ledger (
       company_id, store_id, product_id, change_type, quantity, unit_cost, reference_id, order_id, user_id, notes
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      params.companyId,
      params.storeId,
      params.productId,
      params.changeType,
      params.quantity,
      Math.max(0, params.unitCost || 0),
      params.referenceId || null,
      orderId,
      params.userId || null,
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
    userId?: string | null;
    notes?: string | null;
  },
  client?: PoolClient
): Promise<{ newStock: number; newAvgCost: number }> {
  const db = client || pool;
  await db.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [params.productId]);
  const rawStock = await getCurrentStock(params.productId, params.storeId, client);
  const currentStock = Math.max(0, rawStock);
  const prevAvgCost = await getMovingAverageCost(params.productId, params.storeId, client);

  const newTotalForAvg = currentStock + params.quantity;
  const newAvgCost =
    newTotalForAvg > 0
      ? Math.round((currentStock * prevAvgCost + params.quantity * params.unitCost) / newTotalForAvg)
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
      userId: params.userId || null,
      notes: params.notes || 'Restock persediaan',
    },
    client
  );

  return { newStock: rawStock + params.quantity, newAvgCost };
}

export async function recordStockAdjustment(
  params: {
    companyId: string;
    storeId: string;
    productId: string;
    actualQuantity?: number;
    quantityChange?: number;
    userId: string;
    reason?: string | null;
    notes?: string | null;
  },
  client?: PoolClient
): Promise<{ oldStock: number; newStock: number; delta: number }> {
  const db = client || pool;
  await db.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [params.productId]);
  const currentStock = await getCurrentStock(params.productId, params.storeId, client);
  const targetStock =
    params.actualQuantity !== undefined
      ? params.actualQuantity
      : currentStock + (params.quantityChange ?? 0);
  if (targetStock < 0) {
    throw new HttpError(400, `Stok akhir tidak boleh negatif (stok saat ini ${currentStock}, target ${targetStock})`);
  }
  const delta = targetStock - currentStock;
  const reasonText = (params.reason || params.notes || '').trim() || `Penyesuaian stok fisik: ${currentStock} -> ${targetStock}`;

  if (delta !== 0) {
    await recordLedgerMutation(
      {
        companyId: params.companyId,
        storeId: params.storeId,
        productId: params.productId,
        changeType: 'ADJUSTMENT',
        quantity: delta,
        unitCost: await getMovingAverageCost(params.productId, params.storeId, client),
        userId: params.userId,
        notes: reasonText,
      },
      client
    );
  }

  await recordAuditLog(
    {
      companyId: params.companyId,
      userId: params.userId,
      action: 'STOCK_ADJUSTMENT',
      entity: 'PRODUCTS',
      entityId: params.productId,
      details: {
        store_id: params.storeId,
        old_stock: currentStock,
        new_stock: targetStock,
        delta,
        reason: reasonText,
        notes: reasonText,
      },
    },
    client
  );

  return {
    oldStock: currentStock,
    newStock: targetStock,
    delta,
  };
}

export interface StoreStockItem {
  product_id: string;
  store_id: string;
  name: string;
  barcode: string | null;
  category_id: string | null;
  selling_price: number;
  min_stock: number;
  current_stock: number;
  average_cost: number;
  low_stock_alert: boolean;
  is_active: boolean;
  updated_at: string;
}

export async function getStoreInventoryStock(params: {
  companyId: string;
  storeId: string;
  updatedSince?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: StoreStockItem[]; total?: number }> {
  const queryParams: any[] = [params.companyId, params.storeId];
  let updatedFilter = '';

  if (params.updatedSince) {
    queryParams.push(new Date(params.updatedSince).toISOString());
    updatedFilter = `
      AND (
        p.updated_at >= $3
        OR psc.updated_at >= $3
        OR EXISTS (
          SELECT 1 FROM inventory_ledger il_u
          WHERE il_u.product_id = p.id AND il_u.store_id = $2 AND il_u.created_at >= $3
        )
      )
    `;
  } else {
    updatedFilter = 'AND p.is_active = true';
  }

  const fromWhere = `
     FROM products p
     LEFT JOIN product_store_costs psc ON psc.product_id = p.id AND psc.store_id = $2
     WHERE p.company_id = $1
     ${updatedFilter}`;

  let total: number | undefined;
  const pageParams = [...queryParams];
  let limitClause = '';
  if (params.limit !== undefined) {
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total ${fromWhere}`, queryParams);
    total = parseInt(countRes.rows[0]?.total ?? '0', 10);
    pageParams.push(params.limit, params.offset ?? 0);
    limitClause = ` LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`;
  }

  const res = await pool.query(
    `SELECT p.id AS product_id,
            $2::uuid AS store_id,
            p.name,
            p.barcode,
            p.category_id,
            p.selling_price::text AS selling_price,
            p.min_stock,
            p.is_active,
            COALESCE(psc.average_cost::text, '0') AS average_cost,
            COALESCE((
              SELECT SUM(il.quantity)
              FROM inventory_ledger il
              WHERE il.product_id = p.id AND il.store_id = $2
            ), 0) AS current_stock,
            GREATEST(
              p.updated_at,
              COALESCE(psc.updated_at, p.updated_at),
              COALESCE((
                SELECT MAX(il_m.created_at)
                FROM inventory_ledger il_m
                WHERE il_m.product_id = p.id AND il_m.store_id = $2
              ), p.updated_at)
            ) AS updated_at
     ${fromWhere}
     ORDER BY p.name ASC${limitClause}`,
    pageParams
  );

  const items = res.rows.map((row) => {
    const currentStock = parseInt(row.current_stock, 10);
    const minStock = parseInt(row.min_stock, 10);
    return {
      product_id: row.product_id,
      store_id: row.store_id,
      name: row.name,
      barcode: row.barcode,
      category_id: row.category_id,
      selling_price: parseInt(row.selling_price, 10),
      min_stock: minStock,
      current_stock: currentStock,
      average_cost: parseInt(row.average_cost, 10),
      low_stock_alert: currentStock <= minStock,
      is_active: Boolean(row.is_active),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  });

  return { items, total };
}

async function resolveInventoryStore(companyId: string, requestedStoreId?: string | null): Promise<string> {
  const { storeId, forbidden } = await resolveStoreForCompany(companyId, requestedStoreId);
  if (forbidden) {
    throw new HttpError(404, 'Toko (Store) tidak ditemukan atau tidak memiliki akses');
  }
  if (!storeId) {
    throw new HttpError(400, 'ID Toko (Store) tidak valid atau tidak ditemukan');
  }
  return storeId;
}

async function assertActiveProduct(client: PoolClient, productId: string, companyId: string): Promise<void> {
  const prodRes = await client.query(
    'SELECT id FROM products WHERE id = $1 AND company_id = $2 AND is_active = true',
    [productId, companyId]
  );
  if (prodRes.rows.length === 0) {
    throw new HttpError(404, 'Produk tidak ditemukan');
  }
}

export async function getStockForCompany(params: {
  companyId: string;
  requestedStoreId?: string | null;
  updatedSince?: string;
  limit?: number;
  offset?: number;
}): Promise<{ storeId: string; items: StoreStockItem[]; total?: number }> {
  const storeId = await resolveInventoryStore(params.companyId, params.requestedStoreId);
  const { items, total } = await getStoreInventoryStock({
    companyId: params.companyId,
    storeId,
    updatedSince: params.updatedSince,
    limit: params.limit,
    offset: params.offset,
  });
  return { storeId, items, total };
}

export async function restockProductInStore(params: {
  companyId: string;
  requestedStoreId?: string | null;
  productId: string;
  quantity: number;
  unitCost: number;
  userId?: string | null;
  notes?: string | null;
}): Promise<{ productId: string; storeId: string; newStock: number; newAvgCost: number }> {
  const storeId = await resolveInventoryStore(params.companyId, params.requestedStoreId);
  return withTransaction(async (client) => {
    await assertActiveProduct(client, params.productId, params.companyId);
    const result = await applyMovingAverageRestock(
      {
        companyId: params.companyId,
        storeId,
        productId: params.productId,
        quantity: params.quantity,
        unitCost: params.unitCost,
        userId: params.userId,
        notes: params.notes,
      },
      client
    );
    return {
      productId: params.productId,
      storeId,
      newStock: result.newStock,
      newAvgCost: result.newAvgCost,
    };
  });
}

export async function adjustProductStockInStore(params: {
  companyId: string;
  requestedStoreId?: string | null;
  productId: string;
  actualQuantity?: number;
  quantityChange?: number;
  userId: string;
  reason?: string | null;
  notes?: string | null;
}): Promise<{ productId: string; storeId: string; oldStock: number; newStock: number; delta: number }> {
  const storeId = await resolveInventoryStore(params.companyId, params.requestedStoreId);
  return withTransaction(async (client) => {
    await assertActiveProduct(client, params.productId, params.companyId);
    const result = await recordStockAdjustment(
      {
        companyId: params.companyId,
        storeId,
        productId: params.productId,
        actualQuantity: params.actualQuantity,
        quantityChange: params.quantityChange,
        userId: params.userId,
        reason: params.reason,
        notes: params.notes,
      },
      client
    );
    return {
      productId: params.productId,
      storeId,
      ...result,
    };
  });
}
