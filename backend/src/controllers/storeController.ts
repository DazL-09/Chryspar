import { Request, Response } from 'express';
import { pool } from '../config/db';

export async function getStores(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  try {
    const result = await pool.query(
      `SELECT s.id, s.name, s.address, s.phone, s.is_default, s.created_at,
              COUNT(u.id) AS staff_count
       FROM stores s
       LEFT JOIN users u ON u.store_id = s.id AND u.is_active = true
       WHERE s.company_id = $1
       GROUP BY s.id
       ORDER BY s.is_default DESC, s.name ASC`,
      [companyId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error: any) {
    console.error('[StoreController.getStores] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data toko' });
  }
}

export async function createStore(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { name, address, phone } = req.body;

  if (!name || name.trim() === '') {
    res.status(400).json({ success: false, message: 'Nama toko/outlet wajib diisi' });
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO stores (company_id, name, address, phone, is_default)
       VALUES ($1, $2, $3, $4, false)
       RETURNING id, name, address, phone, is_default, created_at`,
      [companyId, name.trim(), address || null, phone || null]
    );

    res.status(201).json({
      success: true,
      message: 'Cabang toko berhasil ditambahkan',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[StoreController.createStore] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function updateStore(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { storeId } = req.params;
  const { name, address, phone } = req.body;

  if (!name || String(name).trim() === '') {
    res.status(400).json({ success: false, message: 'Nama toko/outlet wajib diisi' });
    return;
  }

  try {
    const result = await pool.query(
      `UPDATE stores
       SET name = $1,
           address = $2,
           phone = $3
       WHERE id = $4 AND company_id = $5
       RETURNING id, name, address, phone, is_default, created_at`,
      [String(name).trim(), address ? String(address).trim() : null, phone ? String(phone).trim() : null, storeId, companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Cabang toko tidak ditemukan' });
      return;
    }

    res.json({
      success: true,
      message: 'Data cabang toko berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[StoreController.updateStore] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

/**
 * GET /api/v1/stores/:storeId/staff
 * Returns active Store Cashiers with Argon2id pin_hash for offline POS quick-switch.
 */
export async function getStoreStaff(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { storeId } = req.params;

  try {
    const storeCheck = await pool.query(
      'SELECT id, name FROM stores WHERE id = $1 AND company_id = $2',
      [storeId, companyId]
    );

    if (storeCheck.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
      return;
    }

    let staffRes;
    try {
      staffRes = await pool.query(
        `SELECT id, name, role, store_id, pin_hash, pin_updated_at, failed_attempts, cooldown_count, locked_until, is_banned
         FROM users
         WHERE store_id = $1
           AND company_id = $2
           AND role IN ('OWNER', 'MANAGER', 'CASHIER')
           AND is_active = true
           AND pin_hash IS NOT NULL
         ORDER BY name ASC`,
        [storeId, companyId]
      );
    } catch (colErr: any) {
      if (colErr?.code === '42703') {
        await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS cooldown_count INT NOT NULL DEFAULT 0');
        await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT false');
        staffRes = await pool.query(
          `SELECT id, name, role, store_id, pin_hash, pin_updated_at, failed_attempts, cooldown_count, locked_until, is_banned
           FROM users
           WHERE store_id = $1
             AND company_id = $2
             AND role IN ('OWNER', 'MANAGER', 'CASHIER')
             AND is_active = true
             AND pin_hash IS NOT NULL
           ORDER BY name ASC`,
          [storeId, companyId]
        );
      } else {
        throw colErr;
      }
    }

    res.json({
      success: true,
      data: staffRes.rows,
    });
  } catch (error: any) {
    console.error('[StoreController.getStoreStaff] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar kasir toko' });
  }
}
