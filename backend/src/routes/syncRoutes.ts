import { Router } from 'express';
import { syncBatch } from '../controllers/syncController';
import { authenticateToken, requireBoundDevice } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.post('/batch', requireBoundDevice, syncBatch);

export default router;
