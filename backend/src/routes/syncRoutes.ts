import { Router } from 'express';
import { syncBatch } from '../controllers/syncController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

// POST /api/v1/sync/batch (ADR-006)
router.post('/batch', syncBatch);

export default router;
