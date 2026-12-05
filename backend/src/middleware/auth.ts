import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';

export interface AuthPayload {
  userId: string;
  companyId: string;
  storeId?: string | null;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
  email?: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    res.status(401).json({ success: false, message: 'Authentication token required' });
    return;
  }

  jwt.verify(token, config.jwtSecret, (err, decoded) => {
    if (err || !decoded) {
      res.status(403).json({ success: false, message: 'Invalid or expired token' });
      return;
    }

    const payload = decoded as AuthPayload;
    // ADR-003: Mandatory extraction from JWT claims
    req.user = {
      userId: payload.userId,
      companyId: payload.companyId,
      storeId: payload.storeId || null,
      role: payload.role,
      email: payload.email,
      name: payload.name,
    };

    next();
  });
}

export function requireRole(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ success: false, message: 'Forbidden: Insufficient permissions' });
      return;
    }

    next();
  };
}
