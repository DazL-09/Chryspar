import { Request, Response } from 'express';
import crypto from 'crypto';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { HttpError } from '../utils/httpError';
import { hashPinArgon2id } from '../utils/pinHash';
import { resolveStoreForCompany } from '../services/storeService';

export async function getUsers(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const managerStoreId = req.user!.role === 'MANAGER' ? req.user!.storeId || null : null;

  try {
    if (req.user!.role === 'MANAGER' && !managerStoreId) {
      res.json({ success: true, data: [] });
      return;
    }

    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.avatar_url, u.is_active, u.created_at,
              u.store_id, s.name AS store_name,
              u.pin_updated_at, u.failed_attempts, u.cooldown_count, u.locked_until, u.is_banned
       FROM users u
       LEFT JOIN stores s ON s.id = u.store_id
       WHERE u.company_id = $1 AND ($2::uuid IS NULL OR u.store_id = $2)
       ORDER BY (CASE WHEN u.role = 'OWNER' THEN 1 WHEN u.role = 'MANAGER' THEN 2 ELSE 3 END), u.name ASC`,
      [companyId, managerStoreId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error: any) {
    console.error('[UserController.getUsers] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data staf' });
  }
}

export async function createUser(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { name, role = 'CASHIER', pin, store_id, email, avatar_url } = req.body;

  if (!name || name.trim() === '') {
    res.status(400).json({ success: false, message: 'Nama staf wajib diisi' });
    return;
  }

  const validRoles = ['OWNER', 'MANAGER', 'CASHIER'];
  if (!validRoles.includes(role)) {
    res.status(400).json({ success: false, message: 'Role tidak valid' });
    return;
  }

  try {
    let pinHash: string | null = null;
    let pinUpdatedAt: Date | null = null;
    const trimmedPin = pin !== undefined && pin !== null ? pin.toString().trim() : '';
    if (trimmedPin !== '') {
      if (!/^\d{6}$/.test(trimmedPin)) {
        res.status(400).json({ success: false, message: 'PIN Kasir harus berupa 6 digit angka numerik' });
        return;
      }
      pinHash = await hashPinArgon2id(trimmedPin);
      pinUpdatedAt = new Date();
    }

    let normalizedEmail: string | null = null;
    if (typeof email === 'string' && email.trim() !== '') {
      normalizedEmail = email.trim().toLowerCase();
      const existing = await pool.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        res.status(409).json({ success: false, message: 'Email sudah digunakan oleh user lain' });
        return;
      }
    }

    const requestedStoreId = typeof store_id === 'string' && store_id.trim() !== '' ? store_id.trim() : req.user!.storeId;
    const { storeId: targetStoreId, forbidden } = await resolveStoreForCompany(companyId, requestedStoreId);
    if (forbidden) {
      res.status(403).json({ success: false, message: 'Akses ke toko ditolak atau toko tidak ditemukan' });
      return;
    }

    if (req.user!.role === 'MANAGER') {
      if (role !== 'CASHIER') {
        res.status(403).json({ success: false, message: 'Manager hanya dapat membuat akun Kasir' });
        return;
      }
      if (!req.user!.storeId || targetStoreId !== req.user!.storeId) {
        res.status(403).json({ success: false, message: 'Manager hanya dapat membuat akun untuk store miliknya' });
        return;
      }
    }

    const authProvider = role === 'CASHIER' && pinHash ? 'LOCAL_PIN' : 'FIREBASE';
    const firebaseUid =
      authProvider === 'FIREBASE'
        ? `${role === 'CASHIER' ? 'pending' : 'legacy'}-${crypto.randomUUID()}`
        : null;

    const normalizedAvatarUrl =
      typeof avatar_url === 'string' && avatar_url.trim() !== '' ? avatar_url.trim() : null;

    const result = await pool.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, password_hash, pin_hash, pin_updated_at, auth_provider, role, avatar_url, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)
       RETURNING id, name, email, role, store_id, avatar_url, pin_updated_at, failed_attempts, locked_until, is_active, created_at`,
      [companyId, targetStoreId, firebaseUid, name.trim(), normalizedEmail, null, pinHash, pinUpdatedAt, authProvider, role, normalizedAvatarUrl]
    );

    await recordAuditLog({
      companyId,
      userId: req.user!.userId,
      action: 'CREATE_USER',
      entity: 'USERS',
      entityId: result.rows[0].id,
      details: { name, role, store_id: targetStoreId },
    });

    res.status(201).json({
      success: true,
      message: `Staf ${name} (${role}) berhasil ditambahkan.`,
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[UserController.createUser] Error:', error);
    if (error?.code === '23505') {
      res.status(409).json({ success: false, message: 'Email atau data staf sudah terdaftar' });
      return;
    }
    if (error?.code === '23514' || error?.code === '22P02') {
      res.status(400).json({ success: false, message: 'Data staf tidak valid' });
      return;
    }
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;
  const { name, store_id, pin, is_active, unlock, avatar_url } = req.body;

  try {
    const existingUser = await pool.query('SELECT id, role, store_id FROM users WHERE id = $1 AND company_id = $2', [id, companyId]);
    if (existingUser.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Staf tidak ditemukan' });
      return;
    }

    const targetUser = existingUser.rows[0];
    if (req.user!.role === 'MANAGER') {
      if (targetUser.role !== 'CASHIER' || !req.user!.storeId || targetUser.store_id !== req.user!.storeId) {
        res.status(403).json({ success: false, message: 'Manager hanya dapat mengubah akun Kasir di store miliknya' });
        return;
      }
      if (
        store_id !== undefined &&
        store_id !== null &&
        String(store_id).trim() !== '' &&
        String(store_id).trim() !== req.user!.storeId
      ) {
        res.status(403).json({ success: false, message: 'Manager hanya dapat menugaskan staf ke store miliknya' });
        return;
      }
    }

    if (store_id !== undefined && store_id !== null && String(store_id).trim() !== '') {
      const { forbidden } = await resolveStoreForCompany(companyId, String(store_id).trim());
      if (forbidden) {
        res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
        return;
      }
    }

    const hasAvatar = avatar_url !== undefined;
    const normalizedAvatar = hasAvatar
      ? typeof avatar_url === 'string' && avatar_url.trim() !== ''
        ? avatar_url.trim()
        : null
      : null;

    let pinUpdateClause = '';
    const params: any[] = [
      name ? name.trim() : undefined,
      store_id,
      is_active === undefined || is_active === null ? null : is_active,
      hasAvatar,
      normalizedAvatar,
      id,
      companyId,
    ];

    if (pin !== undefined && pin !== '') {
      if (!/^\d{6}$/.test(pin.toString().trim())) {
        res.status(400).json({ success: false, message: 'PIN harus berupa 6 digit angka numerik' });
        return;
      }
      const pinHash = await hashPinArgon2id(pin.toString().trim());
      params.push(pinHash);
      pinUpdateClause = `, pin_hash = $${params.length}, pin_updated_at = NOW(), failed_attempts = 0, cooldown_count = 0, locked_until = NULL, is_banned = false`;
    } else if (unlock === true) {
      pinUpdateClause = `, failed_attempts = 0, cooldown_count = 0, locked_until = NULL, is_banned = false`;
    }

    const queryText = `
      UPDATE users
      SET name = COALESCE($1, name),
          store_id = COALESCE($2, store_id),
          is_active = COALESCE($3, is_active),
          avatar_url = CASE WHEN $4::boolean THEN $5 ELSE avatar_url END,
          updated_at = NOW()
          ${pinUpdateClause}
      WHERE id = $6 AND company_id = $7
      RETURNING id, name, email, role, store_id, avatar_url, pin_updated_at, failed_attempts, cooldown_count, locked_until, is_banned, is_active, updated_at
    `;

    const result = await pool.query(queryText, params);

    res.json({
      success: true,
      message: 'Data staf berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[UserController.updateUser] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function deleteUser(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const { id } = req.params;

  if (id === req.user!.userId) {
    res.status(400).json({ success: false, message: 'Tidak dapat menghapus akun sendiri yang sedang aktif' });
    return;
  }

  try {
    const { targetName, hasReferences } = await withTransaction(async (client) => {
      const targetRes = await client.query(
        'SELECT id, name, role, email, store_id FROM users WHERE id = $1 AND company_id = $2 LIMIT 1',
        [id, companyId]
      );

      if (targetRes.rows.length === 0) {
        throw new HttpError(404, 'Staf tidak ditemukan');
      }

      const target = targetRes.rows[0];
      if (target.role === 'OWNER' && req.user!.role !== 'OWNER') {
        throw new HttpError(403, 'Hanya OWNER yang dapat menghapus akun OWNER');
      }
      if (req.user!.role === 'MANAGER') {
        if (target.role !== 'CASHIER' || !req.user!.storeId || target.store_id !== req.user!.storeId) {
          throw new HttpError(403, 'Manager hanya dapat menghapus akun Kasir di store miliknya');
        }
      }

      const refRes = await client.query(
        `SELECT
          EXISTS(SELECT 1 FROM orders WHERE company_id = $2 AND (cashier_id = $1 OR void_by = $1)) AS has_orders,
          EXISTS(SELECT 1 FROM cash_shifts WHERE company_id = $2 AND user_id = $1) AS has_shifts,
          EXISTS(SELECT 1 FROM inventory_ledger WHERE company_id = $2 AND user_id = $1) AS has_ledger`,
        [id, companyId]
      );

      const refs = refRes.rows[0];
      const refsExist = Boolean(refs?.has_orders || refs?.has_shifts || refs?.has_ledger);

      if (refsExist) {
        await client.query(
          'UPDATE users SET is_active = false, updated_at = NOW() WHERE id = $1 AND company_id = $2',
          [id, companyId]
        );
      } else {
        await client.query('DELETE FROM users WHERE id = $1 AND company_id = $2', [id, companyId]);
      }

      await recordAuditLog(
        {
          companyId,
          userId: req.user!.userId,
          action: 'DELETE_USER',
          entity: 'USERS',
          entityId: id,
          details: {
            target_user_id: id,
            name: target.name,
            role: target.role,
            mode: refsExist ? 'DEACTIVATED' : 'DELETED',
          },
        },
        client
      );

      return { targetName: target.name, hasReferences: refsExist };
    });

    res.json({
      success: true,
      deleted: !hasReferences,
      deactivated: hasReferences,
      message: hasReferences
        ? `Akun staf "${targetName}" dinonaktifkan karena memiliki riwayat transaksi.`
        : `Akun staf "${targetName}" telah dihapus.`,
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[UserController.deleteUser] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function setMyPin(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;

  if (req.device) {
    res.status(403).json({
      success: false,
      code: 'USE_SETUP_STAFF_PIN',
      message: 'Setup PIN perangkat harus melalui endpoint setup PIN staf dengan token aktivasi.',
    });
    return;
  }

  const rawPin = req.body?.pin !== undefined && req.body?.pin !== null ? req.body.pin.toString().trim() : '';

  if (!/^\d{6}$/.test(rawPin)) {
    res.status(400).json({ success: false, message: 'PIN harus berupa 6 digit angka numerik' });
    return;
  }

  const targetUserId = req.user!.userId;

  try {
    const pinHash = await hashPinArgon2id(rawPin);
    const result = await pool.query(
      `UPDATE users
       SET pin_hash = $1,
           pin_updated_at = NOW(),
           failed_attempts = 0,
           cooldown_count = 0,
           locked_until = NULL,
           is_banned = false,
           updated_at = NOW()
       WHERE id = $2 AND company_id = $3 AND is_active = true
       RETURNING id`,
      [pinHash, targetUserId, companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Staf tidak ditemukan' });
      return;
    }

    res.status(200).json({
      success: true,
      pin_set: true,
    });
  } catch (error: any) {
    console.error('[UserController.setMyPin] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menyimpan PIN staf.' });
  }
}

export async function updateMyProfile(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  if (req.device) {
    res.status(403).json({
      success: false,
      code: 'DEVICE_TOKEN_FORBIDDEN',
      message: 'Profil pengguna hanya dapat diubah dengan sesi pengguna.',
    });
    return;
  }

  const { companyId } = req.user;
  const userId = req.user.userId;

  const { name, avatar_url } = req.body ?? {};

  const setClauses: string[] = [];
  const params: any[] = [];

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '') {
      res.status(400).json({ success: false, message: 'Nama tidak boleh kosong' });
      return;
    }
    params.push(name.trim());
    setClauses.push(`name = $${params.length}`);
  }

  if (avatar_url !== undefined) {
    if (avatar_url !== null && typeof avatar_url !== 'string') {
      res.status(400).json({ success: false, message: 'Format avatar_url tidak valid' });
      return;
    }
    const normalizedAvatarUrl = typeof avatar_url === 'string' ? avatar_url.trim() || null : null;
    params.push(normalizedAvatarUrl);
    setClauses.push(`avatar_url = $${params.length}`);
  }

  if (setClauses.length === 0) {
    res.status(400).json({ success: false, message: 'Tidak ada data profil yang diperbarui' });
    return;
  }

  setClauses.push('updated_at = NOW()');
  params.push(userId, companyId);
  const userIdParamIdx = params.length - 1;
  const companyIdParamIdx = params.length;

  try {
    const result = await pool.query(
      `UPDATE users
       SET ${setClauses.join(', ')}
       WHERE id = $${userIdParamIdx} AND company_id = $${companyIdParamIdx}
       RETURNING id, name, email, role, store_id, company_id, avatar_url`,
      params
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User tidak ditemukan' });
      return;
    }

    res.json({
      success: true,
      message: 'Profil berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[UserController.updateMyProfile] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui profil.' });
  }
}
