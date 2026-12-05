import { Router } from 'express';
import { syncBatch } from '../controllers/syncController';
import { authenticateToken, requireBoundDevice } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

// POST /api/v1/sync/batch (ADR-006 + Device Binding)
router.post('/batch', requireBoundDevice, syncBatch);

export default router;
