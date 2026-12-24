import { z } from 'zod';
import { DEMO_VIEWS, isDemoOpen } from '../config/demo.js';
import { visitorOf } from '../middlewares/limits.middleware.js';
import * as demo from '../services/demo.service.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { cookieOptions } from './auth.controller.js';

const viewSchema = z.object({ view: z.enum(DEMO_VIEWS) });

const enter = (res, { user, accessToken, refreshToken }, message) => {
  res.cookie('refreshToken', refreshToken, { ...cookieOptions, maxAge: undefined }); // gone when the browser closes
  res.status(200).json(new ApiResponse(200, { user, accessToken }, message));
};

export const status = (_req, res) => res.status(200).json(new ApiResponse(200, { open: isDemoOpen() }, 'Demo status'));

export const start = asyncHandler(async (req, res) => {
  const { view } = viewSchema.parse(req.body);
  enter(res, await demo.startDemo({ view, address: visitorOf(req) }), 'Demo started');
});

export const switchView = asyncHandler(async (req, res) => {
  if (!req.user.demo) throw new ApiError(403, 'Only a demo session can switch its view.');
  const { view } = viewSchema.parse(req.body);
  enter(res, await demo.switchDemo(req.user, view), 'View switched');
});
