import { Router } from 'express';
import { authenticateToken, authorizeRoles } from '../middlewares/auth.middleware.js';
import { exportReport, getRecords, getReport } from '../controllers/report.controller.js';

const router = Router();

// Employees have no access. The service limits a Department Head to their own department.
router.use(authenticateToken, authorizeRoles('ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'));

router.get('/', getReport);
router.get('/export', exportReport);
router.get('/records/:kind', getRecords);

export default router;
