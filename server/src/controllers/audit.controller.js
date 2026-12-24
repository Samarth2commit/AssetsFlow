import { scanSchema } from '../validators/operations.validator.js';
import * as auditService from '../services/audit.service.js';
import { createAuditCycleSchema, assignAuditorsSchema, updateAuditItemSchema } from '../validators/audit.validator.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const createAudit = asyncHandler(async (req, res) => {
  if (!['ADMIN', 'ASSET_MANAGER'].includes(req.user.role)) {
    throw new ApiError(403, 'Permission denied. Only Admins and Asset Managers can schedule audit cycles.');
  }

  const validatedData = createAuditCycleSchema.parse(req.body);
  const cycle = await auditService.createAuditCycle(validatedData, req.user.uuid);

  res.status(201).json({
    success: true,
    data: cycle,
  });
});

export const listAuditCycles = asyncHandler(async (req, res) => {
  const { search, status, departmentId, location, limit, page } = req.query;
  const data = await auditService.getAuditCycles(
    { search, status, departmentId, location, limit, page },
    req.user
  );

  res.status(200).json({
    success: true,
    data: data.items,
    pagination: data.pagination,
  });
});

export const getAuditCycleDetails = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const cycle = await auditService.getAuditCycleById(id, req.user);

  res.status(200).json({
    success: true,
    data: cycle,
  });
});

export const assignAuditorsToCycle = asyncHandler(async (req, res) => {
  if (!['ADMIN', 'ASSET_MANAGER'].includes(req.user.role)) {
    throw new ApiError(403, 'Permission denied. Only Admins and Asset Managers can assign auditors.');
  }

  const { id } = req.params;
  const { auditorIds } = assignAuditorsSchema.parse(req.body);

  const assignments = await auditService.assignAuditors(id, auditorIds, req.user.uuid);

  res.status(200).json({
    success: true,
    data: assignments,
  });
});

export const getItemsForCycle = asyncHandler(async (req, res) => {
  const { id } = req.params;

  await auditService.getAuditCycleById(id, req.user); // 404 or 403 if they may not see it
  const items = await auditService.getAuditItems(id);

  res.status(200).json({
    success: true,
    data: items,
  });
});

export const scanItem = asyncHandler(async (req, res) => {
  const { code } = scanSchema.parse(req.body);
  res.status(200).json({ success: true, data: await auditService.scanAuditItem(req.params.id, code, req.user) });
});

export const updateAuditVerificationItem = asyncHandler(async (req, res) => {
  const { id } = req.params; // Item ID
  const validatedData = updateAuditItemSchema.parse(req.body);

  const updatedItem = await auditService.updateAuditItem(id, validatedData, req.user);

  res.status(200).json({
    success: true,
    data: updatedItem,
  });
});

export const closeAudit = asyncHandler(async (req, res) => {
  if (!['ADMIN', 'ASSET_MANAGER'].includes(req.user.role)) {
    throw new ApiError(403, 'Permission denied. Only Admins and Asset Managers can close audit cycles.');
  }

  const { id } = req.params;
  const closedCycle = await auditService.closeAuditCycle(id, req.user.uuid);

  res.status(200).json({
    success: true,
    data: closedCycle,
  });
});

export const getDiscrepancyAuditReport = asyncHandler(async (req, res) => {
  const { id } = req.params; // Cycle ID
  const report = await auditService.getDiscrepancyReport(id, req.user);

  res.status(200).json({
    success: true,
    data: report,
  });
});
