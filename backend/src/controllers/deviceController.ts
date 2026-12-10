import { Request, Response } from 'express';
import crypto from 'crypto';
import { pool } from '../config/db';
import { config } from '../config/env';
import { resolveStoreForCompany } from '../services/storeService';
import { getFirebaseAuthService, VerifiedFirebaseToken } from '../services/firebaseAuthService';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createPairingCode(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const userId = UUID_REGEX.test(req.user!.userId) ? req.user!.userId : null;
  const candidateStoreId =
    (typeof req.body?.store_id === 'string' ? req.body.store_id.trim() : '') || req.user!.storeId || null;

  try {
    const { storeId: targetStoreId, forbidden } = await resolveStoreForCompany(companyId, candidateStoreId);

    if (forbidden || !targetStoreId) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
      return;
    }

    if (req.user!.role === 'MANAGER' && req.user!.storeId && req.user!.storeId !== targetStoreId) {
      res.status(403).json({ success: false, message: 'Manager hanya dapat membuat kode pairing untuk store miliknya' });
      return;
    }

    const forceNew = req.body?.force_new === true;

    if (!forceNew) {
      const existingRes = await pool.query(
        `SELECT id, company_id, store_id, code, expires_at, created_at
         FROM device_pairing_codes
         WHERE company_id = $1 AND store_id = $2 AND used_at IS NULL AND expires_at > NOW()
         ORDER BY created_at DESC
         LIMIT 1`,
        [companyId, targetStoreId]
      );

      if (existingRes.rows.length > 0) {
        const existing = existingRes.rows[0];
        const qrPayload = JSON.stringify({ code: existing.code, store_id: existing.store_id });
        res.status(200).json({
          success: true,
          message: 'Menggunakan kode pairing aktif yang tersedia.',
          data: {
            code: existing.code,
            store_id: existing.store_id,
            expires_at: existing.expires_at,
            qr_payload: qrPayload,
            reused: true,
          },
        });
        return;
      }
    }

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const insertRes = await pool.query(
      `INSERT INTO device_pairing_codes (company_id, store_id, code, created_by, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '15 minutes')
       RETURNING id, company_id, store_id, code, expires_at, created_at`,
      [companyId, targetStoreId, code, userId]
    );

    const row = insertRes.rows[0];
    const qrPayload = JSON.stringify({ code: row.code, store_id: row.store_id });

    res.status(201).json({
      success: true,
      message: 'Kode pairing kasir berhasil dibuat (berlaku 15 menit).',
      data: {
        code: row.code,
        store_id: row.store_id,
        expires_at: row.expires_at,
        qr_payload: qrPayload,
        reused: false,
      },
    });
  } catch (error: any) {
    console.error('[DeviceController.createPairingCode] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal membuat kode pairing perangkat.' });
  }
}

export async function pairDevice(req: Request, res: Response): Promise<void> {
  const headerFp = req.headers['x-device-fingerprint'];
  const rawFp = (typeof headerFp === 'string' ? headerFp : undefined) || req.body?.device_fingerprint;
  const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const storeId = typeof req.body?.store_id === 'string' ? req.body.store_id.trim() : '';
  const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name.trim() || 'POS Terminal' : 'POS Terminal';

  if (!deviceFingerprint) {
    res.status(400).json({ success: false, message: 'Header X-Device-Fingerprint wajib diisi' });
    return;
  }

  if (!/^\d{6}$/.test(code)) {
    res.status(400).json({ success: false, message: 'Kode pairing harus berupa 6 digit angka' });
    return;
  }

  if (storeId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storeId)) {
    res.status(400).json({ success: false, message: 'Format store_id tidak valid' });
    return;
  }

  let firebaseUser: VerifiedFirebaseToken | null = null;
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token && !token.startsWith('chrdev_')) {
      try {
        firebaseUser = await getFirebaseAuthService().verifyIdToken(token);
      } catch {
        res.status(401).json({ success: false, message: 'Token Firebase tidak valid atau kedaluwarsa' });
        return;
      }
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const claimParams: any[] = [code];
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
       RETURNING id, company_id, store_id, device_fingerprint, device_name, is_active, last_sync_at, created_at, updated_at`,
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

    let enrolledUser: { id: string; name: string; role: 'OWNER' | 'MANAGER' | 'CASHIER'; pin_hash: string | null } | null = null;
    if (firebaseUser) {
      const normalizedEmail = firebaseUser.email ? firebaseUser.email.trim().toLowerCase() : null;
      const existingUserRes = await client.query(
        `SELECT id, name, role, store_id, firebase_uid, pin_hash
         FROM users
         WHERE company_id = $1
           AND (firebase_uid = $2 OR ($3::text IS NOT NULL AND LOWER(email) = $3))
         ORDER BY (CASE WHEN firebase_uid = $2 THEN 0 ELSE 1 END)
         LIMIT 1`,
        [pairing.company_id, firebaseUser.uid, normalizedEmail]
      );

      if (existingUserRes.rows.length > 0) {
        const existing = existingUserRes.rows[0];
        const nextStoreId = existing.store_id || pairing.store_id;
        const nextFbUid =
          !existing.firebase_uid || String(existing.firebase_uid).startsWith('pending-')
            ? firebaseUser.uid
            : existing.firebase_uid;
        const updatedRes = await client.query(
          `UPDATE users
           SET store_id = $1,
               firebase_uid = $2,
               updated_at = NOW()
           WHERE id = $3
           RETURNING id, name, role, pin_hash`,
          [nextStoreId, nextFbUid, existing.id]
        );
        enrolledUser = updatedRes.rows[0];
      } else {
        const displayName =
          (firebaseUser.name && firebaseUser.name.trim()) ||
          (normalizedEmail ? normalizedEmail.split('@')[0] : 'Kasir');
        const insertedRes = await client.query(
          `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role, is_active)
           VALUES ($1, $2, $3, $4, $5, 'FIREBASE', 'CASHIER', true)
           RETURNING id, name, role, pin_hash`,
          [pairing.company_id, pairing.store_id, firebaseUser.uid, displayName, normalizedEmail]
        );
        enrolledUser = insertedRes.rows[0];
      }
    }

    await client.query('COMMIT');

    if (firebaseUser && enrolledUser && (!firebaseUser.companyId || !firebaseUser.userId)) {
      try {
        await getFirebaseAuthService().setCustomUserClaims(firebaseUser.uid, {
          companyId: pairing.company_id,
          storeId: pairing.store_id,
          role: enrolledUser.role,
          userId: enrolledUser.id,
        });
      } catch (claimsErr) {
        console.warn('[DeviceController.pairDevice] Failed to update custom claims:', claimsErr);
      }
    }

    const info = storeRes.rows[0];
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

export async function resumeDevice(req: Request, res: Response): Promise<void> {
  const headerFp = req.headers['x-device-fingerprint'];
  const rawFp = (typeof headerFp === 'string' ? headerFp : undefined) || req.body?.device_fingerprint;
  const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';

  if (!deviceFingerprint) {
    res.status(400).json({ success: false, message: 'Header X-Device-Fingerprint wajib diisi' });
    return;
  }

  const firebaseIdentity = req.firebaseIdentity;
  if (!firebaseIdentity) {
    res.status(401).json({ success: false, message: 'Autentikasi Firebase diperlukan' });
    return;
  }

  const normalizedEmail = firebaseIdentity.email ? firebaseIdentity.email.trim().toLowerCase() : null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      `SELECT id, company_id, store_id, name, role, firebase_uid, pin_hash
       FROM users
       WHERE is_active = true
         AND (firebase_uid = $1 OR ($2::text IS NOT NULL AND LOWER(email) = $2))
       ORDER BY (CASE WHEN firebase_uid = $1 THEN 0 ELSE 1 END)
       LIMIT 1`,
      [firebaseIdentity.firebaseUid, normalizedEmail]
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({
        success: false,
        code: 'DEVICE_NOT_PAIRED',
        message: 'Akun belum terdaftar pada toko. Silakan lakukan pairing perangkat.',
      });
      return;
    }

    const matchedUser = userRes.rows[0];
    const deviceRes = await client.query(
      `SELECT id, company_id, store_id, device_fingerprint, device_name, is_active, last_sync_at, created_at, updated_at
       FROM devices
       WHERE company_id = $1 AND device_fingerprint = $2 AND is_active = true
       LIMIT 1
       FOR UPDATE`,
      [matchedUser.company_id, deviceFingerprint]
    );

    if (deviceRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({
        success: false,
        code: 'DEVICE_NOT_PAIRED',
        message: 'Perangkat belum dipasangkan. Masukkan kode pairing dari Web CMS.',
      });
      return;
    }

    const existingDevice = deviceRes.rows[0];
    const deviceToken = `chrdev_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = hashDeviceToken(deviceToken);

    const updatedDeviceRes = await client.query(
      `UPDATE devices
       SET device_token_hash = $1,
           last_sync_at = NOW(),
           updated_at = NOW()
       WHERE id = $2
       RETURNING id, company_id, store_id, device_fingerprint, device_name, is_active, last_sync_at, created_at, updated_at`,
      [tokenHash, existingDevice.id]
    );

    if (!matchedUser.firebase_uid || String(matchedUser.firebase_uid).startsWith('pending-')) {
      await client.query(
        'UPDATE users SET firebase_uid = $1, updated_at = NOW() WHERE id = $2',
        [firebaseIdentity.firebaseUid, matchedUser.id]
      );
    }

    const storeRes = await client.query(
      `SELECT s.id, s.name, s.address, s.phone, c.id AS company_id, c.name AS company_name
       FROM stores s
       JOIN companies c ON c.id = s.company_id
       WHERE s.id = $1 AND s.company_id = $2`,
      [existingDevice.store_id, existingDevice.company_id]
    );

    if (storeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({
        success: false,
        code: 'DEVICE_NOT_PAIRED',
        message: 'Toko untuk perangkat ini tidak ditemukan.',
      });
      return;
    }

    await client.query('COMMIT');

    const info = storeRes.rows[0];
    const responseData = buildPairResponseData(deviceToken, updatedDeviceRes.rows[0], info, matchedUser);

    res.status(200).json({
      success: true,
      message: 'Perangkat POS dikenali dan sesi berhasil dipulihkan.',
      data: responseData,
    });
  } catch (error: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[DeviceController.resumeDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memulihkan sesi perangkat.' });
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

    const storeRes = await pool.query(
      `SELECT s.id, s.name, s.address, s.phone, c.id AS company_id, c.name AS company_name
       FROM stores s
       JOIN companies c ON c.id = s.company_id
       WHERE s.id = $1`,
      [config.reviewerDemoStoreId]
    );

    if (storeRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Store demo tidak ditemukan.' });
      return;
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
       RETURNING id, company_id, store_id, device_fingerprint, device_name, is_active, last_sync_at, created_at, updated_at`,
      [info.company_id, info.id, deviceFingerprint, deviceName, tokenHash, registeredBy]
    );

    const device = upsertRes.rows[0];
    const userRes = await pool.query(
      `SELECT id, name, role, pin_hash
       FROM users
       WHERE company_id = $1
         AND (($2::uuid IS NOT NULL AND id = $2) OR ($3::text IS NOT NULL AND firebase_uid = $3) OR LOWER(email) = $4)
       LIMIT 1`,
      [info.company_id, registeredBy, req.user?.firebaseUid || null, userEmail]
    );
    const enrolledUser = userRes.rows[0] || null;
    const responseData = buildPairResponseData(deviceToken, device, info, enrolledUser);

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
