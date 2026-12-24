import { getHome } from '../services/home.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';

export const getHomeSummary = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await getHome(req.user), 'Home summary retrieved'));
});
