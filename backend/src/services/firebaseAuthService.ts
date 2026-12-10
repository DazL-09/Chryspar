import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { config } from '../config/env';

export interface FirebaseCustomClaims {
  companyId?: string;
  storeId?: string | null;
  role?: 'OWNER' | 'MANAGER' | 'CASHIER';
  mfaVerified?: boolean;
  userId?: string;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  name?: string;
  companyId?: string;
  storeId?: string | null;
  role?: 'OWNER' | 'MANAGER' | 'CASHIER';
  mfaVerified?: boolean;
  userId?: string;
  signInSecondFactor?: string;
  authTime?: number;
}

export interface FirebaseAuthService {
  verifyIdToken(idToken: string): Promise<VerifiedFirebaseToken>;
  setCustomUserClaims(uid: string, claims: FirebaseCustomClaims): Promise<void>;
  createUser(input: { email: string; password: string; displayName: string }): Promise<{ uid: string; email: string }>;
  revokeRefreshTokens(uid: string): Promise<void>;
  issueTestToken?(payload: VerifiedFirebaseToken): string;
}

class ProductionFirebaseAuthService implements FirebaseAuthService {
  private app: App;

  constructor() {
    const existingApps = getApps();
    if (existingApps.length > 0) {
      this.app = existingApps[0]!;
    } else {
      const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      if (saJson) {
        const serviceAccount = JSON.parse(saJson);
        this.app = initializeApp({
          credential: cert(serviceAccount),
          projectId: config.firebaseProjectId,
        });
      } else {
        this.app = initializeApp({
          projectId: config.firebaseProjectId,
        });
      }
    }
  }

  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
    const decoded = await getAuth(this.app).verifyIdToken(idToken, true);
    const secondFactor = (decoded.firebase as any)?.sign_in_second_factor as string | undefined;
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      companyId: decoded.companyId as string | undefined,
      storeId: (decoded.storeId as string | null | undefined) ?? null,
      role: decoded.role as VerifiedFirebaseToken['role'],
      mfaVerified: Boolean(decoded.mfaVerified) || secondFactor === 'totp',
      userId: decoded.userId as string | undefined,
      signInSecondFactor: secondFactor,
      authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };
  }

  async setCustomUserClaims(uid: string, claims: FirebaseCustomClaims): Promise<void> {
    await getAuth(this.app).setCustomUserClaims(uid, claims);
  }

  async createUser(input: { email: string; password: string; displayName: string }): Promise<{ uid: string; email: string }> {
    const record = await getAuth(this.app).createUser({
      email: input.email,
      password: input.password,
      displayName: input.displayName,
    });
    return { uid: record.uid, email: record.email || input.email };
  }

  async revokeRefreshTokens(uid: string): Promise<void> {
    await getAuth(this.app).revokeRefreshTokens(uid);
  }
}

export class MockFirebaseAuthService implements FirebaseAuthService {
  private claimsStore = new Map<string, FirebaseCustomClaims>();
  private usersByEmail = new Map<string, { uid: string; email: string; displayName: string }>();

  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
    const decoded = jwt.verify(idToken, config.jwtSecret) as any;
    const uid = decoded.uid || decoded.sub || decoded.userId;
    if (!uid) {
      throw new Error('Invalid Firebase ID token');
    }

    const storedClaims = this.claimsStore.get(uid) || {};
    const secondFactor = decoded.firebase?.sign_in_second_factor as string | undefined;

    return {
      uid,
      email: decoded.email,
      name: decoded.name,
      companyId: storedClaims.companyId ?? decoded.companyId,
      storeId: storedClaims.storeId ?? decoded.storeId ?? null,
      role: storedClaims.role ?? decoded.role,
      mfaVerified: storedClaims.mfaVerified ?? (Boolean(decoded.mfaVerified) || secondFactor === 'totp'),
      userId: storedClaims.userId ?? decoded.userId,
      signInSecondFactor: secondFactor,
      authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };
  }

  async setCustomUserClaims(uid: string, claims: FirebaseCustomClaims): Promise<void> {
    const prev = this.claimsStore.get(uid) || {};
    this.claimsStore.set(uid, { ...prev, ...claims });
  }

  async createUser(input: { email: string; password: string; displayName: string }): Promise<{ uid: string; email: string }> {
    const normalized = input.email.trim().toLowerCase();
    const existing = this.usersByEmail.get(normalized);
    if (existing) {
      return { uid: existing.uid, email: existing.email };
    }
    const uid = `mock-fb-${crypto.randomUUID()}`;
    this.usersByEmail.set(normalized, { uid, email: normalized, displayName: input.displayName });
    return { uid, email: normalized };
  }

  async revokeRefreshTokens(_uid: string): Promise<void> {
    // No-op in mock mode; DB refresh_tokens revocation still executes in controller.
  }

  issueTestToken(payload: VerifiedFirebaseToken): string {
    return jwt.sign(
      {
        sub: payload.uid,
        uid: payload.uid,
        email: payload.email,
        name: payload.name,
        companyId: payload.companyId,
        storeId: payload.storeId ?? null,
        role: payload.role,
        mfaVerified: payload.mfaVerified ?? false,
        userId: payload.userId,
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );
  }
}

let activeFirebaseAuthService: FirebaseAuthService | null = null;

export function setFirebaseAuthService(service: FirebaseAuthService | null): void {
  activeFirebaseAuthService = service;
}

export function getFirebaseAuthService(): FirebaseAuthService {
  if (activeFirebaseAuthService) {
    return activeFirebaseAuthService;
  }

  const hasCredentials = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  );

  const mode = config.firebaseAuthMode;
  const useProduction =
    mode === 'production' ||
    mode === 'firebase' ||
    (mode === 'auto' && hasCredentials);

  if (mode !== 'mock' && useProduction) {
    activeFirebaseAuthService = new ProductionFirebaseAuthService();
  } else {
    if (config.nodeEnv === 'production') {
      throw new Error('MockFirebaseAuthService cannot be used in production');
    }
    activeFirebaseAuthService = new MockFirebaseAuthService();
  }

  return activeFirebaseAuthService;
}
