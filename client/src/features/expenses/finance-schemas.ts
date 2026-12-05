import { z } from 'zod'
import { expenseCategorySchema } from './schemas.ts'
export const budgetFieldsSchema = z.strictObject({
  title: z.string().trim().min(1, 'Enter a budget name.').max(120),
  category: expenseCategorySchema.nullable(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  limitCents: z.number().int().min(0).max(100_000_000),
})
export const budgetCreateSchema = budgetFieldsSchema
  .extend({ requestId: z.uuid() })
  .refine((body) => body.startsOn <= body.endsOn, 'The end date must be on or after the start date.')
export const budgetUpdateSchema = budgetFieldsSchema
  .extend({ version: z.number().int().positive() })
  .refine((body) => body.startsOn <= body.endsOn, 'The end date must be on or after the start date.')
