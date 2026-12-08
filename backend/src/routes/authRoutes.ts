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

const router = Router();

router.post('/onboard', authenticateFirebaseIdentity, onboardOwner);
router.post('/mfa/setup', authenticateToken, setupTotpMfa);
router.post('/mfa/verify', authenticateToken, verifyTotpMfa);
router.post('/login-cashier', loginCashier);
router.get('/store-sync-profile', authenticateToken, requireBoundDevice, getStoreSyncProfile);
router.post('/logout', authenticateToken, logout);
router.get('/me', authenticateToken, getMe);
router.patch('/me', authenticateToken, updateMe);
router.delete('/me', authenticateToken, deleteMe);

export default router;
