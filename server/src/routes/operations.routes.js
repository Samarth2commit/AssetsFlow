import { Router } from 'express';
import { authenticateToken, authorizeRoles } from '../middlewares/auth.middleware.js';
import * as c from '../controllers/operations.controller.js';

const managed = () => Router().use(authenticateToken, authorizeRoles('ADMIN', 'ASSET_MANAGER'));

export const scheduleRoutes = managed()
  .get('/', c.listSchedules)
  .post('/', c.createSchedule)
  .put('/:id', c.updateSchedule)
  .delete('/:id', c.deleteSchedule);

export const kitRoutes = managed()
  .get('/', c.listKits)
  .post('/', c.createKit)
  .put('/:id', c.updateKit)
  .delete('/:id', c.deleteKit)
  .get('/:id/suggestions', c.suggestKit);

export const onboardingRoutes = managed().post('/', c.onboard);

export const offboardingRoutes = managed()
  .get('/', c.listOffboardings)
  .post('/', c.startOffboarding)
  .get('/:id', c.getOffboarding)
  .post('/:id/complete', c.completeOffboarding)
  .delete('/:id', c.cancelOffboarding);
