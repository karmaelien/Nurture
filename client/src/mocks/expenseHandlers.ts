import { delayedHttp as http } from './http.ts'
import { HttpResponse } from 'msw'
import { createExpenseSchema, updateExpenseSchema, deleteExpenseSchema } from '../features/expenses/schemas.ts'
import { readDb, writeDb } from './db.ts'
import { bearerToken, error, unauthorized } from './responses.ts'

const notFound = () => error(404, 'not_found', 'This expense, recipient, or circle is unavailable.')

async function mutate(request: Request, circleId: string, expenseId?: string) {
  // Read the body before the database so concurrent requests don't overwrite a stale snapshot.
  const body = await request.json().catch(() => null)
  const db = readDb()
  const token = bearerToken(request)
  const userId = token ? db.sessions[token] : undefined
  if (!userId || !db.users.some((user) => user.id === userId)) return unauthorized()
  const circle = db.circles.find(
    (item) => item.id === circleId && item.members.some((member) => member.user.id === userId),
  )
  if (!circle) return notFound()
  const expense = expenseId
    ? db.care.expenses.find(
        (item) => item.id === expenseId && circle.recipients.some((recipient) => recipient.id === item.recipientId),
      )
    : undefined
  if (expenseId && !expense) return notFound()
  const parsed = (
    request.method === 'DELETE' ? deleteExpenseSchema : expenseId ? updateExpenseSchema : createExpenseSchema
  ).safeParse(body)
  if (!parsed.success) return error(400, 'validation_error', parsed.error.issues[0].message)
  if (expense && (!('version' in parsed.data) || parsed.data.version !== expense.version))
    return error(409, 'edit_conflict', 'This expense changed. Review the refreshed expense before trying again.')
  if (request.method === 'DELETE') {
    db.care.expenses = db.care.expenses.filter((item) => item.id !== expenseId)
    writeDb(db)
    return new HttpResponse(null, { status: 204 })
  }
  const fields = (expenseId ? updateExpenseSchema : createExpenseSchema).parse(body)
  if (fields.recipientId && !circle.recipients.some((recipient) => recipient.id === fields.recipientId))
    return notFound()
  const linked = { ...expense, ...fields }
  if (linked.medicationId) {
    if (linked.category !== 'medication' || !linked.refillSize)
      return error(400, 'validation_error', 'Medication price tracking requires a medication expense and refill size.')
    if (!db.care.medications.some((med) => med.id === linked.medicationId && med.recipientId === linked.recipientId))
      return notFound()
  } else if (linked.refillSize && !(expense && !expense.medicationId && expense.refillSize === linked.refillSize))
    return error(400, 'validation_error', 'Choose a medication for this refill size.')
  if (expense) {
    const nextVersion = (expense.version ?? 1) + 1
    Object.assign(expense, fields, { version: nextVersion })
    writeDb(db)
    return HttpResponse.json({ expense })
  }
  const created = {
    ...createExpenseSchema.parse(fields),
    version: 1,
    id: `e_${crypto.randomUUID()}`,
    recordedAt: new Date().toISOString(),
  }
  db.care.expenses.push(created)
  writeDb(db)
  return HttpResponse.json({ expense: created }, { status: 201 })
}

export const expenseHandlers = [
  http.post('/api/circles/:circleId/expenses', ({ request, params }) => mutate(request, String(params.circleId))),
  http.patch('/api/circles/:circleId/expenses/:expenseId', ({ request, params }) =>
    mutate(request, String(params.circleId), String(params.expenseId)),
  ),
  http.delete('/api/circles/:circleId/expenses/:expenseId', ({ request, params }) =>
    mutate(request, String(params.circleId), String(params.expenseId)),
  ),
]
