import type { GameRow } from '../../shared/types'
import { api, data } from './api'
import { bandFor, GAMES_NEEDED, matchStyles, type Match, type StyleData } from './match'
import { profileGame, type Trait } from './profile'

/** How each habit reads when you do it more, or less, than players like you. */
export const HABITS: Record<Trait, [more: string, less: string]> = {
  trades: ['You trade pieces readily', 'You keep the pieces on the board'],
  checks: ['You go after the king with checks', 'You rarely bother with checks'],
  offers: ['You let pieces hang in the air for the attack', 'You keep your pieces protected'],
  advance: ['You send your pieces deep into enemy land', 'You keep your pieces on your own side'],
  pawns: ['You play with your pawns a lot', 'You move pieces more than pawns'],
  storm: ['You push pawns at the kingside', 'You keep the kingside pawns at home'],
  early: ['You bring your pieces out fast', 'You take your time developing'],
  castle: ['You castle early', 'You leave castling for later'],
  queen: ['Your queen comes out early', 'Your queen waits for her moment'],
  long: ['You like long games', 'You like to decide games quickly'],
  kingpawn: ['You open with the king’s pawn', 'You open on the queenside'],
  mirror: ['You meet the first move head-on', 'You answer with something unbalanced'],
}
export type StyleResult = { games: number; needed: number; matches: Match[] | null }
export async function myStyle(userId: string, rating: number): Promise<StyleResult> {
  const [rows, stats] = await Promise.all([api<GameRow[]>('/api/games'), data<StyleData>('styles.json')])
  const profiles = rows.filter((g) => g.status === 'done' && g.reason !== 'aborted')
    .map((g) => profileGame(g.moves.split(' ').filter(Boolean), g.white_id === userId ? 'white' : 'black')).filter((p) => p !== null)
  return { games: profiles.length, needed: GAMES_NEEDED, matches: profiles.length >= GAMES_NEEDED ? matchStyles(profiles, stats, bandFor(rating)) : null }
}
