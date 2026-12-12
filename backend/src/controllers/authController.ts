import { Request, Response } from 'express';
import { pool, withTransaction } from '../config/db';
import { recordAuditLog } from '../services/auditService';
import { getFirebaseAuthService } from '../services/firebaseAuthService';
import { HttpError } from '../utils/httpError';
import { verifyPinHash } from '../utils/pinHash';
import { DEFAULT_CURRENCY_CODE, normalizeCurrencyCode, parseCurrencyCodeInput } from '../utils/currency';
import { parseStoreTaxInput } from './storeController';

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

  const parsedCurrency = parseCurrencyCodeInput(req.body);
  if (parsedCurrency.error) {
    res.status(400).json({ success: false, message: parsedCurrency.error });
    return;
  }
  const parsedTax = parseStoreTaxInput(req.body);
  if (parsedTax.error) {
    res.status(400).json({ success: false, message: parsedTax.error });
    return;
  }
  const rawLogoUrl = req.body?.logo_url;
  let logoUrl: string | null = null;
  if (rawLogoUrl !== undefined && rawLogoUrl !== null && rawLogoUrl !== '') {
    if (typeof rawLogoUrl !== 'string' || rawLogoUrl.trim().length > 2048) {
      res.status(400).json({ success: false, message: 'logo_url tidak valid' });
      return;
    }
    logoUrl = rawLogoUrl.trim();
  }
  const storeAddress = req.body?.address ? String(req.body.address).trim() || null : null;
  const storePhone = req.body?.phone ? String(req.body.phone).trim() || null : null;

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
        'INSERT INTO companies (name, logo_url) VALUES ($1, $2) RETURNING id, name, logo_url, created_at',
        [String(company_name).trim(), logoUrl]
      );
      const company = compResult.rows[0];

      const storeResult = await client.query(
        'INSERT INTO stores (company_id, name, address, phone, tax_rate_bps, tax_mode, currency_code, is_default) VALUES ($1, $2, $3, $4, $5, $6, $7, true) RETURNING id, name, currency_code, is_default',
        [
          company.id,
          targetStoreName,
          storeAddress,
          storePhone,
          parsedTax.taxRateBps ?? 0,
          parsedTax.taxMode ?? 'EXCLUSIVE',
          parsedCurrency.currencyCode ?? DEFAULT_CURRENCY_CODE,
        ]
      );
      const store = storeResult.rows[0];

      const userResult = await client.query(
        `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role, is_active)
         VALUES ($1, $2, $3, $4, $5, 'FIREBASE', 'OWNER', true)
         RETURNING id, name, email, role, created_at`,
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
      });

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        company: {
          id: company.id,
          name: company.name,
          logo_url: company.logo_url || null,
        },
        store: {
          id: store.id,
          name: store.name,
          currency_code: normalizeCurrencyCode(store.currency_code) ?? DEFAULT_CURRENCY_CODE,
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

export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  try {
    const userRes = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.avatar_url, u.company_id, u.store_id,
              c.name AS company_name, c.logo_url AS company_logo_url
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
      'SELECT id, name, address, phone, currency_code, is_default FROM stores WHERE company_id = $1 ORDER BY is_default DESC, created_at ASC',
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
          avatar_url: user.avatar_url || null,
        },
        company: {
          id: user.company_id,
          name: user.company_name,
          logo_url: user.company_logo_url || null,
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

export async function updateCompanyLogo(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  const rawLogoUrl = req.body?.logo_url;
  let logoUrl: string | null = null;
  if (rawLogoUrl !== undefined && rawLogoUrl !== null && rawLogoUrl !== '') {
    if (typeof rawLogoUrl !== 'string' || rawLogoUrl.trim().length > 2048) {
      res.status(400).json({ success: false, message: 'logo_url tidak valid' });
      return;
    }
    logoUrl = rawLogoUrl.trim();
  }

  try {
    const result = await pool.query(
      'UPDATE companies SET logo_url = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, logo_url',
      [logoUrl, req.user.companyId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Company tidak ditemukan' });
      return;
    }
    res.json({
      success: true,
      message: 'Logo perusahaan berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error: any) {
    console.error('[AuthController.updateCompanyLogo] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui logo perusahaan.' });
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
        `SELECT u.id, u.name, u.email, u.role, u.avatar_url, u.company_id,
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
         SET is_active = false, updated_at = NOW()
         WHERE id = $1 AND company_id = $2
         RETURNING id, name, role, email`,
        [authUser.userId, authUser.companyId]
      );

      if (userRes.rows.length === 0) {
        throw new HttpError(404, 'User tidak ditemukan');
      }

      const user = userRes.rows[0];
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
      `SELECT s.id, s.name, s.address, s.phone, s.tax_rate_bps, s.tax_mode, s.currency_code, s.company_id, c.name AS company_name, c.logo_url AS company_logo_url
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

    const [cashiersRes, taxesRes] = await Promise.all([
      pool.query(
        `SELECT id, name, ${req.device ? 'pin_hash, ' : ''}role, avatar_url
         FROM users
         WHERE store_id = $1 AND company_id = $2 AND is_active = true AND pin_hash IS NOT NULL`,
        [storeId, companyId]
      ),
      pool.query(
        `SELECT id, name, rate_bps, tax_mode
         FROM store_taxes
         WHERE company_id = $1 AND store_id = $2 AND is_active = true
         ORDER BY created_at ASC`,
        [companyId, storeId]
      ),
    ]);

    res.json({
      success: true,
      data: {
        store: {
          id: store.id,
          name: store.name,
          address: store.address,
          phone: store.phone,
          tax_rate_bps: Number(store.tax_rate_bps ?? 0),
          tax_mode: store.tax_mode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
          currency_code: normalizeCurrencyCode(store.currency_code) ?? DEFAULT_CURRENCY_CODE,
          taxes: taxesRes.rows.map((t) => ({
            id: t.id,
            name: t.name,
            rate_bps: Number(t.rate_bps || 0),
            tax_mode: t.tax_mode === 'INCLUSIVE' ? 'INCLUSIVE' : 'EXCLUSIVE',
          })),
        },
        company: {
          id: store.company_id,
          name: store.company_name,
          logo_url: store.company_logo_url || null,
        },
        cashiers: cashiersRes.rows.map((c) => ({
          id: c.id,
          name: c.name,
          role: c.role,
          avatar_url: c.avatar_url || null,
          ...(req.device ? { pin_hash: c.pin_hash } : {}),
        })),
      },
    });
  } catch (error: any) {
    console.error('[AuthController.getStoreSyncProfile] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memuat profil sinkronisasi toko' });
  }
}
