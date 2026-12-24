import { Router } from 'express';
import { start, status, switchView } from '../controllers/demo.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

export default Router()
  .get('/', status)
  .post('/start', start)
  .post('/switch', authenticateToken, switchView);
