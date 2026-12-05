import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { financesApi, type Budget, type BudgetSummary } from '../../api/finances.ts'
import type { CircleSummary } from '../../api/types.ts'
import { ApiError, errorMessage } from '../../api/client.ts'
import { Alert } from '../../components/ui/Alert.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { SelectField, TextField } from '../../components/ui/Field.tsx'
import { FormDialog } from '../../components/ui/FormDialog.tsx'
import { QueryFeedback } from '../../components/ui/QueryFeedback.tsx'
import { StatusBadge } from '../../components/ui/StatusBadge.tsx'
import { circleLink } from '../circles/selection.ts'
import { formatMoney } from '../home/dashboard.ts'
import { parseCost } from '../assistance/schemas.ts'
import { expenseCategoryNames } from './useFinanceAttention.tsx'
import { budgetCreateSchema, budgetUpdateSchema } from './finance-schemas.ts'
import { localDate, useFinances, useRefreshFinances } from './finance-queries.ts'
import { formatFinanceDate } from './finance-format.ts'

export function BudgetEditor({
  circle,
  budget,
  deleting = false,
  onClose,
  onSaved,
}: {
  circle: CircleSummary
  budget?: Budget
  deleting?: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [today] = useState(() => new Date())
  const [title, setTitle] = useState(budget?.title ?? '')
  const [category, setCategory] = useState(budget?.category ?? '')
  const [startsOn, setStartsOn] = useState(
    budget?.startsOn ?? localDate(new Date(today.getFullYear(), today.getMonth(), 1)),
  )
  const [endsOn, setEndsOn] = useState(
    budget?.endsOn ?? localDate(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
  )
  const [amount, setAmount] = useState(budget ? (budget.limitCents / 100).toFixed(2) : '')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [conflict, setConflict] = useState(false)
  const saving = useRef(false),
    attempt = useRef<{ signature: string; id: string } | null>(null)
  const refresh = useRefreshFinances(circle.id)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving.current || conflict) return
    const body = { title, category: category || null, startsOn, endsOn, limitCents: parseCost(amount) }
    const signature = JSON.stringify(body)
    if (attempt.current?.signature !== signature) attempt.current = { signature, id: crypto.randomUUID() }
    const parsed = (budget ? budgetUpdateSchema : budgetCreateSchema).safeParse({
      ...body,
      ...(budget ? { version: budget.version } : { requestId: attempt.current!.id }),
    })
    if (!deleting && !parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    saving.current = true
    setBusy(true)
    setError('')
    try {
      if (deleting && budget) await financesApi.remove(circle.id, budget.id, budget.version)
      else if (budget)
        await financesApi.update(circle.id, budget.id, {
          ...body,
          limitCents: body.limitCents!,
          version: budget.version,
        })
      else
        await financesApi.create(circle.id, { ...body, limitCents: body.limitCents!, requestId: attempt.current!.id })
      await refresh()
      onSaved()
      onClose()
    } catch (cause) {
      setError(errorMessage(cause))
      if (cause instanceof ApiError && [401, 403, 404, 409].includes(cause.status)) {
        setConflict(true)
        await refresh()
      }
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  return (
    <FormDialog
      title={deleting ? 'Delete budget?' : budget ? 'Edit budget' : 'Add budget'}
      onClose={onClose}
      busy={busy}
      isBusy={() => saving.current}
    >
      <form onSubmit={submit} aria-label={deleting ? 'Delete budget' : budget ? 'Edit budget' : 'Add budget'}>
        {deleting ? (
          <p>Delete “{budget?.title}”? Expenses will be retained.</p>
        ) : (
          <fieldset disabled={busy || conflict} className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <TextField
                label="Budget name"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={120}
                required
              />
            </div>
            <SelectField label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {Object.entries(expenseCategoryNames).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Limit (USD)"
              value={amount}
              inputMode="decimal"
              onChange={(event) => setAmount(event.target.value)}
              required
            />
            <TextField
              label="Starts on"
              type="date"
              value={startsOn}
              onChange={(event) => setStartsOn(event.target.value)}
              required
            />
            <TextField
              label="Ends on"
              type="date"
              value={endsOn}
              onChange={(event) => setEndsOn(event.target.value)}
              required
            />
            <p className="col-span-2 text-small text-muted">
              Includes all care profiles in this family. Both dates are included. Overlapping budgets are checked
              independently.
            </p>
          </fieldset>
        )}
        {error && (
          <div className="mt-4">
            <Alert tone="danger">
              {error}
              {conflict && ' Close and reopen to review the latest budget.'}
            </Alert>
          </div>
        )}
        <div className="mt-5 flex gap-3">
          <Button type="submit" variant={deleting ? 'danger' : undefined} loading={busy} disabled={conflict}>
            {deleting ? 'Delete budget' : 'Save budget'}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
export function BudgetList({
  budgets,
  onEdit,
  onDelete,
  emptyMessage = 'No budgets for this family.',
}: {
  budgets: BudgetSummary[]
  onEdit?: (budget: Budget) => void
  onDelete?: (budget: Budget) => void
  emptyMessage?: string
}) {
  return (
    <>
      {!budgets.length ? (
        <p className="text-muted">{emptyMessage}</p>
      ) : (
        <ul className="max-h-[24rem] divide-y divide-line overflow-y-auto pr-2">
          {budgets.map((budget) => (
            <li key={budget.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-semibold">{budget.title}</h3>
                <StatusBadge tone={budget.active && budget.overCents ? 'danger' : 'neutral'}>
                  {budget.active ? (budget.overCents ? 'Exceeded' : 'Active') : 'Outside current period'}
                </StatusBadge>
              </div>
              <p className="mt-1 text-small text-muted">
                {budget.category ? expenseCategoryNames[budget.category] : 'All categories'} ·{' '}
                {formatFinanceDate(budget.startsOn)} – {formatFinanceDate(budget.endsOn)}
              </p>
              <p className="mt-2">
                {formatMoney(budget.spentCents)} of {formatMoney(budget.limitCents)}
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-wash" aria-hidden>
                <div
                  className={`h-full rounded-full ${budget.overCents ? 'bg-danger' : 'bg-primary'}`}
                  style={{
                    width: `${budget.limitCents ? Math.min(100, (budget.spentCents / budget.limitCents) * 100) : budget.spentCents ? 100 : 0}%`,
                  }}
                />
              </div>
              <p className={`mt-1 text-small ${budget.overCents ? 'text-danger' : 'text-muted'}`}>
                {budget.overCents
                  ? `${formatMoney(budget.overCents)} over budget`
                  : `${formatMoney(budget.limitCents - budget.spentCents)} remaining`}
              </p>
              {(onEdit || onDelete) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {onEdit && (
                    <Button variant="outline" onClick={() => onEdit(budget)}>
                      Edit budget
                    </Button>
                  )}
                  {onDelete && (
                    <Button variant="danger" onClick={() => onDelete(budget)}>
                      Delete budget
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
export function Budgets({
  circle,
  onEdit,
  onDelete,
  home = false,
}: {
  circle: CircleSummary
  onEdit?: (budget: Budget) => void
  onDelete?: (budget: Budget) => void
  home?: boolean
}) {
  const query = useFinances(circle.id)
  return (
    <section aria-label="Budgets" className="mt-5 border-t border-line pt-5">
      <h2 className="mb-2 font-display text-h3 font-semibold">Budgets</h2>
      <p className="mb-4 text-small text-muted">All care profiles in this family · USD</p>
      {query.isPending || query.isError ? (
        <QueryFeedback query={query} loading="Loading budgets…" />
      ) : (
        <BudgetList
          budgets={(query.data?.budgets ?? []).filter((budget) => !home || budget.active)}
          emptyMessage={home ? 'No active budgets for this family.' : undefined}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )}
      {home && (
        <Link className="link mt-4 inline-block" to={circleLink('/app/expenses', circle.id)}>
          Manage Budgets
        </Link>
      )}
    </section>
  )
}
