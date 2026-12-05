import dotenv from 'dotenv';
import path from 'path';

// Load .env from backend root or monorepo root
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '8000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgrespassword@localhost:5432/chryspar?sslmode=disable',
  jwtSecret: process.env.JWT_SECRET || 'chryspar_super_secret_jwt_key_2026',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'chryspar_super_refresh_jwt_key_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || 'chyrspar',
  firebaseAuthMode: process.env.FIREBASE_AUTH_MODE || (process.env.NODE_ENV === 'test' ? 'mock' : 'auto'),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
};
