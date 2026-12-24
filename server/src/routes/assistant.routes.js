import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateToken } from '../middlewares/auth.middleware.js';
import { askAssistant, getExamples } from '../controllers/assistant.controller.js';

const perPerson = rateLimit({
  windowMs: 60_000, max: 30, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => req.user.uuid,
  message: { success: false, message: 'That is a lot of questions. Wait a minute and try again.' },
});

export default Router()
  .use(authenticateToken)
  .get('/examples', getExamples)
  .post('/ask', perPerson, askAssistant);
