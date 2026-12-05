import { Router } from 'express';
import { getCategories, createCategory, updateCategory, deleteCategory } from '../controllers/categoryController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getCategories);
router.post('/', requireRole(['OWNER', 'MANAGER']), createCategory);
router.patch('/:id', requireRole(['OWNER', 'MANAGER']), updateCategory);
router.delete('/:id', requireRole(['OWNER', 'MANAGER']), deleteCategory);

export default router;
