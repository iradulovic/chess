import { Chess } from 'chess.js'
import { parts, uciOf } from './chess.ts'
import type { Puzzle } from './puzzles.ts'
import type { Color } from '../../shared/types.ts'

/** How many moves are told, both sides counted. */
export type Level = 2 | 3 | 4
export const LEVELS: Level[] = [2, 3, 4]
/** `fens[0]` stays on the board, `told` happens in the player's head, and `answer` is the move after that. */
export type Task = { id: string; side: Color; fens: string[]; told: { san: string; uci: string; mine: boolean }[]; answer: string; answerSan: string }

/** Turns a puzzle into a task, or null if it is too short or could be solved without imagining anything. */
export function taskFrom(p: Puzzle, level: Level): Task | null {
  // A puzzle starts with the opponent's move. With three moves told that one is part of the line, otherwise it is already on the board.
  const from = level === 3 ? 0 : 1
  const answer = p.moves[from + level]
  if (!answer) return null
  const c = new Chess(p.fen)
  if (from) c.move(parts(p.moves[0]!))
  const fens = [c.fen()]
  const told: Task['told'] = []
  for (const [i, m] of p.moves.slice(from, from + level).entries()) {
    const mv = c.move(parts(m))
    told.push({ san: mv.san, uci: uciOf(mv), mine: (from + i) % 2 === 1 })
    fens.push(c.fen())
  }
  const side: Color = c.turn() === 'w' ? 'white' : 'black'
  const { from: a, to: b } = parts(answer)
  // Already possible on the board as shown: seeing ahead would not be needed.
  if (new Chess(fens[0]!.replace(/ [wb] .*/, ` ${side[0]} - - 0 1`), { skipValidation: true }).moves({ square: a, verbose: true }).some((m) => m.to === b)) return null
  return { id: p.id, side, fens, told, answer, answerSan: c.move(parts(answer)).san }
}

export type Verdict = { kind: 'right'; san: string; fen: string; uci: string } | { kind: 'wrong'; san: string } | { kind: 'impossible' }
/** Judges two tapped squares in the imagined position. */
export function judge(t: Task, from: string, to: string): Verdict {
  const c = new Chess(t.fens.at(-1)!)
  const hit = c.moves({ verbose: true }).filter((m) => m.from === from && m.to === to)
  if (!hit.length) return { kind: 'impossible' }
  const promotion = t.answer.startsWith(from + to) ? t.answer[4] : 'q'
  const m = c.move({ from, to, promotion })
  return t.answer.startsWith(from + to) || c.isCheckmate() ? { kind: 'right', san: m.san, fen: c.fen(), uci: uciOf(m) } : { kind: 'wrong', san: m.san }
}
export const holds = (t: Task, square: string) => new Chess(t.fens.at(-1)!).get(square as 'a1')?.color === t.side[0]

/** Three clean answers in a row lead one move further, two misses in a row lead one back. `run` holds the answers at this level. */
export function step(level: Level, run: boolean[]): Level {
  if (run.length >= 3 && run.slice(-3).every(Boolean) && level < 4) return (level + 1) as Level
  if (run.length >= 2 && run.slice(-2).every((x) => !x) && level > 2) return (level - 1) as Level
  return level
}
/** The furthest level this player has worked on. */
export const reached = (cards: { line_id: string }[]): Level => LEVELS.findLast((l) => cards.some((c) => c.line_id === `ahead-${l}`)) ?? 2
