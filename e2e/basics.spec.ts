import { expect, test, type Page } from '@playwright/test'
import { Chess } from 'chess.js'
import { BASICS } from '../src/lib/basics'
import { nodeEngine } from '../scripts/node-engine.mjs'
import { board, fen, move, watch } from './helpers'

const next = (p: Page) => p.getByRole('button', { name: /^(Continue|Finish the lesson)$/ })
/** Plays a position to the end with the engine's own moves. */
async function win(page: Page) {
  const e = nodeEngine()
  try {
    for (let i = 0; i < 45; i++) {
      await expect(next(page).or(page.locator('.table-board .board-live'))).toBeVisible()
      if (await next(page).isVisible()) return
      const now = await fen(page)
      const [best] = await e.analyse(now, { depth: 14 })
      await move(page, best!.uci)
      await expect.poll(() => fen(page)).not.toBe(now)
    }
    throw new Error('not won in 45 moves')
  } finally { e.quit() }
}
async function answer(page: Page, step: { fen: string; answer: string[] }) {
  const m = new Chess(step.fen).move(step.answer[0]!)
  await move(page, m.from + m.to)
}

test('Learn starts with the basics, wrong tries are explained, and progress is kept', async ({ page }) => {
  const problems = watch(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/learn')
  await page.getByRole('link', { name: 'Start the first lesson' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What the pieces are worth')
  await page.screenshot({ path: 'test-results/shots/basics-show.png' })
  await next(page).click()
  const [, first, second] = BASICS[0]!.steps
  if (first?.kind !== 'try' || second?.kind !== 'try') throw new Error('the lesson changed')
  await move(page, 'e5c6')
  await expect(page.getByText(first.not!.Nxc6!)).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/basics-wrong.png' })
  expect(await fen(page)).toBe(first.fen)
  await answer(page, first)
  await expect(page.getByText(first.say)).toBeVisible()
  await next(page).click()
  await page.getByRole('button', { name: 'Show me' }).click()
  await expect(page.locator('.arrow')).toHaveCount(1)
  await answer(page, second)
  await next(page).click()
  await expect(page.getByText('Saved to your progress.')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/basics-done.png' })
  await page.goto('/learn')
  await expect(page.getByText('1 of 12 lessons done')).toBeVisible()
  await page.getByRole('link', { name: 'See all twelve' }).click()
  await expect(page.getByText('✓ Done')).toHaveCount(1)
  expect(problems).toEqual([])
})

test('every question in the course can be answered', async ({ page }) => {
  for (const l of BASICS.filter((x) => x.part === 'basics')) {
    await page.goto(`/basics/${l.id}`)
    for (const s of l.steps) {
      await expect.poll(() => fen(page)).toBe(s.fen)
      if (s.kind === 'try') await answer(page, s)
      await next(page).click()
    }
    await expect(page.getByText(l.remember)).toBeVisible()
  }
})

for (const id of ['ladder', 'queen', 'rook', 'pawn']) {
  test(`the ${id} endgame can be won against the engine`, async ({ page }) => {
    const problems = watch(page)
    const l = BASICS.find((x) => x.id === id)!
    await page.goto(`/basics/${id}`)
    for (const s of l.steps) {
      await expect.poll(() => fen(page)).toBe(s.fen)
      if (s.kind === 'try') await answer(page, s)
      if (s.kind === 'win') { await win(page); await page.screenshot({ path: `test-results/shots/basics-${id}.png` }) }
      await next(page).click()
    }
    await expect(page.getByText(l.remember)).toBeVisible()
    expect(problems).toEqual([])
  })
}

test('a thrown away win can be taken back', async ({ page }) => {
  await page.goto('/basics/ladder')
  for (const s of BASICS.find((x) => x.id === 'ladder')!.steps.slice(0, 3)) {
    await expect.poll(() => fen(page)).toBe(s.fen)
    if (s.kind === 'try') await answer(page, s)
    await next(page).click()
  }
  const start = await fen(page)
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.locator('.arrow')).toHaveCount(1)
  // A rook put right beside the king is simply taken.
  await move(page, 'a1a5')
  await expect.poll(() => fen(page)).toContain(' w ')
  await page.getByRole('button', { name: 'Take back' }).click()
  await expect.poll(() => fen(page)).toBe(start)
  await expect(board(page)).toHaveClass(/board-live/)
})
