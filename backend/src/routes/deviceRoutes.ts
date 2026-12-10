import { Router } from 'express';
import { bindDevice, createPairingCode, getDevices, pairDemoDevice, pairDevice, resumeDevice, updateDevice } from '../controllers/deviceController';
import { authenticateFirebaseIdentity, authenticateToken, requireMfa, requireRole } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const pairDeviceLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 5,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Terlalu banyak percobaan pairing perangkat. Coba lagi dalam 1 menit.',
});

router.post('/pair', pairDeviceLimiter, pairDevice);
router.post('/resume', pairDeviceLimiter, authenticateFirebaseIdentity, resumeDevice);
router.post('/pair-demo', pairDeviceLimiter, authenticateToken, pairDemoDevice);

router.use(authenticateToken);

router.get('/', requireMfa, requireRole(['OWNER', 'MANAGER']), getDevices);
router.post('/pairing-codes', requireMfa, requireRole(['OWNER', 'MANAGER']), createPairingCode);
router.post('/bind', requireMfa, requireRole(['OWNER', 'MANAGER']), bindDevice);
router.patch('/:id', requireMfa, requireRole(['OWNER', 'MANAGER']), updateDevice);

export default router;
