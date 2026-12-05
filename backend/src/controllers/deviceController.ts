import { Request, Response } from 'express';
import { pool } from '../config/db';

export async function bindDevice(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const userId = req.user!.userId;
  const headerFp = req.headers['x-device-fingerprint'];
  const rawFp = (typeof headerFp === 'string' ? headerFp : undefined) || req.body?.device_fingerprint;
  const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';

  if (!deviceFingerprint) {
    res.status(400).json({ success: false, message: 'device_fingerprint atau header X-Device-Fingerprint wajib diisi' });
    return;
  }

  const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name.trim() || null : null;
  let targetStoreId: string | null =
    (typeof req.body?.store_id === 'string' ? req.body.store_id.trim() : '') || req.user!.storeId || null;

  try {
    if (!targetStoreId) {
      const defaultStoreRes = await pool.query(
        'SELECT id FROM stores WHERE company_id = $1 ORDER BY is_default DESC, created_at ASC LIMIT 1',
        [companyId]
      );
      if (defaultStoreRes.rows.length > 0) {
        targetStoreId = defaultStoreRes.rows[0].id;
      }
    }

    if (!targetStoreId) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan' });
      return;
    }

    const storeCheck = await pool.query(
      'SELECT id, name FROM stores WHERE id = $1 AND company_id = $2',
      [targetStoreId, companyId]
    );
    if (storeCheck.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
      return;
    }

    if (req.user!.role === 'MANAGER' && req.user!.storeId && req.user!.storeId !== targetStoreId) {
      res.status(403).json({ success: false, message: 'Manager hanya dapat mengikat perangkat untuk store miliknya' });
      return;
    }

    const upsertRes = await pool.query(
      `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at)
       VALUES ($1, $2, $3, $4, $5, true, NOW())
       ON CONFLICT (company_id, device_fingerprint)
       DO UPDATE SET
         store_id = EXCLUDED.store_id,
         device_name = COALESCE(EXCLUDED.device_name, devices.device_name),
         registered_by = EXCLUDED.registered_by,
         is_active = true,
         last_sync_at = NOW(),
         updated_at = NOW()
       RETURNING id, company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at, created_at, updated_at`,
      [companyId, targetStoreId, deviceFingerprint, deviceName, userId]
    );

    res.status(201).json({
      success: true,
      message: 'Perangkat POS berhasil diikat ke toko.',
      data: upsertRes.rows[0],
    });
  } catch (error: any) {
    console.error('[DeviceController.bindDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengikat perangkat: ' + error.message });
  }
}

export async function getDevices(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeId = typeof req.query.store_id === 'string' ? req.query.store_id.trim() : null;

  try {
    const params: any[] = [companyId];
    let storeFilter = '';
    if (storeId) {
      params.push(storeId);
      storeFilter = ` AND d.store_id = $${params.length}`;
    }

    const result = await pool.query(
      `SELECT d.id, d.company_id, d.store_id, s.name AS store_name, d.device_fingerprint, d.device_name,
              d.registered_by, d.is_active, d.last_sync_at, d.created_at, d.updated_at
       FROM devices d
       JOIN stores s ON s.id = d.store_id
       WHERE d.company_id = $1 ${storeFilter}
       ORDER BY d.updated_at DESC`,
      params
    );

    res.json({ success: true, data: result.rows });
  } catch (error: any) {
    console.error('[DeviceController.getDevices] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar perangkat' });
  }
}

export async function updateDevice(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { is_active, device_name } = req.body;

  try {
    const result = await pool.query(
      `UPDATE devices
       SET is_active = COALESCE($1, is_active),
           device_name = COALESCE($2, device_name),
           updated_at = NOW()
       WHERE id = $3 AND company_id = $4
       RETURNING id, company_id, store_id, device_fingerprint, device_name, is_active, last_sync_at, updated_at`,
      [is_active, typeof device_name === 'string' ? device_name.trim() : null, id, companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Perangkat tidak ditemukan' });
      return;
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error: any) {
    console.error('[DeviceController.updateDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui perangkat' });
  }
}
