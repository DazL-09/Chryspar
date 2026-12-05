import { PoolClient, Pool } from 'pg';
import { pool } from '../config/db';

export interface AuditLogEntry {
  companyId: string;
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: any;
}

export async function recordAuditLog(
  entry: AuditLogEntry,
  client?: PoolClient
): Promise<void> {
  const db = client || pool;
  await db.query(
    `INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.companyId,
      entry.userId || null,
      entry.action,
      entry.entity,
      entry.entityId || null,
      entry.details ? JSON.stringify(entry.details) : null,
    ]
  );
}
