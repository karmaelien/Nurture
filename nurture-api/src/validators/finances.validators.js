const { z } = require('zod');
const fields = {
  title: z.string().trim().min(1).max(120),
  category: z
    .enum(['medication', 'appointment', 'insurance', 'utilities', 'other'])
    .nullable(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  limitCents: z.number().int().min(0).max(100000000),
};
const range = (body) => body.startsOn <= body.endsOn;
const createSchema = z
  .strictObject({ ...fields, requestId: z.uuid() })
  .refine(range, 'The end date must be on or after the start date.');
const updateSchema = z
  .strictObject({ ...fields, version: z.number().int().positive() })
  .refine(range, 'The end date must be on or after the start date.');
const deleteSchema = z.strictObject({ version: z.number().int().positive() });
const querySchema = z.strictObject({
  asOf: z.iso.date(),
  recipientId: z
    .string()
    .regex(/^[1-9]\d*$/)
    .optional(),
});
module.exports = { createSchema, updateSchema, deleteSchema, querySchema };
