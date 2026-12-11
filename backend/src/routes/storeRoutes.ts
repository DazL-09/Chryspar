import { Router } from 'express';
import { getStores, createStore, updateStore, getStoreStaff } from '../controllers/storeController';
import { authenticateToken, requireBoundDevice, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireRole(['OWNER', 'MANAGER']), getStores);
router.post('/', requireRole(['OWNER']), createStore);
router.patch('/:storeId', requireRole(['OWNER']), updateStore);
router.get('/:storeId/staff', requireBoundDevice, getStoreStaff);

export default router;
