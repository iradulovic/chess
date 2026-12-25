import { Chess } from 'chess.js'
import type { Analyse, Line } from './bot.ts'
import { material, parts, type Step } from './chess.ts'
import { winChance } from './review.ts'

export type Hint = { fen: string; uci: string; text: string }
const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
/** The same position, whatever the move counters say. */
const place = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
const after = (fen: string, uci: string) => { const c = new Chess(fen); c.move(parts(uci)); return c }

/** The best move now, and what it is for. */
export async function findHint(list: Step[], analyse: Analyse): Promise<Hint> {
  const fen = list.at(-1)!.fen
  const been = new Set(list.map((s) => place(s.fen)))
  const repeats = (l: Line) => been.has(place(after(fen, l.uci).fen()))
  let best = (await analyse(fen, { depth: 16, movetime: 1200 }))[0]!
  // The engine does not know the game so far. When ahead, going back to an old position only walks into a draw.
  if (best.cp > 100 && repeats(best)) {
    const lines = await analyse(fen, { depth: 14, movetime: 1200, multipv: 6 })
    best = lines.find((l) => !repeats(l) && winChance(best.cp) - winChance(l.cp) < 7) ?? best
  }
  return { fen, uci: best.uci, text: why(fen, best) }
}

/** Only says what can be checked on the board or in the engine's line. */
export function why(fen: string, l: Line): string {
  const c = new Chess(fen)
  const me = c.turn(), them = me === 'w' ? 'b' : 'w'
  const inCheck = c.inCheck()
  const m = c.move(parts(l.uci))
  const attacked = !inCheck && new Chess(fen).isAttacked(m.from, them) && m.piece !== 'k' && m.piece !== 'p'
  if (c.isCheckmate()) return `${m.san} is checkmate!`
  const line = new Chess(fen)
  const sans: string[] = []
  for (const u of l.pv.slice(0, 5)) { try { sans.push(line.move(parts(u)).san) } catch { break } }
  const gain = (material(line.fen()) - material(fen)) * (me === 'w' ? 1 : -1)
  const idea = l.mate && l.mate > 0 ? `starts a forced checkmate in ${l.mate}`
    : gain >= 2 ? (m.captured ? `takes the ${NAMES[m.captured]} and wins material` : 'wins material')
    : attacked && !m.captured && !c.isAttacked(m.to, them) ? `brings your attacked ${NAMES[m.piece]} to safety`
    : m.isKingsideCastle() || m.isQueensideCastle() ? 'puts your king in safety and brings a rook into the game'
    : inCheck ? 'is the best way out of check'
    : l.cp < -300 ? 'is the toughest defence in a difficult position'
    : 'is the strongest move here'
  // A good move often only works with the next one.
  const next = sans[1] && sans[2] ? ` If ${sans[1]}, go on with ${sans[2]}.` : ''
  return `${m.san} ${idea}.${next}`
}
