import { request } from './client.ts'
import type { Budget, FinancialSummary } from '../../../nurture-api/src/shared/finance.mjs'
export type { Budget, BudgetSummary, CostIncrease, FinancialSummary } from '../../../nurture-api/src/shared/finance.mjs'
export type BudgetInput = Pick<Budget, 'title' | 'category' | 'startsOn' | 'endsOn' | 'limitCents'>
const path = (circleId: string) => `/api/circles/${encodeURIComponent(circleId)}`
export const financesApi = {
  summary: (circleId: string, asOf: string, recipientId = '') =>
    request<FinancialSummary>(
      `${path(circleId)}/finances?${new URLSearchParams({ asOf, ...(recipientId ? { recipientId } : {}) })}`,
    ),
  create: (circleId: string, body: BudgetInput & { requestId: string }) =>
    request<{ budget: Budget }>(`${path(circleId)}/budgets`, { method: 'POST', body }),
  update: (circleId: string, id: string, body: BudgetInput & { version: number }) =>
    request<{ budget: Budget }>(`${path(circleId)}/budgets/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  remove: (circleId: string, id: string, version: number) =>
    request<void>(`${path(circleId)}/budgets/${encodeURIComponent(id)}`, { method: 'DELETE', body: { version } }),
}
