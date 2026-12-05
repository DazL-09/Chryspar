import { Router } from 'express';
import { getSummaryReport, getNeedsReviewOrders, getAuditLogs } from '../controllers/reportController';
import { authenticateToken, requireMfa } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);
router.use(requireMfa);

router.get('/summary', getSummaryReport);
router.get('/needs-review', getNeedsReviewOrders);
router.get('/audit-logs', getAuditLogs);

export default router;
