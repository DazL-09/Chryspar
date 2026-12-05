import { Router } from 'express';
import {
  onboardOwner,
  setupTotpMfa,
  verifyTotpMfa,
  registerOwner,
  login,
  getMe,
  refreshTokenHandler,
  logout,
  loginCashier,
  getStoreSyncProfile,
} from '../controllers/authController';
import { authenticateFirebaseIdentity, authenticateToken, requireBoundDevice } from '../middleware/auth';

const router = Router();

router.post('/onboard', authenticateFirebaseIdentity, onboardOwner);
router.post('/mfa/setup', authenticateToken, setupTotpMfa);
router.post('/mfa/verify', authenticateToken, verifyTotpMfa);
router.post('/register-owner', registerOwner);
router.post('/login', login);
router.post('/login-cashier', loginCashier);
router.get('/store-sync-profile', authenticateToken, requireBoundDevice, getStoreSyncProfile);
router.post('/refresh', refreshTokenHandler);
router.post('/logout', authenticateToken, logout);
router.get('/me', authenticateToken, getMe);

export default router;
