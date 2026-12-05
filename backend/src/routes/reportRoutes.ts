import { Router } from 'express';
import {
  getSummaryReport,
  getNeedsReviewOrders,
  resolveNeedsReviewOrder,
  getAuditLogs,
} from '../controllers/reportController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);
router.use(requireMfa);

router.get('/summary', getSummaryReport);
router.get('/needs-review', getNeedsReviewOrders);
router.post('/needs-review/:orderId/resolve', requireRole(['OWNER', 'MANAGER']), resolveNeedsReviewOrder);
router.get('/audit-logs', getAuditLogs);

export default router;
