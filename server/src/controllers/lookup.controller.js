import * as lookupService from '../services/lookup.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';

export const getDepartments = asyncHandler(async (_req, res) => {
  res.status(200).json(new ApiResponse(200, await lookupService.listDepartments(), 'Departments retrieved'));
});

export const getCategories = asyncHandler(async (_req, res) => {
  res.status(200).json(new ApiResponse(200, await lookupService.listCategories(), 'Categories retrieved'));
});

export const getEmployees = asyncHandler(async (req, res) => {
  const { search, departmentId } = req.query;
  res.status(200).json(new ApiResponse(200, await lookupService.listEmployees({ search, departmentId }), 'Employees retrieved'));
});
