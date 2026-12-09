import { z } from 'zod'

/** Matches the API: one email, trimmed and lowercased. */
export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter an email address.')),
})
export type InviteValues = z.input<typeof inviteSchema>
