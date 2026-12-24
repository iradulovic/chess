import { expect, test, type Page } from '@playwright/test'
import { fen, move, watch } from './helpers'

const tag = Date.now().toString(36).slice(-5)
async function claim(p: Page, name: string): Promise<string> {
  await p.getByLabel('Username').fill(name)
  await p.getByRole('button', { name: 'Get my secret line' }).click()
  await expect(p.getByRole('heading', { name: `You are ${name}` })).toBeVisible()
  const line = (await p.getByRole('list', { name: 'Your secret line' }).locator('strong').allInnerTexts()).join(' ')
  await p.screenshot({ path: 'test-results/shots/secret-line.png' })
  await p.getByRole('link', { name: 'I have saved it' }).click()
  return line
}

test('two usernames, a rated game with both ratings, and the same account on a new phone', async ({ browser }) => {
  const [ana, ben] = await Promise.all([browser.newPage(), browser.newPage()])
  const problems = [watch(ana), watch(ben)]
  await ana.goto('/play')
  await ana.getByText('Change clock, colour or rating').click()
  await ana.getByRole('link', { name: 'Pick one' }).click()
  const line = await claim(ana, `Ana ${tag}`)
  await ana.waitForURL('**/play')
  await ana.getByText('Change clock, colour or rating').click()
  await ana.locator('label:has(input[name="Your colour"])', { hasText: 'White' }).click()
  await ana.getByRole('button', { name: 'Create invitation' }).click()
  await ben.goto(await ana.getByLabel('Invitation link').inputValue())
  // The invited friend picks a name on the way in and lands back on the invitation.
  await ben.getByRole('link', { name: 'Pick a username first' }).click()
  await claim(ben, `Ben ${tag}`)
  await ben.getByRole('button', { name: 'Accept and play' }).click()
  for (const p of [ana, ben]) await expect(p.locator('.player').getByText(/^800/)).toHaveCount(2)
  const turns: [Page, string][] = [[ana, 'f2f3'], [ben, 'e7e5'], [ana, 'g2g4'], [ben, 'd8h4']]
  for (const [p, uci] of turns) { const before = await fen(p); await move(p, uci); await expect.poll(() => fen(p === ana ? ben : ana)).not.toBe(before) }
  await expect(ana.getByRole('heading', { name: 'You lost by checkmate' })).toBeVisible()
  await expect(ana.locator('.player .up')).toBeVisible()
  await expect(ana.locator('.player .down')).toBeVisible()
  await ana.screenshot({ path: 'test-results/shots/friend-ratings.png' })

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  problems.push(watch(phone))
  await phone.goto('/')
  await phone.getByRole('link', { name: 'Sign in with your username' }).click()
  await phone.getByLabel('Username').fill(`ana ${tag}`)
  await phone.getByLabel('Secret line').fill('my dog')
  await phone.getByRole('button', { name: 'Sign in' }).click()
  await expect(phone.getByRole('alert')).toContainText('three pieces')
  await phone.screenshot({ path: 'test-results/shots/signin-phone.png' })
  await phone.getByLabel('Secret line').fill(line.toUpperCase())
  await phone.getByRole('button', { name: 'Sign in' }).click()
  await expect(phone.getByRole('heading', { name: new RegExp(`Ana ${tag}`) })).toBeVisible()
  await expect(phone.getByText('You lost by checkmate')).toBeVisible()
  // Settings knows them, and can replace a lost line.
  await phone.goto('/settings')
  await phone.getByRole('button', { name: 'I lost my secret line' }).click()
  await phone.getByRole('button', { name: 'Get a new line' }).click()
  await expect(phone.getByRole('list', { name: 'Your secret line' }).locator('li')).toHaveCount(3)
  expect(problems.flat()).toEqual([])
})

test('a file that is missing during an update is never kept by the browser', async ({ request }) => {
  for (const path of ['/static/index-old.css', '/static/index-old.js', '/data/lessons/none.json']) {
    expect((await request.get(path)).headers()['cache-control'], path).toContain('max-age=0')
  }
})
