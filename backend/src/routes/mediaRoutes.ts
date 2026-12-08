import { Router } from 'express';
import { uploadMediaHandler } from '../controllers/mediaController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

// Accepts both Firebase ID Token (CMS) and Scoped Device Token (Mobile POS)
router.use(authenticateToken);

router.post('/upload', uploadMediaHandler);

export default router;
