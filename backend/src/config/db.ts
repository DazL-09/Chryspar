import { Pool, PoolClient, PoolConfig } from 'pg';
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

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
