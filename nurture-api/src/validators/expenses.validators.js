const { z } = require('zod');

const category = z.enum([
  'medication',
  'appointment',
  'insurance',
  'utilities',
  'other',
]);
const createSchema = z
  .object({
    recipientId: z.string().min(1),
    description: z.string().trim().min(1).max(200),
    category,
    amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    currency: z.literal('USD'),
    medicationId: z
      .string()
      .regex(/^[1-9]\d*$/)
      .refine((id) => Number(id) <= 2147483647)
      .nullable()
      .optional(),
    refillSize: z.string().trim().min(1).max(80).nullable().optional(),
    incurredOn: z.iso
      .date()
      .refine(
        (date) => date <= new Date().toISOString().slice(0, 10),
        'Expense date cannot be in the future (UTC).',
      ),
  })
  .strict();
const updateSchema = createSchema
  .partial()
  .extend({ version: z.number().int().positive().max(2147483647) })
  .refine((body) => Object.keys(body).some((key) => key !== 'version'));
const deleteSchema = z
  .object({ version: z.number().int().positive().max(2147483647) })
  .strict();
const querySchema = z
  .object({
    fromDate: z.iso.date(),
    toDate: z.iso.date(),
    recipientId: z.string().min(1).optional(),
    category: category.optional(),
  })
  .strict()
  .refine((query) => query.fromDate < query.toDate);

module.exports = { createSchema, updateSchema, deleteSchema, querySchema };
