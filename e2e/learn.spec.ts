import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { LINES } from '../src/lib/lines'
import { steps } from '../src/lib/chess'
import { board, move, watch } from './helpers'

test('choose a style, learn an opening with arrows, then play it from memory', async ({ page }) => {
  const problems = watch(page)
  await page.goto('/learn/style')
  await page.screenshot({ path: 'test-results/shots/styles.png', fullPage: true })
  await page.getByRole('button', { name: 'Learn from Capablanca' }).click()
  await expect(page.getByRole('heading', { name: 'José Raúl Capablanca', exact: true })).toBeVisible()
  await expect(page.locator('.rows li')).toHaveCount(4)
  await page.screenshot({ path: 'test-results/shots/learn.png', fullPage: true })
  const line = LINES.find((l) => l.id === 'caro')!
  await page.getByRole('link', { name: /Caro-Kann/ }).click()
  await page.getByRole('button', { name: 'Show me the moves' }).click()
  const list = steps(line.moves.split(' '))
  for (const mode of ['guided', 'memory']) {
    for (let i = 1; i < list.length; i += 2) {
      await expect(board(page)).toHaveAttribute('data-fen', list[i]!.fen)
      if (i === 5 && mode === 'guided') await page.screenshot({ path: 'test-results/shots/opening.png' })
      await move(page, list[i + 1]!.uci)
    }
    if (mode === 'guided') await page.getByRole('button', { name: 'Play it from memory' }).click()
  }
  await expect(page.getByText('It comes back in 1 day')).toBeVisible()
  expect(problems).toEqual([])
})

test('solve puzzles, and a wrong try can be corrected', async ({ page }) => {
  const problems = watch(page)
  const served = readdirSync('public/data/puzzles').flatMap((f) => JSON.parse(readFileSync(`public/data/puzzles/${f}`, 'utf8')) as [string, string, string][])
  await page.goto('/puzzles')
  for (let round = 0; round < 2; round++) {
    // The last puzzle may still be on the board for a moment, so wait for a position we were served.
    let found: [string, string, string] | undefined
    await expect.poll(async () => {
      const now = await board(page).getAttribute('data-fen')
      return (found = served.find((x) => { if (now?.split(' ')[0] === x[1].split(' ')[0]) return true; return now?.split('/')[4] === x[1].split('/')[4] && steps([x[2].split(' ')[0]!], x[1])[1]!.fen === now }))
    }, { message: `round ${round}` }).toBeTruthy()
    const [, fen, moves] = found!
    const list = steps(moves.split(' '), fen)
    if (round) {
      // Two wrong tries, then the right moves must still be accepted.
      const bad = new Chess(list[1]!.fen).moves({ verbose: true }).filter((m) => !m.promotion && !m.san.includes('#') && m.from + m.to !== list[2]!.uci.slice(0, 4)).slice(0, 2)
      for (const [n, m] of bad.entries()) {
        await expect(board(page)).toHaveAttribute('data-fen', list[1]!.fen)
        await move(page, m.from + m.to)
        await expect(page.getByText(n ? 'Move the marked piece' : 'is not the strongest')).toBeVisible()
      }
    }
    for (let i = 1; i < list.length - 1; i += 2) {
      await expect(board(page)).toHaveAttribute('data-fen', list[i]!.fen)
      if (i > 1) await expect(page.getByText('Right! Now find the next move.')).toBeVisible()
      await move(page, list[i + 1]!.uci)
    }
    await expect(page.getByText(round ? 'Solved, with help' : 'Correct', { exact: true })).toBeVisible()
    // A clean solve moves on by itself; one solved with help waits, so it can be studied.
    const last = list.at(-1)!.fen
    if (!round) await expect(board(page)).not.toHaveAttribute('data-fen', last, { timeout: 5000 })
    else { await page.waitForTimeout(2500); await expect(board(page)).toHaveAttribute('data-fen', last) }
  }
  await expect(page.getByText('1/2')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/puzzle.png' })
  expect(problems).toEqual([])
})

test('find a famous game, watch it, and guess its moves', async ({ page }) => {
  const problems = watch(page)
  await page.goto('/library')
  await expect(page.locator('.classics li')).toHaveCount(56)
  await page.screenshot({ path: 'test-results/shots/library.png' })
  await page.getByLabel('Search').fill('polgar anand')
  await expect(page.locator('.rows li').first()).toBeVisible()
  await page.getByLabel('Search').fill('opera game')
  await page.locator('.rows a').click()
  await page.getByRole('button', { name: 'Last move' }).click()
  await expect(page.getByText('Morphy won')).toBeVisible()
  await page.getByText('Show what the engine thinks').click()
  await expect(page.locator('.evalbar')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/classic.png' })
  await page.getByRole('button', { name: /Guess Morphy/ }).click()
  await move(page, 'b1c3')
  await expect(page.getByText(/Morphy played|Morphy chose/)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Continue' }).click()
  expect(problems).toEqual([])
})

const PAGES = ['/', '/play', '/learn', '/puzzles', '/library', '/progress', '/settings', '/about', '/lessons', '/lessons/25', '/online', '/account', '/account?known=1', '/learn/match', '/openings/ruy', '/basics', '/basics/start', '/basics/rook', '/puzzles/mine', '/puzzles/ahead']
for (const [name, width, height] of [['desktop', 1366, 860], ['tablet', 820, 1100], ['phone', 360, 740]] as const) {
  test(`nothing overflows on ${name}`, async ({ page }) => {
    const problems = watch(page)
    await page.setViewportSize({ width, height })
    for (const path of PAGES) {
      await page.goto(path)
      await page.getByRole('heading', { level: 1 }).waitFor()
      await page.waitForTimeout(350)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(wide, path).toBeLessThanOrEqual(0)
      await page.screenshot({ path: `test-results/shots/${name}${path.replace(/[/?=]/g, '-')}.png` })
    }
    expect(problems).toEqual([])
  })
}

test('the corner square on each player’s right is light', async ({ page }) => {
  await page.goto('/settings')
  const png = (await page.locator('.board').screenshot()).toString('base64')
  const [h1, a1, dark] = await page.evaluate(async (src) => {
    const img = new Image()
    img.src = `data:image/png;base64,${src}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width; c.height = img.height
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const s = img.width / 8
    const hex = (x: number, y: number) => '#' + [...g.getImageData(x, y, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')
    return [hex(s * 7.5, s * 7.12), hex(s * 0.5, s * 7.03), getComputedStyle(document.documentElement).getPropertyValue('--dark').trim()]
  }, png)
  expect(a1).toBe(dark)
  expect(h1).not.toBe(dark)
})

test('colour schemes apply everywhere and text stays readable', async ({ page }) => {
  await page.goto('/settings')
  for (const s of ['harbour', 'tournament', 'walnut', 'plum', 'glacier', 'newsprint']) {
    await page.locator(`label[data-scheme=${s}] input`).check({ force: true })
    const low = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement)
      const lum = (h: string) => { const x = h.trim().slice(1), n = parseInt(x.length === 3 ? x.replace(/./g, '$&$&') : x, 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i]!, 0) }
      const v = (n: string) => lum(css.getPropertyValue(n))
      return ([['--ink', '--bg'], ['--muted', '--bg'], ['--muted', '--panel'], ['--muted', '--raise'], ['--accent', '--bg'], ['--accent', '--panel'], ['--accent', '--raise'], ['--on-accent', '--accent'], ['--bad', '--bg'], ['--bad', '--panel'], ['--bad', '--raise'], ['--good', '--bg'], ['--good', '--panel']] as const)
        .map(([a, b]) => { const [x, y] = [v(a), v(b)]; return [a, b, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)] as const }).filter((r) => r[2] < 4.5).map((r) => `${r[0]} on ${r[1]}: ${r[2].toFixed(2)}`)
    })
    expect(low, s).toEqual([])
    await page.screenshot({ path: `test-results/shots/scheme-${s}.png` })
  }
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'newsprint')
})

test('the puzzle of the day can always be finished', async ({ page }) => {
  await page.goto('/')
  await expect(board(page)).toHaveClass(/board-live/)
  await page.screenshot({ path: 'test-results/shots/today.png' })
  await page.getByRole('button', { name: 'Show solution' }).click()
  await expect(page.getByText('Solved, with help')).toBeVisible()
})
