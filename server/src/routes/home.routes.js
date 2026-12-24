import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware.js';
import { getHomeSummary } from '../controllers/home.controller.js';

const router = Router();

// Open to every signed-in user; the service limits what each role counts.
router.get('/', authenticateToken, getHomeSummary);

export default router;
