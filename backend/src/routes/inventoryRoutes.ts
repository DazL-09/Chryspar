import { Router } from 'express';
import { getStock, restockInventory, adjustInventory } from '../controllers/inventoryController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/stock', requireMfa, getStock);
router.post('/restock', requireRole(['OWNER', 'MANAGER']), restockInventory);
router.post('/adjustments', requireRole(['OWNER', 'MANAGER']), adjustInventory);

export default router;
