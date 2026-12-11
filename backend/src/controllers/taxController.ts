import { Request, Response } from 'express';
import { pool } from '../config/db';
import { assertStoreScope, resolveStoreForCompany } from '../services/storeService';
import { HttpError } from '../utils/httpError';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseRateBps(body: any): { rateBps?: number; error?: string } {
  if (body?.rate_bps !== undefined && body?.rate_bps !== null && body?.rate_bps !== '') {
    const bps = Number(body.rate_bps);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
      return { error: 'rate_bps harus bilangan bulat 0–10000' };
    }
    return { rateBps: bps };
  }
  if (body?.rate_pct !== undefined && body?.rate_pct !== null && body?.rate_pct !== '') {
    const pct = Number(body.rate_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return { error: 'Tarif pajak harus antara 0% sampai 100%' };
    }
    return { rateBps: Math.round(pct * 100) };
  }
  return {};
}

export async function getTaxes(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  try {
    const scopedStoreId = assertStoreScope(req, req.query.store_id as string | undefined);
    const params: any[] = [companyId];
    let storeClause = '';
    if (scopedStoreId) {
      if (!UUID_REGEX.test(scopedStoreId)) {
        res.status(400).json({ success: false, message: 'store_id tidak valid' });
        return;
      }
      params.push(scopedStoreId);
      storeClause = ` AND t.store_id = $${params.length}`;
    }

    const result = await pool.query(
      `SELECT t.id, t.company_id, t.store_id, s.name AS store_name,
              t.name, t.rate_bps, t.tax_mode, t.is_active, t.created_at, t.updated_at
       FROM store_taxes t
       JOIN stores s ON s.id = t.store_id
       WHERE t.company_id = $1${storeClause}
       ORDER BY s.name ASC, t.created_at ASC`,
      params
    );

    res.json({ success: true, data: result.rows });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[TaxController.getTaxes] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memuat daftar pajak' });
  }
}

export async function createTax(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { name, store_id, tax_mode, is_active } = req.body ?? {};

  if (!name || String(name).trim() === '') {
    res.status(400).json({ success: false, message: 'Nama pajak wajib diisi' });
    return;
  }

  const parsedRate = parseRateBps(req.body);
  if (parsedRate.error || parsedRate.rateBps === undefined) {
    res.status(400).json({ success: false, message: parsedRate.error || 'Tarif pajak wajib diisi' });
    return;
  }

  const mode = String(tax_mode || 'EXCLUSIVE').trim().toUpperCase();
  if (mode !== 'EXCLUSIVE' && mode !== 'INCLUSIVE') {
    res.status(400).json({ success: false, message: 'tax_mode harus EXCLUSIVE atau INCLUSIVE' });
    return;
  }

  try {
    const requestedStoreId = typeof store_id === 'string' && store_id.trim() !== '' ? store_id.trim() : null;
    if (requestedStoreId && !UUID_REGEX.test(requestedStoreId)) {
      res.status(400).json({ success: false, message: 'store_id harus berupa UUID yang valid' });
      return;
    }

    const { storeId: targetStoreId, forbidden } = await resolveStoreForCompany(companyId, requestedStoreId);
    if (forbidden || !targetStoreId) {
      res.status(404).json({ success: false, message: 'Cabang toko tidak ditemukan' });
      return;
    }

    const result = await pool.query(
      `INSERT INTO store_taxes (company_id, store_id, name, rate_bps, tax_mode, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, company_id, store_id, name, rate_bps, tax_mode, is_active, created_at, updated_at`,
      [companyId, targetStoreId, String(name).trim(), parsedRate.rateBps, mode, is_active !== false]
    );

    res.status(201).json({
      success: true,
      message: 'Pajak berhasil ditambahkan',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[TaxController.createTax] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan pajak' });
  }
}

export async function updateTax(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    res.status(400).json({ success: false, message: 'ID pajak tidak valid' });
    return;
  }

  const { name, tax_mode, is_active } = req.body ?? {};
  const parsedRate = parseRateBps(req.body);
  if (parsedRate.error) {
    res.status(400).json({ success: false, message: parsedRate.error });
    return;
  }

  let normalizedMode: string | null = null;
  if (tax_mode !== undefined && tax_mode !== null && tax_mode !== '') {
    normalizedMode = String(tax_mode).trim().toUpperCase();
    if (normalizedMode !== 'EXCLUSIVE' && normalizedMode !== 'INCLUSIVE') {
      res.status(400).json({ success: false, message: 'tax_mode harus EXCLUSIVE atau INCLUSIVE' });
      return;
    }
  }

  if (name !== undefined && String(name).trim() === '') {
    res.status(400).json({ success: false, message: 'Nama pajak tidak boleh kosong' });
    return;
  }

  try {
    const result = await pool.query(
      `UPDATE store_taxes
       SET name = COALESCE($1, name),
           rate_bps = COALESCE($2, rate_bps),
           tax_mode = COALESCE($3, tax_mode),
           is_active = COALESCE($4, is_active),
           updated_at = NOW()
       WHERE id = $5 AND company_id = $6
       RETURNING id, company_id, store_id, name, rate_bps, tax_mode, is_active, created_at, updated_at`,
      [
        name !== undefined ? String(name).trim() : null,
        parsedRate.rateBps ?? null,
        normalizedMode,
        typeof is_active === 'boolean' ? is_active : null,
        id,
        companyId,
      ]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Pajak tidak ditemukan' });
      return;
    }

    res.json({
      success: true,
      message: 'Pajak berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[TaxController.updateTax] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui pajak' });
  }
}

export async function deleteTax(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    res.status(400).json({ success: false, message: 'ID pajak tidak valid' });
    return;
  }

  try {
    const result = await pool.query(
      'DELETE FROM store_taxes WHERE id = $1 AND company_id = $2 RETURNING id',
      [id, companyId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Pajak tidak ditemukan' });
      return;
    }
    res.json({ success: true, message: 'Pajak berhasil dihapus' });
  } catch (error: any) {
    console.error('[TaxController.deleteTax] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus pajak' });
  }
}
