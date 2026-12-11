import { Router } from 'express';
import { getTaxes, createTax, updateTax, deleteTax } from '../controllers/taxController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getTaxes);
router.post('/', requireRole(['OWNER']), createTax);
router.patch('/:id', requireRole(['OWNER']), updateTax);
router.delete('/:id', requireRole(['OWNER']), deleteTax);

export default router;
