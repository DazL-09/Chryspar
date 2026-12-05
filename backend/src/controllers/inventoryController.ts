import { Request, Response } from 'express';
import { pool } from '../config/db';
import {
  applyMovingAverageRestock,
  getStoreInventoryStock,
  recordStockAdjustment,
} from '../services/inventoryService';

async function resolveTargetStore(
  companyId: string,
  userStoreId: string | null | undefined,
  requestedStoreId?: string
): Promise<{ storeId: string | null; forbidden: boolean }> {
  const candidate = requestedStoreId || userStoreId || '';
  if (!candidate) {
    // Fallback to company's default store if Owner has no storeId in token
    const defRes = await pool.query(
      'SELECT id FROM stores WHERE company_id = $1 ORDER BY is_default DESC, created_at ASC LIMIT 1',
      [companyId]
    );
    return { storeId: defRes.rows[0]?.id || null, forbidden: false };
  }

  const storeRes = await pool.query(
    'SELECT id FROM stores WHERE id = $1 AND company_id = $2',
    [candidate, companyId]
  );
  if (storeRes.rows.length === 0) {
    return { storeId: null, forbidden: true };
  }
  return { storeId: storeRes.rows[0].id, forbidden: false };
}

export async function getStock(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const requestedStoreId = (req.query.store_id as string | undefined)?.trim();
  const updatedSince = (req.query.updated_since as string | undefined)?.trim();

  if (updatedSince && isNaN(Date.parse(updatedSince))) {
    res.status(400).json({ success: false, message: 'Parameter updated_since tidak valid (gunakan ISO-8601)' });
    return;
  }

  try {
    const { storeId, forbidden } = await resolveTargetStore(companyId, req.user!.storeId, requestedStoreId);
    if (forbidden) {
      res.status(404).json({ success: false, message: 'Toko (Store) tidak ditemukan atau tidak memiliki akses' });
      return;
    }
    if (!storeId) {
      res.status(400).json({ success: false, message: 'ID Toko (Store) tidak valid atau tidak ditemukan' });
      return;
    }

    const items = await getStoreInventoryStock({ companyId, storeId, updatedSince });
    const lowStockAlerts = items.filter((i) => i.is_active && i.low_stock_alert);

    res.json({
      success: true,
      data: items,
      meta: {
        store_id: storeId,
        total_items: items.length,
        low_stock_count: lowStockAlerts.length,
      },
    });
  } catch (error: any) {
    console.error('[InventoryController.getStock] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data stok inventori' });
  }
}

export async function restockInventory(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { product_id, store_id, quantity, unit_cost, notes } = req.body;

  if (!product_id) {
    res.status(400).json({ success: false, message: 'product_id wajib diisi' });
    return;
  }

  const qty = parseInt(quantity, 10);
  const cost = Math.max(0, Math.round(Number(unit_cost) || 0));
  if (isNaN(qty) || qty <= 0) {
    res.status(400).json({ success: false, message: 'Jumlah restock harus lebih dari 0' });
    return;
  }

  const { storeId, forbidden } = await resolveTargetStore(companyId, req.user!.storeId, store_id);
  if (forbidden) {
    res.status(404).json({ success: false, message: 'Toko (Store) tidak ditemukan atau tidak memiliki akses' });
    return;
  }
  if (!storeId) {
    res.status(400).json({ success: false, message: 'ID Toko (Store) tidak valid atau tidak ditemukan' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const prodRes = await client.query(
      'SELECT id, name FROM products WHERE id = $1 AND company_id = $2 AND is_active = true',
      [product_id, companyId]
    );
    if (prodRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
      return;
    }

    const result = await applyMovingAverageRestock(
      {
        companyId,
        storeId,
        productId: product_id,
        quantity: qty,
        unitCost: cost,
        userId: req.user!.userId,
        notes: notes || 'Restock manual via API Inventori',
      },
      client
    );

    await client.query('COMMIT');

    res.json({
      success: true,
      message: 'Stok berhasil ditambahkan',
      data: {
        product_id,
        store_id: storeId,
        new_stock: result.newStock,
        average_cost: result.newAvgCost,
      },
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('[InventoryController.restockInventory] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal melakukan restock: ' + error.message });
  } finally {
    client.release();
  }
}

export async function adjustInventory(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { product_id, store_id, actual_quantity, quantity_change, reason, notes } = req.body;

  if (!product_id) {
    res.status(400).json({ success: false, message: 'product_id wajib diisi' });
    return;
  }

  const hasActual = actual_quantity !== undefined && actual_quantity !== null && actual_quantity !== '';
  const hasDelta = quantity_change !== undefined && quantity_change !== null && quantity_change !== '';
  if (!hasActual && !hasDelta) {
    res.status(400).json({ success: false, message: 'actual_quantity atau quantity_change wajib diisi' });
    return;
  }

  const parsedActual = hasActual ? parseInt(actual_quantity, 10) : undefined;
  const parsedDelta = hasDelta ? parseInt(quantity_change, 10) : undefined;

  if (parsedActual !== undefined && (isNaN(parsedActual) || parsedActual < 0)) {
    res.status(400).json({ success: false, message: 'actual_quantity harus bilangan non-negatif' });
    return;
  }
  if (parsedDelta !== undefined && isNaN(parsedDelta)) {
    res.status(400).json({ success: false, message: 'quantity_change harus berupa angka bulat' });
    return;
  }

  const { storeId, forbidden } = await resolveTargetStore(companyId, req.user!.storeId, store_id);
  if (forbidden) {
    res.status(404).json({ success: false, message: 'Toko (Store) tidak ditemukan atau tidak memiliki akses' });
    return;
  }
  if (!storeId) {
    res.status(400).json({ success: false, message: 'ID Toko (Store) tidak valid atau tidak ditemukan' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const prodRes = await client.query(
      'SELECT id, name FROM products WHERE id = $1 AND company_id = $2 AND is_active = true',
      [product_id, companyId]
    );
    if (prodRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
      return;
    }

    const result = await recordStockAdjustment(
      {
        companyId,
        storeId,
        productId: product_id,
        actualQuantity: parsedActual,
        quantityChange: parsedDelta,
        userId: req.user!.userId,
        reason: reason || notes,
      },
      client
    );

    await client.query('COMMIT');

    res.json({
      success: true,
      message: `Penyesuaian stok berhasil disimpan (Stok lama: ${result.oldStock}, Stok baru: ${result.newStock}).`,
      data: {
        product_id,
        store_id: storeId,
        ...result,
      },
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('[InventoryController.adjustInventory] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal melakukan penyesuaian stok: ' + error.message });
  } finally {
    client.release();
  }
}
