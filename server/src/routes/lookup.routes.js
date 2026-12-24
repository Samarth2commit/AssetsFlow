import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware.js';
import { getDepartments, getCategories, getEmployees } from '../controllers/lookup.controller.js';

const router = Router();

// Read-only names for dropdowns, open to every signed-in user. Management stays on the Admin endpoints.
router.use(authenticateToken);
router.get('/departments', getDepartments);
router.get('/categories', getCategories);
router.get('/employees', getEmployees);

export default router;
