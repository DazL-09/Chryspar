import { Request, Response } from 'express';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { adjustProductStockInStore, restockProductInStore } from '../services/inventoryService';
import { uploadMedia } from '../services/mediaService';
import { assertStoreScope, resolveStoreForCompany } from '../services/storeService';
import { HttpError } from '../utils/httpError';
import { toAbsoluteMediaUrl } from '../utils/mediaUrl';
import { handleMediaUploadError } from './mediaController';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PRODUCT_SORTS: Record<string, string> = {
  name_asc: 'p.name ASC',
  name_desc: 'p.name DESC',
  price_asc: 'p.selling_price ASC',
  price_desc: 'p.selling_price DESC',
  stock_asc: 'current_stock ASC',
  stock_desc: 'current_stock DESC',
  created_desc: 'p.created_at DESC',
};

const PRODUCT_STOCK_FILTERS = new Set(['all', 'low', 'out']);

function isValidDateParam(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value) && !isNaN(Date.parse(value));
}

export async function getProducts(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const requestedStoreId = typeof req.query.store_id === 'string' ? req.query.store_id.trim() : '';
  let storeId = req.user!.storeId;
  const search = ((req.query.search as string) || '').trim().toLowerCase();
  const categoryId = (req.query.category_id as string) || '';
  const updatedSince = (req.query.updated_since as string | undefined)?.trim();
  const fromDate = ((req.query.from as string) || '').trim();
  const toDate = ((req.query.to as string) || '').trim();
  const stockStatus = (((req.query.stock_status as string) || 'all').trim().toLowerCase());
  const sortKey = (((req.query.sort as string) || 'name_asc').trim());
  const page = Math.max(1, parseInt((req.query.page as string) || '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt((req.query.page_size as string) || '20', 10) || 20));
  const shouldPaginate = !updatedSince && (req.query.page !== undefined || req.query.page_size !== undefined);

  if (updatedSince && isNaN(Date.parse(updatedSince))) {
    res.status(400).json({ success: false, message: 'Parameter updated_since tidak valid (gunakan ISO-8601)' });
    return;
  }
  if (fromDate && !isValidDateParam(fromDate)) {
    res.status(400).json({ success: false, message: 'Parameter from tidak valid (gunakan YYYY-MM-DD)' });
    return;
  }
  if (toDate && !isValidDateParam(toDate)) {
    res.status(400).json({ success: false, message: 'Parameter to tidak valid (gunakan YYYY-MM-DD)' });
    return;
  }
  if (!PRODUCT_STOCK_FILTERS.has(stockStatus)) {
    res.status(400).json({ success: false, message: 'Parameter stock_status tidak valid' });
    return;
  }
  if (!PRODUCT_SORTS[sortKey]) {
    res.status(400).json({ success: false, message: 'Parameter sort tidak valid' });
    return;
  }

  try {
    const scopedRequestedStoreId = assertStoreScope(req, requestedStoreId);
    if (scopedRequestedStoreId) {
      if (!UUID_REGEX.test(scopedRequestedStoreId)) {
        res.status(403).json({ success: false, message: 'Akses ke toko ditolak atau toko tidak ditemukan' });
        return;
      }
      const { storeId: resolvedStoreId, forbidden } = await resolveStoreForCompany(companyId, scopedRequestedStoreId);
      if (forbidden || !resolvedStoreId) {
        res.status(403).json({ success: false, message: 'Akses ke toko ditolak atau toko tidak ditemukan' });
        return;
      }
      storeId = resolvedStoreId;
    }

    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeId) {
      params.push(storeId);
      paramIndex = 3;
    }

    const stockExpr = `COALESCE((
      SELECT SUM(il.quantity)
      FROM inventory_ledger il
      WHERE il.product_id = p.id
      ${storeId ? 'AND il.store_id = $2' : ''}
    ), 0)`;

    const conditions: string[] = ['p.company_id = $1'];

    if (updatedSince) {
      conditions.push(`p.updated_at >= $${paramIndex}`);
      params.push(new Date(updatedSince).toISOString());
      paramIndex++;
    } else {
      conditions.push('p.is_active = true');
    }

    if (search) {
      conditions.push(`(LOWER(p.name) LIKE $${paramIndex} OR LOWER(p.barcode) LIKE $${paramIndex})`);
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (categoryId) {
      conditions.push(`p.category_id = $${paramIndex}`);
      params.push(categoryId);
      paramIndex++;
    }

    if (fromDate) {
      conditions.push(`(p.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${paramIndex}::date`);
      params.push(fromDate);
      paramIndex++;
    }

    if (toDate) {
      conditions.push(`(p.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${paramIndex}::date`);
      params.push(toDate);
      paramIndex++;
    }

    if (stockStatus === 'low') {
      conditions.push(`${stockExpr} <= p.min_stock`);
    } else if (stockStatus === 'out') {
      conditions.push(`${stockExpr} <= 0`);
    }

    const fromWhere = `
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN product_store_costs psc ON psc.product_id = p.id ${storeId ? 'AND psc.store_id = $2' : ''}
      WHERE ${conditions.join(' AND ')}
    `;

    let queryText = `
      SELECT p.id, p.company_id, p.category_id, c.name AS category_name,
             p.barcode, p.name, p.description, p.selling_price::text AS selling_price,
             p.min_stock, p.image_url, p.is_active, p.created_at, p.updated_at,
             COALESCE(psc.average_cost::text, '0') AS average_cost,
             ${stockExpr} AS current_stock
      ${fromWhere}
      ORDER BY ${PRODUCT_SORTS[sortKey]}
    `;

    const filterParams = [...params];
    let meta: { total: number; page: number; page_size: number; total_pages: number; truncated?: boolean } | undefined;

    if (shouldPaginate) {
      queryText += ` LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
      params.push(pageSize, (page - 1) * pageSize);

      const countRes = await pool.query(`SELECT COUNT(*)::int AS total ${fromWhere}`, filterParams);
      const total = parseInt(countRes.rows[0]?.total ?? '0', 10);
      meta = {
        total,
        page,
        page_size: pageSize,
        total_pages: Math.max(1, Math.ceil(total / pageSize)),
      };
    } else {
      queryText += ` LIMIT $${paramIndex}`;
      params.push(500);

      const countRes = await pool.query(`SELECT COUNT(*)::int AS total ${fromWhere}`, filterParams);
      const total = parseInt(countRes.rows[0]?.total ?? '0', 10);
      meta = {
        total,
        page: 1,
        page_size: 500,
        total_pages: Math.max(1, Math.ceil(total / 500)),
        truncated: total > 500,
      };
    }

    const result = await pool.query(queryText, params);

    res.json({
      success: true,
      data: result.rows.map((row) => ({
        ...row,
        selling_price: parseInt(row.selling_price, 10),
        average_cost: parseInt(row.average_cost, 10),
        current_stock: parseInt(row.current_stock, 10),
      })),
      ...(meta ? { meta } : {}),
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ProductController.getProducts] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data produk' });
  }
}

export async function getProductById(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;

  try {
    const storeId = assertStoreScope(req, req.query.store_id as string | undefined);
    const result = await pool.query(
      `SELECT p.id, p.company_id, p.category_id, c.name AS category_name,
              p.barcode, p.name, p.description, p.selling_price::text AS selling_price,
              p.min_stock, p.image_url, p.is_active, p.created_at, p.updated_at,
              COALESCE(psc.average_cost::text, '0') AS average_cost,
              COALESCE((
                SELECT SUM(il.quantity)
                FROM inventory_ledger il
                WHERE il.product_id = p.id
                ${storeId ? 'AND il.store_id = $3' : ''}
              ), 0) AS current_stock
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN product_store_costs psc ON psc.product_id = p.id ${storeId ? 'AND psc.store_id = $3' : ''}
       WHERE p.id = $1 AND p.company_id = $2 AND p.is_active = true`,
      storeId ? [id, companyId, storeId] : [id, companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
      return;
    }

    const row = result.rows[0];
    res.json({
      success: true,
      data: {
        ...row,
        selling_price: parseInt(row.selling_price, 10),
        average_cost: parseInt(row.average_cost, 10),
        current_stock: parseInt(row.current_stock, 10),
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ProductController.getProductById] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail produk' });
  }
}

export async function createProduct(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const defaultStoreId = req.user!.storeId;
  const {
    barcode,
    name,
    description,
    category_id,
    selling_price,
    min_stock = 0,
    initial_stock = 0,
    initial_cost = 0,
    store_id,
    image_url,
  } = req.body;

  if (!name || name.trim() === '') {
    res.status(400).json({ success: false, message: 'Nama produk wajib diisi' });
    return;
  }

  const numericPrice = Math.round(Number(selling_price));
  if (isNaN(numericPrice) || numericPrice < 0) {
    res.status(400).json({ success: false, message: 'Harga jual harus berupa bilangan positif (Integer Rupiah)' });
    return;
  }

  const cleanBarcode = barcode && barcode.trim() !== '' ? barcode.trim() : null;

  const stockQty = parseInt(initial_stock, 10) || 0;
  const unitCost = Math.max(0, Math.round(Number(initial_cost) || 0));

  try {
    const product = await withTransaction(async (client) => {
      const requestedStoreId = assertStoreScope(
        req,
        store_id !== undefined && store_id !== null ? String(store_id) : null
      );
      if (requestedStoreId && !UUID_REGEX.test(requestedStoreId)) {
        throw new HttpError(400, 'store_id harus berupa UUID yang valid');
      }
      if (requestedStoreId) {
        const storeRes = await client.query('SELECT id FROM stores WHERE id = $1 AND company_id = $2', [
          requestedStoreId,
          companyId,
        ]);
        if (storeRes.rows.length === 0) {
          throw new HttpError(404, 'Store tidak ditemukan pada company ini');
        }
      }

      const categoryId = category_id ? String(category_id).trim() : null;
      if (categoryId && !UUID_REGEX.test(categoryId)) {
        throw new HttpError(400, 'category_id harus berupa UUID yang valid');
      }
      if (categoryId) {
        const categoryRes = await client.query('SELECT id FROM categories WHERE id = $1 AND company_id = $2', [
          categoryId,
          companyId,
        ]);
        if (categoryRes.rows.length === 0) {
          throw new HttpError(404, 'Kategori tidak ditemukan pada company ini');
        }
      }

      if (cleanBarcode) {
        const barcodeCheck = await client.query(
          'SELECT id FROM products WHERE company_id = $1 AND barcode = $2 AND is_active = true',
          [companyId, cleanBarcode]
        );
        if (barcodeCheck.rows.length > 0) {
          throw new HttpError(409, `Barcode ${cleanBarcode} sudah digunakan untuk produk lain`);
        }
      }

      const cleanImageUrl = image_url && typeof image_url === 'string' && image_url.trim() !== '' ? image_url.trim() : null;

      const insertProd = await client.query(
        `INSERT INTO products (company_id, category_id, barcode, name, description, selling_price, min_stock, image_url, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
         RETURNING id, company_id, category_id, barcode, name, description, selling_price, min_stock, image_url, is_active, created_at, updated_at`,
        [companyId, categoryId, cleanBarcode, name.trim(), description || null, numericPrice, Math.max(0, parseInt(min_stock, 10) || 0), cleanImageUrl]
      );
      const created = insertProd.rows[0];

      const targetStore = requestedStoreId || defaultStoreId;
      if (targetStore) {
        await client.query(
          `INSERT INTO product_store_costs (company_id, store_id, product_id, average_cost, last_restock_at)
           VALUES ($1, $2, $3, $4, CASE WHEN $5 > 0 THEN NOW() ELSE NULL END)
           ON CONFLICT (store_id, product_id)
           DO UPDATE SET average_cost = EXCLUDED.average_cost, updated_at = NOW()`,
          [companyId, targetStore, created.id, unitCost, stockQty]
        );

        if (stockQty > 0) {
          await client.query(
            `INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, unit_cost, notes)
             VALUES ($1, $2, $3, 'RESTOCK', $4, $5, 'Stok awal saat pembuatan produk')`,
            [companyId, targetStore, created.id, stockQty, unitCost]
          );
        }
      }

      await recordAuditLog(
        {
          companyId,
          userId: req.user!.userId,
          action: 'CREATE_PRODUCT',
          entity: 'PRODUCTS',
          entityId: created.id,
          details: { name: created.name, barcode: created.barcode, selling_price: numericPrice },
        },
        client
      );

      return created;
    });

    res.status(201).json({
      success: true,
      message: 'Produk berhasil ditambahkan',
      data: {
        ...product,
        selling_price: parseInt(product.selling_price, 10),
        average_cost: unitCost,
        current_stock: stockQty,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ProductController.createProduct] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function updateProduct(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { barcode, name, description, category_id, selling_price, min_stock, image_url } = req.body;

  if (!name || name.trim() === '') {
    res.status(400).json({ success: false, message: 'Nama produk wajib diisi' });
    return;
  }

  const numericPrice = Math.round(Number(selling_price));
  if (isNaN(numericPrice) || numericPrice < 0) {
    res.status(400).json({ success: false, message: 'Harga jual harus berupa bilangan positif (Integer Rupiah)' });
    return;
  }

  const cleanBarcode = barcode && barcode.trim() !== '' ? barcode.trim() : null;

  try {
    const existingRes = await pool.query(
      'SELECT id, name, image_url, selling_price::text AS selling_price FROM products WHERE id = $1 AND company_id = $2 AND is_active = true',
      [id, companyId]
    );
    if (existingRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan atau sudah dinonaktifkan' });
      return;
    }
    const oldProduct = existingRes.rows[0];
    const oldPrice = parseInt(oldProduct.selling_price, 10);

    if (cleanBarcode) {
      const barcodeCheck = await pool.query(
        'SELECT id FROM products WHERE company_id = $1 AND barcode = $2 AND id <> $3 AND is_active = true',
        [companyId, cleanBarcode, id]
      );
      if (barcodeCheck.rows.length > 0) {
        res.status(409).json({ success: false, message: `Barcode ${cleanBarcode} sudah digunakan untuk produk lain` });
        return;
      }
    }

    const cleanCategoryId =
      category_id !== undefined && category_id !== null && String(category_id).trim() !== ''
        ? String(category_id).trim()
        : null;
    if (cleanCategoryId && !UUID_REGEX.test(cleanCategoryId)) {
      res.status(400).json({ success: false, message: 'category_id harus berupa UUID yang valid' });
      return;
    }
    if (cleanCategoryId) {
      const catCheck = await pool.query('SELECT id FROM categories WHERE id = $1 AND company_id = $2', [
        cleanCategoryId,
        companyId,
      ]);
      if (catCheck.rows.length === 0) {
        res.status(404).json({ success: false, message: 'Kategori tidak ditemukan pada company ini' });
        return;
      }
    }

    const nextImageUrl =
      image_url === undefined
        ? oldProduct.image_url
        : image_url && typeof image_url === 'string' && image_url.trim() !== ''
          ? image_url.trim()
          : null;

    const result = await pool.query(
      `UPDATE products
       SET barcode = $1,
           name = $2,
           description = $3,
           category_id = $4,
           selling_price = $5,
           min_stock = $6,
           image_url = $7,
           updated_at = NOW()
       WHERE id = $8 AND company_id = $9 AND is_active = true
       RETURNING *`,
      [
        cleanBarcode,
        name.trim(),
        description || null,
        cleanCategoryId,
        numericPrice,
        Math.max(0, parseInt(min_stock, 10) || 0),
        nextImageUrl,
        id,
        companyId,
      ]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan atau sudah dinonaktifkan' });
      return;
    }

    if (oldPrice !== numericPrice) {
      await recordAuditLog({
        companyId,
        userId: req.user!.userId,
        action: 'PRICE_CHANGE',
        entity: 'PRODUCTS',
        entityId: id,
        details: {
          old_value: oldPrice,
          new_value: numericPrice,
          old_price: oldPrice,
          new_price: numericPrice,
          product_name: oldProduct.name,
        },
      });
    }

    res.json({
      success: true,
      message: 'Produk berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[ProductController.updateProduct] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function deleteProduct(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;

  try {
    const result = await pool.query(
      `UPDATE products
       SET is_active = false, updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND is_active = true
       RETURNING id, name`,
      [id, companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
      return;
    }

    res.json({
      success: true,
      message: `Produk "${result.rows[0].name}" berhasil dihapus (nonaktif).`,
    });
  } catch (error: any) {
    console.error('[ProductController.deleteProduct] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function restockProduct(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { quantity, unit_cost, notes, store_id } = req.body;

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
      productId: id,
      quantity: qty,
      unitCost: cost,
      userId: req.user!.userId,
      notes: notes || 'Restock manual via Web CMS',
    });

    res.json({
      success: true,
      message: 'Stok berhasil ditambahkan',
      data: {
        product_id: result.productId,
        new_stock: result.newStock,
        average_cost: result.newAvgCost,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ProductController.restockProduct] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function adjustProductStock(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { actual_quantity, notes, store_id } = req.body;

  const actualQty = parseInt(actual_quantity, 10);
  if (isNaN(actualQty) || actualQty < 0) {
    res.status(400).json({ success: false, message: 'Jumlah stok aktual fisik harus bilangan non-negatif' });
    return;
  }

  try {
    const scopedStoreId = assertStoreScope(req, store_id);
    const result = await adjustProductStockInStore({
      companyId,
      requestedStoreId: scopedStoreId,
      productId: id,
      actualQuantity: actualQty,
      userId: req.user!.userId,
      notes: notes || 'Penyesuaian stok opname fisik',
    });

    res.json({
      success: true,
      message: `Penyesuaian stok berhasil disimpan (Stok lama: ${result.oldStock}, Stok baru: ${result.newStock}).`,
      data: {
        oldStock: result.oldStock,
        newStock: result.newStock,
        delta: result.delta,
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[ProductController.adjustProductStock] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function uploadProductImage(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { file_name, content_type, data_base64 } = req.body || {};

  try {
    const result = await uploadMedia({
      companyId,
      folder: 'products',
      fileName: typeof file_name === 'string' ? file_name : undefined,
      contentType: typeof content_type === 'string' ? content_type : undefined,
      dataBase64: data_base64,
    });

    res.status(201).json({
      success: true,
      data: {
        ...result,
        image_url: toAbsoluteMediaUrl(req, result.image_url),
      },
    });
  } catch (error: any) {
    handleMediaUploadError(res, error, 'ProductController.uploadProductImage');
  }
}
