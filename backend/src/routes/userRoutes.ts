import { Router } from 'express';
import { getUsers, createUser, updateUser, deleteUser, setMyPin, updateMyProfile } from '../controllers/userController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireMfa, getUsers);
router.post('/me/pin', setMyPin);
router.patch('/me', updateMyProfile);
router.post('/', requireMfa, requireRole(['OWNER', 'MANAGER']), createUser);
router.patch('/:id', requireMfa, requireRole(['OWNER', 'MANAGER']), updateUser);
router.put('/:id', requireMfa, requireRole(['OWNER', 'MANAGER']), updateUser);
router.delete('/:id', requireMfa, requireRole(['OWNER', 'MANAGER']), deleteUser);

export default router;
