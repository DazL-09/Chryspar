import { Router } from 'express';
import { getStores, createStore, getStoreStaff } from '../controllers/storeController';
import { authenticateToken, requireBoundDevice, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireMfa, getStores);
router.post('/', requireRole(['OWNER']), createStore);
router.get('/:storeId/staff', requireMfa, requireBoundDevice, getStoreStaff);

export default router;
