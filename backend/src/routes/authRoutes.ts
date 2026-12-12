import { Router } from 'express';
import {
  onboardOwner,
  getMe,
  updateMe,
  updateCompanyLogo,
  deleteMe,
  logout,
  loginCashier,
  getStoreSyncProfile,
} from '../controllers/authController';
import { authenticateFirebaseIdentity, authenticateToken, requireBoundDevice, requireRole } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const cashierLoginLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  keyGenerator: (req) =>
    `${req.ip || 'unknown'}:${String(req.body?.cashier_id || req.body?.store_id || 'anon')}`,
  message: 'Terlalu banyak percobaan login kasir. Coba lagi dalam 1 menit.',
});

router.post('/onboard', authenticateFirebaseIdentity, onboardOwner);
router.post('/login-cashier', cashierLoginLimiter, authenticateToken, requireBoundDevice, loginCashier);
router.get('/store-sync-profile', authenticateToken, requireBoundDevice, getStoreSyncProfile);
router.post('/logout', authenticateToken, logout);
router.get('/me', authenticateToken, getMe);
router.patch('/me', authenticateToken, updateMe);
router.patch('/company/logo', authenticateToken, requireRole(['OWNER']), updateCompanyLogo);
router.delete('/me', authenticateToken, deleteMe);

export default router;
