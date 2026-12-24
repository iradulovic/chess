import { Chess, type Move } from 'chess.js'
import type { Color } from '../../shared/types.ts'

/** What a player tends to do, measured over their own moves in one game. */
export const TRAITS = ['trades', 'checks', 'offers', 'advance', 'pawns', 'storm', 'early', 'castle', 'queen', 'long', 'kingpawn', 'mirror'] as const
export type Trait = (typeof TRAITS)[number]
export type Profile = Record<Trait, number>
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function profileGame(moves: string[], color: Color): Profile | null {
  const c = new Chess()
  const me = color[0] as 'w' | 'b', them = me === 'w' ? 'b' : 'w'
  let n = 0, trades = 0, checks = 0, offers = 0, advance = 0, pawns = 0, storm = 0, developed = 0, queen = 0, castled = 0
  let first = '', reply = '', last: Move | null = null
  for (const [i, raw] of moves.entries()) {
    let m: Move
    try { m = c.move(/^[a-h][1-8][a-h][1-8]/.test(raw) ? { from: raw.slice(0, 2), to: raw.slice(2, 4), promotion: raw[4] } : raw) } catch { return null }
    if (i === 0) first = m.san
    if (i === 1) reply = m.san
    if (m.color === me) {
      n++
      const mv = Math.ceil((i + 1) / 2)
      const rank = me === 'w' ? +m.to[1]! : 9 - +m.to[1]!
      if (m.captured && VALUE[m.captured] === VALUE[m.piece] && m.piece !== 'p') trades++
      if (m.san.includes('+') || m.san.includes('#')) checks++
      if (rank >= 5 && m.piece !== 'p' && m.piece !== 'k') advance++
      if (m.piece === 'p') { pawns++; if (rank >= 4 && 'fgh'.includes(m.to[0]!)) storm++ }
      if (mv <= 10 && (m.piece === 'n' || m.piece === 'b') && m.from[1] === (me === 'w' ? '1' : '8')) developed++
      if (mv <= 10 && m.piece === 'q') queen++
      if (/^O-O/.test(m.san)) castled = Math.max(0, 1 - mv / 25)
      // Left a piece where something cheaper can take it, without having just taken as much.
      if (VALUE[m.piece]! >= 3 && VALUE[m.piece]! - VALUE[m.captured ?? 'k']! >= 2) {
        const by = c.attackers(m.to, them)
        if (by.some((s) => VALUE[c.get(s)!.type]! < VALUE[m.piece]! && c.get(s)!.type !== 'k') || (by.length && !c.attackers(m.to, me).length)) offers++
      }
    }
    last = m
  }
  if (n < 10 || !last) return null
  return {
    trades: trades / n, checks: checks / n, offers: offers / n, advance: advance / n, pawns: pawns / n, storm: storm / n,
    early: developed / 4, castle: castled, queen: queen / 10, long: Math.min(80, n) / 80,
    kingpawn: color === 'white' ? (first === 'e4' ? 1 : first === 'd4' || first === 'c4' ? -1 : 0) : 0,
    mirror: color === 'black' ? ((first === 'e4' && reply === 'e5') || (first === 'd4' && reply === 'd5') ? 1 : -1) : 0,
  }
}
export type Stats = Record<Trait, [mean: number, sd: number]>
