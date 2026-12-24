import { describe, expect, it } from 'vitest'
import { lineText, parseLine } from '../../shared/line'

describe('secret line', () => {
  it('reads the same line however people type it', () => {
    const want = 'knight f3, queen h5, rook d8'
    for (const t of ['knight f3, queen h5, rook d8', 'Knight F3 Queen H5 Rook D8', 'knight f3 · queen h5 · rook d8', '  knight f 3,queen h5,rook d8. ', 'knightf3 queenh5 rookd8']) {
      expect(parseLine(t) && lineText(parseLine(t)!), t).toBe(want)
    }
  })
  it('refuses anything else', () => {
    for (const t of ['', 'knight f3', 'knight f3 queen h5', 'knight f3 queen h5 rook d8 king a1', 'knight f9 queen h5 rook d8', 'my knight f3 queen h5 rook d8']) expect(parseLine(t), t).toBeNull()
  })
})
