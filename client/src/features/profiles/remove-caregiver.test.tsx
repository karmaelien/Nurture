import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { server } from '../../test/setup.ts'

const loginMaya = async () => setToken((await authApi.login(DEMO_ACCOUNT)).token)

it('lets the owner remove a caregiver after confirming what happens', async () => {
  await loginMaya()
  const user = userEvent.setup()
  const router = renderApp('/app/circles/c_demo/caregivers/u_daniel')
  const section = await screen.findByRole('region', { name: 'Remove from Alvarez family' })
  await user.click(within(section).getByRole('button', { name: 'Remove Daniel' }))

  const dialog = screen.getByRole('dialog', { name: 'Remove Daniel from Alvarez family?' })
  expect(
    within(dialog)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual([
    'Daniel loses access to Alvarez family right away.',
    'Tasks, appointments and medications assigned to Daniel become unassigned.',
    'Documents shared only with Daniel are no longer shared with them.',
    'Nothing Daniel added is deleted.',
    'You can invite Daniel again later.',
  ])
  await user.click(within(dialog).getByRole('button', { name: 'Remove Daniel' }))

  expect(await screen.findByText('Daniel Alvarez was removed from Alvarez family.')).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/app/circles/c_demo/family')
  const caregivers = screen.getByRole('list', { name: 'Caregivers' })
  expect(within(caregivers).queryByText('Daniel Alvarez')).not.toBeInTheDocument()

  // His task is still there, now unassigned.
  await user.click(screen.getByRole('link', { name: 'Tasks' }))
  const task = (await screen.findByText('Grocery delivery')).closest('li')!
  expect(task).toHaveTextContent('Caregiver: Unassigned')
})

it('cancels without removing anyone', async () => {
  await loginMaya()
  const user = userEvent.setup()
  renderApp('/app/circles/c_demo/caregivers/u_daniel')
  await user.click(await screen.findByRole('button', { name: 'Remove Daniel' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Remove Daniel' })).toHaveFocus()
  expect(screen.getByRole('heading', { name: 'Daniel Alvarez', level: 1 })).toBeInTheDocument()
})

it('explains when the caregiver was already removed', async () => {
  await loginMaya()
  server.use(
    http.delete('/api/circles/:circleId/members/:userId', () =>
      HttpResponse.json({ error: { code: 'not_found', message: 'Member not found.' } }, { status: 404 }),
    ),
  )
  const user = userEvent.setup()
  renderApp('/app/circles/c_demo/caregivers/u_daniel')
  await user.click(await screen.findByRole('button', { name: 'Remove Daniel' }))
  const dialog = screen.getByRole('dialog')
  await user.click(within(dialog).getByRole('button', { name: 'Remove Daniel' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Daniel is no longer in Alvarez family. Someone may have removed them already.',
  )
})

it('shows no removal to members, or on the owner’s profile', async () => {
  setToken((await authApi.login({ email: 'daniel@example.test', password: 'mock-only-password' })).token)
  renderApp('/app/circles/c_demo/caregivers/u_demo')
  expect(await screen.findByRole('heading', { name: 'Maya Alvarez', level: 1 })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: /Remove from/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
})
