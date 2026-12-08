import { Router } from 'express';
import { bindDevice, createPairingCode, getDevices, pairDevice, updateDevice } from '../controllers/deviceController';
import { authenticateToken, requireMfa, requireRole } from '../middleware/auth';

const router = Router();

// Public endpoint for Cashier POS pairing via 6-digit / QR code + X-Device-Fingerprint
router.post('/pair', pairDevice);

router.use(authenticateToken);

router.get('/', requireMfa, requireRole(['OWNER', 'MANAGER']), getDevices);
router.post('/pairing-codes', requireMfa, requireRole(['OWNER', 'MANAGER']), createPairingCode);
router.post('/bind', requireMfa, requireRole(['OWNER', 'MANAGER']), bindDevice);
router.patch('/:id', requireMfa, requireRole(['OWNER', 'MANAGER']), updateDevice);

export default router;
