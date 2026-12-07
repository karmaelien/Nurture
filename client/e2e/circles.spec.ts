import { expect, test } from '@playwright/test'

test('starts a second care circle from the switcher and switches between circles', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@nurture.app')
  await page.getByLabel('Password', { exact: true }).fill('caregiver123')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Care circle: Alvarez family' }).click()
  await page.getByRole('link', { name: 'New care circle' }).click()
  await expect(page.getByRole('heading', { name: 'Start a new care circle' })).toBeVisible()
  await page.getByLabel('Full name').fill('Elena Martinez')
  await expect(page.getByLabel('Name your care circle')).toHaveValue('Martinez family')
  await page.getByRole('button', { name: 'Create care circle' }).click()

  await expect(page.getByRole('heading', { name: 'Anyone else in Martinez family?' })).toBeVisible()
  await page.getByRole('link', { name: 'Go to Martinez family' }).click()
  await expect(page.getByText('You’re now in Martinez family.')).toBeVisible()
  const switcher = page.getByRole('button', { name: 'Care circle: Martinez family' })
  await expect(switcher).toBeVisible()

  // On phones the switcher and your avatar share the top row without overlapping.
  const account = (await page.getByRole('button', { name: 'Maya, account' }).boundingBox())!
  const switcherBox = (await switcher.boundingBox())!
  expect(switcherBox.x + switcherBox.width).toBeLessThan(account.x)
  expect(Math.abs(switcherBox.y + switcherBox.height / 2 - (account.y + account.height / 2))).toBeLessThan(2)

  // A reload keeps the new circle, and the switcher goes back to the first one.
  await page.reload()
  await expect(switcher).toBeVisible()
  await switcher.click()
  await page
    .getByRole('list', { name: 'Your care circles' })
    .getByRole('link', { name: /Alvarez family/ })
    .click()
  await expect(page.getByRole('button', { name: 'Care circle: Alvarez family' })).toBeVisible()
})
