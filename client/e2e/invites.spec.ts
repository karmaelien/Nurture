import { expect, test, type Page } from '@playwright/test'

const maya = { email: 'demo@nurture.app', password: 'caregiver123' }

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

async function register(page: Page, name: string, email: string) {
  await page.goto('/register')
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('password123')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL('/setup')
}

/** Logs out from inside the app, through the account menu. */
async function logOutOfApp(page: Page, firstName: string) {
  await page.getByRole('button', { name: new RegExp(`^${firstName}, account`) }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/login')
}

/** The owner invites someone from Family, then logs out. */
async function invite(page: Page, owner: { first: string; circle: string }, email: string) {
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Family' }).click()
  await expect(page.getByRole('heading', { name: owner.circle, level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Invite a caregiver' }).click()
  const dialog = page.getByRole('dialog', { name: 'Invite a caregiver' })
  await dialog.getByLabel('Their email').fill(email)
  await dialog.getByRole('button', { name: 'Send invitation' }).click()
  await expect(dialog.getByText('Invitation sent')).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await logOutOfApp(page, owner.first)
}

test('a new caregiver is invited and joins during setup', async ({ page }) => {
  const sam = `e2e-invitee-${Date.now()}@example.com`
  await register(page, 'Sam Rivera', sam)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/login')

  await logIn(page, maya.email, maya.password)
  await invite(page, { first: 'Maya', circle: 'Alvarez family' }, sam)

  await logIn(page, sam, 'password123')
  await expect(page).toHaveURL('/setup')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'You’ve been invited', level: 1 })).toBeVisible()
  await expect(page.getByText('Maya Alvarez invited you to Alvarez family.')).toBeVisible()
  await page.getByRole('button', { name: 'Join Alvarez family' }).click()

  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible()
  await expect(page.getByText('You’re now in Alvarez family.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Care circle: Alvarez family' })).toBeVisible()
  // Sam now sees the family, including the people it cares for.
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Family' }).click()
  await expect(page.getByRole('list', { name: 'Caregivers' }).getByText('Sam Rivera')).toBeVisible()
  await expect(page.getByRole('list', { name: 'People you care for' }).getByText('Frank Alvarez')).toBeVisible()
  // Members can't invite.
  await expect(page.getByRole('button', { name: 'Invite a caregiver' })).toHaveCount(0)
})

test('an existing caregiver sees the flag and declines on My profile', async ({ page }) => {
  const elena = `e2e-owner-${Date.now()}@example.com`
  await register(page, 'Elena Martinez', elena)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Full name').fill('Luis Martinez')
  await page.getByRole('button', { name: 'Create care circle' }).click()
  await page.getByRole('link', { name: 'Go to your dashboard' }).click()
  await invite(page, { first: 'Elena', circle: 'Martinez family' }, maya.email)

  await logIn(page, maya.email, maya.password)
  const account = page.getByRole('button', { name: 'Maya, account, 1 invitation' })
  await account.click()
  await page.getByRole('link', { name: 'Invitations, 1 invitation' }).click()
  const invitations = page.getByRole('region', { name: 'Invitations' })
  await expect(invitations.getByText('Elena Martinez invited you to Martinez family.')).toBeVisible()
  await invitations.getByRole('button', { name: 'Decline Martinez family' }).click()

  await expect(invitations).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Maya, account' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Your care circles' })).not.toContainText('Martinez family')
})
