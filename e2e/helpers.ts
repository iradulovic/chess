import { expect, type Page } from '@playwright/test'

export const board = (p: Page) => p.locator('.table-board .board')
export const fen = async (p: Page) => (await board(p).getAttribute('data-fen'))!
/** Clicks a move on the board, whichever way round it is. */
export async function move(p: Page, uci: string) {
  const b = board(p)
  await expect(b).toHaveClass(/board-live/)
  const box = (await b.boundingBox())!
  const flip = (await p.locator('.table-board .coords span').first().textContent()) === '1'
  const at = (sq: string) => {
    let x = sq.charCodeAt(0) - 97, y = 8 - +sq[1]!
    if (flip) { x = 7 - x; y = 7 - y }
    return { x: box.x + ((x + 0.5) * box.width) / 8, y: box.y + ((y + 0.5) * box.height) / 8 }
  }
  const a = at(uci.slice(0, 2)), z = at(uci.slice(2, 4))
  await p.mouse.click(a.x, a.y)
  await p.mouse.click(z.x, z.y)
  if (uci[4]) await p.getByRole('button', { name: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[uci[4]] }).click()
}
export function watch(p: Page) {
  const problems: string[] = []
  p.on('pageerror', (e) => problems.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  return problems
}
