import { countChange } from '../services/demo.service.js';
import { ApiError } from '../utils/apiError.js';

/**
 * What a demo visitor may change. Everything not listed is refused, so a new endpoint stays closed to the demo
 * until someone adds it here. The usual role checks still run afterwards.
 */
const ID = '[\\w-]+';
const CHANGES = [
  'POST /api/bookings', `PATCH /api/bookings/${ID}`, `PATCH /api/bookings/${ID}/cancel`,
  'POST /api/maintenance', `PATCH /api/maintenance/${ID}`, `PATCH /api/maintenance/${ID}/(approve|reject|assign-technician|start|resolve)`,
  'POST /api/allocations', 'POST /api/allocations/(transfers|returns)', `PATCH /api/allocations/(transfers|returns)/${ID}/(approve|reject)`, `POST /api/allocations/${ID}/return`,
].map((rule) => new RegExp(`^${rule}$`));
// These touch only the visitor's own guest, or nothing at all
const FREE = ['POST /api/auth/logout', 'POST /api/demo/switch', 'POST /api/assistant/ask', 'PATCH /api/notifications/read-all', `PATCH /api/notifications/${ID}/read`, `DELETE /api/notifications/${ID}`].map((rule) => new RegExp(`^${rule}$`));

/**
 * Other visitors can see these fields, so what someone types is replaced. A word filter would miss things;
 * this cannot. An empty field stays empty, so the form still says that it is required.
 */
const SAMPLE_TEXT = {
  title: 'Demo booking', purpose: 'Booked by a demo visitor', description: 'Problem reported by a demo visitor', reason: 'Asked for by a demo visitor',
  rejectedReason: 'Declined by a demo visitor', notes: 'Note from a demo visitor', remarks: 'Note from a demo visitor', resolutionNotes: 'Resolved by a demo visitor', conditionAtAllocation: 'GOOD',
};
const LONGEST_BOOKING = 8 * 60 * 60 * 1000; // rooms are shared by every visitor
const PLAIN = /^[\w:.+-]{0,64}$/; // ids, dates and choices, which cannot hold a sentence

const cleanBody = (body = {}) => {
  const clean = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === 'photo') continue; // a link could point at anything
    if (Object.hasOwn(SAMPLE_TEXT, key)) clean[key] = typeof value === 'string' && value.trim() ? SAMPLE_TEXT[key] : value === '' || value === null ? value : undefined;
    else if (value === null || ['number', 'boolean'].includes(typeof value) || (typeof value === 'string' && PLAIN.test(value))) clean[key] = value;
    else throw new ApiError(400, 'That value cannot be used in the demo.');
  }
  return clean;
};

export const demoGuard = async (req) => {
  if (['GET', 'HEAD'].includes(req.method)) return;
  const action = `${req.method} ${req.originalUrl.split('?')[0]}`;
  if (FREE.some((rule) => rule.test(action))) return;
  if (!CHANGES.some((rule) => rule.test(action))) throw new ApiError(403, 'This is switched off in the demo.');
  if (Number(req.headers['content-length']) > 0 && !req.is('application/json')) throw new ApiError(403, 'Files cannot be uploaded in the demo.');
  if (req.headers['transfer-encoding'] && !req.is('application/json')) throw new ApiError(403, 'Files cannot be uploaded in the demo.');
  req.body = cleanBody(req.body);
  if (new Date(req.body.endDateTime) - new Date(req.body.startDateTime) > LONGEST_BOOKING) throw new ApiError(400, 'In the demo, a booking can last up to 8 hours.');
  await countChange(req.user);
};
