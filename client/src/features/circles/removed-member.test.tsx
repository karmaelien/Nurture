import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { setToken } from '../../api/token.ts'
import { readDb, writeDb } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { server } from '../../test/setup.ts'

const loginDaniel = async () =>
  setToken((await authApi.login({ email: 'daniel@example.test', password: 'mock-only-password' })).token)

/** What the owner removing Daniel does to the data, without switching who's signed in. */
function removeDanielFrom(circleId: string) {
  const db = readDb()
  const circle = db.circles.find((item) => item.id === circleId)!
  circle.members = circle.members.filter((member) => member.user.id !== 'u_daniel')
  writeDb(db)
}

it('sends a removed caregiver to setup when they lose their only circle', async () => {
  await loginDaniel()
  const user = userEvent.setup()
  renderApp('/app/tasks')
  expect(await screen.findByRole('button', { name: 'Care circle: Alvarez family' })).toBeInTheDocument()

  removeDanielFrom('c_demo')
  // The next request about that circle gets a 404, which rechecks the session.
  await user.click(screen.getByRole('link', { name: 'Family' }))
  expect(await screen.findByRole('heading', { name: 'Tell us about you' })).toBeInTheDocument()
})

it('drops only the circle they were removed from', async () => {
  const db = readDb()
  db.circles.push({ ...db.circles[0], id: 'c_second', name: 'Second family' })
  writeDb(db)
  await loginDaniel()
  const user = userEvent.setup()
  renderApp('/app/circles/c_second/family')
  expect(await screen.findByRole('heading', { name: 'Second family', level: 1 })).toBeInTheDocument()

  removeDanielFrom('c_second')
  await user.click(screen.getByRole('link', { name: 'Tasks' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /^Care circle:/ })).not.toHaveTextContent('Second'))
  await user.click(screen.getByRole('button', { name: /^Care circle:/ }))
  expect(screen.getByRole('list', { name: 'Your care circles' })).not.toHaveTextContent('Second family')
})

it('keeps the app on screen when a background session check fails', async () => {
  await loginDaniel()
  renderApp('/app')
  expect(await screen.findByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument()
  let checked = false
  server.use(
    http.get('/api/auth/me', () => {
      checked = true
      return HttpResponse.json({ error: { code: 'unavailable', message: 'Down.' } }, { status: 503 })
    }),
  )
  fireEvent.focus(window)
  await waitFor(() => expect(checked).toBe(true))
  expect(screen.queryByRole('heading', { name: 'Nurture didn’t load' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument()
})
