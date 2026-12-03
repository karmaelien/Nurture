import { z } from 'zod'

// Shared by the chat panel and the mock backend, so both enforce the same rules as docs/api-contract.md.

export const MAX_QUESTION_LENGTH = 500
export const MAX_TURN_LENGTH = 2000
export const MAX_HISTORY_TURNS = 10

export const assistantTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().min(1).max(MAX_TURN_LENGTH),
})

export const askAssistantSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Type a question first.')
    .max(MAX_QUESTION_LENGTH, `Keep questions to ${MAX_QUESTION_LENGTH} characters or fewer.`),
  recipientId: z.string().min(1).nullable(),
  history: z.array(assistantTurnSchema).max(MAX_HISTORY_TURNS),
})
