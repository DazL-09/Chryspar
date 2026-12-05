import { Router } from 'express';
import { getShifts, getShiftById, reconcileShiftEndpoint } from '../controllers/shiftController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getShifts);
router.get('/:id', getShiftById);
router.post('/:id/reconcile', reconcileShiftEndpoint);

export default router;
