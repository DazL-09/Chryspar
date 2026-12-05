import { Router } from 'express';
import {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  restockProduct,
  adjustProductStock,
} from '../controllers/productController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getProducts);
router.get('/:id', getProductById);
router.post('/', requireRole(['OWNER', 'MANAGER']), createProduct);
router.put('/:id', requireRole(['OWNER', 'MANAGER']), updateProduct);
router.delete('/:id', requireRole(['OWNER']), deleteProduct);
router.post('/:id/restock', requireRole(['OWNER', 'MANAGER']), restockProduct);
router.post('/:id/adjust-stock', requireRole(['OWNER', 'MANAGER']), adjustProductStock);

export default router;
