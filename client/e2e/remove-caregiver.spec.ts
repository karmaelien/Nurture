import { expect, test, type Page } from '@playwright/test'

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page).not.toHaveURL('/login')
}

test('the owner removes a caregiver, whose work stays and who loses access', async ({ page }) => {
  await logIn(page, 'demo@nurture.app', 'caregiver123')
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  await nav.getByRole('link', { name: 'Family' }).click()
  await page
    .getByRole('list', { name: 'Caregivers' })
    .getByRole('link', { name: /Daniel Alvarez/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Daniel Alvarez', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Remove Daniel' }).click()
  const dialog = page.getByRole('dialog', { name: 'Remove Daniel from Alvarez family?' })
  await expect(dialog.getByText('Nothing Daniel added is deleted.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Remove Daniel' }).click()

  await expect(page.getByText('Daniel Alvarez was removed from Alvarez family.')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Caregivers' })).not.toContainText('Daniel Alvarez')
  await nav.getByRole('link', { name: 'Tasks' }).click()
  const task = page
    .getByRole('region', { name: 'Task list' })
    .getByRole('listitem')
    .filter({ hasText: 'Grocery delivery' })
    .first()
  await expect(task).toContainText('Caregiver: Unassigned')

  // Daniel's only circle is gone, so he starts setup.
  await page.getByRole('button', { name: /^Maya, account/ }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/login')
  await logIn(page, 'daniel@example.test', 'mock-only-password')
  await expect(page).toHaveURL('/setup')
  await expect(page.getByRole('heading', { name: 'Tell us about you' })).toBeVisible()
})
