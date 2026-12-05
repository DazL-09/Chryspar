import { Router } from 'express';
import { getOrders, getOrderById, voidOrder } from '../controllers/orderController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', getOrders);
router.get('/:id', getOrderById);
// ADR-007: Only OWNER can void orders
router.post('/:id/void', requireRole(['OWNER']), voidOrder);

export default router;
