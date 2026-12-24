import { z } from 'zod';

const blank = (schema) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());
const date = z.string().date('Choose a date');

export const scheduleSchema = z.object({
  title: z.string().trim().min(2, 'Name the service').max(100),
  instructions: blank(z.string().trim().max(800)).transform((v) => v ?? null),
  assetId: blank(z.string().uuid()),
  categoryId: blank(z.string().uuid()),
  intervalCount: z.coerce.number().int().min(1, 'Use 1 or more').max(1000),
  intervalUnit: z.enum(['DAY', 'WEEK', 'MONTH', 'YEAR']),
  nextDueDate: date,
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  isActive: z.boolean().default(true),
}).refine((s) => Boolean(s.assetId) !== Boolean(s.categoryId), { message: 'Choose one asset or one category', path: ['assetId'] });

export const kitSchema = z.object({
  name: z.string().trim().min(2, 'Name the kit').max(80),
  description: blank(z.string().trim().max(300)).transform((v) => v ?? null),
  items: z.array(z.object({ categoryId: z.string().uuid('Choose a category'), quantity: z.coerce.number().int().min(1, 'Use 1 or more').max(20) }))
    .min(1, 'Add at least one category').max(20)
    .refine((items) => new Set(items.map((i) => i.categoryId)).size === items.length, 'Each category can be listed once'),
});

export const onboardSchema = z.object({
  employeeId: z.string().uuid('Choose a person'),
  assetIds: z.array(z.string().uuid()).min(1, 'Choose at least one asset').max(50).refine((ids) => new Set(ids).size === ids.length, 'The same asset was chosen twice'),
  expectedReturnDate: blank(date),
});

export const offboardSchema = z.object({ employeeId: z.string().uuid('Choose a person'), lastDay: blank(date) });
export const scanSchema = z.object({ code: z.string().trim().min(1, 'Scan or type a tag').max(200) });
