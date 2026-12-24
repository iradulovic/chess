import { Chess, type Move } from 'chess.js'
import type { Level } from '../../shared/levels'
import type { Style } from './mentors'

export type Line = { uci: string; cp: number; mate: number | null; pv: string[] }
/** Anything that can score the moves of a position: the browser worker, or a Node process when calibrating. */
export type Analyse = (fen: string, opts: { depth?: number; movetime?: number; multipv?: number }) => Promise<Line[]>
export type Book = Record<string, [string, number][]>

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())
const uci = (m: Move) => m.from + m.to + (m.promotion ?? '')

/** How much a move looks like the chosen player, in centipawns of preference. */
export function styleBonus(chess: Chess, m: Move, s: Style): number {
  let b = 0
  const them = m.color === 'w' ? 'b' : 'w'
  const king = chess.findPiece({ type: 'k', color: them })[0]!
  const dist = (sq: string) => Math.max(Math.abs(sq.charCodeAt(0) - king.charCodeAt(0)), Math.abs(+sq[1]! - +king[1]!))
  const gives = VALUE[m.piece]!, takes = m.captured ? VALUE[m.captured]! : 0
  if (m.captured) b += s.capture + (gives === takes && gives >= 3 ? s.trade : 0)
  if (/[+#]/.test(m.san)) b += s.check
  if (m.piece !== 'k' && dist(m.to) < dist(m.from) && dist(m.to) <= 3) b += s.attack
  if (m.piece === 'p' && !m.captured) b += s.pawn
  if (!m.captured && !/[+#]/.test(m.san) && m.piece !== 'p' && dist(m.to) > 3) b += s.quiet
  // The engine's score already prices the material, so this only tips the balance between playable moves.
  if (gives - takes >= 2) {
    chess.move(m)
    const attackers = chess.attackers(m.to, them)
    if (attackers.length && (chess.attackers(m.to, m.color).length === 0 || attackers.some((q) => VALUE[chess.get(q)!.type]! < gives))) b += s.sacrifice
    chess.undo()
  }
  return b
}

export async function pickMove(chess: Chess, level: Level, analyse: Analyse, opts: { book?: Book | null; style?: Style | null } = {}): Promise<string> {
  const legal = chess.moves({ verbose: true })
  if (legal.length === 1) return uci(legal[0]!)
  const ply = (chess.moveNumber() - 1) * 2 + (chess.turn() === 'w' ? 0 : 1)
  if (opts.book && ply < level.book) {
    const known = (opts.book[chess.history().join(' ')] ?? []).filter(([san]) => legal.some((m) => m.san === san))
    let roll = Math.random() * known.reduce((n, [, c]) => n + c, 0)
    for (const [san, count] of known) if ((roll -= count) <= 0) return uci(legal.find((m) => m.san === san)!)
  }
  const wide = level.noise > 60 ? legal.length : Math.min(legal.length, 10)
  const lines = await analyse(chess.fen(), { depth: level.depth, multipv: wide })
  const best = Math.max(...lines.map((l) => l.cp))
  // Styles matter among reasonable moves. A strong level stays closer to the best one.
  const slack = 40 + level.noise
  let pick = lines[0]!.uci, top = -Infinity
  for (const l of lines) {
    const m = legal.find((x) => uci(x) === l.uci)
    if (!m) continue
    const base = Math.max(-1200, Math.min(1200, l.cp))
    let score = base + gauss() * level.noise
    if (opts.style && best - l.cp <= slack) score += styleBonus(chess, m, opts.style)
    if (score > top) { top = score; pick = l.uci }
  }
  return pick
}

/** Reads one `info` line of the UCI protocol. */
export function parseInfo(line: string): { rank: number; depth: number; line: Line } | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || / (lower|upper)bound /.test(line)) return null
  const rank = +(/ multipv (\d+)/.exec(line)?.[1] ?? 1)
  const depth = +(/ depth (\d+)/.exec(line)?.[1] ?? 0)
  const score = / score (cp|mate) (-?\d+)/.exec(line)
  if (!score) return null
  const mate = score[1] === 'mate' ? +score[2]! : null
  const pv = line.slice(line.indexOf(' pv ') + 4).trim().split(' ')
  const cp = mate === null ? +score[2]! : mate > 0 ? 10_000 - mate : -10_000 - mate
  return { rank, depth, line: { uci: pv[0]!, cp, mate, pv } }
}
