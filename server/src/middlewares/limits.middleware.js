import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import rateLimit from 'express-rate-limit';
import { ApiError } from '../utils/apiError.js';

/**
 * Who is asking. The web app reaches the API through Vercel, so there are two addresses:
 *  - the visitor's, which Vercel passes on. Someone calling the API directly can invent it.
 *  - the connecting machine's, set by the host. Nobody can invent it, but all Vercel visitors share a few.
 * Each limit is therefore applied twice: a tight one per visitor and a loose one per machine.
 */
const MINUTE = 60_000;
const firstOf = (header) => String(header ?? '').split(',')[0].trim();

/** One home or office usually owns a whole IPv6 /64, so it counts as one address. */
const normalise = (ip) => {
  if (isIP(ip) !== 6 || ip.includes('.')) return ip;
  const [head, tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
};
const pickAddress = (req, header) => {
  const claimed = process.env.TRUST_PROXY ? firstOf(req.headers[header]) : '';
  return normalise(isIP(claimed) ? claimed : req.ip || 'unknown');
};
export const machineOf = (req) => pickAddress(req, 'cf-connecting-ip');
export const visitorOf = (req) => pickAddress(req, 'x-forwarded-for');

const limit = (max, windowMs, keyGenerator, options = {}) => rateLimit({
  max, windowMs, keyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false }, // the addresses above are chosen on purpose
  message: { success: false, message: 'Too many requests. Please wait a few minutes and try again.' },
  ...options,
});

const emailOf = (req) => createHash('sha256').update(String(req.body?.email ?? '').trim().toLowerCase()).digest('hex');
const failures = { skipSuccessfulRequests: true, message: { success: false, message: 'Too many failed attempts. Please try again in 15 minutes.' } };

/** Everything. The machine limit comes first, so invented addresses cannot fill the memory. */
export const allRequests = () => [limit(6000, 5 * MINUTE, machineOf), limit(1500, 5 * MINUTE, visitorOf)];

/** Password guessing: from one machine, by one visitor, and against one account from anywhere. */
export const loginLimits = () => [
  limit(500, 15 * MINUTE, machineOf, failures),
  limit(50, 15 * MINUTE, visitorOf, failures),
  limit(10, 15 * MINUTE, (req) => `${visitorOf(req)}|${emailOf(req)}`, failures),
  limit(50, 15 * MINUTE, emailOf, failures),
];
export const signupLimits = () => [limit(200, 60 * MINUTE, machineOf), limit(20, 60 * MINUTE, visitorOf)];
export const demoLimits = () => [limit(100, 60 * MINUTE, machineOf), limit(15, 60 * MINUTE, visitorOf)];
export const resetLimits = () => [limit(200, 15 * MINUTE, machineOf), limit(20, 15 * MINUTE, visitorOf)];

/** Changes by one signed-in person, far above what anyone does by hand */
export const writeLimit = limit(() => Number(process.env.WRITES_PER_MINUTE) || 120, MINUTE, (req) => req.user.uuid, {
  skip: (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
  message: { success: false, message: 'That is a lot of changes at once. Wait a minute and try again.' },
});

const MAX_LIMIT = 500; // the largest list any page asks for
/** Search and filter values are plain, short text, and nobody can ask for a whole table at once. */
export const plainQuery = (req, _res, next) => {
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string' || value.length > 500 || value.includes('\0')) return next(new ApiError(400, `Invalid value for ${key.slice(0, 40)}`));
  }
  for (const [key, max] of [['limit', MAX_LIMIT], ['page', 100_000]]) {
    const number = Number.parseInt(req.query[key], 10);
    if (number > 0) req.query[key] = String(Math.min(number, max));
    else delete req.query[key]; // nonsense falls back to the usual size
  }
  next();
};
