import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

export function resolveJwtSecret(
  envValue: string | undefined,
  devFallback: string,
  name: string,
  nodeEnv = process.env.NODE_ENV || 'development'
): string {
  if (envValue && envValue.trim().length > 0) return envValue;
  if (nodeEnv === 'production') {
    throw new Error(`[Config] ${name} is required in production`);
  }
  return devFallback;
}

export const config = {
  port: parseInt(process.env.PORT || '8000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgrespassword@localhost:5432/chryspar?sslmode=disable',
  jwtSecret: resolveJwtSecret(process.env.JWT_SECRET, 'chryspar_super_secret_jwt_key_2026', 'JWT_SECRET'),
  jwtRefreshSecret: resolveJwtSecret(process.env.JWT_REFRESH_SECRET, 'chryspar_super_refresh_jwt_key_2026', 'JWT_REFRESH_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || 'chyrspar',
  firebaseAuthMode: process.env.FIREBASE_AUTH_MODE || (process.env.NODE_ENV === 'test' ? 'mock' : 'auto'),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  reviewerDemoEmail: (process.env.REVIEWER_DEMO_EMAIL || '').trim().toLowerCase(),
  reviewerDemoStoreId: (process.env.REVIEWER_DEMO_STORE_ID || '').trim(),
  reviewerDemoCode: (process.env.REVIEWER_DEMO_CODE || 'CHRYSPAR-REVIEWER-DEMO-2026').trim(),
  corsOrigins: (process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  defaultCorsOrigins:
    (process.env.NODE_ENV || 'development') === 'production'
      ? [
          'https://chryspar-cms.vercel.app',
          process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
          process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
        ].filter(Boolean)
      : ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'],
};
