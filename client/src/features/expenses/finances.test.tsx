import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { authApi } from '../../api/auth.ts'
import { careApi } from '../../api/care.ts'
import { financesApi } from '../../api/finances.ts'
import { setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT, readDb } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { server } from '../../test/setup.ts'
import { localDate } from './finance-queries.ts'
const today = localDate(new Date())
const budgetInput = () => ({
  requestId: crypto.randomUUID(),
  title: 'Family spending',
  category: null,
  startsOn: today.slice(0, 7) + '-01',
  endsOn: today,
  limitCents: 1000,
})
const priceInput = (amountCents: number) => ({
  recipientId: 'r_rose',
  description: 'Refill',
  category: 'medication' as const,
  currency: 'USD' as const,
  incurredOn: today,
  amountCents,
  medicationId: 'med_rose',
  refillSize: '30 tablets',
})
beforeEach(async () => setToken((await authApi.login(DEMO_ACCOUNT)).token))
it('saves budgets once, rejects stale edits/deletes, and keeps expenses after deletion', async () => {
  const body = budgetInput(),
    before = readDb().care.expenses
  const pair = await Promise.all([financesApi.create('c_demo', body), financesApi.create('c_demo', body)])
  expect(pair[0].budget.id).toBe(pair[1].budget.id)
  const { requestId, ...fields } = body
  const writes = await Promise.allSettled([
    financesApi.update('c_demo', requestId, { ...fields, version: 1, title: 'One' }),
    financesApi.update('c_demo', requestId, { ...fields, version: 1, title: 'Two' }),
  ])
  expect(writes.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  await expect(financesApi.remove('c_demo', requestId, 1)).rejects.toMatchObject({ status: 409 })
  await financesApi.remove('c_demo', requestId, 2)
  await expect(financesApi.create('c_demo', body)).rejects.toMatchObject({ status: 409 })
  expect(readDb().budgets ?? []).toHaveLength(0)
  expect(readDb().care.expenses).toEqual(before)
})
it('isolates families and medication comparisons by person and refill size', async () => {
  await financesApi.create('c_demo', budgetInput())
  await careApi.createExpense('c_demo', priceInput(1000))
  await careApi.createExpense('c_demo', priceInput(2000))
  const all = await financesApi.summary('c_demo', today)
  expect(all.overruns).toHaveLength(1)
  expect(all.increases).toHaveLength(1)
  const filtered = await financesApi.summary('c_demo', today, 'r_frank')
  expect(filtered.overruns).toHaveLength(1)
  expect(filtered.increases).toHaveLength(0)
  await expect(financesApi.summary('foreign', today)).rejects.toMatchObject({ status: 404 })
  await expect(careApi.createExpense('c_demo', { ...priceInput(2000), recipientId: 'r_frank' })).rejects.toMatchObject({
    status: 404,
  })
  await expect(careApi.createExpense('c_demo', { ...priceInput(2000), refillSize: null })).rejects.toMatchObject({
    status: 400,
  })
})
it('recalculates price alerts when expenses are edited/deleted and clears a price increase after a decrease', async () => {
  await careApi.createExpense('c_demo', priceInput(1000))
  const second = (await careApi.createExpense('c_demo', priceInput(2000))).expense
  expect((await financesApi.summary('c_demo', today)).increases).toHaveLength(1)
  await careApi.updateExpense('c_demo', second.id, { amountCents: 500, version: 1 })
  expect((await financesApi.summary('c_demo', today)).increases).toHaveLength(0)
  await careApi.updateExpense('c_demo', second.id, { amountCents: 2000, version: 2 })
  await careApi.deleteExpense('c_demo', second.id, 3)
  expect((await financesApi.summary('c_demo', today)).increases).toHaveLength(0)
})
it('creates a budget with the shared dialog and shares warnings/resources with Home without changing filters', async () => {
  const user = userEvent.setup(),
    router = renderApp('/app/expenses')
  await user.selectOptions(await screen.findByLabelText('Care profile'), 'r_frank')
  await user.click(screen.getByRole('button', { name: 'Add budget' }))
  let dialog = screen.getByRole('dialog', { name: 'Add budget' })
  await user.type(within(dialog).getByLabelText('Budget name'), 'Care spending')
  await user.type(within(dialog).getByLabelText('Limit (USD)'), '1.00')
  await user.click(within(dialog).getByRole('button', { name: 'Save budget' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByLabelText('Care profile')).toHaveValue('r_frank')
  await user.click(await screen.findByRole('button', { name: '1 exceeded budget' }))
  dialog = screen.getByRole('dialog', { name: 'Exceeded Budgets' })
  expect(within(dialog).getByText(/All care profiles in this family/)).toBeInTheDocument()
  expect(within(dialog).getByRole('link', { name: 'USAGov Financial Assistance' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  )
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  await act(() => router.navigate('/app'))
  await user.click(await screen.findByRole('button', { name: '1 exceeded budget' }))
  expect(screen.getByRole('dialog', { name: 'Exceeded Budgets' })).toBeInTheDocument()
})
it.each(['/app', '/app/expenses'])('records linked medication expenses from %s using the same form', async (route) => {
  const user = userEvent.setup()
  renderApp(route)
  await user.click(await screen.findByRole('button', { name: 'Add expense' }))
  const dialog = screen.getByRole('dialog', { name: 'Add expense' }),
    form = within(dialog)
  await user.type(form.getByLabelText('Description'), 'Tracked refill')
  await user.type(form.getByLabelText('Amount (USD)'), '15.00')
  await user.selectOptions(form.getByLabelText('Category'), 'medication')
  await user.selectOptions(await form.findByLabelText('Medication'), 'med_rose')
  await user.type(form.getByLabelText('Refill size'), '30 tablets')
  await user.click(form.getByRole('button', { name: 'Save expense' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(readDb().care.expenses.find((expense) => expense.description === 'Tracked refill')).toMatchObject({
    medicationId: 'med_rose',
    refillSize: '30 tablets',
  })
})
it('protects budget saves from duplicate submission and dismissal, retains errors, and reuses retry IDs', async () => {
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
      release = resolve
    }),
    ids: string[] = []
  server.use(
    http.post('/api/circles/:circleId/budgets', async ({ request }) => {
      ids.push(((await request.json()) as { requestId: string }).requestId)
      await waiting
      return HttpResponse.json({ error: { code: 'unavailable', message: 'Budget save unavailable.' } }, { status: 503 })
    }),
  )
  const user = userEvent.setup()
  renderApp('/app/expenses')
  await user.click(await screen.findByRole('button', { name: 'Add budget' }))
  const dialog = screen.getByRole('dialog', { name: 'Add budget' }),
    form = within(dialog)
  await user.type(form.getByLabelText('Budget name'), 'Protected budget')
  await user.type(form.getByLabelText('Limit (USD)'), '50')
  try {
    act(() => {
      fireEvent.submit(form.getByRole('form'))
      fireEvent.submit(form.getByRole('form'))
    })
    await waitFor(() => expect(ids).toHaveLength(1))
    expect(form.getByRole('button', { name: 'Close' })).toBeDisabled()
    expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false)
    fireEvent.click(dialog, { clientX: -10, clientY: -10 })
    expect(dialog).toBeInTheDocument()
    release()
    await form.findByText('Budget save unavailable.')
    expect(form.getByLabelText('Limit (USD)')).toHaveValue('50')
    server.resetHandlers()
    await user.click(form.getByRole('button', { name: 'Save budget' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(readDb().budgets?.[0].id).toBe(ids[0])
  } finally {
    release()
  }
})

it.each(['/app', '/app/expenses', '/app/medications', '/app/medications/assistance'])(
  'shares automatic price warnings, resources, and person filtering on %s',
  async (route) => {
    await careApi.createExpense('c_demo', priceInput(1000))
    await careApi.createExpense('c_demo', priceInput(2000))
    const user = userEvent.setup()
    renderApp(route)
    await user.click(await screen.findByRole('button', { name: '1 medication price increase' }))
    const dialog = screen.getByRole('dialog', { name: 'Medication Price Increases' })
    expect(within(dialog).getByRole('heading', { name: 'Sample medication A' })).toBeInTheDocument()
    expect(within(dialog).getByText('$10.00 → $20.00')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'NeedyMeds' })).toHaveAttribute('rel', 'noopener noreferrer')
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await user.selectOptions(screen.getByLabelText('Care profile'), 'r_frank')
    await screen.findByRole('button', { name: '0 medication price increases' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  },
)

it('closes financial details when Open Expenses targets the same page', async () => {
  await financesApi.create('c_demo', budgetInput())
  const user = userEvent.setup()
  renderApp('/app/expenses')
  await user.click(await screen.findByRole('button', { name: '1 exceeded budget' }))
  await user.click(
    within(screen.getByRole('dialog', { name: 'Exceeded Budgets' })).getByRole('link', { name: 'Open Expenses' }),
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('rejects a stale budget editor and deletes only the current budget after confirmation', async () => {
  const { budget } = await financesApi.create('c_demo', budgetInput()),
    before = readDb().care.expenses
  const user = userEvent.setup()
  renderApp('/app/expenses')
  await user.click(await screen.findByRole('button', { name: 'Edit budget' }))
  const dialog = screen.getByRole('dialog', { name: 'Edit budget' })
  await financesApi.update('c_demo', budget.id, {
    title: 'Changed elsewhere',
    category: budget.category,
    startsOn: budget.startsOn,
    endsOn: budget.endsOn,
    limitCents: budget.limitCents,
    version: 1,
  })
  await user.click(within(dialog).getByRole('button', { name: 'Save budget' }))
  await within(dialog).findByText(/This budget changed/)
  expect(within(dialog).getByRole('button', { name: 'Save budget' })).toBeDisabled()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  await user.click(await screen.findByRole('button', { name: 'Delete budget' }))
  const confirmation = screen.getByRole('dialog', { name: 'Delete budget?' })
  expect(within(confirmation).getByText('Delete “Changed elsewhere”? Expenses will be retained.')).toBeInTheDocument()
  await user.click(within(confirmation).getByRole('button', { name: 'Delete budget' }))
  await screen.findByText('Budget deleted.')
  expect(readDb().budgets).toHaveLength(0)
  expect(readDb().care.expenses).toEqual(before)
})
