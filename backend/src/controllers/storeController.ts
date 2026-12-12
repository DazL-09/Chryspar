import { Request, Response } from 'express';
import { pool } from '../config/db';
import { DEFAULT_CURRENCY_CODE, parseCurrencyCodeInput } from '../utils/currency';

function parseStoreTaxInput(body: any): { taxRateBps?: number; taxMode?: 'EXCLUSIVE' | 'INCLUSIVE'; error?: string } {
  let taxRateBps: number | undefined;
  if (body?.tax_rate_bps !== undefined && body?.tax_rate_bps !== null && body?.tax_rate_bps !== '') {
    const bps = Number(body.tax_rate_bps);
    if (!Number.isFinite(bps) || bps < 0 || bps > 10000 || !Number.isInteger(bps)) {
      return { error: 'tax_rate_bps harus bilangan bulat 0–10000' };
    }
    taxRateBps = bps;
  } else if (body?.tax_rate_pct !== undefined && body?.tax_rate_pct !== null && body?.tax_rate_pct !== '') {
    const pct = Number(body.tax_rate_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return { error: 'Tarif PPN harus antara 0% sampai 100%' };
    }
    taxRateBps = Math.round(pct * 100);
  }

  let taxMode: 'EXCLUSIVE' | 'INCLUSIVE' | undefined;
  if (body?.tax_mode !== undefined && body?.tax_mode !== null && body?.tax_mode !== '') {
    const normalized = String(body.tax_mode).trim().toUpperCase();
    if (normalized !== 'EXCLUSIVE' && normalized !== 'INCLUSIVE') {
      return { error: 'tax_mode harus EXCLUSIVE atau INCLUSIVE' };
    }
    taxMode = normalized;
  }

  return { taxRateBps, taxMode };
}

export async function getStores(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const managerStoreId = req.user!.role === 'MANAGER' ? req.user!.storeId || null : null;

  try {
    if (req.user!.role === 'MANAGER' && !managerStoreId) {
      res.json({ success: true, data: [] });
      return;
    }

    const result = await pool.query(
      `SELECT s.id, s.name, s.address, s.phone, s.tax_rate_bps, s.tax_mode, s.currency_code, s.is_default, s.created_at,
              COUNT(u.id) AS staff_count
       FROM stores s
       LEFT JOIN users u ON u.store_id = s.id AND u.is_active = true
       WHERE s.company_id = $1 AND ($2::uuid IS NULL OR s.id = $2)
       GROUP BY s.id
       ORDER BY s.is_default DESC, s.name ASC`,
      [companyId, managerStoreId]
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

  const parsedTax = parseStoreTaxInput(req.body);
  if (parsedTax.error) {
    res.status(400).json({ success: false, message: parsedTax.error });
    return;
  }

  const parsedCurrency = parseCurrencyCodeInput(req.body);
  if (parsedCurrency.error) {
    res.status(400).json({ success: false, message: parsedCurrency.error });
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO stores (company_id, name, address, phone, tax_rate_bps, tax_mode, currency_code, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false)
       RETURNING id, name, address, phone, tax_rate_bps, tax_mode, currency_code, is_default, created_at`,
      [companyId, name.trim(), address || null, phone || null, parsedTax.taxRateBps ?? 0, parsedTax.taxMode ?? 'EXCLUSIVE', parsedCurrency.currencyCode ?? DEFAULT_CURRENCY_CODE]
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

  const parsedTax = parseStoreTaxInput(req.body);
  if (parsedTax.error) {
    res.status(400).json({ success: false, message: parsedTax.error });
    return;
  }

  const parsedCurrency = parseCurrencyCodeInput(req.body);
  if (parsedCurrency.error) {
    res.status(400).json({ success: false, message: parsedCurrency.error });
    return;
  }

  try {
    const result = await pool.query(
      `UPDATE stores
       SET name = $1,
           address = $2,
           phone = $3,
           tax_rate_bps = COALESCE($4, tax_rate_bps),
           tax_mode = COALESCE($5, tax_mode),
           currency_code = COALESCE($6, currency_code),
           updated_at = NOW()
       WHERE id = $7 AND company_id = $8
       RETURNING id, name, address, phone, tax_rate_bps, tax_mode, currency_code, is_default, created_at`,
      [
        String(name).trim(),
        address ? String(address).trim() : null,
        phone ? String(phone).trim() : null,
        parsedTax.taxRateBps ?? null,
        parsedTax.taxMode ?? null,
        parsedCurrency.currencyCode ?? null,
        storeId,
        companyId,
      ]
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

    const staffRes = await pool.query(
      `SELECT id, name, role, store_id, avatar_url, ${req.device ? 'pin_hash, ' : ''}pin_updated_at, failed_attempts, cooldown_count, locked_until, is_banned
       FROM users
       WHERE company_id = $2
         AND (store_id = $1 OR (role = 'OWNER' AND store_id IS NULL))
         AND role IN ('OWNER', 'MANAGER', 'CASHIER')
         AND is_active = true
       ORDER BY name ASC`,
      [storeId, companyId]
    );

    res.json({
      success: true,
      data: staffRes.rows,
    });
  } catch (error: any) {
    console.error('[StoreController.getStoreStaff] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar kasir toko' });
  }
}
