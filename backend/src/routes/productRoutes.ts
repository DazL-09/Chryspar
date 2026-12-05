import { Router } from 'express';
import {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  restockProduct,
  adjustProductStock,
  uploadProductImage,
} from '../controllers/productController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireMfa, getProducts);
router.post('/upload-image', requireRole(['OWNER', 'MANAGER']), uploadProductImage);
router.get('/:id', requireMfa, getProductById);
router.post('/', requireRole(['OWNER', 'MANAGER']), createProduct);
router.patch('/:id', requireRole(['OWNER', 'MANAGER']), updateProduct);
router.put('/:id', requireRole(['OWNER', 'MANAGER']), updateProduct);
router.delete('/:id', requireRole(['OWNER']), deleteProduct);
router.post('/:id/restock', requireRole(['OWNER', 'MANAGER']), restockProduct);
router.post('/:id/adjust-stock', requireRole(['OWNER', 'MANAGER']), adjustProductStock);

export default router;
