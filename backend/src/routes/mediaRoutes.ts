import { Router } from 'express';
import { uploadMediaHandler } from '../controllers/mediaController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

router.use(authenticateToken);

router.post('/upload', uploadMediaHandler);

export default router;
