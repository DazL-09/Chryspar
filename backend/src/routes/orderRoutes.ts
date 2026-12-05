import { Router } from 'express';
import { getOrders, getOrderById, voidOrder } from '../controllers/orderController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/', requireMfa, getOrders);
router.get('/:id', requireMfa, getOrderById);
// ADR-007: Only OWNER can void orders
router.post('/:id/void', requireRole(['OWNER']), voidOrder);

export default router;
