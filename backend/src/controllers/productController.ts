import { Request, Response } from 'express';
import { pool } from '../config/db';
import { applyMovingAverageRestock, recordStockAdjustment } from '../services/inventoryService';
import { MediaStorageError, MediaValidationError, uploadMedia } from '../services/mediaService';
import { resolveStoreForCompany } from '../services/storeService';
import { toAbsoluteMediaUrl } from '../utils/mediaUrl';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PRODUCT_SORTS: Record<string, string> = {
  name_asc: 'p.name ASC',
  name_desc: 'p.name DESC',
  price_asc: 'p.selling_price ASC',
  price_desc: 'p.selling_price DESC',
  stock_asc: 'current_stock ASC',
  stock_desc: 'current_stock DESC',
  created_asc: 'p.created_at ASC',
  created_desc: 'p.created_at DESC',
};

const PRODUCT_STOCK_FILTERS = new Set(['all', 'low', 'out', 'ok']);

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
    if (requestedStoreId) {
      if (!UUID_REGEX.test(requestedStoreId)) {
        res.status(403).json({ success: false, message: 'Akses ke toko ditolak atau toko tidak ditemukan' });
        return;
      }
      const { storeId: resolvedStoreId, forbidden } = await resolveStoreForCompany(companyId, requestedStoreId);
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
      conditions.push(`p.created_at >= $${paramIndex}::date`);
      params.push(fromDate);
      paramIndex++;
    }

    if (toDate) {
      conditions.push(`p.created_at < ($${paramIndex}::date + INTERVAL '1 day')`);
      params.push(toDate);
      paramIndex++;
    }

    if (stockStatus === 'low') {
      conditions.push(`${stockExpr} <= p.min_stock`);
    } else if (stockStatus === 'out') {
      conditions.push(`${stockExpr} <= 0`);
    } else if (stockStatus === 'ok') {
      conditions.push(`${stockExpr} > p.min_stock`);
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
    let meta: { total: number; page: number; page_size: number; total_pages: number } | undefined;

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
    console.error('[ProductController.getProducts] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data produk' });
  }
}

export async function getProductById(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeId = req.query.store_id as string || req.user!.storeId;
  const { id } = req.params;

  try {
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

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check unique barcode within company if barcode is provided
    if (cleanBarcode) {
      const barcodeCheck = await client.query(
        'SELECT id FROM products WHERE company_id = $1 AND barcode = $2 AND is_active = true',
        [companyId, cleanBarcode]
      );
      if (barcodeCheck.rows.length > 0) {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: `Barcode ${cleanBarcode} sudah digunakan untuk produk lain` });
        return;
      }
    }

    const cleanImageUrl = image_url && typeof image_url === 'string' && image_url.trim() !== '' ? image_url.trim() : null;

    // Insert Product
    const insertProd = await client.query(
      `INSERT INTO products (company_id, category_id, barcode, name, description, selling_price, min_stock, image_url, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
       RETURNING id, company_id, category_id, barcode, name, description, selling_price, min_stock, image_url, is_active, created_at, updated_at`,
      [companyId, category_id || null, cleanBarcode, name.trim(), description || null, numericPrice, Math.max(0, parseInt(min_stock, 10) || 0), cleanImageUrl]
    );
    const product = insertProd.rows[0];

    // Handle initial stock & initial HPP cost
    const targetStore = store_id || defaultStoreId;
    const stockQty = parseInt(initial_stock, 10) || 0;
    const unitCost = Math.max(0, Math.round(Number(initial_cost) || 0));

    if (targetStore) {
      // Initialize product_store_costs
      await client.query(
        `INSERT INTO product_store_costs (company_id, store_id, product_id, average_cost, last_restock_at)
         VALUES ($1, $2, $3, $4, CASE WHEN $5 > 0 THEN NOW() ELSE NULL END)
         ON CONFLICT (store_id, product_id)
         DO UPDATE SET average_cost = EXCLUDED.average_cost, updated_at = NOW()`,
        [companyId, targetStore, product.id, unitCost, stockQty]
      );

      // If initial stock is positive, record in inventory_ledger (ADR-004)
      if (stockQty > 0) {
        await client.query(
          `INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, unit_cost, notes)
           VALUES ($1, $2, $3, 'RESTOCK', $4, $5, 'Stok awal saat pembuatan produk')`,
          [companyId, targetStore, product.id, stockQty, unitCost]
        );
      }
    }

    // Insert Audit Log
    await client.query(
      `INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, details)
       VALUES ($1, $2, 'CREATE_PRODUCT', 'PRODUCTS', $3, $4)`,
      [companyId, req.user!.userId, product.id, JSON.stringify({ name: product.name, barcode: product.barcode, selling_price: numericPrice })]
    );

    await client.query('COMMIT');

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
    await client.query('ROLLBACK');
    console.error('[ProductController.createProduct] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  } finally {
    client.release();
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

    // Check barcode conflict with other products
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
        category_id || null,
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

    // T-AUDT-01: Audit log on PRICE_CHANGE (old_value / new_value per SPEC)
    if (oldPrice !== numericPrice) {
      await pool.query(
        `INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, details)
         VALUES ($1, $2, 'PRICE_CHANGE', 'PRODUCTS', $3, $4)`,
        [
          companyId,
          req.user!.userId,
          id,
          JSON.stringify({
            old_value: oldPrice,
            new_value: numericPrice,
            old_price: oldPrice,
            new_price: numericPrice,
            product_name: oldProduct.name,
          }),
        ]
      );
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
    // ADR-009: Soft delete to preserve historical integrity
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
  const { quantity, unit_cost, notes } = req.body;

  const qty = parseInt(quantity, 10);
  const cost = Math.max(0, Math.round(Number(unit_cost) || 0));

  if (isNaN(qty) || qty <= 0) {
    res.status(400).json({ success: false, message: 'Jumlah restock harus lebih dari 0' });
    return;
  }

  // ADR-003: Strictly resolve and validate store context
  let targetStore = req.user!.storeId;
  if (!targetStore && req.body.store_id) {
    const storeRes = await pool.query(
      'SELECT id FROM stores WHERE id = $1 AND company_id = $2',
      [req.body.store_id, companyId]
    );
    if (storeRes.rows.length > 0) {
      targetStore = req.body.store_id;
    }
  }

  if (!targetStore) {
    res.status(400).json({ success: false, message: 'ID Toko (Store) tidak valid atau tidak ditemukan' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify product belongs to company
    const prodRes = await client.query(
      'SELECT id, name FROM products WHERE id = $1 AND company_id = $2 AND is_active = true',
      [id, companyId]
    );

    if (prodRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
      return;
    }

    // ADR-005: Delegate moving average cost recalculation to inventoryService
    const result = await applyMovingAverageRestock(
      {
        companyId,
        storeId: targetStore,
        productId: id,
        quantity: qty,
        unitCost: cost,
        notes: notes || 'Restock manual via Web CMS',
      },
      client
    );

    await client.query('COMMIT');

    res.json({
      success: true,
      message: 'Stok berhasil ditambahkan',
      data: {
        product_id: id,
        new_stock: result.newStock,
        average_cost: result.newAvgCost,
      },
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('[ProductController.restockProduct] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  } finally {
    client.release();
  }
}

export async function adjustProductStock(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { actual_quantity, notes } = req.body;

  const actualQty = parseInt(actual_quantity, 10);
  if (isNaN(actualQty) || actualQty < 0) {
    res.status(400).json({ success: false, message: 'Jumlah stok aktual fisik harus bilangan non-negatif' });
    return;
  }

  // ADR-003: Strictly resolve and validate store context
  let targetStore = req.user!.storeId;
  if (!targetStore && req.body.store_id) {
    const storeRes = await pool.query(
      'SELECT id FROM stores WHERE id = $1 AND company_id = $2',
      [req.body.store_id, companyId]
    );
    if (storeRes.rows.length > 0) {
      targetStore = req.body.store_id;
    }
  }

  if (!targetStore) {
    res.status(400).json({ success: false, message: 'ID Toko (Store) tidak valid atau tidak ditemukan' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify product belongs to company
    const prodRes = await client.query(
      'SELECT id, name FROM products WHERE id = $1 AND company_id = $2 AND is_active = true',
      [id, companyId]
    );

    if (prodRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
      return;
    }

    const result = await recordStockAdjustment(
      {
        companyId,
        storeId: targetStore,
        productId: id,
        actualQuantity: actualQty,
        userId: req.user!.userId,
        notes: notes || 'Penyesuaian stok opname fisik',
      },
      client
    );

    await client.query('COMMIT');

    res.json({
      success: true,
      message: `Penyesuaian stok berhasil disimpan (Stok lama: ${result.oldStock}, Stok baru: ${result.newStock}).`,
      data: result,
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('[ProductController.adjustProductStock] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  } finally {
    client.release();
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
    if (error instanceof MediaValidationError) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    if (error instanceof MediaStorageError) {
      console.error('[ProductController.uploadProductImage] Storage error:', error.message);
      res.status(503).json({ success: false, message: 'Layanan penyimpanan media sedang tidak tersedia.' });
      return;
    }
    console.error('[ProductController.uploadProductImage] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}
