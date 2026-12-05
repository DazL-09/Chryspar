import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pool } from '../config/db';
import { config } from '../config/env';
import { applyMovingAverageRestock, recordStockAdjustment } from '../services/inventoryService';

export async function getProducts(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeId = (req.query.store_id as string) || req.user!.storeId;
  const search = ((req.query.search as string) || '').trim().toLowerCase();
  const categoryId = req.query.category_id as string;
  const updatedSince = (req.query.updated_since as string | undefined)?.trim();

  if (updatedSince && isNaN(Date.parse(updatedSince))) {
    res.status(400).json({ success: false, message: 'Parameter updated_since tidak valid (gunakan ISO-8601)' });
    return;
  }

  try {
    let queryText = `
      SELECT p.id, p.company_id, p.category_id, c.name AS category_name,
             p.barcode, p.name, p.description, p.selling_price::text AS selling_price,
             p.min_stock, p.image_url, p.is_active, p.created_at, p.updated_at,
             COALESCE(psc.average_cost::text, '0') AS average_cost,
             COALESCE((
               SELECT SUM(il.quantity)
               FROM inventory_ledger il
               WHERE il.product_id = p.id
               ${storeId ? 'AND il.store_id = $2' : ''}
             ), 0) AS current_stock
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN product_store_costs psc ON psc.product_id = p.id ${storeId ? 'AND psc.store_id = $2' : ''}
      WHERE p.company_id = $1
    `;

    const params: any[] = [companyId];
    let paramIndex = 2;

    if (storeId) {
      params.push(storeId);
      paramIndex = 3;
    }

    if (updatedSince) {
      queryText += ` AND p.updated_at >= $${paramIndex}`;
      params.push(new Date(updatedSince).toISOString());
      paramIndex++;
    } else {
      queryText += ` AND p.is_active = true`;
    }

    if (search) {
      queryText += ` AND (LOWER(p.name) LIKE $${paramIndex} OR LOWER(p.barcode) LIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (categoryId) {
      queryText += ` AND p.category_id = $${paramIndex}`;
      params.push(categoryId);
      paramIndex++;
    }

    queryText += ` ORDER BY p.name ASC`;

    const result = await pool.query(queryText, params);

    res.json({
      success: true,
      data: result.rows.map((row) => ({
        ...row,
        selling_price: parseInt(row.selling_price, 10),
        average_cost: parseInt(row.average_cost, 10),
        current_stock: parseInt(row.current_stock, 10),
      })),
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
    res.status(500).json({ success: false, message: 'Gagal membuat produk: ' + error.message });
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
    res.status(500).json({ success: false, message: 'Gagal memperbarui produk: ' + error.message });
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
    res.status(500).json({ success: false, message: 'Gagal menghapus produk: ' + error.message });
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
    res.status(500).json({ success: false, message: 'Gagal melakukan restock: ' + error.message });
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
    res.status(500).json({ success: false, message: 'Gagal melakukan penyesuaian stok: ' + error.message });
  } finally {
    client.release();
  }
}

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
};

export async function uploadProductImage(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { file_name, content_type, data_base64 } = req.body;

  if (!data_base64 || typeof data_base64 !== 'string') {
    res.status(400).json({ success: false, message: 'Data gambar (base64) wajib diisi' });
    return;
  }

  const mime = (content_type || 'image/png').toLowerCase();
  const ext = ALLOWED_IMAGE_TYPES[mime];
  if (!ext) {
    res.status(400).json({ success: false, message: 'Format gambar harus PNG, JPEG, atau WebP' });
    return;
  }

  const rawBase64 = data_base64.includes(',') ? data_base64.split(',')[1] : data_base64;
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ success: false, message: 'Ukuran gambar harus antara 1 byte dan 5 MB' });
    return;
  }

  const safeBase = (file_name || 'product').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'product';
  const objectName = `${safeBase}-${crypto.randomUUID().slice(0, 8)}${ext}`;
  const objectPath = `${companyId}/${objectName}`;

  try {
    if (config.supabaseUrl && config.supabaseServiceRoleKey) {
      const uploadUrl = `${config.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/product-images/${objectPath}`;
      const uploadResp = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
          'Content-Type': mime,
          'x-upsert': 'true',
        },
        body: buffer,
      });

      if (!uploadResp.ok) {
        const errText = await uploadResp.text();
        throw new Error(`Supabase Storage upload failed (${uploadResp.status}): ${errText}`);
      }

      const publicUrl = `${config.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/product-images/${objectPath}`;
      res.status(201).json({
        success: true,
        data: { image_url: publicUrl, bucket: 'product-images', path: objectPath },
      });
      return;
    }

    // Local fallback when Supabase Storage is not configured (dev/test)
    const dir = path.resolve(process.cwd(), 'uploads', 'product-images', companyId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, objectName), buffer);

    res.status(201).json({
      success: true,
      data: {
        image_url: `/uploads/product-images/${objectPath}`,
        bucket: 'product-images',
        path: objectPath,
      },
    });
  } catch (error: any) {
    console.error('[ProductController.uploadProductImage] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengunggah gambar produk: ' + error.message });
  }
}
