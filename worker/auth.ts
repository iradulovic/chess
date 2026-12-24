import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { Context } from 'hono'
import { lineText, parseLine, PIECE_NAMES, type LineStep } from '../shared/line'

export type User = { id: string; name: string; /** Null while the player is a guest. */ login: string | null; mentor: string | null; hidden: number }
export type AppContext = Context<{ Bindings: Env; Variables: { user: User | null } }>

const YEAR = 365 * 86_400
const COOKIE = 'sid'

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)))
const sha256 = async (s: string) => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

export async function readUser(c: AppContext): Promise<User | null> {
  const token = getCookie(c, COOKIE)
  if (!token) return null
  return c.env.DB.prepare(`SELECT u.id, u.name, u.login, u.mentor, u.hidden FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).bind(await sha256(token), Date.now()).first<User>()
}

const cookieOptions = (c: AppContext, maxAge: number) =>
  ({ httpOnly: true, sameSite: 'Lax', path: '/', secure: new URL(c.req.url).protocol === 'https:', maxAge }) as const

export async function startSession(c: AppContext, userId: string) {
  const token = randomToken()
  await c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, Date.now() + YEAR * 1000).run()
  setCookie(c, COOKIE, token, cookieOptions(c, YEAR))
}

async function forgetSession(c: AppContext) {
  const token = getCookie(c, COOKIE)
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
}
export async function endSession(c: AppContext) {
  await forgetSession(c)
  deleteCookie(c, COOKIE, { path: '/' })
}

/** Names are compared without case or look-alike forms, so "Ivan" and "ivan" are the same player. */
export const loginOf = (name: string) => name.normalize('NFKC').toLowerCase()
/** Evenly random below n; a plain remainder would favour small numbers. */
function below(n: number): number {
  const limit = Math.floor(2 ** 32 / n) * n
  for (;;) { const v = crypto.getRandomValues(new Uint32Array(1))[0]!; if (v < limit) return v % n }
}
function newLine(): LineStep[] {
  const line: LineStep[] = []
  while (line.length < 3) {
    const square = 'abcdefgh'[below(8)]! + (1 + below(8))
    if (line.every((s) => s.square !== square)) line.push({ piece: PIECE_NAMES[below(6)]!, square })
  }
  return line
}
/** Guessing is stopped by the limit on tries. The slow hash only keeps lines from being readable in the database. */
async function hashLine(line: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(line), 'PBKDF2', false, ['deriveBits'])
  return b64url(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 10_000 }, key, 256))
}
function same(a: string, b: string): boolean {
  const [x, y] = [new TextEncoder().encode(a), new TextEncoder().encode(b)]
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y)
}

/** Turns a guest into an account. Everything they did stays theirs. Null when the name is taken. */
export async function claim(db: D1Database, user: User, name: string): Promise<string | null> {
  const line = lineText(newLine()), salt = randomToken(16)
  const done = await db.prepare('UPDATE OR IGNORE users SET name = ?, login = ?, line_salt = ?, line_hash = ? WHERE id = ? AND login IS NULL')
    .bind(name, loginOf(name), salt, await hashLine(line, salt), user.id).run()
  return done.meta.changes ? line : null
}
/** A fresh line. Other browsers are signed out, in case the old line got into the wrong hands. */
export async function renewLine(c: AppContext, user: User): Promise<string> {
  const line = lineText(newLine()), salt = randomToken(16)
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET line_salt = ?, line_hash = ?, tries = 0 WHERE id = ?').bind(salt, await hashLine(line, salt), user.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, await sha256(getCookie(c, COOKIE)!)),
  ])
  return line
}

export const MAX_TRIES = 5
export const TRY_PAUSE = 15 * 60_000
/** `keep` folds what a guest did in this browser into the account. */
export async function signIn(c: AppContext, name: string, typed: string, keep: boolean): Promise<'ok' | 'wrong' | 'wait'> {
  const db = c.env.DB, now = Date.now(), login = loginOf(name)
  // The try is counted before the line is checked, so many requests at once cannot slip past the limit.
  const row = await db.prepare(`UPDATE users SET tries = CASE WHEN tried_at < ?2 THEN 1 ELSE tries + 1 END, tried_at = ?3
    WHERE login = ?1 AND (tries < ?4 OR tried_at < ?2) RETURNING id, name, line_salt, line_hash`)
    .bind(login, now - TRY_PAUSE, now, MAX_TRIES).first<{ id: string; name: string; line_salt: string; line_hash: string }>()
  if (!row) return (await db.prepare('SELECT 1 FROM users WHERE login = ?').bind(login).first()) ? 'wait' : 'wrong'
  const line = parseLine(typed)
  if (!line || !same(await hashLine(lineText(line), row.line_salt), row.line_hash)) return 'wrong'
  await db.prepare('UPDATE users SET tries = 0 WHERE id = ?').bind(row.id).run()
  const current = await readUser(c)
  if (current?.id === row.id) return 'ok'
  if (keep && current && !current.login) await mergeInto(c.env, current.id, row.id, row.name)
  await forgetSession(c)
  await startSession(c, row.id)
  return 'ok'
}

async function mergeInto(env: Env, from: string, to: string, name: string) {
  const db = env.DB
  const open = await db.prepare(`SELECT id FROM games WHERE kind = 'friend' AND status != 'done' AND (white_id = ?1 OR black_id = ?1)`)
    .bind(from).all<{ id: string }>()
  await Promise.all(open.results.map((g) => env.ROOMS.getByName(g.id).reseat(from, to, name)))
  await db.batch([
    db.prepare('UPDATE games SET white_id = ?2, white_name = ?3 WHERE white_id = ?1').bind(from, to, name),
    db.prepare('UPDATE games SET black_id = ?2, black_name = ?3 WHERE black_id = ?1').bind(from, to, name),
    db.prepare('UPDATE games SET turn_id = ?2 WHERE turn_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE reviews SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE puzzle_attempts SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE cards SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE days SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    // Ratings only carry over where the account has none yet.
    db.prepare(`UPDATE rating_history SET user_id = ?2 WHERE user_id = ?1
      AND kind NOT IN (SELECT kind FROM ratings WHERE user_id = ?2)`).bind(from, to),
    db.prepare('UPDATE OR IGNORE ratings SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    // Whatever the account already had stays as it was; the guest and the leftovers go.
    ...['sessions', 'ratings', 'rating_history', 'reviews', 'puzzle_attempts', 'cards', 'days'].map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(from)),
    db.prepare('DELETE FROM users WHERE id = ?').bind(from),
  ])
}

export const cleanName = (s: string) => s.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24)
