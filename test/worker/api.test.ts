import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env, exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ClientMsg, Me, ServerMsg } from '../../shared/types'
import { judge, streakFrom } from '../../worker/index'

const O = 'https://chess.test'
let ip = 0
class Player {
  cookie = ''
  id = ''
  async call<T = any>(path: string, method = 'GET', body?: unknown): Promise<{ status: number; json: T }> {
    const r = await exports.default.fetch(O + path, { method, headers: { Origin: O, Cookie: this.cookie, 'CF-Connecting-IP': `10.0.0.${ip}` }, ...(body !== undefined && { body: JSON.stringify(body) }) })
    const set = r.headers.get('Set-Cookie')
    if (set) this.cookie = set.split(';')[0]!
    return { status: r.status, json: (await r.json()) as T }
  }
  static async join(name: string, account = true) {
    ip++
    const p = new Player()
    await p.call('/api/session', 'POST')
    p.id = (await p.call<Me>('/api/me')).json.user!.id
    await p.call('/api/me', 'PATCH', { name })
    if (account) await env.DB.prepare('UPDATE users SET google_sub = ? WHERE id = ?').bind(`g-${p.id}`, p.id).run()
    return p
  }
  async sit(id: string) {
    const r = await exports.default.fetch(`${O}/api/friend/${id}/ws`, { headers: { Upgrade: 'websocket', Origin: O, Cookie: this.cookie } })
    if (r.status !== 101) throw new Error(`no socket: ${r.status}`)
    return new Seat(r.webSocket!)
  }
}
class Seat {
  last: Extract<ServerMsg, { t: 'state' }> | null = null
  errors: string[] = []
  constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data as string) as ServerMsg; if (m.t === 'state') this.last = m; else this.errors.push(m.message) })
    ws.accept()
  }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)) }
  async until(ok: (s: NonNullable<Seat['last']>) => boolean) {
    for (let i = 0; i < 200; i++) { if (this.last && ok(this.last)) return this.last; await new Promise((r) => setTimeout(r, 10)) }
    throw new Error(`timed out; last state ${JSON.stringify(this.last)} errors ${this.errors}`)
  }
}
const uuid = () => crypto.randomUUID()
const FOOLS = ['f2f3', 'e7e5', 'g2g4', 'd8h4']
const botGame = (over = {}) => ({ id: uuid(), moves: FOOLS, color: 'black', level: 3, mentor: null, ended: 'checkmate', casual: false, opening: 'A00 Barnes Opening', clock: { kind: 'none' }, day: '', ...over })

describe('players', () => {
  it('starts as a guest, keeps a chosen style, and can be erased', async () => {
    const p = await Player.join('Ana', false)
    expect((await p.call('/api/me', 'PATCH', { mentor: 'tal' })).status).toBe(200)
    expect((await p.call('/api/me', 'PATCH', { mentor: 'nobody' })).status).toBe(400)
    const me = (await p.call<Me>('/api/me')).json
    expect(me.user).toMatchObject({ name: 'Ana', guest: true, mentor: 'tal' })
    await p.call('/api/games/bot', 'POST', botGame())
    await p.call('/api/me', 'DELETE')
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM games WHERE black_id = ?').bind(p.id).first('n')).toBe(0)
    expect((await p.call<Me>('/api/me')).json.user).toBeNull()
  })
  it('refuses writes from other sites and without a session', async () => {
    const r = await exports.default.fetch(`${O}/api/session`, { method: 'POST', headers: { Origin: 'https://evil.test' } })
    expect(r.status).toBe(400)
    expect((await new Player().call('/api/games')).status).toBe(401)
  })
  it('counts days in a row', () => {
    expect(streakFrom(['2026-12-24', '2026-12-23', '2026-12-21'], '2026-12-24')).toEqual({ streak: 2, today: true })
    expect(streakFrom(['2026-12-23'], '2026-12-24')).toEqual({ streak: 1, today: false })
    expect(streakFrom(['2026-12-21'], '2026-12-24')).toEqual({ streak: 0, today: false })
  })
})

describe('games against the computer', () => {
  it('works out the result itself, rates it once, and lists it', async () => {
    const p = await Player.join('Bo')
    const g = botGame()
    const a = await p.call('/api/games/bot', 'POST', g)
    expect(a.json).toMatchObject({ result: '0-1', reason: 'checkmate', rated: true })
    expect(a.json.diff).toBeGreaterThan(50)
    const b = await p.call('/api/games/bot', 'POST', g)
    expect(b.json.diff).toBeCloseTo(a.json.diff)
    expect((await p.call<Me>('/api/me')).json.ratings.bot!.rating).toBeCloseTo(800 + a.json.diff)
    expect((await p.call('/api/progress')).json.games).toHaveLength(1)
  })
  it('rejects unfinished and illegal games, and leaves friendly ones unrated', async () => {
    const p = await Player.join('Cy')
    expect((await p.call('/api/games/bot', 'POST', botGame({ moves: ['e2e4'], ended: 'checkmate' }))).status).toBe(400)
    expect((await p.call('/api/games/bot', 'POST', botGame({ moves: ['e2e5'] }))).status).toBe(400)
    expect((await p.call('/api/games/bot', 'POST', botGame({ casual: true }))).json).toMatchObject({ rated: false, diff: null })
    expect(judge(['e2e4', 'e7e5'], 'white', 'resign')).toEqual({ result: '0-1', reason: 'resign' })
  })
  it('keeps reviews private to the players of the game', async () => {
    const [p, q] = [await Player.join('Di'), await Player.join('Ed')]
    const g = botGame()
    await p.call('/api/games/bot', 'POST', g)
    const review = { accuracy: 91.2, blunders: 0, mistakes: 1, data: { ok: 1 } }
    expect((await p.call(`/api/games/${g.id}/review`, 'PUT', review)).status).toBe(200)
    expect((await p.call(`/api/games/${g.id}`)).json.review).toEqual({ ok: 1 })
    expect((await q.call(`/api/games/${g.id}`)).status).toBe(404)
    expect((await q.call(`/api/games/${g.id}/review`, 'PUT', review)).status).toBe(404)
  })
})

describe('practice', () => {
  it('rates each puzzle once and spaces openings out', async () => {
    const p = await Player.join('Fi')
    const one = await p.call('/api/puzzles', 'POST', { id: '00MWz', rating: 860, ok: true })
    expect(one.json.diff).toBeGreaterThan(50)
    expect((await p.call('/api/puzzles', 'POST', { id: '00MWz', rating: 860, ok: true })).json.diff).toBe(0)
    const c = await p.call('/api/cards', 'POST', { line: 'italian', clean: true })
    expect(c.json.step).toBe(1)
    expect((await p.call('/api/cards', 'POST', { line: 'italian', clean: true })).json).toEqual(c.json)
    expect((await p.call('/api/cards', 'POST', { line: 'italian', clean: false })).json.step).toBe(0)
  })
  it('moves progress to another account without touching friend ratings', async () => {
    const [p, q] = [await Player.join('Gu'), await Player.join('Ha')]
    const g = botGame()
    await p.call('/api/games/bot', 'POST', g)
    await p.call(`/api/games/${g.id}/review`, 'PUT', { accuracy: 80, blunders: 1, mistakes: 0, data: {} })
    const out = (await p.call('/api/export')).json
    // The same database already holds this id, so import into q uses a fresh one, as another site would.
    out.games[0].id = out.reviews[0].game_id = uuid()
    for (const t of ['games', 'reviews', 'puzzles', 'cards', 'days', 'history', 'ratings']) expect((await q.call(`/api/import/${t}`, 'POST', out[t])).status, t).toBe(200)
    const [a, b] = [(await p.call<Me>('/api/me')).json, (await q.call<Me>('/api/me')).json]
    expect(b.ratings).toEqual(a.ratings)
    expect((await q.call('/api/progress')).json.games[0]).toMatchObject({ blunders: 1, result: '0-1' })
    expect((await q.call('/api/import/ratings', 'POST', [{ ...out.ratings[0], kind: 'friend' }])).status).toBe(400)
  })
})

describe('games with friends', () => {
  async function table(clock: unknown = { kind: 'none' }, guest = false) {
    const [w, b] = [await Player.join('Ivy'), await Player.join('Jo', !guest)]
    const { id } = (await w.call('/api/friend', 'POST', { clock, color: 'white', rated: true })).json
    const ws = await w.sit(id), bs = await b.sit(id)
    bs.send({ t: 'join' })
    await ws.until((s) => s.game.status === 'playing')
    return { id, w, b, ws, bs }
  }
  async function playAll(ws: Seat, bs: Seat, moves: string[]) {
    for (const [i, uci] of moves.entries()) {
      const mover = i % 2 ? bs : ws
      await mover.until((s) => s.game.moves.length === i)
      mover.send({ t: 'move', uci, ply: i })
      await ws.until((s) => s.game.moves.length === i + 1)
    }
  }
  it('plays to checkmate, rates both players once, and lands in both histories', async () => {
    const { id, w, b, ws, bs } = await table()
    await playAll(ws, bs, FOOLS)
    const end = await ws.until((s) => s.game.diff !== null)
    expect(end.game).toMatchObject({ status: 'done', result: '0-1', reason: 'checkmate' })
    expect(end.game.diff!.white).toBeLessThan(0)
    expect(end.game.diff!.black).toBeCloseTo(-end.game.diff!.white)
    // Both players see both ratings, already updated.
    expect(end.game.ratings!.white).toBeCloseTo(800 + end.game.diff!.white)
    expect(end.game.ratings!.black).toBeCloseTo(800 + end.game.diff!.black)
    expect((await b.call<Me>('/api/me')).json.ratings.friend!.rating).toBeCloseTo(800 + end.game.diff!.black)
    expect((await w.call('/api/games')).json[0]).toMatchObject({ id, status: 'done', moves: FOOLS.join(' ') })
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM rating_history WHERE user_id = ?').bind(w.id).first('n')).toBe(1)
  })
  it('refuses illegal moves, moves out of turn and a third player', async () => {
    const { id, ws, bs } = await table()
    bs.send({ t: 'move', uci: 'e7e5', ply: 0 })
    ws.send({ t: 'move', uci: 'e2e5', ply: 0 })
    ws.send({ t: 'move', uci: 'e2e4', ply: 0 })
    ws.send({ t: 'move', uci: 'd2d4', ply: 0 })
    await bs.until((s) => s.game.moves.length === 1)
    const third = await (await Player.join('Kim')).sit(id)
    third.send({ t: 'join' })
    third.send({ t: 'resign' })
    const s = await third.until(() => third.errors.length >= 2)
    expect(s.you).toBeNull()
    expect(s.game).toMatchObject({ status: 'playing', moves: ['e2e4'] })
  })
  it('is unrated when a guest plays', async () => {
    const { b, ws, bs } = await table({ kind: 'none' }, true)
    await playAll(ws, bs, FOOLS)
    const s = await ws.until((x) => x.game.status === 'done')
    expect(s.game).toMatchObject({ rated: false, diff: null })
    expect(Object.values(s.game.ratings!).filter((r) => r === null).length).toBeGreaterThan(0)
    expect((await b.call<Me>('/api/me')).json.ratings.friend).toBeUndefined()
  })
  it('loses on time through the alarm, even with nobody connected', async () => {
    const { id, ws, bs } = await table({ kind: 'live', base: 180, inc: 2 })
    await playAll(ws, bs, ['e2e4', 'e7e5'])
    const stub = env.ROOMS.getByName(id)
    ws.ws.close(); bs.ws.close()
    await runInDurableObject(stub, async (room) => { (room as unknown as { game: { movedAt: number } }).game.movedAt -= 200_000 })
    expect(await runDurableObjectAlarm(stub)).toBe(true)
    expect(await env.DB.prepare('SELECT result, reason FROM games WHERE id = ?').bind(id).first()).toEqual({ result: '0-1', reason: 'time' })
  })
  it('agrees a draw and starts a rematch with colours swapped', async () => {
    const { w, ws, bs } = await table()
    await playAll(ws, bs, ['e2e4', 'e7e5'])
    ws.send({ t: 'draw' })
    await bs.until((s) => s.game.draw === 'white')
    bs.send({ t: 'draw' })
    await ws.until((s) => s.game.result === '1/2-1/2' && s.game.diff !== null)
    bs.send({ t: 'rematch' })
    await ws.until((s) => s.game.rematch === 'black')
    ws.send({ t: 'rematch' })
    const s = await ws.until((x) => x.game.next !== null)
    const again = await (await w.sit(s.game.next!)).until(() => true)
    expect(again).toMatchObject({ you: 'black', game: { status: 'playing', rated: true } })
  })
  it('keeps the seat when a guest signs in to an existing account', async () => {
    const { id, b, ws, bs } = await table({ kind: 'daily', days: 3 }, true)
    await playAll(ws, bs, ['e2e4'])
    const account = await Player.join('Lee')
    await env.ROOMS.getByName(id).reseat(b.id, account.id)
    const seat = await account.sit(id)
    expect((await seat.until(() => true)).you).toBe('black')
  })
  it('forgets a cancelled invitation and rejects unknown games', async () => {
    const p = await Player.join('Mo')
    const { id } = (await p.call('/api/friend', 'POST', { clock: { kind: 'none' }, color: 'white' })).json
    const s = await p.sit(id)
    s.send({ t: 'abort' })
    await s.until((x) => x.game.reason === 'aborted')
    expect((await p.call('/api/friend')).json).toEqual([])
    await expect(p.sit(uuid())).rejects.toThrow('404')
    expect((await p.call('/api/friend', 'POST', { clock: { kind: 'live', base: 1, inc: 0 } })).status).toBe(400)
  })
})
