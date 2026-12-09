import { Router } from 'express';
import {
  onboardOwner,
  setupTotpMfa,
  verifyTotpMfa,
  getMe,
  updateMe,
  deleteMe,
  logout,
  loginCashier,
  getStoreSyncProfile,
} from '../controllers/authController';
import { authenticateFirebaseIdentity, authenticateToken, requireBoundDevice } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const cashierLoginLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  keyGenerator: (req) => req.ip || 'unknown',
  message: 'Terlalu banyak percobaan login kasir. Coba lagi dalam 1 menit.',
});

router.post('/onboard', authenticateFirebaseIdentity, onboardOwner);
router.post('/mfa/setup', authenticateToken, setupTotpMfa);
router.post('/mfa/verify', authenticateToken, verifyTotpMfa);
router.post('/login-cashier', cashierLoginLimiter, loginCashier);
router.get('/store-sync-profile', authenticateToken, requireBoundDevice, getStoreSyncProfile);
router.post('/logout', authenticateToken, logout);
router.get('/me', authenticateToken, getMe);
router.patch('/me', authenticateToken, updateMe);
router.delete('/me', authenticateToken, deleteMe);

export default router;
