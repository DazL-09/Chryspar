import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';
import { config } from '../config/env';
import { getFirebaseAuthService } from '../services/firebaseAuthService';
import { validatePasswordPolicy } from '../utils/passwordPolicy';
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

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      'SELECT id FROM users WHERE firebase_uid = $1 OR ($2::text IS NOT NULL AND email = $2)',
      [firebaseUid, normalizedEmail]
    );
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      res.status(409).json({
        success: false,
        message: 'Akun sudah terdaftar pada sistem.',
      });
      return;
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

    await client.query(
      `INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, details)
       VALUES ($1, $2, 'REGISTER_OWNER', 'COMPANIES', $3, $4)`,
      [company.id, user.id, company.id, JSON.stringify({ company_name: company.name, store_name: store.name })]
    );

    await getFirebaseAuthService().setCustomUserClaims(firebaseUid, {
      companyId: company.id,
      storeId: store.id,
      role: 'OWNER',
      userId: user.id,
      mfaVerified: false,
    });

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: 'Onboarding pemilik usaha dan toko berhasil.',
      data: {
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
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[AuthController.onboardOwner] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal melakukan onboarding bisnis' });
  } finally {
    client.release();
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
      'UPDATE users SET mfa_enabled = true, updated_at = NOW() WHERE id = $1 AND company_id = $2',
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

export async function registerOwner(req: Request, res: Response): Promise<void> {
  const { company_name, store_name, name, email, password } = req.body;

  if (!company_name || !name || !email || !password) {
    res.status(400).json({
      success: false,
      message: 'Semua field wajib diisi: company_name, name, email, password',
    });
    return;
  }

  const passwordCheck = validatePasswordPolicy(password);
  if (!passwordCheck.valid) {
    res.status(400).json({
      success: false,
      message: passwordCheck.message,
    });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const targetStoreName = store_name && store_name.trim() !== '' ? store_name.trim() : 'Toko Utama';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check if email already registered
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      res.status(409).json({
        success: false,
        message: 'Email sudah terdaftar. Silakan gunakan email lain atau login.',
      });
      return;
    }

    const fbService = getFirebaseAuthService();
    const fbUser = await fbService.createUser({
      email: normalizedEmail,
      password,
      displayName: name.trim(),
    });

    // 1. Insert Company
    const compResult = await client.query(
      'INSERT INTO companies (name) VALUES ($1) RETURNING id, name, created_at',
      [company_name.trim()]
    );
    const company = compResult.rows[0];

    // 2. Insert Default Store
    const storeResult = await client.query(
      'INSERT INTO stores (company_id, name, is_default) VALUES ($1, $2, true) RETURNING id, name, is_default',
      [company.id, targetStoreName]
    );
    const store = storeResult.rows[0];

    // 3. Hash password and insert Owner User
    const passwordHash = await bcrypt.hash(password, 10);
    const userResult = await client.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, password_hash, auth_provider, role, mfa_enabled, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, 'FIREBASE', 'OWNER', false, true)
       RETURNING id, name, email, role, mfa_enabled, created_at`,
      [company.id, store.id, fbUser.uid, name.trim(), normalizedEmail, passwordHash]
    );
    const user = userResult.rows[0];

    await fbService.setCustomUserClaims(fbUser.uid, {
      companyId: company.id,
      storeId: store.id,
      role: 'OWNER',
      userId: user.id,
      mfaVerified: false,
    });

    const tokenPayload = {
      uid: fbUser.uid,
      userId: user.id,
      companyId: company.id,
      storeId: store.id,
      role: user.role as 'OWNER',
      email: user.email,
      name: user.name,
      mfaVerified: false,
    };

    const accessToken = fbService.issueTestToken
      ? fbService.issueTestToken(tokenPayload)
      : jwt.sign(tokenPayload, config.jwtSecret, { expiresIn: config.jwtExpiresIn as any });

    const refreshToken = jwt.sign(
      { userId: user.id, companyId: company.id },
      config.jwtRefreshSecret,
      { expiresIn: config.jwtRefreshExpiresIn as any }
    );

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);
    const refreshHash = await bcrypt.hash(refreshToken, 8);

    await client.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, refreshHash, expiresAt]
    );

    await client.query(
      `INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, details)
       VALUES ($1, $2, 'REGISTER_OWNER', 'COMPANIES', $3, $4)`,
      [company.id, user.id, company.id, JSON.stringify({ company_name: company.name, store_name: store.name })]
    );

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: 'Registrasi pemilik usaha dan toko berhasil.',
      data: {
        token: accessToken,
        refreshToken,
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
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[AuthController.registerOwner] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal melakukan registrasi' });
  } finally {
    client.release();
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ success: false, message: 'Kredensial tidak valid' });
    return;
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();

    // Query user and company info
    const userRes = await pool.query(
      `SELECT u.id, u.firebase_uid, u.company_id, u.store_id, u.name, u.email, u.password_hash, u.role, u.mfa_enabled, u.is_active,
              c.name AS company_name
       FROM users u
       JOIN companies c ON c.id = u.company_id
       WHERE u.email = $1`,
      [normalizedEmail]
    );

    if (userRes.rows.length === 0) {
      res.status(401).json({ success: false, message: 'Kredensial tidak valid' });
      return;
    }

    const user = userRes.rows[0];

    if (!user.is_active || !user.password_hash) {
      res.status(401).json({ success: false, message: 'Kredensial tidak valid' });
      return;
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      res.status(401).json({ success: false, message: 'Kredensial tidak valid' });
      return;
    }

    // Determine current store
    let storeId = user.store_id;
    let storeName = 'Toko Utama';

    if (!storeId) {
      const storeRes = await pool.query(
        'SELECT id, name FROM stores WHERE company_id = $1 ORDER BY is_default DESC, created_at ASC LIMIT 1',
        [user.company_id]
      );
      if (storeRes.rows.length > 0) {
        storeId = storeRes.rows[0].id;
        storeName = storeRes.rows[0].name;
      }
    } else {
      const storeRes = await pool.query('SELECT name FROM stores WHERE id = $1', [storeId]);
      if (storeRes.rows.length > 0) {
        storeName = storeRes.rows[0].name;
      }
    }

    const fbService = getFirebaseAuthService();
    const tokenPayload = {
      uid: user.firebase_uid || user.id,
      userId: user.id,
      companyId: user.company_id,
      storeId: storeId,
      role: user.role,
      email: user.email,
      name: user.name,
      mfaVerified: Boolean(user.mfa_enabled),
    };

    const accessToken = fbService.issueTestToken
      ? fbService.issueTestToken(tokenPayload)
      : jwt.sign(tokenPayload, config.jwtSecret, { expiresIn: config.jwtExpiresIn as any });

    const refreshToken = jwt.sign(
      { userId: user.id, companyId: user.company_id },
      config.jwtRefreshSecret,
      { expiresIn: config.jwtRefreshExpiresIn as any }
    );

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);
    const refreshHash = await bcrypt.hash(refreshToken, 8);

    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, refreshHash, expiresAt]
    );

    res.json({
      success: true,
      message: 'Login berhasil.',
      data: {
        token: accessToken,
        refreshToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          mfa_enabled: Boolean(user.mfa_enabled),
        },
        mfa_verified: Boolean(user.mfa_enabled),
        company: {
          id: user.company_id,
          name: user.company_name,
        },
        store: {
          id: storeId,
          name: storeName,
        },
      },
    });
  } catch (error: any) {
    console.error('[AuthController.login] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal melakukan login: ' + error.message });
  }
}

export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthenticated' });
    return;
  }

  try {
    const userRes = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.mfa_enabled, u.company_id, u.store_id,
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

    // Get stores for this company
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
    res.status(500).json({ success: false, message: 'Gagal memuat profil: ' + error.message });
  }
}

export async function refreshTokenHandler(req: Request, res: Response): Promise<void> {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    res.status(400).json({ success: false, message: 'Refresh token diperlukan' });
    return;
  }

  try {
    const decoded = jwt.verify(refreshToken, config.jwtRefreshSecret) as { userId: string; companyId: string };

    const tokenRows = await pool.query(
      `SELECT rt.id, rt.token_hash, u.name, u.email, u.role, u.company_id, u.store_id
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.user_id = $1 AND rt.revoked = false AND rt.expires_at > NOW()`,
      [decoded.userId]
    );

    if (tokenRows.rows.length === 0) {
      res.status(401).json({ success: false, message: 'Refresh token tidak valid atau telah dicabut' });
      return;
    }

    const userData = tokenRows.rows[0];
    const newAccessToken = jwt.sign(
      {
        userId: userData.user_id || decoded.userId,
        companyId: userData.company_id,
        storeId: userData.store_id,
        role: userData.role,
        email: userData.email,
        name: userData.name,
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );

    res.json({
      success: true,
      data: {
        token: newAccessToken,
      },
    });
  } catch (err: any) {
    res.status(403).json({ success: false, message: 'Refresh token tidak valid atau telah kedaluwarsa' });
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  if (req.user) {
    try {
      await getFirebaseAuthService().revokeRefreshTokens(req.user.firebaseUid);
    } catch {
      // Ignore if mock/legacy uid is not registered in Firebase
    }
    await pool.query('UPDATE refresh_tokens SET revoked = true WHERE user_id = $1', [req.user.userId]);
  }
  res.json({ success: true, message: 'Logout berhasil' });
}

export async function loginCashier(req: Request, res: Response): Promise<void> {
  const { store_id, pin, cashier_id } = req.body;

  if (!store_id || !pin) {
    res.status(400).json({ success: false, message: 'store_id dan pin 6-digit diperlukan' });
    return;
  }

  const pinStr = pin.toString().trim();
  if (!/^\d{6}$/.test(pinStr)) {
    res.status(400).json({ success: false, message: 'PIN Kasir harus berupa 6 digit angka numerik' });
    return;
  }

  try {
    let query = `
      SELECT u.id, u.company_id, u.store_id, u.name, u.role, u.pin_hash, u.is_active,
             u.failed_attempts, u.locked_until,
             s.name AS store_name, c.name AS company_name
      FROM users u
      JOIN stores s ON s.id = u.store_id
      JOIN companies c ON c.id = u.company_id
      WHERE u.store_id = $1 AND u.is_active = true AND u.pin_hash IS NOT NULL
    `;
    const params: any[] = [store_id];

    if (cashier_id) {
      query += ` AND u.id = $2`;
      params.push(cashier_id);
    }

    const result = await pool.query(query, params);

    if (cashier_id && result.rows.length === 1) {
      const targetUser = result.rows[0];
      if (targetUser.locked_until && new Date(targetUser.locked_until) > new Date()) {
        res.status(403).json({
          success: false,
          code: 'PIN_LOCKED',
          message: 'Akun kasir terkunci 15 menit karena 5x kesalahan PIN.',
          locked_until: targetUser.locked_until,
        });
        return;
      }
    }

    let matchedUser: any = null;
    for (const row of result.rows) {
      if (row.locked_until && new Date(row.locked_until) > new Date()) {
        continue;
      }
      const isMatch = await verifyPinHash(pinStr, row.pin_hash);
      if (isMatch) {
        matchedUser = row;
        break;
      }
    }

    if (!matchedUser) {
      if (cashier_id && result.rows.length === 1) {
        const targetUser = result.rows[0];
        const nextAttempts = (targetUser.failed_attempts || 0) + 1;
        if (nextAttempts >= 5) {
          const lockRes = await pool.query(
            `UPDATE users
             SET failed_attempts = $1,
                 locked_until = NOW() + INTERVAL '15 minutes',
                 updated_at = NOW()
             WHERE id = $2
             RETURNING locked_until`,
            [nextAttempts, targetUser.id]
          );
          res.status(403).json({
            success: false,
            code: 'PIN_LOCKED',
            message: 'Akun kasir terkunci 15 menit karena 5x kesalahan PIN.',
            locked_until: lockRes.rows[0]?.locked_until,
          });
          return;
        }
        await pool.query(
          'UPDATE users SET failed_attempts = $1, updated_at = NOW() WHERE id = $2',
          [nextAttempts, targetUser.id]
        );
      }

      res.status(401).json({ success: false, message: 'PIN Kasir tidak cocok atau akun tidak aktif' });
      return;
    }

    if (matchedUser.failed_attempts > 0 || matchedUser.locked_until) {
      await pool.query(
        'UPDATE users SET failed_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1',
        [matchedUser.id]
      );
    }

    const tokenPayload = {
      userId: matchedUser.id,
      companyId: matchedUser.company_id,
      storeId: matchedUser.store_id,
      role: matchedUser.role,
      name: matchedUser.name,
    };

    const token = jwt.sign(tokenPayload, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn as any,
    });

    res.json({
      success: true,
      message: 'Login kasir berhasil',
      data: {
        token,
        user: {
          id: matchedUser.id,
          name: matchedUser.name,
          role: matchedUser.role,
        },
        store: {
          id: matchedUser.store_id,
          name: matchedUser.store_name,
        },
        company: {
          id: matchedUser.company_id,
          name: matchedUser.company_name,
        },
      },
    });
  } catch (error: any) {
    console.error('[AuthController.loginCashier] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal login kasir: ' + error.message });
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

    // Fetch active cashiers for offline PIN validation (ADR-008)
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
