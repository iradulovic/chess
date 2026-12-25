import { expect, test } from '@playwright/test'
import { board, fen, move } from './helpers'

test('a hint that arrives late is never shown on another position', async ({ page }) => {
  // The engine is a big download, so on a slow connection the first hint can take seconds.
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  await page.goto('/play')
  await page.getByText('Change level, clock or colour').click()
  await page.getByRole('radio', { name: 'White' }).first().check({ force: true })
  await page.getByRole('button', { name: 'Start game' }).click()
  await move(page, 'e2e4')
  await expect(page.locator('.status')).toHaveText('Your move')
  await page.route('**/engine/**', async (r) => { await held; await r.continue() })
  await page.reload()
  await page.getByRole('button', { name: 'Hint' }).click()
  await page.getByRole('button', { name: 'Take back' }).click()
  await expect(board(page)).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP/)
  const start = await fen(page)
  release()
  await page.waitForTimeout(4000)
  expect(await fen(page)).toBe(start)
  await expect(page.locator('.arrow')).toHaveCount(0)
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.locator('.arrow')).toHaveCount(1)
  await expect(page.locator('.status + p')).toHaveText(/ is the strongest move here\. If .+, go on with .+\./)
  await page.screenshot({ path: 'test-results/shots/hint.png' })
})
