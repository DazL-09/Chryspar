import { Router } from 'express';
import { getStores, createStore, getStoreStaff } from '../controllers/storeController';
import { authenticateToken, requireBoundDevice, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getStores);
router.post('/', requireRole(['OWNER']), createStore);
router.get('/:storeId/staff', requireBoundDevice, getStoreStaff);

export default router;
