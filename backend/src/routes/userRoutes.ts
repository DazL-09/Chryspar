import { Router } from 'express';
import { getUsers, createUser, updateUser, deleteUser, setMyPin, updateMyProfile } from '../controllers/userController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireRole(['OWNER', 'MANAGER']), getUsers);
router.post('/me/pin', setMyPin);
router.patch('/me', updateMyProfile);
router.post('/', requireRole(['OWNER', 'MANAGER']), createUser);
router.patch('/:id', requireRole(['OWNER', 'MANAGER']), updateUser);
router.put('/:id', requireRole(['OWNER', 'MANAGER']), updateUser);
router.delete('/:id', requireRole(['OWNER', 'MANAGER']), deleteUser);

export default router;
