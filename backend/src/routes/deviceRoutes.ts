import { Router } from 'express';
import { bindDevice, getDevices, updateDevice } from '../controllers/deviceController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireMfa, requireRole(['OWNER', 'MANAGER']), getDevices);
router.post('/bind', requireMfa, requireRole(['OWNER', 'MANAGER']), bindDevice);
router.patch('/:id', requireMfa, requireRole(['OWNER', 'MANAGER']), updateDevice);

export default router;
