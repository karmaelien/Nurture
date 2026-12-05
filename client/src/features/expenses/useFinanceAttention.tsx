import { Link } from 'react-router'
import type { CircleSummary } from '../../api/types.ts'
import { errorMessage } from '../../api/client.ts'
import { type AttentionItem } from '../../components/ui/AttentionNeeded.tsx'
import { circleLink } from '../circles/selection.ts'
import { formatMoney } from '../home/dashboard.ts'
import { useFinances } from './finance-queries.ts'
import { FinancialResources } from './FinancialResources.tsx'
import { formatFinanceDate } from './finance-format.ts'
export const expenseCategoryNames: Record<string, string> = {
  medication: 'Medication',
  appointment: 'Appointments',
  insurance: 'Insurance',
  utilities: 'Utilities',
  other: 'Other',
}
export function useFinanceAttention(circle: CircleSummary, recipientId: string): AttentionItem[] {
  const query = useFinances(circle.id, recipientId)
  const shared = {
    loading: query.isPending,
    error: query.isError ? errorMessage(query.error) : undefined,
    retry: () => void query.refetch(),
  }
  return [
    {
      ...shared,
      id: 'budget-overruns',
      label: query.data?.overruns.length === 1 ? 'exceeded budget' : 'exceeded budgets',
      count: query.data?.overruns.length ?? 0,
      title: 'Exceeded Budgets',
      tone: 'danger',
      retryLabel: 'Retry budgets',
      content: (close) => (
        <>
          <p className="mb-4 text-small text-muted">All care profiles in this family · Current budget periods · USD</p>
          {!query.data?.overruns.length && <p>No budgets are exceeded.</p>}
          <ul className="divide-y divide-line">
            {query.data?.overruns.map((budget) => (
              <li key={budget.id} className="py-4 first:pt-0 last:pb-0">
                <h3 className="font-display text-h3 font-semibold">{budget.title}</h3>
                <p className="mt-1 text-muted">
                  {budget.category ? expenseCategoryNames[budget.category] : 'All categories'} ·{' '}
                  {formatFinanceDate(budget.startsOn)} – {formatFinanceDate(budget.endsOn)}
                </p>
                <p className="mt-2">
                  {formatMoney(budget.spentCents)} spent of {formatMoney(budget.limitCents)}
                </p>
                <p className="mt-1 font-semibold text-danger">{formatMoney(budget.overCents)} over budget</p>
                <FinancialResources medication={budget.category === 'medication'} />
              </li>
            ))}
          </ul>
          <Link className="link mt-4 inline-block" to={circleLink('/app/expenses', circle.id)} onClick={close}>
            Open Expenses
          </Link>
        </>
      ),
    },
    {
      ...shared,
      id: 'cost-increases',
      label: query.data?.increases.length === 1 ? 'medication price increase' : 'medication price increases',
      count: query.data?.increases.length ?? 0,
      title: 'Medication Price Increases',
      tone: 'warning',
      retryLabel: 'Retry price increases',
      content: (close) => (
        <>
          <p className="mb-4 text-small text-muted">
            Latest recorded price compared with the previous expense for the same medication and refill size. Costs are
            user-reported.
          </p>
          {!query.data?.increases.length && <p>No medication price increases for the selected care profiles.</p>}
          <ul className="divide-y divide-line">
            {query.data?.increases.map((increase) => (
              <li key={increase.id} className="py-4 first:pt-0 last:pb-0">
                <h3 className="font-display text-h3 font-semibold">{increase.medicationName}</h3>
                <p className="mt-1">
                  {circle.recipients.find((person) => person.id === increase.recipientId)?.name ??
                    'Care profile unavailable'}{' '}
                  · {increase.refillSize}
                </p>
                <p className="mt-2">
                  {formatMoney(increase.previousCostCents)} → {formatMoney(increase.currentCostCents)}
                </p>
                <p className="mt-1 text-small text-muted">
                  {formatFinanceDate(increase.previousDate)} → {formatFinanceDate(increase.currentDate)}
                </p>
                <FinancialResources medication />
              </li>
            ))}
          </ul>
          <Link className="link mt-4 inline-block" to={circleLink('/app/expenses', circle.id)} onClick={close}>
            Open Expenses
          </Link>
        </>
      ),
    },
  ]
}
