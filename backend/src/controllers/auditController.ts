import { Request, Response } from 'express';
import { pool } from '../config/db';

export async function getAuditLogs(req: Request, res: Response): Promise<void> {
  const companyId = req.user!.companyId;
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit as string || '100', 10)));

  try {
    const queryText = `
      SELECT 
        al.id, 
        al.action, 
        al.entity, 
        al.entity_id, 
        al.details,
        al.created_at, 
        u.email AS actor_email, 
        u.name AS actor_name,
        u.role AS actor_role
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE al.company_id = $1
      ORDER BY al.created_at DESC
      LIMIT $2
    `;

    const result = await pool.query(queryText, [companyId, limit]);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error: any) {
    console.error('[AuditController.getAuditLogs] Error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil log audit sistem' });
  }
}
