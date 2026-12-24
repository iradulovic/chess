import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { board, fen, move, watch } from './helpers'

test('a whole rated game against the computer, saved and reviewed', async ({ page }) => {
  const problems = watch(page)
  await page.goto('/play')
  await page.getByText('Change level, clock or colour').click()
  await page.getByRole('radio', { name: 'Rated' }).first().check({ force: true })
  await page.getByRole('radio', { name: /Master/ }).check({ force: true })
  await page.getByRole('radio', { name: 'White' }).first().check({ force: true })
  await page.getByLabel('Plays in the style of').selectOption('tal')
  await page.getByRole('button', { name: 'Start game' }).click()
  // Aimless legal moves lose quickly to the top level, which gives a real finished game.
  for (let i = 0; i < 90; i++) {
    await expect(page.locator('.status', { hasText: /Your move|in check/ }).or(page.locator('.result'))).toBeVisible({ timeout: 15_000 })
    if (await page.locator('.result').isVisible()) break
    const c = new Chess(await fen(page))
    const moves = c.moves({ verbose: true }).filter((m) => m.piece === 'p' || m.piece === 'k')
    const m = (moves.length ? moves : c.moves({ verbose: true }))[i % (moves.length || c.moves().length)]!
    await move(page, m.from + m.to + (m.promotion ?? ''))
  }
  await expect(page.getByRole('heading', { level: 1 })).toContainText('You lost by checkmate')
  await expect(page.getByText(/Your rating is now/)).toBeVisible()
  await page.getByRole('link', { name: 'Review your mistakes' }).click()
  await expect(page.getByText('Accuracy', { exact: true })).toBeVisible({ timeout: 45_000 })
  expect(await page.locator('.moments li').count()).toBeGreaterThan(0)
  await page.locator('.moment').first().click()
  await expect(page.getByText('Better was')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/review.png' })
  await page.getByRole('button', { name: 'Try again from here' }).click()
  await expect(board(page)).toHaveClass(/board-live/)
  await page.goto('/progress')
  await expect(page.getByText('With White', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/progress.png', fullPage: true })
  expect(problems).toEqual([])
})

test('a game survives a reload, and friendly games allow hints and take-backs', async ({ page }) => {
  await page.goto('/play')
  await page.getByText('Change level, clock or colour').click()
  await page.getByRole('radio', { name: 'White' }).first().check({ force: true })
  await page.getByRole('radio', { name: /Friendly/ }).check({ force: true })
  await page.getByRole('button', { name: 'Start game' }).click()
  await move(page, 'e2e4')
  await expect(page.locator('.status')).toHaveText('Your move')
  const before = await fen(page)
  await page.reload()
  await expect(board(page)).toHaveAttribute('data-fen', before)
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.locator('.arrow')).toBeVisible()
  await page.getByRole('button', { name: 'Take back' }).click()
  await expect(board(page)).toHaveAttribute('data-fen', new Chess().fen())
  await page.screenshot({ path: 'test-results/shots/game.png' })
})

test('two friends play by link to checkmate', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newContext(), browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })])
  const [w, k] = [await a.newPage(), await b.newPage()]
  const problems = [watch(w), watch(k)]
  await w.goto('/play')
  await w.getByText('Change clock, colour or rating').click()
  await w.getByRole('radio', { name: 'White' }).last().check({ force: true })
  await w.getByRole('button', { name: 'Create invitation' }).click()
  const url = await w.getByLabel('Invitation link').inputValue()
  await k.goto(url)
  await expect(k.getByRole('heading', { level: 1 })).toContainText('invites you to play')
  await k.getByRole('button', { name: 'Accept and play' }).click()
  await move(w, 'f2f3')
  await move(k, 'e7e5')
  await expect(w.locator('.status')).toHaveText('Your move')
  expect(problems.flat()).toEqual([])
  await move(w, 'g2g4')
  await k.screenshot({ path: 'test-results/shots/friend-phone.png' })
  await move(k, 'd8h4')
  await expect(w.getByRole('heading', { level: 1 })).toHaveText('You lost by checkmate')
  await expect(k.getByRole('heading', { level: 1 })).toHaveText('You won by checkmate')
  await k.getByRole('button', { name: 'Offer rematch' }).click()
  await w.getByRole('button', { name: 'Accept rematch' }).click()
  await expect(w).not.toHaveURL(url)
  await expect(k.getByRole('heading', { level: 1 })).toHaveText('Your move')
  expect(problems.flat()).toEqual([])
})
