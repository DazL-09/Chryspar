import { Router } from 'express';
import { getShifts, getShiftById, reconcileShiftEndpoint, voidShift } from '../controllers/shiftController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getShifts);
router.get('/:id', getShiftById);
router.post('/:id/reconcile', requireRole(['OWNER', 'MANAGER']), reconcileShiftEndpoint);
router.post('/:id/void', requireRole(['OWNER', 'MANAGER']), voidShift);

export default router;
