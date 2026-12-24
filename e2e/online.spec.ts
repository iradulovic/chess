import { expect, test, type Browser } from '@playwright/test'
import { fen, move, watch } from './helpers'

const tag = Date.now().toString(36).slice(-5)
async function player(browser: Browser, name: string, viewport = { width: 1366, height: 860 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  const problems = watch(page)
  await page.goto('/account?back=/online')
  await page.getByLabel('Username').fill(name)
  await page.getByRole('button', { name: 'Get my secret line' }).click()
  await page.getByRole('link', { name: 'I have saved it' }).click()
  await expect(page.getByRole('heading', { name: 'Who is online' })).toBeVisible()
  return { page, problems }
}

test('players see each other, challenge, refuse, accept and play', async ({ browser }) => {
  const [a, b] = await Promise.all([player(browser, `Cleo ${tag}`), player(browser, `Dan ${tag}`, { width: 390, height: 844 })])
  const row = a.page.getByRole('row', { name: new RegExp(`Dan ${tag}`) })
  await expect(row).toBeVisible()
  await a.page.screenshot({ path: 'test-results/shots/online.png' })
  await b.page.screenshot({ path: 'test-results/shots/online-list-phone.png' })
  // The challenge finds the other player on whatever page they are.
  await b.page.goto('/library')
  await expect(row).toBeVisible()
  const ask = a.page.getByRole('button', { name: `Challenge Dan ${tag}` })
  const calls = b.page.getByRole('region', { name: 'Challenges' })
  await ask.click()
  await expect(calls.getByText(`Cleo ${tag}`)).toBeVisible()
  await b.page.screenshot({ path: 'test-results/shots/challenge-phone.png' })
  await calls.getByRole('button', { name: 'Not now' }).click()
  await expect(a.page.getByText('cannot play right now')).toBeVisible()
  await a.page.waitForTimeout(2100)
  await ask.click()
  await calls.getByRole('button', { name: 'Accept' }).click()
  await Promise.all([a.page.waitForURL('**/g/*'), b.page.waitForURL('**/g/*')])
  expect(a.page.url()).toBe(b.page.url())
  for (const p of [a.page, b.page]) await expect(p.locator('.player').getByText(/^800/)).toHaveCount(2)
  const white = (await a.page.locator('.table-board .coords span').first().textContent()) === '1' ? b.page : a.page
  const before = await fen(white)
  await move(white, 'e2e4')
  await expect.poll(() => fen(white === a.page ? b.page : a.page)).not.toBe(before)
  // Others see they are taken.
  const c = await player(browser, `Eve ${tag}`)
  await expect(c.page.getByRole('row', { name: new RegExp(`Cleo ${tag}`) })).toContainText('In a game')
  // Hiding takes you off the list at once.
  await c.page.getByRole('link', { name: 'Settings' }).click()
  const d = await player(browser, `Finn ${tag}`)
  const eve = d.page.getByRole('row', { name: new RegExp(`Eve ${tag}`) })
  await expect(eve).toBeVisible()
  await c.page.getByLabel('Show me and my scores').click()
  await expect(c.page.getByText('You are hidden now.')).toBeVisible()
  await expect(eve).toHaveCount(0)
  expect([a, b, c, d].flatMap((x) => x.problems)).toEqual([])
})
