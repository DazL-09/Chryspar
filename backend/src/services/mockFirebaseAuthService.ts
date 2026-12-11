import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { FirebaseAuthService, FirebaseCustomClaims } from './firebaseAuthService';

export class MockFirebaseAuthService implements FirebaseAuthService {
  private claimsStore = new Map<string, FirebaseCustomClaims>();

  async verifyIdToken(idToken: string) {
    const decoded = jwt.verify(idToken, config.jwtSecret) as any;
    const uid = decoded.uid || decoded.sub || decoded.userId;
    if (!uid) {
      throw new Error('Invalid Firebase ID token');
    }

    const storedClaims = this.claimsStore.get(uid) || {};

    return {
      uid,
      email: decoded.email,
      name: decoded.name,
      companyId: storedClaims.companyId ?? decoded.companyId,
      storeId: storedClaims.storeId ?? decoded.storeId ?? null,
      role: storedClaims.role ?? decoded.role,
      userId: storedClaims.userId ?? decoded.userId,
      authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };
  }

  async setCustomUserClaims(uid: string, claims: FirebaseCustomClaims): Promise<void> {
    const prev = this.claimsStore.get(uid) || {};
    this.claimsStore.set(uid, { ...prev, ...claims });
  }

  async revokeRefreshTokens(_uid: string): Promise<void> {}
}
