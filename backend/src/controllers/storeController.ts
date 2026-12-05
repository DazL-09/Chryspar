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
    res.status(500).json({ success: false, message: 'Gagal menambahkan cabang toko: ' + error.message });
  }
}
