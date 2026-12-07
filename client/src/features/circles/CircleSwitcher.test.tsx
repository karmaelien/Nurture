import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { expect, it } from 'vitest'
import type { CircleSummary } from '../../api/types.ts'
import { CircleSwitcher } from './CircleSwitcher.tsx'
import { circleLink, switchCircleHref, useCircleSelection } from './selection.ts'

const circles: CircleSummary[] = [
  {
    id: 'first',
    name: 'First family',
    role: 'member',
    recipients: [{ id: 'r1', name: 'Rose Alvarez', preferredName: 'Rosie' } as CircleSummary['recipients'][number]],
  },
  { id: 'second', name: 'Second family', role: 'member', recipients: [] },
]
function Page({ items = circles }: { items?: CircleSummary[] }) {
  const { circle } = useCircleSelection(items)
  return (
    <>
      <CircleSwitcher circles={items} circle={circle} />
      <Link to={circleLink('/app/expenses', circle?.id)}>Expenses</Link>
      <Link to={circleLink('/app', circle?.id)}>Overview</Link>
      {circle && <p>Selected: {circle.name}</p>}
    </>
  )
}
const renderAt = (path: string, items?: CircleSummary[]) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<Page items={items} />} />
      </Routes>
    </MemoryRouter>,
  )
const switcher = () => screen.getByRole('button', { name: /^Care circle:/ })

it('switches circles and keeps the choice when moving between pages', async () => {
  const user = userEvent.setup()
  renderAt('/app')
  expect(switcher()).toHaveAccessibleName('Care circle: First family')
  await user.click(switcher())
  const menu = screen.getByRole('list', { name: 'Your care circles' })
  expect(within(menu).getByRole('link', { name: /First family/ })).toHaveAttribute('aria-current', 'true')
  expect(within(menu).getByRole('link', { name: /First family/ })).toHaveTextContent('Rose Alvarez')
  expect(within(menu).getByRole('link', { name: /Second family/ })).toHaveTextContent('No one added yet')
  await user.click(within(menu).getByRole('link', { name: /Second family/ }))
  expect(screen.queryByRole('list', { name: 'Your care circles' })).not.toBeInTheDocument()
  expect(screen.getByText('Selected: Second family')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Expenses' })).toHaveAttribute('href', '/app/expenses?circleId=second')
  await user.click(screen.getByText('Expenses'))
  expect(switcher()).toHaveAccessibleName('Care circle: Second family')
  await user.click(screen.getByText('Overview'))
  expect(switcher()).toHaveAccessibleName('Care circle: Second family')
})

it('stays usable with one circle, so it always shows where you are', async () => {
  const user = userEvent.setup()
  renderAt('/app', circles.slice(0, 1))
  expect(switcher()).toBeEnabled()
  await user.click(switcher())
  expect(within(screen.getByRole('list', { name: 'Your care circles' })).getAllByRole('link')).toHaveLength(1)
})

it('does not silently replace an unknown circle and allows explicit recovery', async () => {
  const user = userEvent.setup()
  renderAt('/app/expenses?circleId=missing', circles.slice(0, 1))
  expect(screen.queryByText('Selected: First family')).not.toBeInTheDocument()
  expect(switcher()).toHaveAccessibleName('Care circle: Choose a care circle')
  await user.click(switcher())
  await user.click(screen.getByRole('link', { name: /First family/ }))
  expect(screen.getByText('Selected: First family')).toBeInTheDocument()
})

it('closes on Escape and returns focus to the switcher', async () => {
  const user = userEvent.setup()
  renderAt('/app')
  await user.click(switcher())
  expect(switcher()).toHaveAttribute('aria-expanded', 'true')
  await user.tab()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('list', { name: 'Your care circles' })).not.toBeInTheDocument()
  expect(switcher()).toHaveFocus()
  expect(switcher()).toHaveAttribute('aria-expanded', 'false')
})

it('keeps other filters and sends circle pages to the other circle’s Family page', () => {
  expect(switchCircleHref({ pathname: '/app/tasks', search: '?circleId=first&view=week' }, 'second')).toBe(
    '/app/tasks?circleId=second&view=week',
  )
  expect(switchCircleHref({ pathname: '/app/circles/first/people/r1', search: '' }, 'second')).toBe(
    '/app/circles/second/family',
  )
})
