import { describe, expect, it } from 'vitest'
import { judgeTry } from '../../src/lib/review'
import { dueSlips, position, slipId, slipsFrom, unreviewed, type SlipGame } from '../../src/lib/slips'

const ID = '11111111-2222-4333-8444-555555555555'
const MOVES = 'e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5 e5f7 g5g2 h1f1 g2e4 c4e2 d4f3'
const slip = (ply: number, best: string, drop = 40) => ({ ply, grade: 'blunder', drop, best, line: [best], why: 'It loses material.' })
const game = (o: Partial<SlipGame> = {}, moments: unknown[] = [slip(9, 'c4f7')]): SlipGame =>
  ({ id: ID, color: 'white', opponent: 'Ann', moves: MOVES, at: 0, reviewed_at: 1000, moments: JSON.stringify(moments), evals: JSON.stringify(Array(15).fill(-50)), ...o })
const DAY = 86_400_000

describe('your own mistakes', () => {
  it('come back the next day, not while the answer is fresh', () => {
    const all = slipsFrom([game()], [])
    expect(all).toHaveLength(1)
    expect(slipId(ID, 699)).toMatch(/^[a-z0-9-]{2,40}$/)
    expect(dueSlips(all, 1000)).toHaveLength(0)
    expect(dueSlips(all, 1000 + DAY)).toHaveLength(1)
  })
  it('follow their card, and rest once fixed', () => {
    const at = (step: number) => slipsFrom([game()], [{ line_id: slipId(ID, 9), step, due_at: 5 * DAY }])
    expect(dueSlips(at(3), 4 * DAY)).toHaveLength(0)
    expect(dueSlips(at(3), 6 * DAY)).toHaveLength(1)
    expect(dueSlips(at(4), 6 * DAY)).toHaveLength(0)
  })
  it('skip small slips, repeats and damaged reviews', () => {
    expect(slipsFrom([game({}, [slip(9, 'c4f7', 8)])], [])).toHaveLength(0)
    expect(slipsFrom([game({ id: ID.replace('1', '9') }), game()], []).map((s) => s.game)).toEqual([ID.replace('1', '9')])
    for (const moments of ['{', '5', '[null]', '[{"ply":900,"drop":50,"best":"a2a3"}]', null]) expect(slipsFrom([game({ moments })], [])).toHaveLength(0)
    // A better move that is not legal there, and a move that was not yours.
    for (const m of [slip(9, 'a1a8'), slip(10, 'g5g2')]) expect(position(slipsFrom([game({}, [m])], [])[0]!)).toBeNull()
  })
  it('show the board as it was before the mistake', () => {
    const p = position(slipsFrom([game()], [])[0]!)!
    expect([p.before.san, p.played.san, p.bestSan]).toEqual(['Qg5', 'Nxf7', 'Bxf7+'])
  })
  it('find games nobody reviewed', () => {
    expect(unreviewed([game({ reviewed_at: null }), game(), game({ reviewed_at: null, moves: 'e2e4 e7e5' })])).toHaveLength(1)
  })
  it('accept any move about as good as the best, and never blame the player for a broken engine', async () => {
    const p = position(slipsFrom([game()], [])[0]!)!
    const says = (cp: number) => async () => [{ uci: 'g5g2', cp, mate: null, pv: ['g5g2'] }]
    expect((await judgeTry(p.before, 'e1g1', p.best, says(60))).good).toBe(true)
    const bad = await judgeTry(p.before, 'e1g1', p.best, says(900))
    expect(bad.good).toBe(false)
    expect(bad.why.length).toBeGreaterThan(10)
    await expect(judgeTry(p.before, 'e1g1', p.best, () => Promise.reject(new Error('no engine')))).rejects.toThrow()
  })
})
