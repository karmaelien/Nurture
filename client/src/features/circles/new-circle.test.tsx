import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { server } from '../../test/setup.ts'

async function logIn() {
  const { token } = await authApi.login(DEMO_ACCOUNT)
  setToken(token)
}

async function openNewCircle(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Care circle: Alvarez family' }))
  await user.click(screen.getByRole('link', { name: 'New care circle' }))
  expect(await screen.findByRole('heading', { name: 'Start a new care circle' })).toBeInTheDocument()
}

describe('new care circle', () => {
  it('starts another circle from the switcher and lands in it', async () => {
    await logIn()
    const user = userEvent.setup()
    const router = renderApp('/app/tasks')
    await openNewCircle(user)
    expect(router.state.location.pathname).toBe('/app/circles/new')

    // No setup steps: this is a later circle, not a user's first.
    expect(screen.queryByRole('list', { name: 'Setup progress' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Full name'), 'Elena Martinez')
    expect(screen.getByLabelText('Name your care circle')).toHaveValue('Martinez family')
    await user.click(screen.getByRole('button', { name: 'Create care circle' }))

    expect(await screen.findByRole('heading', { name: 'Anyone else in Martinez family?' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'People you care for' })).getByText('Elena Martinez')).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Go to Martinez family' }))

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByText('You’re now in Martinez family.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Care circle: Martinez family' })).toBeInTheDocument()
    const circleId = new URLSearchParams(router.state.location.search).get('circleId')
    const { circles } = await authApi.me()
    expect(circles.map((circle) => circle.name)).toEqual(['Alvarez family', 'Martinez family'])
    expect(circles[1]).toMatchObject({ id: circleId, role: 'owner' })

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('You’re now in Martinez family.')).not.toBeInTheDocument()

    // Both circles are in the switcher, and going back to the first one works.
    await user.click(screen.getByRole('button', { name: 'Care circle: Martinez family' }))
    const menu = screen.getByRole('list', { name: 'Your care circles' })
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Alvarez familyRose Alvarez, Frank Alvarez', 'Martinez familyElena Martinez'])
    await user.click(within(menu).getByRole('link', { name: /Alvarez family/ }))
    expect(screen.getByRole('button', { name: 'Care circle: Alvarez family' })).toBeInTheDocument()
  })

  it('points to adding a person to the current circle instead', async () => {
    await logIn()
    const user = userEvent.setup()
    const router = renderApp('/app')
    await openNewCircle(user)
    await user.click(screen.getByRole('link', { name: 'Add them to Alvarez family' }))
    expect(await screen.findByRole('heading', { name: 'Add someone you care for' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/app/circles/c_demo/people/new')
  })

  it('cancels back to the page and circle the user came from, creating nothing', async () => {
    await logIn()
    const user = userEvent.setup()
    const router = renderApp('/app/expenses?circleId=c_demo')
    await openNewCircle(user)
    await user.click(screen.getByRole('link', { name: 'Cancel' }))
    expect(await screen.findByRole('heading', { name: 'Care expenses', level: 1 })).toBeInTheDocument()
    expect(router.state.location).toMatchObject({ pathname: '/app/expenses', search: '?circleId=c_demo' })
    expect((await authApi.me()).circles).toHaveLength(1)
  })

  it('shows a server error without losing what was typed', async () => {
    await logIn()
    server.use(
      http.post('/api/circles', () =>
        HttpResponse.json({ error: { code: 'unavailable', message: 'Try again in a moment.' } }, { status: 503 }),
      ),
    )
    const user = userEvent.setup()
    renderApp('/app')
    await openNewCircle(user)
    await user.type(screen.getByLabelText('Full name'), 'Elena Martinez')
    await user.click(screen.getByRole('button', { name: 'Create care circle' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in a moment.')
    expect(screen.getByLabelText('Full name')).toHaveValue('Elena Martinez')
  })
})
