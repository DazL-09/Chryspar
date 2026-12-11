import { Request, Response } from 'express';
import { processBatchSync } from '../services/syncService';
import { HttpError } from '../utils/httpError';

export async function syncBatch(req: Request, res: Response): Promise<void> {
  try {
    const result = await processBatchSync(req.user!, req.body, req.device?.id ?? null);
    res.json(result);
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    console.error('[SyncController.syncBatch] Error:', error);
    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan internal server.',
    });
  }
}
