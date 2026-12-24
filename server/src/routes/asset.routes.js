import { Router } from 'express';
import acceptFile from '../services/upload.service.js';
import { authenticateToken, authorizeRoles } from '../middlewares/auth.middleware.js';
import {
  getAssets,
  getAssetById,
  createAsset,
  updateAsset,
  duplicateAsset,
  updateAssetStatus,
  deleteAsset,
  uploadAssetDocument,
  getAssetQrCode,
  searchAssets,
  getTimeline,
  lookupAsset,
} from '../controllers/asset.controller.js';

const router = Router();

// Require authentication for all endpoints
router.use(authenticateToken);

// Read-only routes (scoped by role inside the Service layer)
router.get('/', getAssets);
router.get('/search', searchAssets);
router.get('/lookup', lookupAsset);
router.get('/:id', getAssetById);
router.get('/:id/qr', getAssetQrCode);
router.get('/:id/timeline', getTimeline);

// Write routes (Restricted to ADMIN, ASSET_MANAGER, and DEPARTMENT_HEAD roles)
router.post('/', authorizeRoles('ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'), createAsset);
router.put('/:id', authorizeRoles('ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'), updateAsset);
router.patch('/:id/status', authorizeRoles('ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'), updateAssetStatus);
router.post('/:id/duplicate', authorizeRoles('ADMIN', 'ASSET_MANAGER'), duplicateAsset);
router.delete('/:id', authorizeRoles('ADMIN', 'ASSET_MANAGER'), deleteAsset);
router.post('/:id/documents', authorizeRoles('ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'), acceptFile, uploadAssetDocument);

export default router;
