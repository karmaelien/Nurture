import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { getToken, setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT, readDb } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'
import { pageNavigation } from './session.ts'

const notifications = vi.hoisted(() => ({ disable: vi.fn(async () => {}) }))
vi.mock('../medications/medication-notifications.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  disableMedicationNotifications: notifications.disable,
}))

afterEach(() => {
  vi.restoreAllMocks()
  notifications.disable.mockClear()
})

/** Requests a reset for the demo account through the mock API and returns the emailed token. */
async function requestResetToken() {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  await authApi.forgotPassword({ email: DEMO_ACCOUNT.email })
  return Object.keys(readDb().resetTokens ?? {}).at(-1)!
}

describe('auth flow', () => {
  it.each(['/', '/app/appointments', '/login?next=%2Fapp%2Fappointments'])(
    'always sends login from %s to Home',
    async (path) => {
      const user = userEvent.setup()
      const router = renderApp(path)

      await user.type(await screen.findByLabelText('Email'), DEMO_ACCOUNT.email)
      expect(router.state.location.pathname).toBe('/login')
      if (path !== '/login?next=%2Fapp%2Fappointments') expect(router.state.location.search).toBe('')
      await user.type(screen.getByLabelText('Password'), DEMO_ACCOUNT.password)
      await user.click(screen.getByRole('button', { name: 'Log in' }))

      expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
      expect(screen.getByText('Signed in as Maya Alvarez (demo@nurture.app).')).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/app')
    },
  )

  it('shows a clear error for a wrong password', async () => {
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), DEMO_ACCOUNT.email)
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("That email and password don't match.")
  })

  it('validates fields before calling the API', async () => {
    const user = userEvent.setup()
    renderApp('/register')

    await user.click(await screen.findByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('registers and continues to setup', async () => {
    const user = userEvent.setup()
    const router = renderApp('/register')

    await user.type(await screen.findByLabelText('Your name'), 'Daniel Alvarez')
    await user.type(screen.getByLabelText('Email'), 'daniel@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: 'Tell us about you' })).toBeInTheDocument()
    expect(screen.getByLabelText('Your name')).toHaveValue('Daniel Alvarez')
    expect(router.state.location.pathname).toBe('/setup')
  })

  it('points a duplicate email at the email field', async () => {
    const user = userEvent.setup()
    renderApp('/register')

    await user.type(await screen.findByLabelText('Your name'), 'Maya')
    await user.type(screen.getByLabelText('Email'), DEMO_ACCOUNT.email)
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/That email already has an account/)).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveFocus()
  })

  it('sends a reset link from the login page', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const user = userEvent.setup()
    renderApp('/login')

    await user.click(await screen.findByRole('link', { name: 'Forgot your password?' }))
    await screen.findByRole('heading', { name: 'Reset your password' })
    await user.type(screen.getByLabelText('Email'), DEMO_ACCOUNT.email)
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByRole('status')).toHaveTextContent('a reset link is on its way')
    expect(Object.keys(readDb().resetTokens ?? {})).toHaveLength(1)
  })

  it('resets the password and signs this device out the same way logout does', async () => {
    setToken((await authApi.login(DEMO_ACCOUNT)).token)
    const token = await requestResetToken()
    const replace = vi.spyOn(pageNavigation, 'replace').mockImplementation(() => {})
    const user = userEvent.setup()
    const router = renderApp(`/reset-password?token=${token}`)

    await user.type(await screen.findByLabelText('New password'), 'a brand new passphrase')
    expect(router.state.location.search).toBe('')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/login?reset=done'))
    expect(notifications.disable).toHaveBeenCalledOnce()
    expect(getToken()).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('confirms the reset on the login page and accepts the new password', async () => {
    const token = await requestResetToken()
    await authApi.resetPassword({ token, newPassword: 'a brand new passphrase' })
    const user = userEvent.setup()
    renderApp('/login?reset=done')

    expect(await screen.findByText(/Your password has been changed/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Email'), DEMO_ACCOUNT.email)
    await user.type(screen.getByLabelText('Password'), 'a brand new passphrase')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('keeps an unused link working after a refresh', async () => {
    const token = await requestResetToken()
    const replace = vi.spyOn(pageNavigation, 'replace').mockImplementation(() => {})
    const firstLoad = renderApp(`/reset-password?token=${token}`)
    await screen.findByLabelText('New password')
    expect(firstLoad.state.location.search).toBe('')

    // A refresh reloads the now token-free URL.
    cleanup()
    const user = userEvent.setup()
    renderApp('/reset-password')

    await user.type(await screen.findByLabelText('New password'), 'a brand new passphrase')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/login?reset=done'))
  })

  it('explains when a reset link is invalid, and forgets it', async () => {
    const user = userEvent.setup()
    renderApp('/reset-password?token=not-a-real-token')

    await user.type(await screen.findByLabelText('New password'), 'a brand new passphrase')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is invalid or has expired.')
    expect(screen.getByRole('link', { name: 'Send a new link' })).toBeInTheDocument()

    cleanup()
    renderApp('/reset-password')
    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is invalid or has expired.')
  })

  it('explains when the reset link has no token', async () => {
    renderApp('/reset-password')

    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is invalid or has expired.')
  })
})
