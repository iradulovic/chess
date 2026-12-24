import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { Context } from 'hono'

export type User = { id: string; name: string; google_sub: string | null; mentor: string | null }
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
  return c.env.DB.prepare(`SELECT u.id, u.name, u.google_sub, u.mentor FROM sessions s JOIN users u ON u.id = s.user_id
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

export async function endSession(c: AppContext) {
  const token = getCookie(c, COOKIE)
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
  deleteCookie(c, COOKIE, { path: '/' })
}

export const googleReady = (env: Env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
const redirectUri = (c: AppContext) => new URL('/api/auth/google/callback', c.req.url).href

export async function googleStart(c: AppContext) {
  if (!googleReady(c.env)) return c.redirect('/settings?signin=off')
  const state = randomToken(16)
  const verifier = randomToken(32)
  setCookie(c, 'oauth', `${state}.${verifier}`, cookieOptions(c, 600))
  const back = c.req.query('back') ?? '/'
  setCookie(c, 'oauth_back', /^\/(?![/\\])/.test(back) ? back : '/', cookieOptions(c, 600))
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(c), response_type: 'code',
    scope: 'openid profile', state, code_challenge: await sha256(verifier), code_challenge_method: 'S256',
  }).toString()
  return c.redirect(url.href)
}

export async function googleCallback(c: AppContext) {
  const [state, verifier] = (getCookie(c, 'oauth') ?? '').split('.')
  const back = getCookie(c, 'oauth_back') ?? '/'
  deleteCookie(c, 'oauth', { path: '/' })
  deleteCookie(c, 'oauth_back', { path: '/' })
  const code = c.req.query('code')
  if (!code || !state || state !== c.req.query('state') || !googleReady(c.env)) return c.redirect('/settings?signin=failed')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code, client_id: c.env.GOOGLE_CLIENT_ID!, client_secret: c.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(c), grant_type: 'authorization_code', code_verifier: verifier!,
    }),
  })
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'google_token_failed', status: res.status }))
    return c.redirect('/settings?signin=failed')
  }
  // The token comes straight from Google over TLS, so its claims can be read without checking the signature again.
  const { id_token } = await res.json<{ id_token: string }>()
  const bytes = Uint8Array.from(atob(id_token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0))
  const claims = JSON.parse(new TextDecoder().decode(bytes)) as { sub: string; aud: string; iss: string; exp: number; given_name?: string; name?: string }
  if (claims.aud !== c.env.GOOGLE_CLIENT_ID || !/^(https:\/\/)?accounts\.google\.com$/.test(claims.iss) || claims.exp * 1000 < Date.now()) {
    return c.redirect('/settings?signin=failed')
  }
  await signInAs(c, claims.sub, cleanName(claims.given_name ?? claims.name ?? '') || 'Player')
  return c.redirect(back)
}

/** A guest who signs in keeps everything: the guest record becomes the account, or is folded into the existing one. */
export async function signInAs(c: AppContext, sub: string, name: string) {
  const db = c.env.DB
  const current = await readUser(c)
  const account = await db.prepare('SELECT id FROM users WHERE google_sub = ?').bind(sub).first<{ id: string }>()
  if (account) {
    if (current && !current.google_sub && current.id !== account.id) await mergeInto(c.env, current.id, account.id)
    await endSession(c)
    await startSession(c, account.id)
  } else if (current && !current.google_sub) {
    await db.prepare(`UPDATE users SET google_sub = ?1, name = CASE WHEN name LIKE 'Guest %' THEN ?2 ELSE name END WHERE id = ?3`)
      .bind(sub, name, current.id).run()
  } else {
    const id = crypto.randomUUID()
    await db.prepare('INSERT INTO users (id, name, google_sub, created_at) VALUES (?, ?, ?, ?)').bind(id, name, sub, Date.now()).run()
    await endSession(c)
    await startSession(c, id)
  }
}

async function mergeInto(env: Env, from: string, to: string) {
  const db = env.DB
  const open = await db.prepare(`SELECT id FROM games WHERE kind = 'friend' AND status != 'done' AND (white_id = ?1 OR black_id = ?1)`)
    .bind(from).all<{ id: string }>()
  await Promise.all(open.results.map((g) => env.ROOMS.getByName(g.id).reseat(from, to)))
  await db.batch([
    db.prepare('UPDATE games SET white_id = ?2 WHERE white_id = ?1').bind(from, to),
    db.prepare('UPDATE games SET black_id = ?2 WHERE black_id = ?1').bind(from, to),
    db.prepare('UPDATE games SET turn_id = ?2 WHERE turn_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE reviews SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE puzzle_attempts SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE cards SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    db.prepare('UPDATE OR IGNORE days SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
    // Ratings only carry over where the account has none yet.
    db.prepare(`UPDATE rating_history SET user_id = ?2 WHERE user_id = ?1
      AND kind NOT IN (SELECT kind FROM ratings WHERE user_id = ?2)`).bind(from, to),
    db.prepare('UPDATE OR IGNORE ratings SET user_id = ?2 WHERE user_id = ?1').bind(from, to),
  ])
}

export const cleanName = (s: string) => s.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24)
