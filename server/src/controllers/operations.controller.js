import * as schedules from '../services/schedule.service.js';
import * as people from '../services/people.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { kitSchema, offboardSchema, onboardSchema, scheduleSchema } from '../validators/operations.validator.js';

const send = (status, message, work) => asyncHandler(async (req, res) => {
  res.status(status).json(new ApiResponse(status, (await work(req)) ?? null, message));
});

export const listSchedules = send(200, 'Service schedules retrieved', () => schedules.listSchedules());
export const createSchedule = send(201, 'Service schedule added', (req) => schedules.createSchedule(scheduleSchema.parse(req.body), req.user));
export const updateSchedule = send(200, 'Service schedule saved', (req) => schedules.updateSchedule(req.params.id, scheduleSchema.parse(req.body), req.user));
export const deleteSchedule = send(200, 'Service schedule deleted', (req) => schedules.deleteSchedule(req.params.id, req.user));

export const listKits = send(200, 'Kits retrieved', () => people.listKits());
export const createKit = send(201, 'Kit added', (req) => people.saveKit(null, kitSchema.parse(req.body), req.user));
export const updateKit = send(200, 'Kit saved', (req) => people.saveKit(req.params.id, kitSchema.parse(req.body), req.user));
export const deleteKit = send(200, 'Kit deleted', (req) => people.deleteKit(req.params.id, req.user));
export const suggestKit = send(200, 'Suggestions retrieved', (req) => people.suggestKit(req.params.id, String(req.query.employeeId ?? '')));

export const onboard = send(201, 'Assets allocated', (req) => people.onboard(onboardSchema.parse(req.body), req.user));
export const listOffboardings = send(200, 'Offboardings retrieved', () => people.listOffboardings());
export const getOffboarding = send(200, 'Offboarding retrieved', (req) => people.getOffboarding(req.params.id));
export const startOffboarding = send(201, 'Offboarding started', (req) => people.startOffboarding(offboardSchema.parse(req.body), req.user));
export const completeOffboarding = send(200, 'Offboarding finished', (req) => people.completeOffboarding(req.params.id, req.user));
export const cancelOffboarding = send(200, 'Offboarding removed', (req) => people.cancelOffboarding(req.params.id, req.user));
