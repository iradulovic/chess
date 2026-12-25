import { Hono } from 'hono'
import { Chess } from 'chess.js'
import { LEVELS } from '../shared/levels'
import { rate } from '../shared/glicko'
import type { Clock, Color, GameRow, Me, RatingKind, Reason, Result, Seat } from '../shared/types'
import { claim, cleanName, endSession, loginOf, readUser, renewLine, signIn, startSession, type User } from './auth'
import { getRating, GIVEN_UP_PLIES, markDay, saveRating, scoreFor } from './db'

import type { Visitor } from './lobby'

export { GameRoom } from './game-room'
export { Lobby } from './lobby'

const app = new Hono<{ Bindings: Env; Variables: { user: User | null } }>()
const MENTORS = new Set(['morphy', 'capablanca', 'alekhine', 'tal', 'petrosian', 'fischer', 'karpov', 'kasparov', 'polgar', 'carlsen'])
const REASONS = new Set<Reason>(['checkmate', 'resign', 'time', 'stalemate', 'repetition', 'material', 'fifty'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** Days until an opening line comes back, by how many times in a row it went well. */
const STEPS = [0, 1, 3, 7, 16, 35, 80]

class Bad extends Error { constructor(message: string, readonly status: 400 | 401 | 404 | 413 | 429 = 400) { super(message) } }
app.onError((e, c) => {
  if (e instanceof Bad) return c.json({ error: e.message }, e.status)
  console.error(JSON.stringify({ event: 'request_failed', path: c.req.path, error: String(e) }))
  return c.json({ error: 'Something went wrong on the server. Try again in a moment.' }, 500)
})

app.use('/api/*', async (c, next) => {
  const socket = c.req.header('Upgrade') === 'websocket'
  if (c.req.method !== 'GET' || socket) {
    const origin = c.req.header('Origin')
    if (origin && origin !== new URL(c.req.url).origin) throw new Bad('Wrong origin.')
  }
  const user = await readUser(c)
  c.set('user', user)
  if (c.req.method !== 'GET' && user && !(await c.env.WRITE_LIMIT.limit({ key: user.id })).success) throw new Bad('That was a lot at once. Wait a minute.', 429)
  await next()
  c.header('Cache-Control', 'no-store')
})

const need = (u: User | null): User => { if (!u) throw new Bad('No player yet.', 401); return u }
async function body<T>(c: { req: { header(n: string): string | undefined; json(): Promise<unknown> } }, max = 20_000): Promise<Partial<T>> {
  if (+(c.req.header('Content-Length') ?? 0) > max) throw new Bad('Too large.', 413)
  try { return (await c.req.json()) as Partial<T> } catch { throw new Bad('Could not read the request.') }
}
/** The player's own calendar day, accepted only if it is plausible. */
function day(input: unknown): string {
  const now = Date.now()
  if (typeof input === 'string' && /^\d{4}-\d\d-\d\d$/.test(input) && Math.abs(Date.parse(input) + 43_200_000 - now) < 129_600_000) return input
  return new Date(now).toISOString().slice(0, 10)
}
const text = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : null)

export function streakFrom(days: string[], today: string): { streak: number; today: boolean } {
  const set = new Set(days)
  const back = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10)
  let at = set.has(today) ? today : back(today)
  let streak = 0
  while (set.has(at)) { streak++; at = back(at) }
  return { streak, today: set.has(today) }
}

async function me(db: D1Database, user: User | null, today: string): Promise<Me> {
  if (!user) return { user: null, played: false, ratings: {}, streak: 0, today: false }
  const [ratings, days, played] = await db.batch<{ kind: RatingKind; rating: number; rd: number; day: string }>([
    db.prepare('SELECT kind, rating, rd FROM ratings WHERE user_id = ?').bind(user.id),
    db.prepare('SELECT day FROM days WHERE user_id = ? ORDER BY day DESC LIMIT 400').bind(user.id),
    db.prepare(`SELECT 1 FROM games WHERE (white_id = ?1 OR black_id = ?1) AND kind = 'bot' LIMIT 1`).bind(user.id),
  ])
  return {
    user: { id: user.id, name: user.name, guest: !user.login, mentor: user.mentor, hidden: Boolean(user.hidden) },
    played: played!.results.length > 0,
    ratings: Object.fromEntries(ratings!.results.map((r) => [r.kind, { rating: r.rating, rd: r.rd }])),
    ...streakFrom(days!.results.map((d) => d.day), today),
  }
}

app.get('/api/me', async (c) => c.json(await me(c.env.DB, c.get('user'), day(c.req.query('day')))))
app.post('/api/session', async (c) => {
  const known = c.get('user')
  if (known) return c.json(await me(c.env.DB, known, day(null)))
  if (!(await c.env.NEW_PLAYER_LIMIT.limit({ key: c.req.header('CF-Connecting-IP') ?? 'local' })).success) throw new Bad('Too many new players from here. Wait a minute.', 429)
  const id = crypto.randomUUID()
  const name = `Guest ${1000 + (crypto.getRandomValues(new Uint16Array(1))[0]! % 9000)}`
  await c.env.DB.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').bind(id, name, Date.now()).run()
  await startSession(c, id)
  return c.json({ user: { id, name, guest: true, mentor: null, hidden: false }, played: false, ratings: {}, streak: 0, today: false } satisfies Me)
})
function username(input: unknown): string {
  const name = cleanName(String(input ?? ''))
  if (name.length < 2) throw new Bad('Pick a name with at least two characters.')
  if (/^(guest|computer|deleted player)/i.test(name.normalize('NFKC'))) throw new Bad('That name is reserved. Try another.')
  return name
}
app.patch('/api/me', async (c) => {
  const user = need(c.get('user'))
  const b = await body<{ name: string; mentor: string | null; hidden: boolean }>(c)
  if (typeof b.hidden === 'boolean') await c.env.DB.prepare('UPDATE users SET hidden = ? WHERE id = ?').bind(b.hidden ? 1 : 0, user.id).run()
  if (b.name !== undefined) {
    const name = cleanName(String(b.name))
    if (user.login) {
      // For an account the name is also what they sign in with.
      const done = await c.env.DB.prepare('UPDATE OR IGNORE users SET name = ?, login = ? WHERE id = ?').bind(username(name), loginOf(name), user.id).run()
      if (!done.meta.changes) throw new Bad('Someone already has that name. Try another.')
    } else {
      if (!name) throw new Bad('Enter a name.')
      await c.env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run()
    }
  }
  if (b.mentor !== undefined) {
    if (b.mentor !== null && !MENTORS.has(b.mentor)) throw new Bad('Unknown player style.')
    await c.env.DB.prepare('UPDATE users SET mentor = ? WHERE id = ?').bind(b.mentor, user.id).run()
  }
  return c.json({ ok: true })
})
app.delete('/api/me', async (c) => {
  const user = need(c.get('user'))
  const db = c.env.DB
  await db.batch([
    db.prepare(`DELETE FROM games WHERE kind = 'bot' AND (white_id = ?1 OR black_id = ?1)`).bind(user.id),
    db.prepare(`UPDATE games SET white_id = NULL, white_name = 'Deleted player' WHERE white_id = ?`).bind(user.id),
    db.prepare(`UPDATE games SET black_id = NULL, black_name = 'Deleted player' WHERE black_id = ?`).bind(user.id),
    ...['sessions', 'ratings', 'rating_history', 'reviews', 'puzzle_attempts', 'cards', 'days'].map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(user.id)),
    db.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ])
  await endSession(c)
  return c.json({ ok: true })
})
app.post('/api/account', async (c) => {
  const user = need(c.get('user'))
  if (user.login) throw new Bad('You already have a username.')
  const line = await claim(c.env.DB, user, username((await body<{ name: string }>(c)).name))
  if (!line) throw new Bad('Someone already has that name. Try another.')
  return c.json({ line })
})
app.post('/api/account/line', async (c) => {
  const user = need(c.get('user'))
  if (!user.login) throw new Bad('Pick a username first.')
  return c.json({ line: await renewLine(c, user) })
})
app.post('/api/signin', async (c) => {
  if (!(await c.env.NEW_PLAYER_LIMIT.limit({ key: `signin:${c.req.header('CF-Connecting-IP') ?? 'local'}` })).success) throw new Bad('Too many tries from here. Wait a minute.', 429)
  const b = await body<{ name: string; line: string; keep: boolean }>(c)
  const out = await signIn(c, cleanName(String(b.name ?? '')), String(b.line ?? '').slice(0, 200), b.keep !== false)
  if (out === 'wait') throw new Bad('Too many wrong tries. Wait 15 minutes, then try again.', 429)
  if (out === 'wrong') throw new Bad('That name and line do not belong together. Check both.')
  return c.json({ ok: true })
})
app.post('/api/logout', async (c) => { await endSession(c); return c.json({ ok: true }) })

// --- games against the computer
type BotGame = { id: string; moves: string[]; color: Color; level: number; mentor: string | null; ended: Reason; casual: boolean; opening: string; clock: Clock; day: string }

/** Replays the moves and works out who won. `ended` only matters for endings the board cannot show. */
export function judge(moves: string[], color: Color, ended: Reason): { result: Result; reason: Reason } {
  const chess = new Chess()
  try {
    for (const m of moves) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
  } catch { throw new Bad('That game contains an illegal move.') }
  const turn: Color = chess.turn() === 'w' ? 'white' : 'black'
  if (chess.isCheckmate()) return { result: turn === 'white' ? '0-1' : '1-0', reason: 'checkmate' }
  if (chess.isStalemate()) return { result: '1/2-1/2', reason: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'material' }
  if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'repetition' }
  if (chess.isDraw()) return { result: '1/2-1/2', reason: 'fifty' }
  // The computer never resigns or runs out of time, so it is always the player who did.
  if (ended === 'resign' || ended === 'time') return { result: color === 'white' ? '0-1' : '1-0', reason: ended }
  throw new Bad('That game is not finished.')
}

app.post('/api/games/bot', async (c) => {
  const user = need(c.get('user'))
  const b = await body<BotGame>(c)
  const level = LEVELS.find((l) => l.id === b.level)
  if (!b.id || !UUID.test(b.id) || !level || (b.color !== 'white' && b.color !== 'black') || !REASONS.has(b.ended!)
    || !Array.isArray(b.moves) || b.moves.length > 700 || !b.moves.every((m) => typeof m === 'string' && /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(m))) throw new Bad('That game could not be saved.')
  const db = c.env.DB
  const existing = await db.prepare('SELECT white_diff, black_diff, result, reason, rated FROM games WHERE id = ?').bind(b.id)
    .first<Pick<GameRow, 'white_diff' | 'black_diff' | 'result' | 'reason' | 'rated'>>()
  if (existing) return c.json({ result: existing.result, reason: existing.reason, rated: Boolean(existing.rated), diff: existing.white_diff ?? existing.black_diff })
  const { result, reason } = judge(b.moves, b.color, b.ended!)
  const mentor = b.mentor && MENTORS.has(b.mentor) ? b.mentor : null
  const rated = !b.casual && (b.moves.length >= GIVEN_UP_PLIES || (reason !== 'resign' && reason !== 'time'))
  const now = Date.now()
  const batch: D1PreparedStatement[] = []
  let diff: number | null = null
  if (rated) {
    const before = await getRating(db, user.id, 'bot', now)
    const after = rate(before, { rating: level.rating, rd: 60 }, scoreFor(result, b.color))
    diff = after.rating - before.rating
    batch.push(...saveRating(db, user.id, 'bot', after, now))
  }
  const white = b.color === 'white'
  const bot = `Computer: ${level.name}`
  batch.unshift(db.prepare(`INSERT INTO games (id, kind, status, white_id, black_id, white_name, black_name, level, mentor, rated, clock, moves, result, reason, opening, white_diff, black_diff, created_at, updated_at)
    VALUES (?, 'bot', 'done', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(b.id, white ? user.id : null, white ? null : user.id, white ? user.name : bot, white ? bot : user.name, level.id, mentor,
      rated ? 1 : 0, JSON.stringify(b.clock ?? { kind: 'none' }).slice(0, 80), b.moves.join(' '), result, reason, text(b.opening, 90),
      white ? diff : null, white ? null : diff, now, now))
  batch.push(markDay(db, user.id, day(b.day)))
  await db.batch(batch)
  return c.json({ result, reason, rated, diff })
})

app.get('/api/games', async (c) => {
  const user = need(c.get('user'))
  const before = Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER
  const rows = await c.env.DB.prepare(`SELECT g.*, r.accuracy, r.blunders, r.mistakes FROM games g LEFT JOIN reviews r ON r.game_id = g.id AND r.user_id = ?1
    WHERE (g.white_id = ?1 OR g.black_id = ?1) AND g.updated_at < ?2 ORDER BY g.updated_at DESC LIMIT 40`).bind(user.id, before).all<GameRow>()
  return c.json(rows.results)
})
app.get('/api/games/:id', async (c) => {
  const user = need(c.get('user'))
  const db = c.env.DB
  const id = c.req.param('id')
  const [game, review] = await Promise.all([
    db.prepare('SELECT * FROM games WHERE id = ?1 AND (white_id = ?2 OR black_id = ?2)').bind(id, user.id).first<GameRow>(),
    db.prepare('SELECT data FROM reviews WHERE game_id = ? AND user_id = ?').bind(id, user.id).first<{ data: string }>(),
  ])
  if (!game) throw new Bad('That game is not in your history.', 404)
  return c.json({ game, review: review ? JSON.parse(review.data) : null })
})
app.put('/api/games/:id/review', async (c) => {
  const user = need(c.get('user'))
  const b = await body<{ accuracy: number; blunders: number; mistakes: number; data: unknown; opening: string }>(c, 120_000)
  const id = c.req.param('id')
  const owned = await c.env.DB.prepare(`SELECT opening FROM games WHERE id = ?1 AND status = 'done' AND (white_id = ?2 OR black_id = ?2)`).bind(id, user.id).first<{ opening: string | null }>()
  if (!owned) throw new Bad('That game is not in your history.', 404)
  const data = JSON.stringify(b.data ?? null)
  const nums = [b.accuracy, b.blunders, b.mistakes]
  if (data.length > 100_000 || !nums.every((n) => typeof n === 'number' && n >= 0 && n <= 1000)) throw new Bad('That review could not be saved.')
  await c.env.DB.prepare('INSERT OR REPLACE INTO reviews (game_id, user_id, at, accuracy, blunders, mistakes, data) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, Date.now(), ...nums, data).run()
  if (!owned.opening && text(b.opening, 90)) await c.env.DB.prepare('UPDATE games SET opening = ? WHERE id = ?').bind(text(b.opening, 90), id).run()
  return c.json({ ok: true })
})

// --- practice
app.get('/api/puzzles', async (c) => {
  const rows = await c.env.DB.prepare('SELECT puzzle_id FROM puzzle_attempts WHERE user_id = ?').bind(need(c.get('user')).id).all<{ puzzle_id: string }>()
  return c.json(rows.results.map((r) => r.puzzle_id))
})
app.post('/api/puzzles', async (c) => {
  const user = need(c.get('user'))
  const b = await body<{ id: string; rating: number; ok: boolean; day: string }>(c)
  if (typeof b.id !== 'string' || !/^\w{4,8}$/.test(b.id) || typeof b.rating !== 'number' || b.rating < 400 || b.rating > 3000) throw new Bad('Unknown puzzle.')
  const db = c.env.DB
  const now = Date.now()
  const seen = await db.prepare('SELECT 1 FROM puzzle_attempts WHERE user_id = ? AND puzzle_id = ?').bind(user.id, b.id).first()
  const before = await getRating(db, user.id, 'puzzle', now)
  if (seen) return c.json({ rating: before.rating, diff: 0 })
  const after = rate(before, { rating: b.rating, rd: 80 }, b.ok ? 1 : 0)
  await db.batch([
    db.prepare('INSERT INTO puzzle_attempts (user_id, puzzle_id, ok, puzzle_rating, at) VALUES (?, ?, ?, ?, ?)').bind(user.id, b.id, b.ok ? 1 : 0, Math.round(b.rating), now),
    ...saveRating(db, user.id, 'puzzle', after, now),
    markDay(db, user.id, day(b.day)),
  ])
  return c.json({ rating: after.rating, diff: after.rating - before.rating })
})
app.get('/api/cards', async (c) => {
  const rows = await c.env.DB.prepare('SELECT line_id, step, due_at, runs FROM cards WHERE user_id = ?').bind(need(c.get('user')).id).all()
  return c.json(rows.results)
})
app.post('/api/cards', async (c) => {
  const user = need(c.get('user'))
  const b = await body<{ line: string; clean: boolean; day: string }>(c)
  if (typeof b.line !== 'string' || !/^[a-z0-9-]{2,40}$/.test(b.line)) throw new Bad('Unknown opening line.')
  const db = c.env.DB
  const now = Date.now()
  const old = await db.prepare('SELECT step, due_at FROM cards WHERE user_id = ? AND line_id = ?').bind(user.id, b.line).first<{ step: number; due_at: number }>()
  // Drilling a line again before it is due is good practice, but does not push it further away.
  const early = old && old.due_at > now
  const step = b.clean ? (early ? old.step : Math.min(STEPS.length - 1, (old?.step ?? 0) + 1)) : 0
  const due = b.clean ? (early ? old.due_at : now + STEPS[step]! * 86_400_000) : now + 600_000
  await db.batch([
    db.prepare(`INSERT INTO cards (user_id, line_id, step, due_at, runs) VALUES (?1, ?2, ?3, ?4, 1)
      ON CONFLICT (user_id, line_id) DO UPDATE SET step = ?3, due_at = ?4, runs = runs + 1`).bind(user.id, b.line, step, due),
    markDay(db, user.id, day(b.day)),
  ])
  return c.json({ step, due_at: due })
})
/** Your last games with what their reviews found, to practise the positions that went wrong. */
app.get('/api/slips', async (c) => {
  const user = need(c.get('user'))
  const [games, cards] = await c.env.DB.batch([
    // Imported reviews are stored as they came, so they may not be readable.
    c.env.DB.prepare(`SELECT g.id, CASE WHEN g.white_id = ?1 THEN 'white' ELSE 'black' END AS color, CASE WHEN g.white_id = ?1 THEN g.black_name ELSE g.white_name END AS opponent,
        g.moves, g.updated_at AS at, r.at AS reviewed_at,
        CASE WHEN json_valid(r.data) THEN json_extract(r.data, '$.moments') END AS moments, CASE WHEN json_valid(r.data) THEN json_extract(r.data, '$.evals') END AS evals
      FROM games g LEFT JOIN reviews r ON r.game_id = g.id AND r.user_id = ?1
      WHERE (g.white_id = ?1 OR g.black_id = ?1) AND g.status = 'done' ORDER BY g.updated_at DESC LIMIT 100`).bind(user.id),
    c.env.DB.prepare(`SELECT line_id, step, due_at FROM cards WHERE user_id = ? AND line_id LIKE 'own-%'`).bind(user.id),
  ])
  return c.json({ games: games!.results, cards: cards!.results })
})
app.get('/api/progress', async (c) => {
  const user = need(c.get('user'))
  const db = c.env.DB
  const [history, games, puzzles, days] = await db.batch([
    db.prepare('SELECT kind, at, rating, rd FROM (SELECT * FROM rating_history WHERE user_id = ? ORDER BY at DESC LIMIT 3000) ORDER BY at').bind(user.id),
    db.prepare(`SELECT g.id, g.kind, CASE WHEN g.white_id = ?1 THEN 'white' ELSE 'black' END AS color, g.result, g.opening, g.level, g.updated_at AS at, r.accuracy, r.blunders, r.mistakes
      FROM games g LEFT JOIN reviews r ON r.game_id = g.id AND r.user_id = ?1 WHERE (g.white_id = ?1 OR g.black_id = ?1) AND g.status = 'done' ORDER BY g.updated_at DESC LIMIT 1000`).bind(user.id),
    db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(ok), 0) AS solved FROM puzzle_attempts WHERE user_id = ?').bind(user.id),
    db.prepare('SELECT day FROM days WHERE user_id = ? ORDER BY day DESC LIMIT 200').bind(user.id),
  ])
  return c.json({ history: history!.results, games: games!.results, puzzles: puzzles!.results[0], days: (days!.results as { day: string }[]).map((d) => d.day) })
})

// --- games between friends
function parseClock(v: unknown): Clock {
  const k = v as Clock | undefined
  if (k?.kind === 'live' && [180, 300, 600, 900, 1800].includes(k.base) && [0, 2, 3, 5, 10, 20].includes(k.inc)) return { kind: 'live', base: k.base, inc: k.inc }
  if (k?.kind === 'daily' && [1, 3, 7].includes(k.days)) return { kind: 'daily', days: k.days }
  if (k?.kind === 'none') return { kind: 'none' }
  throw new Bad('Pick a time setting.')
}
const seat = (u: User): Seat => ({ id: u.id, name: u.name, guest: !u.login })
app.post('/api/friend', async (c) => {
  const user = need(c.get('user'))
  const b = await body<{ clock: Clock; color: Color | 'random'; rated: boolean }>(c)
  const clock = parseClock(b.clock)
  const color: Color = b.color === 'white' || b.color === 'black' ? b.color : crypto.getRandomValues(new Uint8Array(1))[0]! % 2 ? 'white' : 'black'
  const open = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM games WHERE kind = 'friend' AND status = 'waiting' AND (white_id = ?1 OR black_id = ?1)`).bind(user.id).first<{ n: number }>()
  if ((open?.n ?? 0) >= 20) throw new Bad('You have 20 open invitations. Cancel some first.')
  const id = crypto.randomUUID()
  await c.env.ROOMS.getByName(id).create({ id, creator: seat(user), color, clock, rated: Boolean(b.rated) && Boolean(user.login) })
  return c.json({ id })
})
app.get('/api/friend', async (c) => {
  const user = need(c.get('user'))
  const rows = await c.env.DB.prepare(`SELECT * FROM games WHERE kind = 'friend' AND status != 'done' AND (white_id = ?1 OR black_id = ?1)
    ORDER BY (turn_id = ?1) DESC, updated_at DESC LIMIT 50`).bind(user.id).all<GameRow>()
  return c.json(rows.results)
})
app.get('/api/friend/:id/ws', async (c) => {
  const user = need(c.get('user'))
  const id = c.req.param('id')
  if (!UUID.test(id)) throw new Bad('This game does not exist.', 404)
  const headers = new Headers(c.req.raw.headers)
  headers.set('x-user', encodeURIComponent(JSON.stringify(seat(user))))
  headers.delete('cookie')
  return c.env.ROOMS.getByName(id).fetch(new Request(c.req.raw, { headers }))
})

// --- who is online
app.get('/api/lobby', async (c) => {
  const user = need(c.get('user'))
  const rows = await c.env.DB.prepare(`SELECT kind, rating FROM ratings WHERE user_id = ? AND kind != 'puzzle'`).bind(user.id).all<{ kind: 'friend' | 'bot'; rating: number }>()
  const of = (k: string) => rows.results.find((r) => r.kind === k)?.rating ?? null
  const who: Visitor = { id: user.id, name: user.name, guest: !user.login, hidden: Boolean(user.hidden), friend: of('friend'), bot: of('bot') }
  const headers = new Headers(c.req.raw.headers)
  headers.set('x-visitor', encodeURIComponent(JSON.stringify(who)))
  headers.delete('cookie')
  return c.env.LOBBY.getByName('main').fetch(new Request(c.req.raw, { headers }))
})

// --- take your data with you
app.get('/api/export', async (c) => {
  const user = need(c.get('user'))
  const db = c.env.DB
  const q = (sql: string) => db.prepare(sql).bind(user.id)
  const [games, reviews, ratings, history, puzzles, cards, days] = await db.batch([
    q(`SELECT id, CASE WHEN white_id = ?1 THEN 'white' ELSE 'black' END AS color, level, mentor, rated, clock, moves, result, reason, opening, COALESCE(white_diff, black_diff) AS diff, created_at
      FROM games WHERE kind = 'bot' AND (white_id = ?1 OR black_id = ?1) ORDER BY created_at`),
    q('SELECT r.game_id, r.at, r.accuracy, r.blunders, r.mistakes, r.data FROM reviews r JOIN games g ON g.id = r.game_id WHERE r.user_id = ? AND g.kind = \'bot\''),
    q(`SELECT kind, rating, rd, vol, updated_at FROM ratings WHERE user_id = ? AND kind != 'friend'`),
    q(`SELECT kind, at, rating, rd FROM rating_history WHERE user_id = ? AND kind != 'friend' ORDER BY at`),
    q('SELECT puzzle_id, ok, puzzle_rating, at FROM puzzle_attempts WHERE user_id = ?'),
    q('SELECT line_id, step, due_at, runs FROM cards WHERE user_id = ?'),
    q('SELECT day FROM days WHERE user_id = ?'),
  ])
  c.header('Content-Disposition', 'attachment; filename="chess-progress.json"')
  return c.json({ version: 1, name: user.name, mentor: user.mentor, games: games!.results, reviews: reviews!.results, ratings: ratings!.results, history: history!.results, puzzles: puzzles!.results, cards: cards!.results, days: days!.results })
})
/** Accepts an export in pieces of at most 100 rows. Friend ratings are never importable. */
app.post('/api/import/:table', async (c) => {
  const user = need(c.get('user'))
  const db = c.env.DB
  const rows = (await body<Record<string, unknown>[]>(c, 2_000_000)) as Record<string, unknown>[]
  if (!Array.isArray(rows) || rows.length > 100) throw new Bad('That file does not look like an export from this site.')
  const str = (v: unknown, max: number) => { if (typeof v !== 'string' || v.length > max) throw new Bad('That file is damaged.'); return v }
  const opt = (v: unknown, max: number) => (v === null || v === undefined ? null : str(v, max))
  const num = (v: unknown, lo: number, hi: number) => { if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Bad('That file is damaged.'); return v }
  const at = (v: unknown) => num(v, 1.6e12, Date.now() + 86_400_000)
  const kind = (v: unknown) => { if (v !== 'bot' && v !== 'puzzle') throw new Bad('That file is damaged.'); return v }
  const make: Record<string, (r: Record<string, unknown>) => D1PreparedStatement> = {
    games: (r) => {
      const w = r.color === 'white'
      const bot = `Computer: ${LEVELS.find((l) => l.id === r.level)?.name ?? 'unknown'}`
      const result = str(r.result, 7), diff = r.diff === null ? null : num(r.diff, -3000, 3000)
      return db.prepare(`INSERT OR IGNORE INTO games (id, kind, status, white_id, black_id, white_name, black_name, level, mentor, rated, clock, moves, result, reason, opening, white_diff, black_diff, created_at, updated_at)
        VALUES (?, 'bot', 'done', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(str(r.id, 36), w ? user.id : null, w ? null : user.id, w ? user.name : bot, w ? bot : user.name, num(r.level, 1, 8), opt(r.mentor, 20), num(r.rated, 0, 1),
          opt(r.clock, 80), str(r.moves, 4000), result, str(r.reason, 20), opt(r.opening, 90), w ? diff : null, w ? null : diff, at(r.created_at), at(r.created_at))
    },
    reviews: (r) => db.prepare(`INSERT OR IGNORE INTO reviews (game_id, user_id, at, accuracy, blunders, mistakes, data)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE EXISTS (SELECT 1 FROM games WHERE id = ?1 AND (white_id = ?2 OR black_id = ?2))`)
      .bind(str(r.game_id, 36), user.id, at(r.at), num(r.accuracy, 0, 100), num(r.blunders, 0, 400), num(r.mistakes, 0, 400), str(r.data, 100_000)),
    history: (r) => db.prepare(`INSERT INTO rating_history (user_id, kind, at, rating, rd) SELECT ?1, ?2, ?3, ?4, ?5
        WHERE NOT EXISTS (SELECT 1 FROM ratings WHERE user_id = ?1 AND kind = ?2)`).bind(user.id, kind(r.kind), at(r.at), num(r.rating, 100, 3200), num(r.rd, 0, 350)),
    ratings: (r) => db.prepare('INSERT OR IGNORE INTO ratings (user_id, kind, rating, rd, vol, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(user.id, kind(r.kind), num(r.rating, 100, 3200), num(r.rd, 0, 350), num(r.vol, 0, 1), at(r.updated_at)),
    puzzles: (r) => db.prepare('INSERT OR IGNORE INTO puzzle_attempts (user_id, puzzle_id, ok, puzzle_rating, at) VALUES (?, ?, ?, ?, ?)')
      .bind(user.id, str(r.puzzle_id, 8), num(r.ok, 0, 1), num(r.puzzle_rating, 400, 3000), at(r.at)),
    cards: (r) => db.prepare('INSERT OR IGNORE INTO cards (user_id, line_id, step, due_at, runs) VALUES (?, ?, ?, ?, ?)')
      .bind(user.id, str(r.line_id, 40), num(r.step, 0, 6), num(r.due_at, 1.6e12, 4e12), num(r.runs, 0, 1e6)),
    days: (r) => db.prepare('INSERT OR IGNORE INTO days (user_id, day) VALUES (?, ?)').bind(user.id, str(r.day, 10)),
  }
  const f = make[c.req.param('table')]
  if (!f) throw new Bad('Unknown data.', 404)
  if (rows.length) await db.batch(rows.map(f))
  return c.json({ ok: true })
})
app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))

export default app
