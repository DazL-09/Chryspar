import { Request, Response } from 'express';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { getFirebaseAuthService } from '../services/firebaseAuthService';
import { HttpError } from '../utils/httpError';
import { verifyPinHash } from '../utils/pinHash';
import { buildOtpAuthUrl, generateTotpSecret, verifyTotpCode } from '../services/totpService';

export async function onboardOwner(req: Request, res: Response): Promise<void> {
  if (!req.firebaseIdentity) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  const { firebaseUid, email: tokenEmail, name: tokenName } = req.firebaseIdentity;
  const { company_name, store_name, name } = req.body;
  const ownerName = (name && String(name).trim()) || tokenName || (tokenEmail ? tokenEmail.split('@')[0] : 'Owner');

  if (!company_name || !String(company_name).trim()) {
    res.status(400).json({
      success: false,
      message: 'Nama perusahaan (company_name) wajib diisi',
    });
    return;
  }

  const normalizedEmail = tokenEmail ? tokenEmail.trim().toLowerCase() : null;
  const targetStoreName = store_name && String(store_name).trim() !== '' ? String(store_name).trim() : 'Toko Utama';

  try {
    const data = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT id FROM users WHERE firebase_uid = $1 OR ($2::text IS NOT NULL AND email = $2)',
        [firebaseUid, normalizedEmail]
      );
      if (existing.rows.length > 0) {
        throw new HttpError(409, 'Akun sudah terdaftar pada sistem.');
      }

      const compResult = await client.query(
        'INSERT INTO companies (name) VALUES ($1) RETURNING id, name, created_at',
        [String(company_name).trim()]
      );
      const company = compResult.rows[0];

      const storeResult = await client.query(
        'INSERT INTO stores (company_id, name, is_default) VALUES ($1, $2, true) RETURNING id, name, is_default',
        [company.id, targetStoreName]
      );
      const store = storeResult.rows[0];

      const userResult = await client.query(
        `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role, mfa_enabled, is_active)
         VALUES ($1, $2, $3, $4, $5, 'FIREBASE', 'OWNER', false, true)
         RETURNING id, name, email, role, mfa_enabled, created_at`,
        [company.id, store.id, firebaseUid, ownerName, normalizedEmail]
      );
      const user = userResult.rows[0];

      await recordAuditLog(
        {
          companyId: company.id,
          userId: user.id,
          action: 'REGISTER_OWNER',
          entity: 'COMPANIES',
          entityId: company.id,
          details: { company_name: company.name, store_name: store.name },
        },
        client
      );

      await getFirebaseAuthService().setCustomUserClaims(firebaseUid, {
        companyId: company.id,
        storeId: store.id,
        role: 'OWNER',
        userId: user.id,
        mfaVerified: false,
      });

      return {
        mfa_required: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          mfa_enabled: user.mfa_enabled,
        },
        company: {
          id: company.id,
          name: company.name,
        },
        store: {
          id: store.id,
          name: store.name,
        },
      };
    });

    res.status(201).json({
      success: true,
      message: 'Onboarding pemilik usaha dan toko berhasil.',
      data,
    });
  } catch (error) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[AuthController.onboardOwner] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal melakukan onboarding bisnis' });
  }
}

export async function setupTotpMfa(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  try {
    const secret = generateTotpSecret();
    const result = await pool.query(
      `UPDATE users SET totp_secret = $1, updated_at = NOW()
       WHERE id = $2 AND company_id = $3
       RETURNING email, name`,
      [secret, req.user.userId, req.user.companyId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User tidak ditemukan' });
      return;
    }

    const accountLabel = result.rows[0].email || result.rows[0].name || req.user.userId;
    const otpauthUrl = buildOtpAuthUrl(accountLabel, secret);

    res.json({
      success: true,
      data: {
        secret,
        otpauth_url: otpauthUrl,
      },
    });
  } catch (error) {
    console.error('[AuthController.setupTotpMfa] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menyiapkan TOTP MFA' });
  }
}

export async function verifyTotpMfa(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  const { code } = req.body;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ success: false, message: 'Kode TOTP 6 digit wajib diisi' });
    return;
  }

  try {
    const userRes = await pool.query(
      'SELECT id, totp_secret FROM users WHERE id = $1 AND company_id = $2',
      [req.user.userId, req.user.companyId]
    );

    if (userRes.rows.length === 0 || !userRes.rows[0].totp_secret) {
      res.status(400).json({ success: false, message: 'TOTP MFA belum disiapkan' });
      return;
    }

    const isValid = verifyTotpCode(userRes.rows[0].totp_secret, code);
    if (!isValid) {
      res.status(401).json({ success: false, message: 'Kode TOTP tidak valid' });
      return;
    }

    await pool.query(
      'UPDATE users SET mfa_enabled = true, mfa_verified_at = NOW(), updated_at = NOW() WHERE id = $1 AND company_id = $2',
      [req.user.userId, req.user.companyId]
    );

    await getFirebaseAuthService().setCustomUserClaims(req.user.firebaseUid, {
      companyId: req.user.companyId,
      storeId: req.user.storeId ?? null,
      role: req.user.role,
      userId: req.user.userId,
      mfaVerified: true,
    });

    res.json({
      success: true,
      message: 'Verifikasi TOTP MFA berhasil.',
      data: {
        mfa_enabled: true,
        mfa_verified: true,
      },
    });
  } catch (error) {
    console.error('[AuthController.verifyTotpMfa] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memverifikasi TOTP MFA' });
  }
}

export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  try {
    const userRes = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.mfa_enabled, u.avatar_url, u.company_id, u.store_id,
              c.name AS company_name
       FROM users u
       JOIN companies c ON c.id = u.company_id
       WHERE u.id = $1 AND u.company_id = $2`,
      [req.user.userId, req.user.companyId]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'User tidak ditemukan' });
      return;
    }

    const user = userRes.rows[0];

    const storesRes = await pool.query(
      'SELECT id, name, address, phone, is_default FROM stores WHERE company_id = $1 ORDER BY is_default DESC, created_at ASC',
      [req.user.companyId]
    );

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          mfa_enabled: Boolean(user.mfa_enabled),
          avatar_url: user.avatar_url || null,
        },
        mfa_verified: req.user.mfaVerified,
        company: {
          id: user.company_id,
          name: user.company_name,
        },
        storeId: req.user.storeId || (storesRes.rows[0] ? storesRes.rows[0].id : null),
        stores: storesRes.rows,
      },
    });
  } catch (error: any) {
    console.error('[AuthController.getMe] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  const { name, avatar_url, company_name } = req.body || {};

  if (name !== undefined && String(name).trim() === '') {
    res.status(400).json({ success: false, message: 'Nama pengguna tidak boleh kosong' });
    return;
  }

  if (req.user.role === 'OWNER' && company_name !== undefined && String(company_name).trim() === '') {
    res.status(400).json({ success: false, message: 'Nama bisnis tidak boleh kosong' });
    return;
  }

  const hasName = name !== undefined;
  const trimmedName = hasName ? String(name).trim() : null;
  const hasAvatar = avatar_url !== undefined;
  const normalizedAvatar = hasAvatar ? (avatar_url ? String(avatar_url).trim() : null) : null;

  try {
    const authUser = req.user;
    const row = await withTransaction(async (client) => {
      if (hasName || hasAvatar) {
        await client.query(
          `UPDATE users
           SET name = COALESCE($1, name),
               avatar_url = CASE WHEN $2::boolean THEN $3 ELSE avatar_url END,
               updated_at = NOW()
           WHERE id = $4 AND company_id = $5`,
          [trimmedName, hasAvatar, normalizedAvatar, authUser.userId, authUser.companyId]
        );
      }

      if (authUser.role === 'OWNER' && company_name !== undefined) {
        await client.query(
          `UPDATE companies
           SET name = $1, updated_at = NOW()
           WHERE id = $2`,
          [String(company_name).trim(), authUser.companyId]
        );
      }

      const updatedRes = await client.query(
        `SELECT u.id, u.name, u.email, u.role, u.mfa_enabled, u.avatar_url, u.company_id,
                c.name AS company_name
         FROM users u
         JOIN companies c ON c.id = u.company_id
         WHERE u.id = $1 AND u.company_id = $2`,
        [authUser.userId, authUser.companyId]
      );

      if (updatedRes.rows.length === 0) {
        throw new HttpError(404, 'User tidak ditemukan');
      }
      return updatedRes.rows[0];
    });

    res.json({
      success: true,
      data: {
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          mfa_enabled: Boolean(row.mfa_enabled),
          avatar_url: row.avatar_url || null,
        },
        company: {
          id: row.company_id,
          name: row.company_name,
        },
      },
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[AuthController.updateMe] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui profil pengguna.' });
  }
}

export async function deleteMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  try {
    const authUser = req.user;
    await withTransaction(async (client) => {
      const userRes = await client.query(
        `UPDATE users
         SET is_active = false, mfa_verified_at = NULL, updated_at = NOW()
         WHERE id = $1 AND company_id = $2
         RETURNING id, name, role, email`,
        [authUser.userId, authUser.companyId]
      );

      if (userRes.rows.length === 0) {
        throw new HttpError(404, 'User tidak ditemukan');
      }

      const user = userRes.rows[0];
      await client.query('UPDATE refresh_tokens SET revoked = true WHERE user_id = $1', [authUser.userId]);
      await recordAuditLog(
        {
          companyId: authUser.companyId,
          userId: authUser.userId,
          action: 'DELETE_ACCOUNT',
          entity: 'USERS',
          entityId: authUser.userId,
          details: {
            name: user.name,
            role: user.role,
            email: user.email,
            mode: 'DEACTIVATED',
          },
        },
        client
      );
    });

    try {
      await getFirebaseAuthService().revokeRefreshTokens(req.user.firebaseUid);
    } catch {
      // Ignore if mock/legacy uid is not registered in Firebase
    }

    res.json({ success: true, message: 'Akun Anda telah berhasil dinonaktifkan.' });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[AuthController.deleteMe] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus akun.' });
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  if (req.user) {
    try {
      await getFirebaseAuthService().revokeRefreshTokens(req.user.firebaseUid);
    } catch {
      // Ignore if mock/legacy uid is not registered in Firebase
    }
    await pool.query('UPDATE users SET mfa_verified_at = NULL, updated_at = NOW() WHERE id = $1', [req.user.userId]);
    await pool.query('UPDATE refresh_tokens SET revoked = true WHERE user_id = $1', [req.user.userId]);
  }
  res.json({ success: true, message: 'Logout berhasil' });
}

export async function loginCashier(req: Request, res: Response): Promise<void> {
  const { store_id, pin, cashier_id } = req.body;

  if (!store_id || !pin || !cashier_id) {
    res.status(400).json({ success: false, message: 'store_id, cashier_id, dan pin 6-digit diperlukan' });
    return;
  }

  const pinStr = pin.toString().trim();
  if (!/^\d{6}$/.test(pinStr)) {
    res.status(400).json({ success: false, message: 'PIN Kasir harus berupa 6 digit angka numerik' });
    return;
  }

  try {
    const outcome = await withTransaction(async (client) => {
      const result = await client.query(
        `SELECT u.id, u.company_id, u.store_id, u.name, u.role, u.pin_hash, u.is_active,
                u.failed_attempts, u.cooldown_count, u.locked_until, u.is_banned,
                s.name AS store_name, c.name AS company_name
         FROM users u
         JOIN stores s ON s.id = u.store_id
         JOIN companies c ON c.id = u.company_id
         WHERE u.store_id = $1 AND u.id = $2 AND u.is_active = true AND u.pin_hash IS NOT NULL
         FOR UPDATE OF u`,
        [store_id, cashier_id]
      );

      if (result.rows.length === 0) {
        return {
          status: 401,
          body: { success: false, message: 'PIN Kasir tidak cocok atau akun tidak aktif' },
        };
      }

      const targetUser = result.rows[0];
      if (targetUser.is_banned) {
        return {
          status: 403,
          body: {
            success: false,
            code: 'PIN_BANNED',
            message: 'Akun diblokir karena terlalu banyak kesalahan PIN. Hubungi Owner/Manager untuk membuka kunci.',
          },
        };
      }
      if (targetUser.locked_until && new Date(targetUser.locked_until) > new Date()) {
        return {
          status: 403,
          body: {
            success: false,
            code: 'PIN_LOCKED',
            message: 'Akun kasir terkunci 15 menit karena 3x kesalahan PIN.',
            locked_until: targetUser.locked_until,
          },
        };
      }

      const isMatch = await verifyPinHash(pinStr, targetUser.pin_hash);
      if (!isMatch) {
        const nextAttempts = (targetUser.failed_attempts || 0) + 1;
        if (nextAttempts >= 3) {
          const nextCooldowns = (targetUser.cooldown_count || 0) + 1;
          if (nextCooldowns > 2) {
            await client.query(
              `UPDATE users
               SET failed_attempts = 0,
                   cooldown_count = $1,
                   locked_until = NULL,
                   is_banned = true,
                   updated_at = NOW()
               WHERE id = $2`,
              [nextCooldowns, targetUser.id]
            );
            return {
              status: 403,
              body: {
                success: false,
                code: 'PIN_BANNED',
                message: 'Akun diblokir karena terlalu banyak kesalahan PIN. Hubungi Owner/Manager untuk membuka kunci.',
              },
            };
          }

          const lockRes = await client.query(
            `UPDATE users
             SET failed_attempts = 0,
                 cooldown_count = $1,
                 locked_until = NOW() + INTERVAL '15 minutes',
                 updated_at = NOW()
             WHERE id = $2
             RETURNING locked_until`,
            [nextCooldowns, targetUser.id]
          );
          return {
            status: 403,
            body: {
              success: false,
              code: 'PIN_LOCKED',
              message: 'Akun kasir terkunci 15 menit karena 3x kesalahan PIN.',
              locked_until: lockRes.rows[0]?.locked_until,
              cooldown_count: nextCooldowns,
            },
          };
        }

        await client.query(
          'UPDATE users SET failed_attempts = $1, updated_at = NOW() WHERE id = $2',
          [nextAttempts, targetUser.id]
        );
        return {
          status: 401,
          body: { success: false, message: 'PIN Kasir tidak cocok atau akun tidak aktif' },
        };
      }

      if (targetUser.failed_attempts > 0 || targetUser.cooldown_count > 0 || targetUser.locked_until) {
        await client.query(
          'UPDATE users SET failed_attempts = 0, cooldown_count = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1',
          [targetUser.id]
        );
      }

      return {
        status: 200,
        body: {
          success: true,
          message: 'Login kasir berhasil',
          data: {
            user: {
              id: targetUser.id,
              name: targetUser.name,
              role: targetUser.role,
            },
            store: {
              id: targetUser.store_id,
              name: targetUser.store_name,
            },
            company: {
              id: targetUser.company_id,
              name: targetUser.company_name,
            },
          },
        },
      };
    });

    res.status(outcome.status).json(outcome.body);
  } catch (error: any) {
    console.error('[AuthController.loginCashier] Error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal server.' });
  }
}

export async function getStoreSyncProfile(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const storeId = (req.query.store_id as string) || req.user!.storeId;

  if (!storeId) {
    res.status(400).json({ success: false, message: 'store_id diperlukan' });
    return;
  }

  try {
    const storeRes = await pool.query(
      `SELECT s.id, s.name, s.address, s.phone, s.company_id, c.name AS company_name
       FROM stores s
       JOIN companies c ON c.id = s.company_id
       WHERE s.id = $1 AND s.company_id = $2`,
      [storeId, companyId]
    );

    if (storeRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Store tidak ditemukan pada company ini' });
      return;
    }

    const store = storeRes.rows[0];

    const cashiersRes = await pool.query(
      `SELECT id, name, pin_hash, role
       FROM users
       WHERE store_id = $1 AND company_id = $2 AND is_active = true AND pin_hash IS NOT NULL`,
      [storeId, companyId]
    );

    res.json({
      success: true,
      data: {
        store: {
          id: store.id,
          name: store.name,
          address: store.address,
          phone: store.phone,
        },
        company: {
          id: store.company_id,
          name: store.company_name,
        },
        cashiers: cashiersRes.rows.map((c) => ({
          id: c.id,
          name: c.name,
          role: c.role,
          pin_hash: c.pin_hash,
        })),
      },
    });
  } catch (error: any) {
    console.error('[AuthController.getStoreSyncProfile] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memuat profil sinkronisasi toko' });
  }
}
