import { START, rate, rest, type Rating } from '../shared/glicko'
import type { GameRow, RatingKind, Result } from '../shared/types'

/** A game against the computer that is given up before this many moves by both sides together does not count for rating. */
export const GIVEN_UP_PLIES = 10

export async function getRating(db: D1Database, userId: string, kind: RatingKind, now = Date.now()): Promise<Rating> {
  const row = await db.prepare('SELECT rating, rd, vol, updated_at FROM ratings WHERE user_id = ? AND kind = ?')
    .bind(userId, kind).first<Rating & { updated_at: number }>()
  if (!row) return { ...START }
  return rest({ rating: row.rating, rd: row.rd, vol: row.vol }, now - row.updated_at)
}

export function saveRating(db: D1Database, userId: string, kind: RatingKind, r: Rating, now: number): D1PreparedStatement[] {
  return [
    db.prepare(`INSERT INTO ratings (user_id, kind, rating, rd, vol, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT (user_id, kind) DO UPDATE SET rating = ?3, rd = ?4, vol = ?5, updated_at = ?6`)
      .bind(userId, kind, r.rating, r.rd, r.vol, now),
    db.prepare('INSERT INTO rating_history (user_id, kind, at, rating, rd) VALUES (?, ?, ?, ?, ?)')
      .bind(userId, kind, now, r.rating, r.rd),
  ]
}

export const scoreFor = (result: Result, color: 'white' | 'black') =>
  result === '1/2-1/2' ? 0.5 : (result === '1-0') === (color === 'white') ? 1 : 0

export function markDay(db: D1Database, userId: string, day: string): D1PreparedStatement {
  return db.prepare('INSERT OR IGNORE INTO days (user_id, day) VALUES (?, ?)').bind(userId, day)
}

/** Both ratings of a finished friend game, computed from the ratings before it. */
export async function settleFriendGame(
  db: D1Database,
  g: { id: string; white: string; black: string; result: Result; reason: string; moves: string; rated: boolean; opening: string | null },
): Promise<{ white: number; black: number } | null> {
  const now = Date.now()
  const row = await db.prepare('SELECT status, white_diff, black_diff FROM games WHERE id = ?').bind(g.id)
    .first<Pick<GameRow, 'status' | 'white_diff' | 'black_diff'>>()
  // Already settled by an earlier attempt whose answer got lost.
  if (row?.status === 'done') return row.white_diff === null ? null : { white: row.white_diff, black: row.black_diff ?? 0 }
  const batch: D1PreparedStatement[] = []
  let diff: { white: number; black: number } | null = null
  if (g.rated) {
    const [w, b] = await Promise.all([getRating(db, g.white, 'friend', now), getRating(db, g.black, 'friend', now)])
    const w2 = rate(w, b, scoreFor(g.result, 'white'))
    const b2 = rate(b, w, scoreFor(g.result, 'black'))
    diff = { white: w2.rating - w.rating, black: b2.rating - b.rating }
    batch.push(...saveRating(db, g.white, 'friend', w2, now), ...saveRating(db, g.black, 'friend', b2, now))
  }
  const day = new Date(now).toISOString().slice(0, 10)
  batch.push(
    db.prepare(`UPDATE games SET status = 'done', result = ?, reason = ?, moves = ?, rated = ?, turn_id = NULL,
      white_diff = ?, black_diff = ?, opening = ?, updated_at = ? WHERE id = ?`)
      .bind(g.result, g.reason, g.moves, g.rated ? 1 : 0, diff?.white ?? null, diff?.black ?? null, g.opening, now, g.id),
    markDay(db, g.white, day),
    markDay(db, g.black, day),
  )
  await db.batch(batch)
  return diff
}
