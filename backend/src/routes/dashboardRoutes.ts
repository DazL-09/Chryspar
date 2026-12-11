import { Router } from 'express';
import { getDashboardSummary } from '../controllers/dashboardController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.get('/summary', requireRole(['OWNER', 'MANAGER']), getDashboardSummary);

export default router;
