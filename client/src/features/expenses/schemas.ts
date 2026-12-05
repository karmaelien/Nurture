import { z } from 'zod'

export const expenseCategorySchema = z.enum(['medication', 'appointment', 'insurance', 'utilities', 'other'])

export const createExpenseSchema = z
  .object({
    recipientId: z.string().min(1),
    description: z.string().trim().min(1).max(200),
    category: expenseCategorySchema,
    amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    currency: z.literal('USD'),
    medicationId: z.string().min(1).nullable().optional(),
    refillSize: z.string().trim().min(1).max(80).nullable().optional(),
    incurredOn: z.iso
      .date()
      .refine((date) => date <= new Date().toISOString().slice(0, 10), 'Expense date cannot be in the future (UTC).'),
  })
  .strict()

export const updateExpenseSchema = createExpenseSchema
  .partial()
  .extend({ version: z.number().int().positive().max(2147483647) })
  .refine((body) => Object.keys(body).some((key) => key !== 'version'), 'Provide at least one field to update.')
export const deleteExpenseSchema = z.strictObject({ version: z.number().int().positive().max(2147483647) })
