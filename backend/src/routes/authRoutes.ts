import { Router } from 'express';
import {
  registerOwner,
  login,
  getMe,
  refreshTokenHandler,
  logout,
  loginCashier,
  getStoreSyncProfile,
} from '../controllers/authController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

router.post('/register-owner', registerOwner);
router.post('/login', login);
router.post('/login-cashier', loginCashier);
router.get('/store-sync-profile', authenticateToken, getStoreSyncProfile);
router.post('/refresh', refreshTokenHandler);
router.post('/logout', authenticateToken, logout);
router.get('/me', authenticateToken, getMe);

export default router;
