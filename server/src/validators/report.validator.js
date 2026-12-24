import { z } from 'zod';

const isTimeZone = (value) => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
};
const blank = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());
const MAX_DAYS = 5 * 366;

const filters = z.object({
  from: blank(z.string().date('Use a date such as 2026-01-31')),
  to: blank(z.string().date('Use a date such as 2026-01-31')),
  departmentId: blank(z.string().uuid().or(z.literal('none'))),
  categoryId: blank(z.string().uuid()),
  // Only names PostgreSQL also knows; "+05:30" style offsets mean the opposite there.
  tz: blank(z.string().regex(/^[A-Za-z][\w+\-/]*$/).refine(isTimeZone, 'Unknown time zone')),
});

const validRange = (q) => !q.from || !q.to || (q.from <= q.to && (new Date(q.to) - new Date(q.from)) / 86_400_000 <= MAX_DAYS);
const rangeError = { message: 'The start date must be before the end date, and at most 5 years apart', path: ['from'] };

export const reportSchema = filters.refine(validRange, rangeError);

export const exportSchema = filters.extend({
  format: z.enum(['csv', 'xlsx']),
  section: blank(z.string()),
}).refine(validRange, rangeError).refine((q) => q.format === 'xlsx' || q.section, { message: 'Choose which report to export as CSV', path: ['section'] });

export const recordsSchema = filters.extend({
  assetId: blank(z.string().uuid()),
  state: blank(z.enum(['held', 'overdue', 'given', 'returned'])),
  weekday: blank(z.coerce.number().int().min(1).max(7)),
  hour: blank(z.coerce.number().int().min(0).max(23)),
}).refine(validRange, rangeError);
