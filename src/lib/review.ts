import type { Color } from '../../shared/types.ts'
import type { Analyse, Line } from './bot.ts'
import { material, parts, type Step } from './chess.ts'
import { Chess } from 'chess.js'

export type Grade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'
export type Moment = { ply: number; grade: Grade; drop: number; best: string; line: string[]; why: string }
export type Review = { color: Color; evals: number[]; accuracy: number; counts: Record<Grade, number>; moments: Moment[]; grades: (Grade | null)[] }

/** Winning chances from 0 to 100 for the side the score belongs to (Lichess's published fit). */
export const winChance = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1)
const moveAccuracy = (drop: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669))
/** Half plain average, half harmonic mean, so one disaster is not hidden by many easy moves. */
export function overall(acc: number[]): number {
  if (!acc.length) return 100
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length
  const harmonic = acc.length / acc.reduce((a, b) => a + 1 / Math.max(5, b), 0)
  return (mean + harmonic) / 2
}
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

export const gradeOf = (drop: number): Grade => (drop >= 25 ? 'blunder' : drop >= 14 ? 'mistake' : drop >= 7 ? 'inaccuracy' : drop >= 2 ? 'good' : 'best')

/** Says in plain words what the reply to a bad move does. */
export function explain(before: Step, after: Step, best: Line, reply: Line | null): string {
  const me = before.fen.includes(' w ') ? 1 : -1
  if (reply?.mate && reply.mate > 0) return reply.mate === 1 ? 'It allows checkmate on the next move.' : `It allows a forced checkmate in ${reply.mate}.`
  if (best.mate && best.mate > 0) return best.mate === 1 ? 'You had checkmate in one move.' : `You had a forced checkmate in ${best.mate}.`
  const run = (fen: string, pv: string[], n: number) => {
    const c = new Chess(fen)
    const caught: string[] = []
    for (const m of pv.slice(0, n)) { try { const mv = c.move(parts(m)); if (mv.captured) caught.push(mv.captured) } catch { break } }
    return { change: (material(c.fen()) - material(fen)) * me, first: caught[0] }
  }
  if (reply) {
    const lost = run(after.fen, reply.pv, 5)
    // What the move itself captured counts too, or every trade would look like a loss.
    const net = lost.change + (material(after.fen) - material(before.fen)) * me
    const first = new Chess(after.fen).move(parts(reply.uci))
    if (net <= -2) return first.captured ? `It loses material: ${first.san} takes your ${NAMES[first.captured]}.` : `It loses material after ${first.san}.`
  }
  const won = run(before.fen, best.pv, 5)
  if (won.change >= 2) return won.first ? `You could have won a ${NAMES[won.first]}.` : 'You could have won material.'
  if (reply) return `It lets your opponent play ${new Chess(after.fen).move(parts(reply.uci)).san}, which gives them the easier game.`
  return 'There was a stronger move here.'
}

/** Is a new try at a position about as good as the best move? Fails if the engine does, so nobody is marked wrong by accident. */
export async function judgeTry(before: Step, uci: string, best: Line, analyse: Analyse): Promise<{ good: boolean; why: string }> {
  const c = new Chess(before.fen)
  const { san } = c.move(parts(uci))
  if (uci === best.uci || c.isCheckmate()) return { good: true, why: '' }
  if (c.isGameOver()) return winChance(best.cp) - 50 < 7 ? { good: true, why: '' } : { good: false, why: 'That ends the game in a draw, and you had more.' }
  const reply = (await analyse(c.fen(), { depth: 13, movetime: 500 }))[0]!
  if (winChance(best.cp) - winChance(-reply.cp) < 7) return { good: true, why: '' }
  return { good: false, why: explain(before, { fen: c.fen(), san, uci }, best, reply) }
}

export async function reviewGame(list: Step[], color: Color, analyse: Analyse, onProgress: (done: number) => void, stopped: () => boolean): Promise<Review | null> {
  const lines: (Line | null)[] = []
  for (const [i, s] of list.entries()) {
    if (stopped()) return null
    const over = new Chess(s.fen).isGameOver()
    lines.push(over ? null : ((await analyse(s.fen, { depth: 13, movetime: 350 }))[0] ?? null))
    onProgress((i + 1) / list.length)
  }
  // Scores from White's point of view, one per position.
  const evals = lines.map((l, i) => {
    const white = list[i]!.fen.includes(' w ')
    if (l) return white ? l.cp : -l.cp
    return new Chess(list[i]!.fen).isCheckmate() ? (white ? -10_000 : 10_000) : 0
  })
  const counts: Review['counts'] = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }
  const grades: Review['grades'] = [null]
  const moments: Moment[] = []
  const acc: number[] = []
  for (let i = 1; i < list.length; i++) {
    const white = list[i - 1]!.fen.includes(' w ')
    if (white !== (color === 'white')) { grades.push(null); continue }
    const sign = white ? 1 : -1
    const best = lines[i - 1]!
    const played = best.uci === list[i]!.uci
    const drop = played ? 0 : Math.max(0, winChance(evals[i - 1]! * sign) - winChance(evals[i]! * sign))
    const grade = gradeOf(drop)
    counts[grade]++
    grades.push(grade)
    acc.push(moveAccuracy(drop))
    if (drop >= 3) {
      moments.push({ ply: i, grade, drop, best: best.uci, line: best.pv.slice(0, 5), why: explain(list[i - 1]!, list[i]!, best, lines[i] ?? null) })
    }
  }
  moments.sort((a, b) => b.drop - a.drop)
  // Usually the real slips. In a game lost bit by bit, the single biggest step still teaches something.
  const serious = moments.filter((m) => m.drop >= 7)
  const shown = serious.length ? serious.slice(0, 3) : moments.slice(0, 1)
  return {
    color, evals, counts, grades, moments: shown.sort((a, b) => a.ply - b.ply),
    accuracy: overall(acc),
  }
}
