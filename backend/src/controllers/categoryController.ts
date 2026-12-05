import { Request, Response } from 'express';
import { pool } from '../config/db';

export async function getCategories(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  try {
    const result = await pool.query(
      `SELECT c.id, c.name, c.created_at,
              COUNT(p.id) FILTER (WHERE p.is_active = true) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       WHERE c.company_id = $1
       GROUP BY c.id
       ORDER BY c.name ASC`,
      [companyId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error: any) {
    console.error('[CategoryController.getCategories] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar kategori' });
  }
}

export async function createCategory(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { name } = req.body;

  if (!name || name.trim() === '') {
    res.status(400).json({ success: false, message: 'Nama kategori wajib diisi' });
    return;
  }

  try {
    const result = await pool.query(
      'INSERT INTO categories (company_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
      [companyId, name.trim()]
    );

    res.status(201).json({
      success: true,
      message: 'Kategori berhasil ditambahkan',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[CategoryController.createCategory] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan kategori: ' + error.message });
  }
}

export async function deleteCategory(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;

  try {
    const result = await pool.query(
      'DELETE FROM categories WHERE id = $1 AND company_id = $2 RETURNING id',
      [id, companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Kategori tidak ditemukan' });
      return;
    }

    res.json({
      success: true,
      message: 'Kategori berhasil dihapus',
    });
  } catch (error: any) {
    console.error('[CategoryController.deleteCategory] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus kategori: ' + error.message });
  }
}
