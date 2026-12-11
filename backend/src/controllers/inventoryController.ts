import { Request, Response } from 'express';
import {
  adjustProductStockInStore,
  getStockForCompany,
  restockProductInStore,
} from '../services/inventoryService';
import { assertStoreScope } from '../services/storeService';
import { HttpError } from '../utils/httpError';

function handleControllerError(res: Response, context: string, error: any, fallbackMessage: string): void {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }
  console.error(`[${context}] Error:`, error);
  res.status(500).json({ success: false, message: fallbackMessage });
}

export async function getStock(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const requestedStoreId = (req.query.store_id as string | undefined)?.trim();
  const updatedSince = (req.query.updated_since as string | undefined)?.trim();

  if (updatedSince && isNaN(Date.parse(updatedSince))) {
    res.status(400).json({ success: false, message: 'Parameter updated_since tidak valid (gunakan ISO-8601)' });
    return;
  }

  const shouldPaginate = req.query.page !== undefined || req.query.page_size !== undefined;
  const page = Math.max(1, parseInt((req.query.page as string) || '1', 10) || 1);
  const pageSize = Math.min(500, Math.max(1, parseInt((req.query.page_size as string) || '100', 10) || 100));

  try {
    const scopedStoreId = assertStoreScope(req, requestedStoreId);
    const { storeId, items, total } = await getStockForCompany({
      companyId,
      requestedStoreId: scopedStoreId,
      updatedSince,
      limit: shouldPaginate ? pageSize : undefined,
      offset: shouldPaginate ? (page - 1) * pageSize : undefined,
    });
    const lowStockAlerts = items.filter((i) => i.is_active && i.low_stock_alert);

    res.json({
      success: true,
      data: items,
      meta: {
        store_id: storeId,
        total_items: total ?? items.length,
        low_stock_count: lowStockAlerts.length,
        ...(shouldPaginate
          ? {
              page,
              page_size: pageSize,
              total_pages: Math.max(1, Math.ceil((total ?? items.length) / pageSize)),
            }
          : {}),
      },
    });
  } catch (error: any) {
    handleControllerError(res, 'InventoryController.getStock', error, 'Gagal mengambil data stok inventori');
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

  try {
    const scopedStoreId = assertStoreScope(req, store_id);
    const result = await restockProductInStore({
      companyId,
      requestedStoreId: scopedStoreId,
      productId: product_id,
      quantity: qty,
      unitCost: cost,
      userId: req.user!.userId,
      notes: notes || 'Restock manual via API Inventori',
    });

    res.json({
      success: true,
      message: 'Stok berhasil ditambahkan',
      data: {
        product_id: result.productId,
        store_id: result.storeId,
        new_stock: result.newStock,
        average_cost: result.newAvgCost,
      },
    });
  } catch (error: any) {
    handleControllerError(res, 'InventoryController.restockInventory', error, 'Terjadi kesalahan internal server.');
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

  try {
    const scopedStoreId = assertStoreScope(req, store_id);
    const result = await adjustProductStockInStore({
      companyId,
      requestedStoreId: scopedStoreId,
      productId: product_id,
      actualQuantity: parsedActual,
      quantityChange: parsedDelta,
      userId: req.user!.userId,
      reason: reason || notes,
    });

    res.json({
      success: true,
      message: `Penyesuaian stok berhasil disimpan (Stok lama: ${result.oldStock}, Stok baru: ${result.newStock}).`,
      data: {
        product_id: result.productId,
        store_id: result.storeId,
        oldStock: result.oldStock,
        newStock: result.newStock,
        delta: result.delta,
      },
    });
  } catch (error: any) {
    handleControllerError(res, 'InventoryController.adjustInventory', error, 'Terjadi kesalahan internal server.');
  }
}
