import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { board, move, watch } from './helpers'

const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'))
const rows = read('public/data/games/index.json') as unknown[][]
const moves = (id: number) => (read(`public/data/games/${Math.floor(id / 200)}.json`)[id % 200] as string).split(' ')

test('study the Opera Game: explanations, a wrong guess, the right moves, and the opening it came from', async ({ page }) => {
  const problems = watch(page)
  const id = rows.find((r) => r[11] === 'The Opera Game')![0] as number
  const { ask, notes } = read(`public/data/lessons/${id}.json`) as { ask: number[]; notes: string[] }
  expect(ask.length).toBeGreaterThan(2)
  await page.goto('/learn')
  await page.getByRole('link', { name: 'All lessons' }).click()
  await expect(page.getByRole('heading', { name: '1. Short and sharp' })).toBeVisible()
  // Later chapters wait, but never lock anyone out.
  await expect(page.getByText('Opens after 3 more lessons from chapter 1')).toBeVisible()
  const shown = await page.locator('.classics li').count()
  await page.getByRole('button', { name: 'Open it now' }).first().click()
  expect(await page.locator('.classics li').count()).toBeGreaterThan(shown)
  await page.screenshot({ path: 'test-results/shots/lessons.png' })
  await page.getByRole('link', { name: /The Opera Game/ }).click()
  await page.getByRole('button', { name: 'Start' }).click()
  const c = new Chess()
  const list = moves(id).map((m) => { const before = c.fen(); const x = c.move(m); return { uci: x.from + x.to + (x.promotion ?? ''), before } })
  let missed = false
  for (let ply = 2; ply <= list.length; ply++) {
    await expect(page.locator('.coach')).toContainText(notes[ply - 2]!)
    if (ask.includes(ply)) {
      await expect(page.getByText('Your turn.')).toBeVisible()
      if (!missed) {
        // A clearly bad first try must not end the question.
        const bad = new Chess(list[ply - 1]!.before).moves({ verbose: true }).find((m) => m.piece === 'k' || m.san === 'a3' || m.san === 'h3')!
        await move(page, bad.from + bad.to)
        await expect(page.getByText(/is not it|just as good/)).toBeVisible({ timeout: 15_000 })
        await page.screenshot({ path: 'test-results/shots/lesson.png' })
        missed = true
      }
      await move(page, list[ply - 1]!.uci)
    } else await page.getByRole('button', { name: 'Continue' }).click()
  }
  await expect(page.getByText(`You found ${ask.length} of ${ask.length} key moves.`)).toBeVisible()
  await expect(page.getByText('Lesson saved')).toBeVisible()
  await page.goto('/lessons')
  await expect(page.getByRole('link', { name: /The Opera Game.*Studied/ })).toBeVisible()
  expect(problems).toEqual([])
})

test('openings lead to great games, and back', async ({ page }) => {
  await page.goto('/openings/evans')
  await page.getByRole('link', { name: /The Evergreen Game/ }).click()
  await expect(page.getByRole('heading', { name: 'The Evergreen Game' })).toBeVisible()
  await page.locator('.table-side').getByRole('link', { name: 'Evans Gambit' }).click()
  await expect(page.getByRole('heading', { name: 'Evans Gambit' })).toBeVisible()
  await page.goto('/lessons')
  await page.getByLabel('Opening').selectOption({ label: 'Berlin Defence' })
  await expect(page.locator('.classics li').first()).toBeVisible()
})

test('three games are enough to suggest a player to learn from', async ({ page }) => {
  const problems = watch(page)
  await page.goto('/learn/match')
  await expect(page.getByText('It takes 3 games.')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/match-start.png' })
  const picks = rows.filter((r) => String(r[9]).split(' ').includes('tal') && r[7] === '1-0' && String(r[1]).endsWith('Tal')).slice(0, 3)
  const save = async (r: unknown[]) => {
    const c = new Chess()
    const uci = moves(r[0] as number).map((m) => { const x = c.move(m); return x.from + x.to + (x.promotion ?? '') })
    const res = await page.request.post('/api/games/bot', { data: { id: crypto.randomUUID(), level: 1, color: 'white', mentor: null, moves: uci, ended: 'resign', casual: true, opening: '', day: '2026-01-01' } })
    expect(res.ok()).toBe(true)
  }
  await save(picks[0]!)
  await page.reload()
  await expect(page.getByText('2 more games to go.')).toBeVisible()
  await save(picks[1]!); await save(picks[2]!)
  await page.reload()
  await expect(page.getByText('you play most like')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What you have in common' })).toBeVisible()
  const name = await page.locator('h1').innerText()
  await page.screenshot({ path: 'test-results/shots/match.png', fullPage: true })
  await page.getByRole('button', { name: /^Learn from/ }).first().click()
  await expect(page.locator('.mentor-now').getByRole('heading', { name })).toBeVisible()
  expect(problems).toEqual([])
})
