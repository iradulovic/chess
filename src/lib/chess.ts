import { Chess, type Move, type Square } from 'chess.js'
import type { Color, Reason, Result } from '../../shared/types.ts'
import { data } from './api.ts'

export const uciOf = (m: Move) => m.from + m.to + (m.promotion ?? '')
export const parts = (uci: string) => ({ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci[4] })
export const sideOf = (c: Chess): Color => (c.turn() === 'w' ? 'white' : 'black')
export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white')

export function replay(moves: string[], fen?: string): Chess {
  const c = new Chess(fen)
  for (const m of moves) /^[a-h][1-8][a-h][1-8]/.test(m) ? c.move(parts(m)) : c.move(m)
  return c
}

/** Every position of a game, for stepping through it. */
export type Step = { fen: string; san: string; uci: string }
export function steps(moves: string[], start?: string): Step[] {
  const c = new Chess(start)
  const out: Step[] = [{ fen: c.fen(), san: '', uci: '' }]
  for (const m of moves) {
    const mv = /^[a-h][1-8][a-h][1-8]/.test(m) ? c.move(parts(m)) : c.move(m)
    out.push({ fen: c.fen(), san: mv.san, uci: uciOf(mv) })
  }
  return out
}

export function ending(c: Chess): { result: Result; reason: Reason } | null {
  if (c.isCheckmate()) return { result: c.turn() === 'w' ? '0-1' : '1-0', reason: 'checkmate' }
  if (c.isStalemate()) return { result: '1/2-1/2', reason: 'stalemate' }
  if (c.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'material' }
  if (c.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'repetition' }
  if (c.isDraw()) return { result: '1/2-1/2', reason: 'fifty' }
  return null
}

const WHY: Record<Reason, string> = {
  checkmate: 'by checkmate', resign: 'by resignation', time: 'on time', stalemate: 'by stalemate', repetition: 'by repetition',
  material: 'because neither side can give mate', fifty: 'by the fifty-move rule', agreement: 'by agreement', aborted: '',
}
export function outcome(result: Result | null, reason: Reason | null, you: Color | null): string {
  if (!result) return reason === 'aborted' ? 'Game cancelled' : ''
  const why = reason ? WHY[reason] : ''
  if (result === '1/2-1/2') return `Draw ${reason === 'time' ? 'on time: the other side could not give mate' : why}`
  const winner: Color = result === '1-0' ? 'white' : 'black'
  const who = you ? (you === winner ? 'You won' : 'You lost') : `${winner === 'white' ? 'White' : 'Black'} won`
  return `${who} ${why}`
}

/** Name of the deepest known opening position reached. */
export async function openingOf(list: Step[]): Promise<string> {
  const names = await data<Record<string, string>>('openings.json')
  let name = ''
  for (const s of list.slice(1, 37)) name = names[s.fen.split(' ').slice(0, 3).join(' ')] ?? name
  return name
}
export const shortOpening = (n: string | null | undefined) => (n ? n.replace(/^[A-E]\d\d /, '') : '')

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
/** Points of material, white minus black. */
export function material(fen: string): number {
  let n = 0
  for (const ch of fen.split(' ')[0]!) { const v = VALUE[ch.toLowerCase()]; if (v) n += ch === ch.toLowerCase() ? -v : v }
  return n
}
export function pgn(tags: Record<string, string>, moves: string[], result: string): string {
  const c = replay(moves)
  for (const [k, v] of Object.entries(tags)) c.setHeader(k, v)
  c.setHeader('Result', result)
  return c.pgn()
}
