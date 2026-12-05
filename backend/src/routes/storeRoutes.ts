import { Router } from 'express';
import { getStores, createStore } from '../controllers/storeController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getStores);
router.post('/', requireRole(['OWNER']), createStore);

export default router;
