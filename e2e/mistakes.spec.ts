import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { reviewGame } from '../src/lib/review'
import { steps } from '../src/lib/chess'
import { nodeEngine } from '../scripts/node-engine.mjs'
import { fen, move, watch } from './helpers'

const MOVES = 'e2e4 e7e5 g1f3 d7d6 f1c4 h7h6 b1c3 c8g4 d1e2 b8c6 e2d1 c6d4 f3d4 g4d1 d4e6 f7e6 c4e6 d8h4 a2a3 d1c2 e1g1 g8f6 h2h3 f6e4'

test('mistakes from a reviewed game come back until they are solved', async ({ page }) => {
  const problems = watch(page)
  const list = steps(MOVES.split(' '))
  const e = nodeEngine()
  const review = (await reviewGame(list, 'white', (f, o) => e.analyse(f, { depth: o.depth }), () => {}, () => false))!
  e.quit()
  const big = review.moments.filter((m) => m.drop >= 14).sort((a, b) => b.drop - a.drop)
  expect(big.length).toBeGreaterThan(1)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/puzzles/mine')
  await expect(page.getByText('Nothing here yet')).toBeVisible()
  // A game and its review from two days ago.
  const id = randomUUID(), at = Date.now() - 2 * 86_400_000
  const put = (table: string, row: object) => page.evaluate(([t, r]) => fetch(`/api/import/${t}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([r]) }).then((x) => x.status), [table, row] as const)
  expect(await put('games', { id, color: 'white', level: 2, mentor: null, rated: 0, clock: null, moves: MOVES, result: '0-1', reason: 'resign', opening: null, diff: null, created_at: at })).toBe(200)
  expect(await put('reviews', { game_id: id, at, accuracy: review.accuracy, blunders: 2, mistakes: 1, data: JSON.stringify(review) })).toBe(200)

  await page.goto('/')
  await page.getByRole('link', { name: 'Try them again' }).click()
  await page.screenshot({ path: 'test-results/shots/mistakes-list.png' })
  await page.getByRole('button', { name: /^Start with/ }).click()
  for (const [i, m] of big.entries()) {
    const start = list[m.ply - 1]!.fen
    await expect.poll(() => fen(page)).toBe(start)
    if (i === 0) {
      await page.screenshot({ path: 'test-results/shots/mistakes-ask.png' })
      await move(page, list[m.ply]!.uci)
      await expect(page.getByText('is what you played in the game!')).toBeVisible()
      await expect.poll(() => fen(page)).toBe(start)
      await page.getByRole('button', { name: 'Show me' }).click()
      await expect(page.locator('.arrow')).toHaveCount(1)
    }
    await move(page, m.best)
    await expect(page.getByText(`In the game you played ${list[m.ply]!.san}`)).toBeVisible()
    await expect(page.getByText(i === 0 ? 'This one comes back soon.' : 'It comes back in 1 day.')).toBeVisible()
    if (i === 1) await page.screenshot({ path: 'test-results/shots/mistakes-done.png' })
    await page.getByRole('button', { name: /^(Next position|Finish)$/ }).click()
  }
  await expect(page.getByText(`${big.length - 1} of ${big.length} on the first try`)).toBeVisible()
  await page.getByRole('button', { name: 'Back to my mistakes' }).click()
  await expect(page.getByText('Nothing is ready yet')).toBeVisible()
  await page.setViewportSize({ width: 1366, height: 860 })
  await page.getByRole('button', { name: 'Practise now anyway' }).click()
  await expect(page.getByText('1 of')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/mistakes-desktop.png' })
  expect(problems).toEqual([])
})
