import { Router } from 'express';
import { getDashboardSummary } from '../controllers/dashboardController';
import { authenticateToken, requireMfa } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);
router.use(requireMfa);

router.get('/summary', getDashboardSummary);

export default router;
