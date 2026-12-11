import { Router } from 'express';
import {
  bindDevice,
  createPairingCode,
  getDevices,
  getPairingCodeStatus,
  pairDemoDevice,
  pairDevice,
  pairReviewerDevice,
  setupStaffPin,
  updateDevice,
} from '../controllers/deviceController';
import { authenticateToken, requireRole } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const pairDeviceLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 5,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Terlalu banyak percobaan login perangkat. Coba lagi dalam 1 menit.',
});

router.post('/pair', pairDeviceLimiter, pairDevice);
router.post('/pair-reviewer', pairDeviceLimiter, pairReviewerDevice);
router.post('/pairing-codes', authenticateToken, requireRole(['OWNER', 'MANAGER']), createPairingCode);
router.get(
  '/pairing-codes/:id',
  authenticateToken,
  requireRole(['OWNER', 'MANAGER']),
  getPairingCodeStatus
);
router.post('/pair-demo', pairDeviceLimiter, authenticateToken, pairDemoDevice);
router.post('/setup-staff-pin', pairDeviceLimiter, authenticateToken, setupStaffPin);

router.use(authenticateToken);

router.get('/', requireRole(['OWNER', 'MANAGER']), getDevices);
router.post('/bind', requireRole(['OWNER', 'MANAGER']), bindDevice);
router.patch('/:id', requireRole(['OWNER', 'MANAGER']), updateDevice);

export default router;
