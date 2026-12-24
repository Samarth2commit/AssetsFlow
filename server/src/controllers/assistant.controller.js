import { z } from 'zod';
import { ask, examplesFor } from '../services/assistant.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';

const askSchema = z.object({
  question: z.string().trim().min(2, 'Type a question').max(300, 'Keep the question under 300 characters'),
  offset: z.number().int().min(-840).max(840).default(0), // minutes, as getTimezoneOffset() gives
});

export const getExamples = (req, res) => {
  res.status(200).json(new ApiResponse(200, { examples: examplesFor(req.user) }, 'Examples'));
};

export const askAssistant = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await ask(askSchema.parse(req.body), req.user), 'Answered'));
});
