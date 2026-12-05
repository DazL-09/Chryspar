import { Request, Response, NextFunction } from 'express';
import { pool } from '../config/db';
import { getFirebaseAuthService } from '../services/firebaseAuthService';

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

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
      firebaseIdentity?: FirebaseIdentityPayload;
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
 * Verifies Firebase ID token without requiring tenant Custom Claims.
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

    if (!userId && decoded.uid) {
      const userRes = await pool.query(
        'SELECT id, name FROM users WHERE firebase_uid = $1 AND company_id = $2 LIMIT 1',
        [decoded.uid, decoded.companyId]
      );
      if (userRes.rows.length > 0) {
        userId = userRes.rows[0].id;
        userName = userRes.rows[0].name || userName;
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
      mfaVerified: Boolean(decoded.mfaVerified),
    };

    next();
  } catch {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
  }
}

export function requireMfa(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Kredensial tidak valid atau sesi kedaluwarsa' });
    return;
  }

  if ((req.user.role === 'OWNER' || req.user.role === 'MANAGER') && !req.user.mfaVerified) {
    res.status(403).json({
      success: false,
      code: 'MFA_REQUIRED',
      message: 'Verifikasi TOTP MFA diperlukan untuk mengakses rute manajemen.',
    });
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

    if ((req.user.role === 'OWNER' || req.user.role === 'MANAGER') && !req.user.mfaVerified) {
      res.status(403).json({
        success: false,
        code: 'MFA_REQUIRED',
        message: 'Verifikasi TOTP MFA diperlukan untuk mengakses rute manajemen.',
      });
      return;
    }

    next();
  };
}
