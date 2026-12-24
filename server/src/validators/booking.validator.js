import { z } from 'zod';

export const createBookingSchema = z.object({
  resourceId: z.string().uuid('Invalid Resource selection'),
  employeeId: z.string().uuid('Invalid Employee selection').optional(), // defaults to the signed-in user
  departmentId: z.preprocess((val) => val || undefined, z.string().uuid('Invalid Department selection').optional()),
  title: z.string().trim().min(2, 'Title must be at least 2 characters long').max(100),
  purpose: z.string().trim().min(2, 'Purpose must be at least 2 characters long').max(1000),
  startDateTime: z.string().datetime({ message: 'Invalid start date/time format' }),
  endDateTime: z.string().datetime({ message: 'Invalid end date/time format' }),
  notes: z.string().trim().max(1000).nullable().optional().or(z.literal('')),
}).refine(data => {
  const start = new Date(data.startDateTime);
  const end = new Date(data.endDateTime);
  return end > start;
}, {
  message: 'End date/time must be strictly after start date/time',
  path: ['endDateTime'],
});

export const rescheduleBookingSchema = z.object({
  startDateTime: z.string().datetime({ message: 'Invalid start date/time format' }),
  endDateTime: z.string().datetime({ message: 'Invalid end date/time format' }),
  notes: z.string().trim().max(1000).nullable().optional().or(z.literal('')),
}).refine(data => {
  const start = new Date(data.startDateTime);
  const end = new Date(data.endDateTime);
  return end > start;
}, {
  message: 'End date/time must be strictly after start date/time',
  path: ['endDateTime'],
});

const MAX_RANGE_MS = 62 * 24 * 60 * 60 * 1000;

export const availabilitySchema = z.object({
  resourceId: z.string().uuid('Invalid Resource selection'),
  start: z.string().datetime().transform((val) => new Date(val)),
  end: z.string().datetime().transform((val) => new Date(val)),
}).refine((data) => data.end > data.start && data.end - data.start <= MAX_RANGE_MS, {
  message: 'Choose a range of up to two months',
  path: ['end'],
});
