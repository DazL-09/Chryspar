import { Pool, PoolConfig } from 'pg';
import { config } from './env';

const poolConfig: PoolConfig = {
  connectionString: config.databaseUrl,
  max: process.env.VERCEL === '1' ? 5 : 20,
};

// Enable SSL if running in production/Vercel or if SSL/Supabase is indicated in the URL
if (
  config.nodeEnv === 'production' ||
  process.env.VERCEL === '1' ||
  config.databaseUrl.includes('sslmode=require') ||
  config.databaseUrl.includes('supabase.co') ||
  config.databaseUrl.includes('supabase.com')
) {
  poolConfig.ssl = {
    rejectUnauthorized: false,
  };
}

export const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('[DB] Unexpected error on idle PostgreSQL client:', err);
});

export const query = (text: string, params?: any[]) => pool.query(text, params);
