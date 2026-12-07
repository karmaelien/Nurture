import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { circlesApi } from '../../api/circles.ts'
import { setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT, readDb, writeDb } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'

const elena = { name: 'Elena Martinez', email: 'elena@example.test', password: 'password123' }

/** Elena starts Martinez family and invites Maya (the demo account). */
async function inviteMayaToMartinez() {
  setToken((await authApi.register(elena)).token)
  const { circle } = await circlesApi.create({
    name: 'Martinez family',
    recipient: { name: 'Luis Martinez', preferredName: null, dateOfBirth: null, notes: null, relationship: null },
  })
  await circlesApi.invite(circle.id, { email: DEMO_ACCOUNT.email })
  setToken((await authApi.login(DEMO_ACCOUNT)).token)
  return circle
}

describe('answering invites', () => {
  it('flags an invite on your avatar and joins from My profile', async () => {
    const martinez = await inviteMayaToMartinez()
    const user = userEvent.setup()
    renderApp('/app')
    const account = await screen.findByRole('button', { name: 'Maya, account, 1 invitation' })
    await user.click(account)
    await user.click(screen.getByRole('link', { name: 'Invitations, 1 invitation' }))

    const section = await screen.findByRole('region', { name: 'Invitations' })
    expect(within(section).getByRole('listitem')).toHaveTextContent('Elena Martinez invited you to Martinez family.')
    // Nothing from inside the circle, and no email.
    expect(section).not.toHaveTextContent('Luis')
    expect(section).not.toHaveTextContent(elena.email)
    await user.click(within(section).getByRole('button', { name: 'Join Martinez family' }))

    expect(await within(section).findByText(/You joined Martinez family\./)).toBeInTheDocument()
    expect(within(section).queryByRole('list', { name: 'Invitations' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Maya, account' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Your care circles' })).toHaveTextContent('Martinez family')

    await user.click(within(section).getByRole('link', { name: 'Go to Martinez family' }))
    expect(await screen.findByText('You’re now in Martinez family.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Care circle: Martinez family' })).toBeInTheDocument()
    expect((await authApi.me()).circles.find((circle) => circle.id === martinez.id)).toMatchObject({
      role: 'member',
    })
  })

  it('declines from My profile, and the flag goes away', async () => {
    await inviteMayaToMartinez()
    const user = userEvent.setup()
    renderApp('/app/profile')
    const section = await screen.findByRole('region', { name: 'Invitations' })
    await user.click(within(section).getByRole('button', { name: 'Decline Martinez family' }))
    expect(await screen.findByText('Declined the invitation to Martinez family.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Invitations' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Maya, account' })).toBeInTheDocument()
    expect((await authApi.me()).circles.map((circle) => circle.name)).toEqual(['Alvarez family'])
  })

  it('explains an invite that expired while the page was open', async () => {
    await inviteMayaToMartinez()
    const user = userEvent.setup()
    renderApp('/app/profile')
    const section = await screen.findByRole('region', { name: 'Invitations' })
    const db = readDb()
    db.invites![0].expiresAt = new Date(Date.now() - 1000).toISOString()
    writeDb(db)
    await user.click(within(section).getByRole('button', { name: 'Join Martinez family' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The invitation to Martinez family has expired or was already answered.',
    )
    expect(within(section).queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('shows no flag or section without invites', async () => {
    setToken((await authApi.login(DEMO_ACCOUNT)).token)
    const user = userEvent.setup()
    renderApp('/app/profile')
    await user.click(await screen.findByRole('button', { name: 'Maya, account' }))
    expect(screen.queryByRole('link', { name: /Invitations/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Invitations' })).not.toBeInTheDocument()
  })
})

describe('invites during setup', () => {
  /** A brand-new account, at setup step 2, with an invite from Maya to Alvarez family. */
  async function newUserInvitedByMaya() {
    const { token } = await authApi.register(elena)
    setToken((await authApi.login(DEMO_ACCOUNT)).token)
    await circlesApi.invite('c_demo', { email: elena.email })
    setToken(token)
  }

  it('lets a new caregiver join instead of creating a circle', async () => {
    await newUserInvitedByMaya()
    const user = userEvent.setup()
    const router = renderApp('/setup/circle')
    expect(await screen.findByRole('heading', { name: 'You’ve been invited', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Or start your own care circle' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Join Alvarez family' }))

    expect(await screen.findByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument()
    expect(router.state.location).toMatchObject({ pathname: '/app', search: '?circleId=c_demo' })
    expect(screen.getByText('You’re now in Alvarez family.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Care circle: Alvarez family' })).toBeInTheDocument()
    expect((await authApi.me()).circles).toHaveLength(1)
  })

  it('goes back to the usual step after declining every invite', async () => {
    await newUserInvitedByMaya()
    const user = userEvent.setup()
    renderApp('/setup/circle')
    await user.click(await screen.findByRole('button', { name: 'Decline Alvarez family' }))
    expect(await screen.findByRole('heading', { name: 'Who are you caring for?', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Declined the invitation to Alvarez family.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Or start your own care circle' })).not.toBeInTheDocument()
    expect((await authApi.me()).circles).toEqual([])
  })
})
