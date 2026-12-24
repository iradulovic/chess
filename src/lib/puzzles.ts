import { data } from './api'

export type Puzzle = { id: string; fen: string; moves: string[]; rating: number; themes: string[] }
type Raw = [string, string, string, number, string]
const unpack = (r: Raw): Puzzle => ({ id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: r[4].split(' ') })
const bucket = (r: number) => Math.max(500, Math.min(2400, Math.floor(r / 100) * 100))

export async function around(rating: number, spread = 1): Promise<Puzzle[]> {
  const mid = bucket(rating)
  const wanted = new Set<number>()
  for (let i = -spread; i <= spread; i++) wanted.add(bucket(mid + i * 100))
  return (await Promise.all([...wanted].map((b) => data<Raw[]>(`puzzles/${b}.json`)))).flat().map(unpack)
}
/** The same puzzle all day for a given strength. */
export async function daily(rating: number, day: string): Promise<Puzzle> {
  const list = await around(rating, 0)
  let h = 7
  for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return list[h % list.length]!
}
export async function nextPuzzle(rating: number, seen: Set<string>, themes: string[] | null): Promise<Puzzle | null> {
  for (const spread of [1, 3, 6]) {
    const pool = (await around(rating, spread)).filter((p) => !seen.has(p.id) && (!themes || p.themes.some((t) => themes.includes(t))))
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)]!
  }
  return null
}
export const THEMES: Record<string, string> = {
  mateIn1: 'Mate in one', mateIn2: 'Mate in two', mateIn3: 'Mate in three', fork: 'Fork', pin: 'Pin', skewer: 'Skewer', sacrifice: 'Sacrifice',
  discoveredAttack: 'Discovered attack', doubleCheck: 'Double check', deflection: 'Deflection', attraction: 'Attraction', clearance: 'Clearance',
  intermezzo: 'In-between move', hangingPiece: 'Hanging piece', trappedPiece: 'Trapped piece', backRankMate: 'Back rank mate',
  kingsideAttack: 'Kingside attack', exposedKing: 'Exposed king', advancedPawn: 'Advanced pawn', promotion: 'Promotion', defensiveMove: 'Defence',
  quietMove: 'Quiet move', zugzwang: 'Zugzwang', endgame: 'Endgame', rookEndgame: 'Rook endgame', pawnEndgame: 'Pawn endgame', bishopEndgame: 'Bishop endgame', advantage: 'Winning an advantage',
}
