import { Request, Response, NextFunction } from 'express';
import { pool } from '../config/db';
import { getFirebaseAuthService } from '../services/firebaseAuthService';
import { hashDeviceToken } from '../controllers/deviceController';

export interface AuthPayload {
  userId: string;
  firebaseUid: string;
  companyId: string;
  storeId?: string | null;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
  email?: string;
  name: string;
  mfaVerified: boolean;
}

export interface FirebaseIdentityPayload {
  firebaseUid: string;
  email?: string;
  name?: string;
}

export interface BoundDevicePayload {
  id: string;
  companyId: string;
  storeId: string;
  deviceFingerprint: string;
  deviceName: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
      firebaseIdentity?: FirebaseIdentityPayload;
      device?: BoundDevicePayload;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

/**
 * Verifies Firebase ID token without requiring Company Custom Claims.
 * Used exclusively by POST /api/v1/auth/onboard before company/store claims exist.
 */
export async function authenticateFirebaseIdentity(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  try {
    const decoded = await getFirebaseAuthService().verifyIdToken(token);
    req.firebaseIdentity = {
      firebaseUid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
    };
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
  }
}

/**
 * Verifies Firebase ID Token and extracts companyId, storeId, role exclusively from JWT claims.
 */
export async function authenticateToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  // Scoped Device Token authentication (ADR-0003)
  if (token.startsWith('chrdev_')) {
    const rawFp = req.headers['x-device-fingerprint'];
    const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';
    if (!deviceFingerprint) {
      res.status(401).json({ success: false, message: 'Header X-Device-Fingerprint wajib disertakan.' });
      return;
    }

    try {
      const tokenHash = hashDeviceToken(token);
      let devRes;
      try {
        devRes = await pool.query(
          `SELECT id, company_id, store_id, device_fingerprint, device_name, is_active
           FROM devices
           WHERE device_token_hash = $1 AND device_fingerprint = $2
           LIMIT 1`,
          [tokenHash, deviceFingerprint]
        );
      } catch (colErr: any) {
        if (colErr?.code === '42703') {
          await pool.query('ALTER TABLE devices ADD COLUMN IF NOT EXISTS device_token_hash VARCHAR(255)');
          devRes = await pool.query(
            `SELECT id, company_id, store_id, device_fingerprint, device_name, is_active
             FROM devices
             WHERE device_token_hash = $1 AND device_fingerprint = $2
             LIMIT 1`,
            [tokenHash, deviceFingerprint]
          );
        } else {
          throw colErr;
        }
      }

      const device = devRes.rows[0];
      if (!device || !device.is_active) {
        res.status(403).json({
          success: false,
          code: 'DEVICE_NOT_BOUND',
          message: 'Perangkat POS tidak aktif atau token tidak valid.',
        });
        return;
      }

      req.user = {
        userId: device.id,
        firebaseUid: `device:${device.id}`,
        companyId: device.company_id,
        storeId: device.store_id,
        role: 'CASHIER',
        name: device.device_name || 'POS Terminal',
        mfaVerified: false,
      };
      req.device = {
        id: device.id,
        companyId: device.company_id,
        storeId: device.store_id,
        deviceFingerprint: device.device_fingerprint,
        deviceName: device.device_name,
      };
      next();
      return;
    } catch {
      res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
      return;
    }
  }

  try {
    const decoded = await getFirebaseAuthService().verifyIdToken(token);

    if (!decoded.companyId || !decoded.role) {
      res.status(403).json({
        success: false,
        code: 'ONBOARDING_REQUIRED',
        message: 'Akun belum menyelesaikan onboarding bisnis.',
      });
      return;
    }

    let userId = decoded.userId || '';
    let userName = decoded.name || 'User';
    let mfaVerifiedFromDb = false;

    if (decoded.uid) {
      let userRes;
      try {
        userRes = await pool.query(
          'SELECT id, name, mfa_verified_at, is_active FROM users WHERE firebase_uid = $1 AND company_id = $2 LIMIT 1',
          [decoded.uid, decoded.companyId]
        );
      } catch (colErr: any) {
        if (colErr?.code === '42703') {
          await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_verified_at TIMESTAMPTZ');
          userRes = await pool.query(
            'SELECT id, name, mfa_verified_at, is_active FROM users WHERE firebase_uid = $1 AND company_id = $2 LIMIT 1',
            [decoded.uid, decoded.companyId]
          );
        } else {
          throw colErr;
        }
      }
      if (userRes.rows.length > 0) {
        if (userRes.rows[0].is_active === false) {
          res.status(401).json({ success: false, message: 'Akun telah dinonaktifkan' });
          return;
        }
        if (!userId) {
          userId = userRes.rows[0].id;
        }
        userName = userRes.rows[0].name || userName;
        const mfaVerifiedAt = userRes.rows[0].mfa_verified_at;
        if (mfaVerifiedAt) {
          const verifiedSec = Math.floor(new Date(mfaVerifiedAt).getTime() / 1000);
          mfaVerifiedFromDb = !decoded.authTime || verifiedSec >= decoded.authTime;
        }
      }
    }

    req.user = {
      userId: userId || decoded.uid,
      firebaseUid: decoded.uid,
      companyId: decoded.companyId,
      storeId: decoded.storeId || null,
      role: decoded.role,
      email: decoded.email,
      name: userName,
      mfaVerified: Boolean(decoded.mfaVerified) || mfaVerifiedFromDb,
    };

    next();
  } catch {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
  }
}

export function assertMfaVerified(req: Request, res: Response): boolean {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return false;
  }

  if ((req.user.role === 'OWNER' || req.user.role === 'MANAGER') && !req.user.mfaVerified) {
    res.status(403).json({
      success: false,
      code: 'MFA_REQUIRED',
      message: 'Verifikasi TOTP MFA diperlukan untuk mengakses rute manajemen.',
    });
    return false;
  }

  return true;
}

export function requireMfa(req: Request, res: Response, next: NextFunction): void {
  if (!assertMfaVerified(req, res)) {
    return;
  }

  next();
}

export function requireRole(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ success: false, message: 'Forbidden: Insufficient permissions' });
      return;
    }

    if (!assertMfaVerified(req, res)) {
      return;
    }

    next();
  };
}

/**
 * Registers a POS terminal from the verified claims on its first authenticated
 * OWNER/MANAGER request (ADR-0003). Returns the device row, or null when the
 * claims name no store or another request won the concurrent insert.
 */
async function registerDeviceFromClaims(req: Request, deviceFingerprint: string) {
  if (!req.user || (req.user.role !== 'OWNER' && req.user.role !== 'MANAGER') || !req.user.storeId) {
    return null;
  }

  const registeredBy = await pool.query(
    'SELECT id FROM users WHERE firebase_uid = $1 AND company_id = $2 LIMIT 1',
    [req.user.firebaseUid, req.user.companyId]
  );

  const insertRes = await pool.query(
    `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at)
     VALUES ($1, $2, $3, $4, $5, true, NOW())
     ON CONFLICT (company_id, device_fingerprint) DO NOTHING
     RETURNING id, company_id, store_id, device_fingerprint, device_name, is_active`,
    [
      req.user.companyId,
      req.user.storeId,
      deviceFingerprint,
      'POS Terminal',
      registeredBy.rows[0]?.id ?? null,
    ]
  );

  if (insertRes.rows.length > 0) {
    return insertRes.rows[0];
  }

  // Lost the race: the other request inserted the row first, so reuse it.
  const raceRes = await pool.query(
    `SELECT id, company_id, store_id, device_fingerprint, device_name, is_active
     FROM devices
     WHERE company_id = $1 AND device_fingerprint = $2
     LIMIT 1`,
    [req.user.companyId, deviceFingerprint]
  );
  return raceRes.rows[0] ?? null;
}

/**
 * Verifies X-Device-Fingerprint header against active bound devices for (company_id, store_id).
 * An OWNER/MANAGER request with an unknown fingerprint registers that device from its claims.
 * Returns HTTP 403 if header is missing, inactive, or bound to a different store.
 */
export async function requireBoundDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  const rawFp = req.headers['x-device-fingerprint'];
  const deviceFingerprint = typeof rawFp === 'string' ? rawFp.trim() : '';

  if (!deviceFingerprint) {
    res.status(403).json({
      success: false,
      code: 'DEVICE_NOT_BOUND',
      message: 'Header X-Device-Fingerprint wajib disertakan untuk Device POS.',
    });
    return;
  }

  try {
    const devRes = await pool.query(
      `SELECT id, company_id, store_id, device_fingerprint, device_name, is_active
       FROM devices
       WHERE company_id = $1 AND device_fingerprint = $2
       LIMIT 1`,
      [req.user.companyId, deviceFingerprint]
    );

    const device =
      devRes.rows[0] ?? (await registerDeviceFromClaims(req, deviceFingerprint));

    if (!device || !device.is_active) {
      res.status(403).json({
        success: false,
        code: 'DEVICE_NOT_BOUND',
        message: 'Perangkat POS belum terdaftar atau tidak aktif.',
      });
      return;
    }

    const requestedStoreId =
      (typeof req.params?.storeId === 'string' ? req.params.storeId : undefined) ||
      (typeof req.query?.store_id === 'string' ? req.query.store_id : undefined) ||
      (typeof req.body?.store_id === 'string' ? req.body.store_id : undefined);

    if (requestedStoreId && device.store_id !== requestedStoreId) {
      res.status(403).json({
        success: false,
        code: 'DEVICE_STORE_MISMATCH',
        message: 'Perangkat POS tidak terikat pada store yang diminta.',
      });
      return;
    }

    req.device = {
      id: device.id,
      companyId: device.company_id,
      storeId: device.store_id,
      deviceFingerprint: device.device_fingerprint,
      deviceName: device.device_name,
    };

    pool.query('UPDATE devices SET last_sync_at = NOW() WHERE id = $1', [device.id]).catch(() => {});
    next();
  } catch (error) {
    console.error('[AuthMiddleware.requireBoundDevice] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal memverifikasi perangkat POS' });
  }
}
