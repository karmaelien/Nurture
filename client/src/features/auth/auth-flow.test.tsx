import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEMO_ACCOUNT, readDb } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'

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

  it('resets a forgotten password with the emailed link', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const user = userEvent.setup()
    const router = renderApp('/login')

    await user.click(await screen.findByRole('link', { name: 'Forgot your password?' }))
    await screen.findByRole('heading', { name: 'Reset your password' })
    await user.type(screen.getByLabelText('Email'), DEMO_ACCOUNT.email)
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('a reset link is on its way')

    const [token] = Object.keys(readDb().resetTokens ?? {})
    await router.navigate(`/reset-password?token=${token}`)
    await user.type(await screen.findByLabelText('New password'), 'a brand new passphrase')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText(/Your password has been changed/)).toBeInTheDocument()
    expect(router.state.location.search).toBe('')

    await user.click(screen.getByRole('link', { name: 'Log in with your new password' }))
    await screen.findByRole('heading', { name: 'Log in to Nurture' })
    await user.type(screen.getByLabelText('Email'), DEMO_ACCOUNT.email)
    await user.type(screen.getByLabelText('Password'), 'a brand new passphrase')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('explains when a reset link is invalid', async () => {
    const user = userEvent.setup()
    renderApp('/reset-password?token=not-a-real-token')

    await user.type(await screen.findByLabelText('New password'), 'a brand new passphrase')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is invalid or has expired.')
    expect(screen.getByRole('link', { name: 'Send a new link' })).toBeInTheDocument()
  })

  it('explains when the reset link has no token', async () => {
    renderApp('/reset-password')

    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is invalid or has expired.')
  })
})
