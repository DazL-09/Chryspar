import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { config } from '../config/env';

export interface FirebaseCustomClaims {
  companyId?: string;
  storeId?: string | null;
  role?: 'OWNER' | 'MANAGER' | 'CASHIER';
  userId?: string;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  name?: string;
  companyId?: string;
  storeId?: string | null;
  role?: 'OWNER' | 'MANAGER' | 'CASHIER';
  userId?: string;
  authTime?: number;
}

export interface FirebaseAuthService {
  verifyIdToken(idToken: string): Promise<VerifiedFirebaseToken>;
  setCustomUserClaims(uid: string, claims: FirebaseCustomClaims): Promise<void>;
  revokeRefreshTokens(uid: string): Promise<void>;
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
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      companyId: decoded.companyId as string | undefined,
      storeId: (decoded.storeId as string | null | undefined) ?? null,
      role: decoded.role as VerifiedFirebaseToken['role'],
      userId: decoded.userId as string | undefined,
      authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };
  }

  async setCustomUserClaims(uid: string, claims: FirebaseCustomClaims): Promise<void> {
    await getAuth(this.app).setCustomUserClaims(uid, claims);
  }

  async revokeRefreshTokens(uid: string): Promise<void> {
    await getAuth(this.app).revokeRefreshTokens(uid);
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
    const { MockFirebaseAuthService } = require('./mockFirebaseAuthService') as typeof import('./mockFirebaseAuthService');
    activeFirebaseAuthService = new MockFirebaseAuthService();
  }

  return activeFirebaseAuthService;
}
