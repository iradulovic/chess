import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env, exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ClientMsg, LobbyMsg, LobbyNews, Me, ServerMsg } from '../../shared/types'
import { parseLine } from '../../shared/line'
import { judge, streakFrom } from '../../worker/index'

const O = 'https://chess.test'
let ip = 0
class Player {
  cookie = ''
  name = ''
  line = ''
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
    p.name = account ? `${name}${ip}` : name
    if (account) p.line = (await p.call('/api/account', 'POST', { name: p.name })).json.line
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
    expect(me.played).toBe(false)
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
    const ten = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1', 'g8f6', 'd2d3', 'd7d6']
    expect((await p.call<Me>('/api/me')).json.played).toBe(true)
    expect((await p.call('/api/games/bot', 'POST', botGame({ moves: ten.slice(0, 9), ended: 'resign' }))).json).toMatchObject({ rated: false, diff: null })
    expect((await p.call('/api/games/bot', 'POST', botGame({ moves: ten, ended: 'resign' }))).json).toMatchObject({ rated: true })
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
  it('hands back your own mistakes, even next to an unreadable review', async () => {
    const [p, q] = [await Player.join('Mi'), await Player.join('No')]
    const [g, h] = [botGame(), botGame()]
    for (const x of [g, h]) await p.call('/api/games/bot', 'POST', x)
    const moments = [{ ply: 3, grade: 'blunder', drop: 40, best: 'g1f3', line: ['g1f3'], why: 'x' }]
    await p.call(`/api/games/${g.id}/review`, 'PUT', { accuracy: 80, blunders: 1, mistakes: 0, data: { moments, evals: [0, 20, 30] } })
    expect((await p.call('/api/import/reviews', 'POST', [{ game_id: h.id, at: Date.now(), accuracy: 1, blunders: 0, mistakes: 0, data: '{broken' }])).status).toBe(200)
    const line = `own-${g.id.replaceAll('-', '')}-3`
    expect((await p.call('/api/cards', 'POST', { line, clean: true })).json.step).toBe(1)
    const out = (await p.call('/api/slips')).json
    expect(JSON.parse(out.games.find((x: { id: string }) => x.id === g.id).moments)).toEqual(moments)
    expect(out.games.find((x: { id: string }) => x.id === h.id)).toMatchObject({ moments: null, evals: null })
    expect(out.cards.map((x: { line_id: string }) => x.line_id)).toEqual([line])
    expect((await q.call('/api/slips')).json).toEqual({ games: [], cards: [] })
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

describe('usernames and secret lines', () => {
  const fresh = async () => Player.join('visitor', false)
  it('gives a readable line once, and never stores it in the open', async () => {
    const p = await Player.join('Nell')
    expect(parseLine(p.line)).toHaveLength(3)
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(p.id).first()
    expect(JSON.stringify(row)).not.toContain(p.line)
    expect((await p.call<Me>('/api/me')).json.user).toMatchObject({ name: p.name, guest: false })
    expect((await p.call('/api/account', 'POST', { name: 'Another' })).status).toBe(400)
  })
  it('opens the account on a new device, however the line is typed', async () => {
    const p = await Player.join('Olga')
    await p.call('/api/games/bot', 'POST', botGame())
    const q = await fresh()
    expect((await q.call('/api/signin', 'POST', { name: p.name.toUpperCase(), line: p.line.toUpperCase().replaceAll(',', ' - ') })).status).toBe(200)
    const me = (await q.call<Me>('/api/me')).json
    expect(me.user).toMatchObject({ id: p.id, guest: false })
    expect(me.ratings.bot).toBeDefined()
    // The first device stays signed in.
    expect((await p.call<Me>('/api/me')).json.user!.id).toBe(p.id)
  })
  it('stops guessing after five wrong tries, even with the right line, then opens again', async () => {
    const p = await Player.join('Pia')
    const q = await fresh()
    const wrong = p.line.startsWith('king a1') ? 'king a2, king a3, king a4' : 'king a1, king a2, king a3'
    const all = await Promise.all(Array.from({ length: 8 }, () => q.call('/api/signin', 'POST', { name: p.name, line: wrong })))
    expect(all.filter((r) => r.status === 400)).toHaveLength(5)
    expect(all.filter((r) => r.status === 429)).toHaveLength(3)
    expect((await q.call('/api/signin', 'POST', { name: p.name, line: p.line })).status).toBe(429)
    await env.DB.prepare('UPDATE users SET tried_at = tried_at - 1000000 WHERE id = ?').bind(p.id).run()
    expect((await q.call('/api/signin', 'POST', { name: p.name, line: p.line })).status).toBe(200)
  })
  it('brings guest progress along only when asked', async () => {
    const p = await Player.join('Rae')
    const mine = await fresh(), theirs = await fresh()
    for (const g of [mine, theirs]) await g.call('/api/games/bot', 'POST', botGame())
    await theirs.call('/api/signin', 'POST', { name: p.name, line: p.line, keep: false })
    expect((await p.call('/api/games')).json).toHaveLength(0)
    await mine.call('/api/signin', 'POST', { name: p.name, line: p.line, keep: true })
    expect((await p.call('/api/games')).json).toHaveLength(1)
    expect((await p.call('/api/games')).json[0].black_name).toBe(p.name)
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').bind(mine.id).first('n')).toBe(0)
  })
  it('keeps names unique, whatever the case, and protects reserved ones', async () => {
    const p = await Player.join('Sol')
    const q = await fresh()
    expect((await q.call('/api/account', 'POST', { name: p.name.toUpperCase() })).status).toBe(400)
    for (const name of ['Guest 1', 'computer: Master', 'x', '']) expect((await q.call('/api/account', 'POST', { name })).status, name).toBe(400)
    const other = await Player.join('Tom')
    expect((await other.call('/api/me', 'PATCH', { name: p.name })).status).toBe(400)
  })
  it('replaces a lost line and signs other browsers out', async () => {
    const p = await Player.join('Uma')
    const q = await fresh()
    await q.call('/api/signin', 'POST', { name: p.name, line: p.line })
    expect((await q.call<Me>('/api/me')).json.user!.id).toBe(p.id)
    const { line } = (await p.call('/api/account/line', 'POST')).json
    expect((await q.call<Me>('/api/me')).json.user).toBeNull()
    expect((await p.call<Me>('/api/me')).json.user!.id).toBe(p.id)
    const r = await fresh()
    expect((await r.call('/api/signin', 'POST', { name: p.name, line: p.line })).status).toBe(400)
    expect((await r.call('/api/signin', 'POST', { name: p.name, line })).status).toBe(200)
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
    await env.ROOMS.getByName(id).reseat(b.id, account.id, account.name)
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

describe('who is online', () => {
  class Here {
    last: Extract<LobbyNews, { t: 'lobby' }> | null = null
    notes: string[] = []
    game = ''
    constructor(readonly ws: WebSocket) {
      ws.addEventListener('message', (e) => { const m = JSON.parse(e.data as string) as LobbyNews; if (m.t === 'lobby') this.last = m; else if (m.t === 'start') this.game = m.game; else this.notes.push(m.message) })
      ws.accept()
    }
    send(m: LobbyMsg) { this.ws.send(JSON.stringify(m)) }
    async until(ok: (h: Here) => unknown) {
      for (let i = 0; i < 200; i++) { if (this.last && ok(this)) return this.last; await new Promise((r) => setTimeout(r, 10)) }
      throw new Error(`timed out ${JSON.stringify(this.last)} ${this.notes}`)
    }
    sees(id: string) { return this.last!.players.find((p) => p.id === id) }
  }
  const enter = async (p: Player) => {
    const r = await exports.default.fetch(`${O}/api/lobby`, { headers: { Upgrade: 'websocket', Origin: O, Cookie: p.cookie } })
    if (r.status !== 101) throw new Error(`no socket: ${r.status}`)
    return new Here(r.webSocket!)
  }
  const clock = { kind: 'live', base: 600, inc: 0 } as const

  it('lists players with their scores, once each, and drops them when they leave', async () => {
    const [p, q] = [await Player.join('Lia'), await Player.join('Max')]
    await p.call('/api/games/bot', 'POST', botGame())
    const a = await enter(p), a2 = await enter(p), b = await enter(q)
    await b.until((h) => h.sees(p.id) && h.sees(q.id))
    expect(b.last!.players.filter((x) => x.id === p.id)).toHaveLength(1)
    expect(b.sees(p.id)!.bot).toBeGreaterThan(800)
    expect(b.sees(p.id)!.friend).toBeNull()
    a.ws.close(1000)
    await new Promise((r) => setTimeout(r, 50))
    expect(b.sees(p.id)).toBeDefined()
    a2.ws.close(1000)
    await b.until((h) => !h.sees(p.id))
  })
  it('leaves out guests and people who hide, but lets them look', async () => {
    const guest = await Player.join('Ned', false), shy = await Player.join('Ola'), q = await Player.join('Per')
    await shy.call('/api/me', 'PATCH', { hidden: true })
    const g = await enter(guest), s = await enter(shy), b = await enter(q)
    await g.until((h) => h.sees(q.id)); await s.until((h) => h.sees(q.id)); await b.until((h) => h.sees(q.id))
    expect(b.sees(guest.id)).toBeUndefined()
    expect(b.sees(shy.id)).toBeUndefined()
    g.send({ t: 'challenge', to: q.id, clock, rated: true })
    await g.until((h) => h.notes.includes('Pick a username first.'))
  })
  it('turns an accepted challenge into one rated game for exactly these two', async () => {
    const [p, q, r] = [await Player.join('Quin'), await Player.join('Rita'), await Player.join('Sam')]
    const a = await enter(p), b = await enter(q), c = await enter(r)
    await a.until((h) => h.sees(q.id))
    a.send({ t: 'challenge', to: q.id, clock, rated: true })
    await b.until((h) => h.last!.asks.length === 1)
    expect(b.last!.asks[0]).toMatchObject({ from: p.id, rated: true, clock })
    expect(a.last!.mine!.to).toBe(q.id)
    // Somebody else cannot accept it.
    c.send({ t: 'accept', from: p.id })
    await c.until((h) => h.notes.length)
    b.send({ t: 'accept', from: p.id }); b.send({ t: 'accept', from: p.id })
    await a.until((h) => h.game); await b.until((h) => h.game)
    expect(a.game).toBe(b.game)
    expect(c.game).toBe('')
    const seat = await (await p.sit(a.game)).until(() => true)
    expect(seat).toMatchObject({ game: { status: 'playing', rated: true, clock } })
    expect([seat.game.white!.id, seat.game.black!.id].sort()).toEqual([p.id, q.id].sort())
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM games WHERE white_id IN (?1, ?2) OR black_id IN (?1, ?2)').bind(p.id, q.id).first('n')).toBe(1)
  })
  it('handles no, never mind, and people already in a game', async () => {
    const [p, q] = [await Player.join('Tea'), await Player.join('Ugo')]
    const a = await enter(p), b = await enter(q)
    await a.until((h) => h.sees(q.id))
    a.send({ t: 'challenge', to: q.id, clock, rated: false })
    await b.until((h) => h.last!.asks.length === 1)
    a.send({ t: 'cancel' })
    await b.until((h) => h.last!.asks.length === 0)
    a.send({ t: 'challenge', to: q.id, clock, rated: false })
    await a.until((h) => h.notes.some((n) => n.includes('One challenge at a time')))
    await new Promise((r) => setTimeout(r, 2100))
    a.send({ t: 'challenge', to: q.id, clock, rated: false })
    await b.until((h) => h.last!.asks.length === 1)
    b.send({ t: 'decline', from: p.id })
    await a.until((h) => h.last!.mine === null && h.notes.some((n) => n.includes('cannot play right now')))
    b.send({ t: 'busy', on: true })
    await a.until((h) => h.sees(q.id)?.busy)
    await new Promise((r) => setTimeout(r, 2100))
    a.send({ t: 'challenge', to: q.id, clock, rated: false })
    await a.until((h) => h.notes.some((n) => n.includes('is in a game')))
    // Closing the tab takes an open challenge with it.
    b.send({ t: 'busy', on: false })
    await a.until((h) => !h.sees(q.id)?.busy)
    await new Promise((r) => setTimeout(r, 2100))
    a.send({ t: 'challenge', to: q.id, clock, rated: false })
    await b.until((h) => h.last!.asks.length === 1)
    a.ws.close(1000)
    await b.until((h) => h.last!.asks.length === 0)
  }, 15_000)
  it('clears out connections that went silent', async () => {
    const p = await Player.join('Vera'), q = await Player.join('Walt')
    const a = await enter(p), b = await enter(q)
    await b.until((h) => h.sees(p.id))
    const lobby = env.LOBBY.getByName('main')
    await runInDurableObject(lobby, async (_room, state) => {
      for (const ws of state.getWebSockets()) { const x = ws.deserializeAttachment() as { who: { id: string }; since: number }; if (x.who.id === p.id) ws.serializeAttachment({ ...x, since: Date.now() - 120_000 }) }
    })
    expect(await runDurableObjectAlarm(lobby)).toBe(true)
    await b.until((h) => !h.sees(p.id))
    expect(a.last).not.toBeNull()
  })
})
