import { Chess } from 'chess.js'
import type { Color } from '../../shared/types.ts'
import type { Line } from './bot.ts'
import { parts, uciOf, type Step } from './chess.ts'
import type { Moment } from './review.ts'

/** A finished game as the server sends it, with the parts of its review that matter here. */
export type SlipGame = { id: string; color: Color; opponent: string; moves: string; at: number; reviewed_at: number | null; moments: string | null; evals: string | null }
export type SlipCard = { line_id: string; step: number; due_at: number }
/** A position from one of your games where you went wrong. */
export type Slip = { id: string; game: string; opponent: string; at: number; color: Color; ply: number; moves: string[]; moment: Moment; cp: number; step: number; due: number; fixed: boolean }

/** Only mistakes and blunders come back, not small slips. */
export const SLIP_DROP = 14
/** Right on four visits in a row, the last one a week after the one before. */
const FIXED = 4
/** The answer was just on the screen, so a new mistake waits until the next day. */
const REST = 20 * 3_600_000

export const slipId = (game: string, ply: number) => `own-${game.replaceAll('-', '')}-${ply}`

const list = (json: string | null): unknown[] => { try { const v: unknown = JSON.parse(json ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }

/** Newest games first in, so a mistake made again starts over. */
export function slipsFrom(games: SlipGame[], cards: SlipCard[]): Slip[] {
  const known = new Map(cards.map((c) => [c.line_id, c]))
  const seen = new Set<string>()
  const out: Slip[] = []
  for (const g of games) {
    if (!g.reviewed_at) continue
    const moves = g.moves.split(' ')
    const evals = list(g.evals)
    for (const m of list(g.moments) as Moment[]) {
      if (!m || !(m.drop >= SLIP_DROP) || !Number.isInteger(m.ply) || !moves[m.ply - 1] || typeof m.best !== 'string') continue
      const place = moves.slice(0, m.ply - 1).join(' ')
      if (seen.has(place)) continue
      seen.add(place)
      const id = slipId(g.id, m.ply)
      const card = known.get(id)
      out.push({
        id, game: g.id, opponent: g.opponent, at: g.at, color: g.color, ply: m.ply, moves, moment: m, cp: Number(evals[m.ply - 1] ?? 0) * (g.color === 'white' ? 1 : -1),
        step: card?.step ?? 0, due: card?.due_at ?? g.reviewed_at + REST, fixed: (card?.step ?? 0) >= FIXED,
      })
    }
  }
  return out
}
export const dueSlips = (all: Slip[], now: number) => all.filter((s) => !s.fixed && s.due <= now)
/** The most costly ones first, and never so many that it feels like homework. */
export const sitting = (all: Slip[]) => [...all].sort((a, b) => b.moment.drop - a.moment.drop).slice(0, 8)
/** Games long enough to learn from that nobody has looked at yet. */
export const unreviewed = (games: SlipGame[]) => games.filter((g) => !g.reviewed_at && g.moves.split(' ').length >= 10)

/** The board before the mistake, the move made then, and the better one. Null if the stored review does not fit the game. */
export function position(s: Slip): { before: Step; played: Step; best: Line; bestSan: string } | null {
  try {
    const c = new Chess()
    let last = { san: '', uci: '' }
    for (const m of s.moves.slice(0, s.ply - 1)) { const mv = c.move(parts(m)); last = { san: mv.san, uci: uciOf(mv) } }
    const before = { fen: c.fen(), ...last }
    if ((c.turn() === 'w') !== (s.color === 'white')) return null
    const bestSan = new Chess(before.fen).move(parts(s.moment.best)).san
    const mv = c.move(parts(s.moves[s.ply - 1]!))
    const pv = Array.isArray(s.moment.line) && s.moment.line[0] === s.moment.best ? s.moment.line : [s.moment.best]
    return { before, played: { fen: c.fen(), san: mv.san, uci: uciOf(mv) }, bestSan, best: { uci: s.moment.best, cp: s.cp, mate: s.cp > 9000 ? 10_000 - s.cp : null, pv } }
  } catch { return null }
}
