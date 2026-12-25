import { expect, test, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { taskFrom, type Level, type Task } from '../src/lib/ahead'
import { board, fen, watch } from './helpers'

const DIR = 'public/data/puzzles/'
const puzzles = readdirSync(DIR).flatMap((f) => (JSON.parse(readFileSync(DIR + f, 'utf8')) as [string, string, string, number, string][]).map((r) => ({ id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: [] })))
/** Finds the exercise on the screen by its position. */
async function current(page: Page, level: Level): Promise<Task> {
  await expect(page.locator('.told li')).toHaveCount(level)
  const now = await fen(page)
  // One move changes at most two rows, so only puzzles that nearly match are worth replaying.
  const rows = now.split(' ')[0]!.split('/')
  const near = puzzles.filter((p) => p.fen.split(' ')[0]!.split('/').filter((r, i) => r === rows[i]).length >= 6)
  return near.map((p) => taskFrom(p, level)).find((t) => t?.fens[0] === now)!
}
async function tap(page: Page, sq: string, flip: boolean) {
  const box = (await board(page).boundingBox())!
  let x = sq.charCodeAt(0) - 97, y = 8 - +sq[1]!
  if (flip) { x = 7 - x; y = 7 - y }
  await page.mouse.click(box.x + ((x + 0.5) * box.width) / 8, box.y + ((y + 0.5) * box.height) / 8)
}
async function answer(page: Page, t: Task) {
  await tap(page, t.answer.slice(0, 2), t.side === 'black')
  await expect(page.locator('.sq-hint')).toHaveCount(1)
  await tap(page, t.answer.slice(2, 4), t.side === 'black')
}

test('three answers seen in the head lead to longer lines, and the level is remembered', async ({ page }) => {
  const problems = watch(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/puzzles')
  await page.getByRole('link', { name: 'Train seeing ahead' }).click()
  for (let i = 0; i < 3; i++) {
    const t = await current(page, 2)
    if (i === 0) await page.screenshot({ path: 'test-results/shots/ahead-ask.png' })
    await answer(page, t)
    await expect(page.getByText('You saw 2 moves ahead without touching a piece.')).toBeVisible()
    // The line then runs on the board, to compare.
    await expect.poll(() => fen(page)).not.toBe(t.fens[0])
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }
  await expect(page.getByText('Three in a row! Now 3 moves.')).toBeVisible()
  const t = await current(page, 3)
  // An empty corner of the imagined board is explained, not punished.
  const empty = ['a4', 'h4', 'd5', 'e5', 'a5', 'h5', 'd4', 'e4', 'c4', 'b5', 'g5', 'f4'].find((s) => !/./.test(at(t.fens.at(-1)!, s)))!
  await tap(page, empty, t.side === 'black')
  await expect(page.getByText(`you have no piece on ${empty}`)).toBeVisible()
  for (let i = 1; i <= 3; i++) {
    await page.getByRole('button', { name: 'Play one move for me' }).click()
    await expect.poll(() => fen(page)).toBe(t.fens[i])
  }
  await page.getByRole('button', { name: 'Show me' }).click()
  await expect(page.locator('.arrow')).toHaveCount(1)
  await answer(page, t)
  await expect(page.getByText('With a little help this time.')).toBeVisible()
  await page.setViewportSize({ width: 1366, height: 860 })
  await page.screenshot({ path: 'test-results/shots/ahead-help.png' })
  await page.goto('/puzzles/ahead')
  await current(page, 3)
  await page.getByRole('radio', { name: '4' }).check({ force: true })
  await current(page, 4)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/shots/ahead-four.png' })
  expect(problems).toEqual([])
})
/** The piece letter on a square, or nothing. */
function at(f: string, sq: string): string {
  const row = f.split(' ')[0]!.split('/')[8 - +sq[1]!]!.replace(/\d/g, (d) => ' '.repeat(+d))
  return row[sq.charCodeAt(0) - 97]!.trim()
}
