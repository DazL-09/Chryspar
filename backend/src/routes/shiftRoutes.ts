import { Router } from 'express';
import { getShifts, getShiftById, reconcileShiftEndpoint } from '../controllers/shiftController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireMfa, getShifts);
router.get('/:id', requireMfa, getShiftById);
router.post('/:id/reconcile', requireMfa, requireRole(['OWNER', 'MANAGER']), reconcileShiftEndpoint);

export default router;
