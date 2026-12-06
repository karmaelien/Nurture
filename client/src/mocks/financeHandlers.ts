import { HttpResponse } from 'msw'
import { z } from 'zod'
import { financialSummary } from '../../../nurture-api/src/shared/finance.mjs'
import { budgetCreateSchema, budgetUpdateSchema } from '../features/expenses/finance-schemas.ts'
import { http } from './http.ts'
import { readDb, writeDb } from './db.ts'
import { bearerToken, error, unauthorized } from './responses.ts'
function scope(request: Request, circleId: string) {
  const db = readDb(),
    token = bearerToken(request),
    userId = token ? db.sessions[token] : undefined
  if (!userId || !db.users.some((user) => user.id === userId)) return { failure: unauthorized() }
  const circle = db.circles.find(
    (item) => item.id === circleId && item.members.some((member) => member.user.id === userId),
  )
  if (!circle) return { failure: error(404, 'not_found', 'This family is unavailable.') }
  return { db, circle, userId }
}
const path = '/api/circles/:circleId'
export const financeHandlers = [
  http.get(`${path}/finances`, ({ request, params }) => {
    const context = scope(request, String(params.circleId))
    if (context.failure) return context.failure
    const { db, circle } = context
    const search = new URL(request.url).searchParams
    const parsed = z
      .strictObject({ asOf: z.iso.date(), recipientId: z.string().min(1).optional() })
      .safeParse(Object.fromEntries(search))
    if (!parsed.success || [...search.keys()].some((key) => search.getAll(key).length > 1))
      return error(400, 'validation_error', 'Provide valid finance filters.')
    const { asOf, recipientId } = parsed.data
    if (recipientId && !circle.recipients.some((person) => person.id === recipientId))
      return error(404, 'not_found', 'This person is unavailable.')
    const ids = new Set(circle.recipients.map((person) => person.id))
    return HttpResponse.json(
      financialSummary(
        (db.budgets ?? []).filter((budget) => budget.circleId === circle.id),
        db.care.expenses.filter((expense) => ids.has(expense.recipientId)),
        db.care.medications.filter((med) => ids.has(med.recipientId)),
        asOf,
        recipientId,
      ),
    )
  }),
  http.post(`${path}/budgets`, async ({ request, params }) => {
    const raw = await request.json().catch(() => null),
      context = scope(request, String(params.circleId))
    if (context.failure) return context.failure
    const parsed = budgetCreateSchema.safeParse(raw)
    if (!parsed.success) return error(400, 'validation_error', parsed.error.issues[0].message)
    const { db, circle, userId } = context,
      { requestId, ...body } = parsed.data
    const signature = JSON.stringify({ userId, circleId: circle.id, ...body })
    if (db.retiredBudgetIds?.includes(requestId))
      return error(409, 'edit_conflict', 'This budget was deleted. Reopen the form to create a new budget.')
    const existing = db.budgets?.find((budget) => budget.id === requestId)
    if (existing)
      return db.budgetRequests?.[requestId] === signature
        ? HttpResponse.json({ budget: existing }, { status: 201 })
        : error(409, 'edit_conflict', 'This budget request was already used. Reopen the form.')
    const budget = { ...body, id: requestId, circleId: circle.id, version: 1 }
    db.budgets ??= []
    db.budgets.push(budget)
    db.budgetRequests ??= {}
    db.budgetRequests[requestId] = signature
    writeDb(db)
    return HttpResponse.json({ budget }, { status: 201 })
  }),
  ...(['patch', 'delete'] as const).map((method) =>
    http[method](`${path}/budgets/:budgetId`, async ({ request, params }) => {
      const raw = await request.json().catch(() => null),
        context = scope(request, String(params.circleId))
      if (context.failure) return context.failure
      const { db, circle } = context
      const budget = db.budgets?.find((item) => item.id === params.budgetId && item.circleId === circle.id)
      if (!budget) return error(404, 'not_found', 'This budget is unavailable.')
      const parsed = (
        method === 'patch' ? budgetUpdateSchema : z.strictObject({ version: z.number().int().positive() })
      ).safeParse(raw)
      if (!parsed.success) return error(400, 'validation_error', parsed.error.issues[0].message)
      if (parsed.data.version !== budget.version)
        return error(409, 'edit_conflict', 'This budget changed. Review the refreshed budget before trying again.')
      if (method === 'delete') {
        db.retiredBudgetIds ??= []
        db.retiredBudgetIds.push(budget.id)
        db.budgets = db.budgets!.filter((item) => item.id !== budget.id)
        delete db.budgetRequests?.[budget.id]
        writeDb(db)
        return new HttpResponse(null, { status: 204 })
      }
      Object.assign(budget, parsed.data, { version: budget.version + 1 })
      writeDb(db)
      return HttpResponse.json({ budget })
    }),
  ),
]
