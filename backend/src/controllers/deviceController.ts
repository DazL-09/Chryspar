import { Request, Response } from 'express';
import crypto from 'crypto';
import { pool } from '../config/db';
import { config } from '../config/env';
import { resolveStoreForCompany } from '../services/storeService';
import { getFirebaseAuthService, VerifiedFirebaseToken } from '../services/firebaseAuthService';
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

  if (rawStoreId && !UUID_REGEX.test(rawStoreId)) {
    res.status(400).json({ success: false, message: 'store_id harus berupa UUID yang valid' });
    return;
  }

  const candidateStoreId = rawStoreId || req.user.storeId || null;

  try {
    const { storeId: targetStoreId, forbidden } = await resolveStoreForCompany(companyId, candidateStoreId);

    if (forbidden || !targetStoreId) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
      return;
    }

    if (req.user.role === 'MANAGER' && req.user.storeId && req.user.storeId !== targetStoreId) {
      res.status(403).json({ success: false, message: 'Manager hanya dapat membuat kode pairing untuk store miliknya' });
      return;
    }

    if (userId) {
      await pool.query(
        `UPDATE device_pairing_codes
         SET expires_at = NOW()
         WHERE company_id = $1 AND created_by = $2 AND used_by_device_id IS NULL AND expires_at > NOW()`,
        [companyId, userId]
      );
    }

    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = hashDeviceToken(rawToken);
    const insertRes = await pool.query(
      `INSERT INTO device_pairing_codes (company_id, store_id, code, created_by, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '5 minutes')
       RETURNING id, company_id, store_id, expires_at, created_at`,
      [companyId, targetStoreId, tokenHash, userId]
    );

    const row = insertRes.rows[0];

    res.status(201).json({
      success: true,
      message: 'Pairing link berhasil dibuat (berlaku 5 menit).',
      data: {
        id: row.id,
        code: rawToken,
        store_id: row.store_id,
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
      `SELECT id, store_id, expires_at, used_at, used_by_device_id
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
       RETURNING id, company_id, store_id, created_by`,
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
      `SELECT s.id, s.name, s.address, s.phone, c.id AS company_id, c.name AS company_name
       FROM stores s
       JOIN companies c ON c.id = s.company_id
       WHERE s.id = $1 AND s.company_id = $2`,
      [pairing.store_id, pairing.company_id]
    );

    await client.query('COMMIT');

    const info = storeRes.rows[0] || {
      id: pairing.store_id,
      name: 'Toko',
      address: null,
      phone: null,
      company_id: pairing.company_id,
      company_name: '',
    };
    const responseData = buildPairResponseData(deviceToken, device, info, null);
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
  info: { id: string; name: string; address: string | null; phone: string | null; company_id: string; company_name: string },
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
    `SELECT s.id, s.name, s.address, s.phone, c.id AS company_id, c.name AS company_name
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

export async function setupStaffPin(req: Request, res: Response): Promise<void> {
  if (!req.device) {
    res.status(403).json({ success: false, message: 'Autentikasi perangkat POS diperlukan.' });
    return;
  }

  const userId = typeof req.body?.user_id === 'string' ? req.body.user_id.trim() : '';
  const pin = req.body?.pin !== undefined && req.body?.pin !== null ? String(req.body.pin).trim() : '';

  if (!UUID_REGEX.test(userId)) {
    res.status(400).json({ success: false, message: 'user_id harus berupa UUID yang valid.' });
    return;
  }

  if (!/^\d{6}$/.test(pin)) {
    res.status(400).json({ success: false, message: 'PIN harus berupa 6 digit angka numerik.' });
    return;
  }

  try {
    const userRes = await pool.query(
      `SELECT id, company_id, store_id, pin_hash
       FROM users
       WHERE id = $1 AND company_id = $2 AND (store_id = $3 OR store_id IS NULL)`,
      [userId, req.device.companyId, req.device.storeId]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Staf tidak ditemukan.' });
      return;
    }

    const user = userRes.rows[0];
    if (typeof user.pin_hash === 'string' ? user.pin_hash.trim() !== '' : Boolean(user.pin_hash)) {
      res.status(409).json({
        success: false,
        message: 'PIN kasir sudah diatur. Hubungi Manager untuk reset PIN.',
      });
      return;
    }

    const pinHash = await hashPinArgon2id(pin);
    await pool.query(
      `UPDATE users
       SET pin_hash = $1,
           failed_attempts = 0,
           cooldown_count = 0,
           is_banned = false,
           locked_until = NULL,
           updated_at = NOW()
       WHERE id = $2 AND company_id = $3`,
      [pinHash, userId, req.device.companyId]
    );

    res.status(200).json({
      success: true,
      message: 'PIN kasir berhasil diatur.',
    });
  } catch (error: any) {
    console.error('[DeviceController.setupStaffPin] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengatur PIN kasir.' });
  }
}
