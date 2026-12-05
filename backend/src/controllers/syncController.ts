import { Request, Response } from 'express';
import { processBatchSync } from '../services/syncService';

export async function syncBatch(req: Request, res: Response): Promise<void> {
  try {
    const result = await processBatchSync(req.user!, req.body, req.device?.id ?? null);
    res.json(result);
  } catch (error: any) {
    console.error('[SyncController.syncBatch] Error:', error);
    res.status(500).json({
      success: false,
      message: 'Gagal memproses batch sinkronisasi: ' + error.message,
    });
  }
}
