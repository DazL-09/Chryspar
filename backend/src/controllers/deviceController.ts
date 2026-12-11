import { Request, Response } from 'express';
import crypto from 'crypto';
import { pool } from '../config/db';
import { config } from '../config/env';
import { resolveStoreForCompany } from '../services/storeService';
import { hashPinArgon2id } from '../utils/pinHash';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createPairingCode(req: Request, res: Response): Promise<void> {
  if (!req.user?.companyId || !req.user?.userId) {
    res.status(401).json({ success: false, message: 'Autentikasi diperlukan.' });
    return;
  }

  const companyId = req.user.companyId;
  const userId = UUID_REGEX.test(req.user.userId) ? req.user.userId : null;
  const rawStoreId = typeof req.body?.store_id === 'string' ? req.body.store_id.trim() : '';
  const rawTargetUserId = typeof req.body?.target_user_id === 'string' ? req.body.target_user_id.trim() : '';

  if (rawStoreId && !UUID_REGEX.test(rawStoreId)) {
    res.status(400).json({ success: false, message: 'store_id harus berupa UUID yang valid' });
    return;
  }

  if (rawTargetUserId && !UUID_REGEX.test(rawTargetUserId)) {
    res.status(400).json({ success: false, message: 'target_user_id harus berupa UUID yang valid' });
    return;
  }

  const targetUserId = rawTargetUserId || null;

  try {
    let targetUser: { id: string; store_id: string | null; role: string; is_active: boolean; pin_hash: string | null } | null = null;

    if (targetUserId) {
      const targetRes = await pool.query(
        `SELECT id, store_id, role, is_active, pin_hash
         FROM users
         WHERE id = $1 AND company_id = $2
         LIMIT 1`,
        [targetUserId, companyId]
      );

      if (targetRes.rows.length === 0) {
        res.status(404).json({ success: false, message: 'Staf target tidak ditemukan pada company ini' });
        return;
      }

      targetUser = targetRes.rows[0];

      if (!targetUser!.is_active) {
        res.status(400).json({ success: false, message: 'Staf target tidak aktif' });
        return;
      }
    }

    const candidateStoreId = rawStoreId || targetUser?.store_id || req.user.storeId || null;

    const { storeId: targetStoreId, forbidden } = await resolveStoreForCompany(companyId, candidateStoreId);

    if (forbidden || !targetStoreId) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
      return;
    }

    if (req.user.role === 'MANAGER' && req.user.storeId && req.user.storeId !== targetStoreId) {
      res.status(403).json({ success: false, message: 'Manager hanya dapat membuat kode pairing untuk store miliknya' });
      return;
    }

    if (targetUser) {
      if (targetUser.store_id && targetUser.store_id !== targetStoreId) {
        res.status(400).json({ success: false, message: 'Staf target tidak bertugas di gerai ini' });
        return;
      }

      if (typeof targetUser.pin_hash === 'string' ? targetUser.pin_hash.trim() !== '' : Boolean(targetUser.pin_hash)) {
        res.status(409).json({ success: false, message: 'PIN staf sudah diatur. Link aktivasi hanya untuk staf yang PIN-nya belum diatur.' });
        return;
      }
    }

    if (targetUserId) {
      await pool.query(
        `UPDATE device_pairing_codes
         SET expires_at = NOW()
         WHERE company_id = $1 AND target_user_id = $2 AND pin_setup_at IS NULL AND expires_at > NOW()`,
        [companyId, targetUserId]
      );
    } else if (userId) {
      await pool.query(
        `UPDATE device_pairing_codes
         SET expires_at = NOW()
         WHERE company_id = $1 AND created_by = $2 AND used_by_device_id IS NULL AND expires_at > NOW() AND target_user_id IS NULL`,
        [companyId, userId]
      );
    }

    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = hashDeviceToken(rawToken);
    const insertRes = await pool.query(
      `INSERT INTO device_pairing_codes (company_id, store_id, code, created_by, target_user_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '5 minutes')
       RETURNING id, company_id, store_id, target_user_id, expires_at, created_at`,
      [companyId, targetStoreId, tokenHash, userId, targetUserId]
    );

    const row = insertRes.rows[0];

    res.status(201).json({
      success: true,
      message: 'Pairing link berhasil dibuat (berlaku 5 menit).',
      data: {
        id: row.id,
        code: rawToken,
        store_id: row.store_id,
        target_user_id: row.target_user_id ?? targetUserId,
        expires_at: row.expires_at,
      },
    });
  } catch (error: any) {
    console.error('[DeviceController.createPairingCode] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal membuat kode pairing perangkat.' });
  }
}

export async function getPairingCodeStatus(req: Request, res: Response): Promise<void> {
  if (!req.user?.companyId) {
    res.status(401).json({ success: false, message: 'Autentikasi diperlukan.' });
    return;
  }

  const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!UUID_REGEX.test(id)) {
    res.status(400).json({ success: false, message: 'id pairing tidak valid' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT id, store_id, target_user_id, expires_at, used_at, used_by_device_id, pin_setup_at
       FROM device_pairing_codes
       WHERE id = $1 AND company_id = $2`,
      [id, req.user.companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Pairing tidak ditemukan' });
      return;
    }

    const row = result.rows[0];
    if (req.user.role === 'MANAGER' && req.user.storeId && req.user.storeId !== row.store_id) {
      res.status(403).json({ success: false, message: 'Manager hanya dapat melihat pairing untuk store miliknya' });
      return;
    }

    res.status(200).json({ success: true, data: row });
  } catch (error: any) {
    console.error('[DeviceController.getPairingCodeStatus] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memeriksa status pairing.' });
  }
}

export async function pairDevice(req: Request, res: Response): Promise<void> {
  const headerFp = req.headers['x-device-fingerprint'];
  const rawFp = (typeof headerFp === 'string' ? headerFp : undefined) || req.body?.device_fingerprint;
  const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const storeId = typeof req.body?.store_id === 'string' ? req.body.store_id.trim() : '';
  const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name.trim() || 'POS Kasir' : 'POS Kasir';

  if (deviceFingerprint.length < 8) {
    res.status(400).json({ success: false, message: 'device_fingerprint minimal 8 karakter' });
    return;
  }

  if (code.length < 16 || code.length > 128 || !/^[A-Za-z0-9_-]+$/.test(code)) {
    res.status(400).json({ success: false, message: 'Token pairing tidak valid' });
    return;
  }

  if (storeId && !UUID_REGEX.test(storeId)) {
    res.status(400).json({ success: false, message: 'Format store_id tidak valid' });
    return;
  }

  if (
    config.reviewerDemoStoreId &&
    config.reviewerDemoCode &&
    code.length === config.reviewerDemoCode.length &&
    crypto.timingSafeEqual(Buffer.from(code), Buffer.from(config.reviewerDemoCode))
  ) {
    await pairReviewerDevice(req, res);
    return;
  }

  const codeHash = hashDeviceToken(code);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const claimParams: any[] = [codeHash];
    const storeFilter = storeId ? 'AND store_id = $2' : '';
    if (storeId) claimParams.push(storeId);

    const claimRes = await client.query(
      `UPDATE device_pairing_codes
       SET used_at = NOW()
       WHERE id = (
         SELECT id
         FROM device_pairing_codes
         WHERE code = $1 AND used_at IS NULL AND expires_at > NOW() ${storeFilter}
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, company_id, store_id, created_by, target_user_id`,
      claimParams
    );

    if (claimRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(400).json({
        success: false,
        code: 'INVALID_PAIRING_CODE',
        message: 'Kode pairing tidak valid, sudah digunakan, atau telah kedaluwarsa.',
      });
      return;
    }

    const pairing = claimRes.rows[0];
    const deviceToken = `chrdev_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = hashDeviceToken(deviceToken);

    const upsertRes = await client.query(
      `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, device_token_hash, registered_by, is_active, last_sync_at)
       VALUES ($1, $2, $3, $4, $5, $6, true, NOW())
       ON CONFLICT (company_id, device_fingerprint)
       DO UPDATE SET
         store_id = EXCLUDED.store_id,
         device_name = COALESCE(EXCLUDED.device_name, devices.device_name),
         device_token_hash = EXCLUDED.device_token_hash,
         registered_by = COALESCE(EXCLUDED.registered_by, devices.registered_by),
         is_active = true,
         last_sync_at = NOW(),
         updated_at = NOW()
       RETURNING id, company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at, created_at, updated_at`,
      [pairing.company_id, pairing.store_id, deviceFingerprint, deviceName, tokenHash, pairing.created_by]
    );

    const device = upsertRes.rows[0];

    await client.query(
      'UPDATE device_pairing_codes SET used_by_device_id = $1 WHERE id = $2',
      [device.id, pairing.id]
    );

    const storeRes = await client.query(
      `SELECT s.id, s.name, s.address, s.phone, s.tax_rate_bps, s.tax_mode, c.id AS company_id, c.name AS company_name
       FROM stores s
       JOIN companies c ON c.id = s.company_id
       WHERE s.id = $1 AND s.company_id = $2`,
      [pairing.store_id, pairing.company_id]
    );

    let enrolledUser: { id: string; name: string; role: 'OWNER' | 'MANAGER' | 'CASHIER'; pin_hash: string | null } | null = null;
    if (pairing.target_user_id) {
      const targetRes = await client.query(
        `SELECT id, name, role, pin_hash
         FROM users
         WHERE id = $1 AND company_id = $2 AND is_active = true
         LIMIT 1`,
        [pairing.target_user_id, pairing.company_id]
      );
      enrolledUser = targetRes.rows[0] || null;
    }

    await client.query('COMMIT');

    const info = storeRes.rows[0] || {
      id: pairing.store_id,
      name: 'Toko',
      address: null,
      phone: null,
      company_id: pairing.company_id,
      company_name: '',
    };
    const responseData = buildPairResponseData(deviceToken, device, info, enrolledUser);
    res.status(200).json({
      success: true,
      message: 'Perangkat POS berhasil dipasangkan ke toko.',
      data: responseData,
    });
  } catch (error: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[DeviceController.pairDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memasangkan perangkat.' });
  } finally {
    client.release();
  }
}

function buildPairResponseData(
  deviceToken: string,
  device: any,
  info: {
    id: string;
    name: string;
    address: string | null;
    phone: string | null;
    tax_rate_bps?: number;
    tax_mode?: string;
    company_id: string;
    company_name: string;
  },
  enrolledUser: { id: string; name: string; role: 'OWNER' | 'MANAGER' | 'CASHIER'; pin_hash: string | null } | null
): Record<string, any> {
  const responseData: Record<string, any> = {
    device_token: deviceToken,
    device,
    company: {
      id: info.company_id,
      name: info.company_name,
    },
    store: {
      id: info.id,
      name: info.name,
      address: info.address,
      phone: info.phone,
      tax_rate_bps: Number(info.tax_rate_bps ?? 0),
      tax_mode: info.tax_mode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
    },
  };

  if (enrolledUser) {
    responseData.needs_pin_setup = !enrolledUser.pin_hash;
    responseData.current_user = {
      id: enrolledUser.id,
      name: enrolledUser.name,
      role: enrolledUser.role,
      pin_set: Boolean(enrolledUser.pin_hash),
    };
  }

  return responseData;
}

async function bindReviewerStoreDevice(
  storeId: string,
  deviceFingerprint: string,
  deviceName: string,
  registeredBy: string | null
) {
  const storeRes = await pool.query(
    `SELECT s.id, s.name, s.address, s.phone, s.tax_rate_bps, s.tax_mode, c.id AS company_id, c.name AS company_name
     FROM stores s
     JOIN companies c ON c.id = s.company_id
     WHERE s.id = $1`,
    [storeId]
  );

  if (storeRes.rows.length === 0) {
    return null;
  }

  const info = storeRes.rows[0];
  const deviceToken = `chrdev_${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashDeviceToken(deviceToken);

  const upsertRes = await pool.query(
    `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, device_token_hash, registered_by, is_active, last_sync_at)
     VALUES ($1, $2, $3, $4, $5, $6, true, NOW())
     ON CONFLICT (company_id, device_fingerprint)
     DO UPDATE SET
       store_id = EXCLUDED.store_id,
       device_name = COALESCE(EXCLUDED.device_name, devices.device_name),
       device_token_hash = EXCLUDED.device_token_hash,
       registered_by = COALESCE(EXCLUDED.registered_by, devices.registered_by),
       is_active = true,
       last_sync_at = NOW(),
       updated_at = NOW()
     RETURNING id, company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at, created_at, updated_at`,
    [info.company_id, info.id, deviceFingerprint, deviceName, tokenHash, registeredBy]
  );

  return { deviceToken, device: upsertRes.rows[0], info };
}

export async function pairReviewerDevice(req: Request, res: Response): Promise<void> {
  if (!config.reviewerDemoStoreId || !config.reviewerDemoCode) {
    res.status(403).json({ success: false, message: 'Reviewer pairing tidak aktif.' });
    return;
  }

  try {
    const rawCode = typeof req.body?.code === 'string'
      ? req.body.code.trim()
      : typeof req.query?.code === 'string'
      ? req.query.code.trim()
      : '';

    if (
      !rawCode ||
      rawCode.length !== config.reviewerDemoCode.length ||
      !crypto.timingSafeEqual(Buffer.from(rawCode), Buffer.from(config.reviewerDemoCode))
    ) {
      res.status(403).json({ success: false, message: 'Kode pairing reviewer tidak valid.' });
      return;
    }

    const headerFp = req.headers['x-device-fingerprint'];
    const rawFp = (typeof headerFp === 'string' ? headerFp : undefined) || req.body?.device_fingerprint;
    const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';
    const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name.trim() || 'POS Reviewer' : 'POS Reviewer';

    if (deviceFingerprint.length < 8) {
      res.status(400).json({ success: false, message: 'device_fingerprint minimal 8 karakter' });
      return;
    }

    const bound = await bindReviewerStoreDevice(
      config.reviewerDemoStoreId,
      deviceFingerprint,
      deviceName,
      null
    );
    if (!bound) {
      res.status(404).json({ success: false, message: 'Store demo tidak ditemukan.' });
      return;
    }

    let enrolledUser: { id: string; name: string; role: 'OWNER' | 'MANAGER' | 'CASHIER'; pin_hash: string | null } | null = null;
    if (bound.device.registered_by) {
      const existingUserRes = await pool.query(
        `SELECT id, name, role, pin_hash
         FROM users
         WHERE id = $1 AND company_id = $2 AND is_active = true
         LIMIT 1`,
        [bound.device.registered_by, bound.info.company_id]
      );
      enrolledUser = existingUserRes.rows[0] || null;
    }

    if (!enrolledUser) {
      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt
         FROM users
         WHERE company_id = $1 AND store_id = $2 AND name LIKE 'Reviewer %'`,
        [bound.info.company_id, bound.info.id]
      );
      const nextNum = (countRes.rows[0]?.cnt ?? 0) + 1;
      const reviewerName = `Reviewer ${nextNum}`;
      const insertedUser = await pool.query(
        `INSERT INTO users (company_id, store_id, firebase_uid, name, role, auth_provider, is_active)
         VALUES ($1, $2, $3, $4, 'CASHIER', 'FIREBASE', true)
         RETURNING id, name, role, pin_hash`,
        [bound.info.company_id, bound.info.id, `pending-${crypto.randomUUID()}`, reviewerName]
      );
      enrolledUser = insertedUser.rows[0];
      await pool.query(
        'UPDATE devices SET registered_by = $1 WHERE id = $2',
        [enrolledUser!.id, bound.device.id]
      );
    }

    if (enrolledUser && !enrolledUser.pin_hash) {
      const existingCode = await pool.query(
        `SELECT id FROM device_pairing_codes
         WHERE used_by_device_id = $1 AND target_user_id = $2 AND pin_setup_at IS NULL AND expires_at > NOW()
         LIMIT 1`,
        [bound.device.id, enrolledUser.id]
      );
      if (existingCode.rows.length === 0) {
        const activationRaw = crypto.randomBytes(24).toString('base64url');
        await pool.query(
          `INSERT INTO device_pairing_codes (company_id, store_id, code, created_by, target_user_id, used_by_device_id, used_at, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW() + INTERVAL '30 minutes')`,
          [bound.info.company_id, bound.info.id, hashDeviceToken(activationRaw), enrolledUser.id, enrolledUser.id, bound.device.id]
        );
      }
    }

    const responseData = buildPairResponseData(bound.deviceToken, bound.device, bound.info, enrolledUser);
    res.status(200).json({
      success: true,
      message: 'Perangkat POS reviewer berhasil dipasangkan ke toko demo.',
      data: responseData,
    });
  } catch (error: any) {
    console.error('[DeviceController.pairReviewerDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memasangkan perangkat reviewer.' });
  }
}

export async function pairDemoDevice(req: Request, res: Response): Promise<void> {
  if (!config.reviewerDemoEmail || !config.reviewerDemoStoreId) {
    res.status(403).json({ success: false, message: 'Demo pairing tidak aktif.' });
    return;
  }

  try {
    let userEmail = typeof req.user?.email === 'string' ? req.user.email.trim().toLowerCase() : '';
    const registeredBy = UUID_REGEX.test(req.user?.userId || '') ? req.user!.userId : null;

    if (!userEmail && (registeredBy || req.user?.firebaseUid)) {
      const userLookup = await pool.query(
        `SELECT email
         FROM users
         WHERE ($1::uuid IS NOT NULL AND id = $1)
            OR ($2::text IS NOT NULL AND firebase_uid = $2)
         LIMIT 1`,
        [registeredBy, req.user?.firebaseUid || null]
      );
      userEmail = typeof userLookup.rows[0]?.email === 'string' ? userLookup.rows[0].email.trim().toLowerCase() : '';
    }

    if (!userEmail || userEmail !== config.reviewerDemoEmail) {
      res.status(403).json({ success: false, message: 'Akses demo pairing ditolak.' });
      return;
    }

    const headerFp = req.headers['x-device-fingerprint'];
    const rawFp = (typeof headerFp === 'string' ? headerFp : undefined) || req.body?.device_fingerprint;
    const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';
    const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name.trim() || 'POS Terminal' : 'POS Terminal';

    if (!deviceFingerprint) {
      res.status(400).json({ success: false, message: 'Header X-Device-Fingerprint wajib diisi' });
      return;
    }

    const bound = await bindReviewerStoreDevice(
      config.reviewerDemoStoreId,
      deviceFingerprint,
      deviceName,
      registeredBy
    );
    if (!bound) {
      res.status(404).json({ success: false, message: 'Store demo tidak ditemukan.' });
      return;
    }

    const userRes = await pool.query(
      `SELECT id, name, role, pin_hash
       FROM users
       WHERE company_id = $1
         AND (($2::uuid IS NOT NULL AND id = $2) OR ($3::text IS NOT NULL AND firebase_uid = $3) OR LOWER(email) = $4)
       LIMIT 1`,
      [bound.info.company_id, registeredBy, req.user?.firebaseUid || null, userEmail]
    );
    const enrolledUser = userRes.rows[0] || null;
    const responseData = buildPairResponseData(bound.deviceToken, bound.device, bound.info, enrolledUser);

    res.status(200).json({
      success: true,
      message: 'Perangkat POS berhasil dipasangkan ke toko.',
      data: responseData,
    });
  } catch (error: any) {
    console.error('[DeviceController.pairDemoDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memasangkan perangkat.' });
  }
}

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
  const candidateStoreId =
    (typeof req.body?.store_id === 'string' ? req.body.store_id.trim() : '') || req.user!.storeId || null;

  try {
    const { storeId: targetStoreId, forbidden } = await resolveStoreForCompany(companyId, candidateStoreId);

    if (forbidden || !targetStoreId) {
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
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function getDevices(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const requestedStoreId = typeof req.query.store_id === 'string' ? req.query.store_id.trim() : null;
  const storeId = req.user!.role === 'MANAGER' ? req.user!.storeId || null : requestedStoreId;

  try {
    if (req.user!.role === 'MANAGER' && !storeId) {
      res.json({ success: true, data: [] });
      return;
    }

    const params: any[] = [companyId];
    let storeFilter = '';
    if (storeId) {
      params.push(storeId);
      storeFilter = ` AND d.store_id = $${params.length}`;
    }

    const result = await pool.query(
      `SELECT d.id, d.company_id, d.store_id, s.name AS store_name, d.device_name,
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
  const isManager = req.user!.role === 'MANAGER';
  const managerStoreId = isManager ? req.user!.storeId || null : null;

  if (isManager && !managerStoreId) {
    res.status(403).json({ success: false, message: 'Manager tidak memiliki store assignment' });
    return;
  }

  try {
    const params: any[] = [
      is_active,
      typeof device_name === 'string' ? device_name.trim() : null,
      id,
      companyId,
    ];
    let storeClause = '';
    if (isManager) {
      params.push(managerStoreId);
      storeClause = ` AND store_id = $${params.length}`;
    }

    const result = await pool.query(
      `UPDATE devices
       SET is_active = COALESCE($1, is_active),
           device_name = COALESCE($2, device_name),
           updated_at = NOW()
       WHERE id = $3 AND company_id = $4${storeClause}
       RETURNING id, company_id, store_id, device_name, is_active, last_sync_at, updated_at`,
      params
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

export async function setupStaffPin(req: Request, res: Response): Promise<void> {
  if (!req.device) {
    res.status(403).json({ success: false, message: 'Autentikasi perangkat POS diperlukan.' });
    return;
  }

  const clientUserId = typeof req.body?.user_id === 'string' ? req.body.user_id.trim() : '';
  const rawActivationToken = [req.body?.activation_token, req.body?.pairing_token, req.body?.token].find(
    (value) => typeof value === 'string' && value.trim() !== ''
  );
  const activationToken = typeof rawActivationToken === 'string' ? rawActivationToken.trim() : '';
  const pin = req.body?.pin !== undefined && req.body?.pin !== null ? String(req.body.pin).trim() : '';

  if (!/^\d{6}$/.test(pin)) {
    res.status(400).json({ success: false, message: 'PIN harus berupa 6 digit angka numerik.' });
    return;
  }

  if (activationToken && (activationToken.length < 16 || activationToken.length > 128 || !/^[A-Za-z0-9_-]+$/.test(activationToken))) {
    res.status(400).json({ success: false, code: 'INVALID_ACTIVATION_TOKEN', message: 'Token aktivasi tidak valid.' });
    return;
  }

  const device = req.device;

  try {
    const pinHash = await hashPinArgon2id(pin);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      let resolvedUserId: string | null = null;
      let bindingCodeId: string | null = null;
      let bindingViaActivationToken = false;

      if (activationToken) {
        const codeRes = await client.query(
          `SELECT id, target_user_id, company_id, store_id, used_at, used_by_device_id, expires_at, pin_setup_at
           FROM device_pairing_codes
           WHERE code = $1 AND target_user_id IS NOT NULL
           FOR UPDATE`,
          [hashDeviceToken(activationToken)]
        );

        const code = codeRes.rows[0];
        const expired = code ? new Date(code.expires_at).getTime() <= Date.now() : false;
        const claimedByOtherDevice = code ? Boolean(code.used_at) && code.used_by_device_id !== device.id : false;

        if (!code || code.company_id !== device.companyId || code.store_id !== device.storeId || expired || claimedByOtherDevice || code.pin_setup_at) {
          await client.query('ROLLBACK');
          res.status(400).json({
            success: false,
            code: 'INVALID_ACTIVATION_TOKEN',
            message: 'Token aktivasi tidak valid, sudah digunakan, atau telah kedaluwarsa.',
          });
          return;
        }

        resolvedUserId = code.target_user_id;
        bindingCodeId = code.id;
        bindingViaActivationToken = true;
      } else {
        const boundRes = await client.query(
          `SELECT id, target_user_id, expires_at
           FROM device_pairing_codes
           WHERE used_by_device_id = $1 AND company_id = $2 AND store_id = $3 AND target_user_id IS NOT NULL AND pin_setup_at IS NULL
           ORDER BY used_at DESC
           LIMIT 1
           FOR UPDATE`,
          [device.id, device.companyId, device.storeId]
        );

        const bound = boundRes.rows[0];

        if (bound) {
          if (new Date(bound.expires_at).getTime() <= Date.now()) {
            await client.query('ROLLBACK');
            res.status(400).json({
              success: false,
              code: 'INVALID_ACTIVATION_TOKEN',
              message: 'Token aktivasi telah kedaluwarsa. Minta Owner/Manager membuat link aktivasi baru.',
            });
            return;
          }

          resolvedUserId = bound.target_user_id;
          bindingCodeId = bound.id;
        }
      }

      if (!resolvedUserId) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          code: 'ACTIVATION_REQUIRED',
          message: 'Perangkat ini tidak memiliki token aktivasi staf tersebut. Minta Owner/Manager membuat Link Aktivasi khusus staf ini di CMS, lalu buka link itu di perangkat ini.',
        });
        return;
      }

      if (clientUserId && clientUserId !== resolvedUserId) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          code: 'ACTIVATION_USER_MISMATCH',
          message: 'user_id tidak sesuai dengan token aktivasi.',
        });
        return;
      }

      const userRes = await client.query(
        `SELECT id, company_id, store_id, pin_hash
         FROM users
         WHERE id = $1 AND company_id = $2 AND (store_id = $3 OR store_id IS NULL)
         FOR UPDATE`,
        [resolvedUserId, device.companyId, device.storeId]
      );

      if (userRes.rows.length === 0) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Staf tidak ditemukan.' });
        return;
      }

      const user = userRes.rows[0];
      if (typeof user.pin_hash === 'string' ? user.pin_hash.trim() !== '' : Boolean(user.pin_hash)) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'PIN kasir sudah diatur. Hubungi Manager untuk reset PIN.',
        });
        return;
      }

      const updateRes = await client.query(
        `UPDATE users
         SET pin_hash = $1,
             pin_updated_at = NOW(),
             failed_attempts = 0,
             cooldown_count = 0,
             is_banned = false,
             locked_until = NULL,
             updated_at = NOW()
         WHERE id = $2 AND company_id = $3 AND pin_hash IS NULL`,
        [pinHash, resolvedUserId, device.companyId]
      );

      if (typeof updateRes.rowCount === 'number' && updateRes.rowCount === 0) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'PIN kasir sudah diatur. Hubungi Manager untuk reset PIN.',
        });
        return;
      }

      if (bindingCodeId) {
        if (bindingViaActivationToken) {
          await client.query(
            `UPDATE device_pairing_codes
             SET used_at = NOW(), used_by_device_id = $1, pin_setup_at = NOW()
             WHERE id = $2`,
            [device.id, bindingCodeId]
          );
        } else {
          await client.query(
            `UPDATE device_pairing_codes
             SET pin_setup_at = NOW()
             WHERE id = $1`,
            [bindingCodeId]
          );
        }
      }

      await client.query('COMMIT');

      res.status(200).json({
        success: true,
        message: 'PIN kasir berhasil diatur.',
      });
    } catch (error: any) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('[DeviceController.setupStaffPin] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengatur PIN kasir.' });
  }
}
