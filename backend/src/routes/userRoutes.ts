import { Router } from 'express';
import { getUsers, createUser, updateUser, deleteUser } from '../controllers/userController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getUsers);
router.post('/', requireRole(['OWNER', 'MANAGER']), createUser);
router.patch('/:id', requireRole(['OWNER', 'MANAGER']), updateUser);
router.put('/:id', requireRole(['OWNER', 'MANAGER']), updateUser);
router.delete('/:id', requireRole(['OWNER']), deleteUser);

export default router;
