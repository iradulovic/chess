import { describe, expect, it } from 'vitest'
import type { Line } from '../../src/lib/bot'
import { steps } from '../../src/lib/chess'
import { findHint, why } from '../../src/lib/hint'

const line = (pv: string, cp = 0, mate: number | null = null): Line => ({ uci: pv.split(' ')[0]!, cp, mate, pv: pv.split(' ') })

describe('hints', () => {
  it('say what the move is for', () => {
    expect(why('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', line('d1d8', 9999, 1))).toBe('Rd8# is checkmate!')
    expect(why('r4rk1/ppp2ppp/3p4/q3n1b1/8/2N2N2/PPP2PPP/R2Q1RK1 w - - 0 1', line('f3g5 a5b6', 500))).toBe('Nxg5 takes the bishop and wins material.')
    expect(why('4k3/pp3ppp/8/3p4/4N3/8/PPP2PPP/4K3 w - - 0 1', line('e4c3 d5d4 c3b5', 500))).toBe('Nc3 brings your attacked knight to safety. If d4, go on with Nb5.')
    expect(why('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', line('e1g1'))).toContain('king in safety')
    // An even trade is not a win.
    expect(why('6k1/5ppp/2p5/3n4/8/2N5/5PPP/6K1 w - - 0 1', line('c3d5 c6d5', 0))).toBe('Nxd5 is the strongest move here.')
  })
  it('do not walk into a repetition when ahead', async () => {
    // White is a queen up and the knights have gone out and back.
    const list = steps('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6'.split(' '), 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    const engine = async (_: string, o: { multipv?: number }) => (o.multipv ? [line('f3g1', 900), line('d2d4', 890)] : [line('f3g1', 900)])
    expect((await findHint(list, engine)).uci).toBe('d2d4')
    // Repeating is fine when nothing else is nearly as good.
    const only = async (_: string, o: { multipv?: number }) => (o.multipv ? [line('f3g1', 900), line('d2d4', -500)] : [line('f3g1', 900)])
    expect((await findHint(list, only)).uci).toBe('f3g1')
  })
})
