import { expect, test } from '@playwright/test'
import { move, watch } from './helpers'

test('a new player on a phone starts a friendly game in two taps, without scrolling', async ({ page }) => {
  const problems = watch(page)
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/')
  const above = async (name: string, role: 'link' | 'button') => {
    const b = page.getByRole(role, { name, exact: true })
    await expect(b).toBeVisible()
    const box = (await b.boundingBox())!, nav = (await page.locator('.rail').boundingBox())!
    expect(box.y + box.height, name).toBeLessThan(nav.y)
    return b
  }
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/shots/today-phone.png' })
  await (await above('Play a game', 'link')).click()
  await expect(page.getByText('A friendly first game')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/play-phone.png' })
  await (await above('Start game', 'button')).click()
  await expect(page.getByRole('button', { name: 'Hint' })).toBeVisible()
  await expect(page.locator('.status')).toHaveText('Your move', { timeout: 15_000 })
  const black = (await page.locator('.table-board .coords span').first().textContent()) === '1'
  await move(page, black ? 'a7a6' : 'a2a3')
  await expect(page.locator('.status')).toHaveText('Your move', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('button', { name: 'Yes, resign' }).click()
  await page.getByRole('link', { name: 'Review your mistakes' }).click()
  await expect(page.getByText('Too short to judge')).toBeVisible({ timeout: 12_000 })
  await expect(page.getByText('Accuracy', { exact: true })).toHaveCount(0)
  // From now on games count, and the first page asks for one thing only.
  await page.goto('/play')
  await expect(page.getByText('Counts for your rating.')).toBeVisible()
  await page.getByText('Change level, clock or colour').click()
  await page.getByRole('radio', { name: /First steps/ }).check({ force: true })
  await above('Start game', 'button')
  await page.screenshot({ path: 'test-results/shots/play-tuning-phone.png' })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Pick a username' })).toBeVisible()
  await expect(page.getByText('Whose chess is yours like?')).toHaveCount(0)
  expect(problems).toEqual([])
})
