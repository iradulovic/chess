import { expect, test } from '@playwright/test'
import { COACH } from '../src/lib/coach'
import { board, move, watch } from './helpers'

test('the coach tells the idea, asks before showing, cheers, and reads aloud', async ({ page }) => {
  const problems = watch(page)
  // Test browsers have no voices, so this one writes down what it would say.
  await page.addInitScript(() => {
    const w = window as unknown as { said: string[] }
    w.said = []
    const s = window.speechSynthesis
    s.getVoices = () => [{ lang: 'en-GB', name: 'Test' } as SpeechSynthesisVoice]
    s.speak = (u) => { w.said.push(u.text) }
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set() {} })
  })
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said.join(' '))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/openings/dragon')
  const c = COACH.dragon!
  await expect(page.getByText(c.idea)).toBeVisible()
  await expect(page.getByText(c.cost)).toBeVisible()
  const go = page.getByRole('button', { name: 'Show me the moves' })
  expect((await go.boundingBox())!.y).toBeLessThan(700)
  await expect(page.getByRole('link', { name: /Anna Cramling explains the Sicilian/ })).toHaveAttribute('href', /qFgl26E1BlQ&t=42s/)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/shots/coach-intro-phone.png' })
  await page.getByRole('button', { name: 'Read aloud' }).click()
  await expect.poll(said).toContain('You are not going to allow it!')
  await go.click()
  await expect(page.getByText('Play c5')).toBeVisible()
  await move(page, 'c7c5')
  await move(page, 'b8c6')
  // A question, without the answer or an arrow anywhere.
  await expect(page.getByText(c.ask[2]!)).toBeVisible()
  await expect(page.locator('.arrow')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/shots/coach-ask-phone.png' })
  await move(page, 'c5d4')
  await expect(page.getByText(`That’s it! ${c.say[2]}`)).toBeVisible()
  await expect(page.getByText('Play g6')).toBeVisible()
  await expect.poll(said).toContain('your side pawn for a centre pawn')
  await page.screenshot({ path: 'test-results/shots/coach-praise-phone.png' })
  await move(page, 'g7g6')
  // A wrong answer is met with the right one.
  await expect(page.getByText(c.ask[4]!)).toBeVisible()
  await move(page, 'a7a6')
  await expect(page.getByText('Not this time. The move is Bg7')).toBeVisible()
  await expect(page.locator('.arrow')).toBeVisible()
  await move(page, 'f8g7')
  await expect(board(page)).toHaveAttribute('data-fen', /^r1bqk1nr\/pp1pppbp/)
  await page.getByRole('button', { name: 'Stop reading' }).click()
  await page.setViewportSize({ width: 1366, height: 860 })
  await page.goto('/openings/london')
  await page.getByRole('heading', { name: 'London System' }).waitFor()
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/shots/coach-intro.png' })
  expect(problems).toEqual([])
})
