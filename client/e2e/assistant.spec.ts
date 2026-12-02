import { expect, test } from '@playwright/test'

test('asks Nurture about the circle and follows a source', async ({ page, isMobile }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@nurture.app')
  await page.getByLabel('Password', { exact: true }).fill('caregiver123')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'A little clarity for your day.' })).toBeVisible()

  const launcher = page.getByRole('button', { name: 'Ask Nurture' })
  await launcher.click()
  const panel = page.getByRole('complementary', { name: 'Ask Nurture' })
  await expect(panel).toBeVisible()

  if (isMobile) {
    // On phones the panel covers the screen, and the page behind it doesn't scroll.
    const box = (await panel.boundingBox())!
    const viewport = page.viewportSize()!
    expect(box).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height })
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden')
  } else {
    // On wide screens the page moves over, so nothing on it is hidden behind the panel.
    const panelLeft = (await panel.boundingBox())!.x
    const logOut = (await page.getByRole('button', { name: 'Log out' }).boundingBox())!
    expect(logOut.x + logOut.width).toBeLessThanOrEqual(panelLeft)
    await expect(panel.getByRole('textbox', { name: 'Ask a question' })).toBeFocused()
  }

  await panel.getByRole('button', { name: 'What tasks are overdue?' }).click()
  const log = panel.getByRole('log', { name: 'Conversation' })
  await expect(log.getByText('Overdue tasks:')).toBeVisible()
  await expect(log.getByText(/^• Pick up prescription, Rose Alvarez \(was due /)).toBeVisible()

  await log.getByRole('link', { name: 'Pick up prescription' }).click()
  await expect(page).toHaveURL(/\/app\/tasks\?circleId=c_demo$/)
  await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible()
  if (isMobile) {
    // The panel closes so the page shows; the conversation is still there when it reopens.
    await expect(panel).toBeHidden()
    await launcher.click()
  }
  await expect(panel.getByText('Overdue tasks:')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(launcher).toBeFocused()
})
