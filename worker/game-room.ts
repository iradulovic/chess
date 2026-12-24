import { DurableObject } from 'cloudflare:workers'
import { Chess } from 'chess.js'
import type { ClientMsg, Clock, Color, Reason, Result, RoomState, Seat, ServerMsg } from '../shared/types'
import { getRating, settleFriendGame } from './db'

type Stored = RoomState & { settled: boolean }
type Attachment = { user: Seat }

const DAY = 86_400_000
const INVITE_TTL = 14 * DAY
const SETTLE_RETRY = 30_000
const MAX_SOCKETS = 40

const other = (c: Color): Color => (c === 'white' ? 'black' : 'white')
const turnOf = (g: RoomState): Color => (g.moves.length % 2 ? 'black' : 'white')
const winFor = (c: Color): Result => (c === 'white' ? '1-0' : '0-1')
/** Live clocks only start once both sides have made a move. */
const ticking = (g: RoomState) => g.status === 'playing' && g.clock.kind !== 'none' && (g.clock.kind === 'daily' || g.moves.length >= 2)

export function budget(clock: Clock): number {
  if (clock.kind === 'live') return clock.base * 1000
  if (clock.kind === 'daily') return clock.days * DAY
  return 0
}

/** One friend game. It is the only authority on moves, clocks and the result. */
export class GameRoom extends DurableObject<Env> {
  private game: Stored | null = null
  private chess: Chess | null = null

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => {
      this.game = (await ctx.storage.get<Stored>('game')) ?? null
    })
  }

  async create(init: { id: string; creator: Seat; color: Color; clock: Clock; rated: boolean; opponent?: Seat }): Promise<void> {
    if (this.game) return
    const seat = { [init.color]: init.creator, [other(init.color)]: init.opponent ?? null } as { white: Seat | null; black: Seat | null }
    const now = Date.now()
    const left = budget(init.clock)
    this.game = {
      id: init.id, status: init.opponent ? 'playing' : 'waiting', clock: init.clock, rated: init.rated,
      white: seat.white, black: seat.black, creator: init.creator.id, open: init.opponent ? null : other(init.color),
      moves: [], left: { white: left, black: left }, movedAt: now, draw: null, rematch: null, next: null,
      result: null, reason: null, diff: null, createdAt: now, settled: false,
    }
    const g = this.game
    await this.readRatings()
    await this.env.DB.prepare(`INSERT OR IGNORE INTO games (id, kind, status, white_id, black_id, white_name, black_name, rated, clock, turn_id, created_at, updated_at)
      VALUES (?, 'friend', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(g.id, g.status, g.white?.id ?? null, g.black?.id ?? null, g.white?.name ?? '', g.black?.name ?? '',
        g.rated ? 1 : 0, JSON.stringify(g.clock), g.status === 'playing' ? (g.white?.id ?? null) : null, now, now).run()
    await this.save()
  }

  /** A guest signed in to an account that already existed: their seat follows them. */
  async reseat(from: string, to: string, name: string): Promise<void> {
    const g = this.game
    if (!g) return
    for (const c of ['white', 'black'] as const) if (g[c]?.id === from) g[c] = { id: to, name, guest: false }
    if (g.creator === from) g.creator = to
    // Playing yourself from two identities would be a free rating point.
    if (g.white?.id === g.black?.id) g.rated = false
    await this.readRatings()
    await this.save()
    for (const ws of this.ctx.getWebSockets()) if ((ws.deserializeAttachment() as Attachment).user.id === from) ws.close(4001, 'signed in')
  }

  async fetch(request: Request): Promise<Response> {
    if (!this.game) return Response.json({ error: 'This game does not exist.' }, { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Too many viewers', { status: 503 })
    const user = JSON.parse(decodeURIComponent(request.headers.get('x-user') ?? '')) as Seat
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ user } satisfies Attachment)
    this.broadcast()
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 300) return ws.close(1009, 'message too large')
    let msg: ClientMsg
    try { msg = JSON.parse(raw) } catch { return this.fail(ws, 'Could not read that message.') }
    const g = this.game
    if (!g) return
    const { user } = ws.deserializeAttachment() as Attachment
    const me = this.colorOf(user.id)
    // The clock may have run out between the last alarm and this message.
    if (await this.flagIfOut()) return
    if (msg.t === 'join') return this.join(ws, user)
    if (!me) return this.fail(ws, 'You are watching this game.')

    switch (msg.t) {
      case 'move': return this.move(ws, g, me, msg)
      case 'resign':
        if (g.status === 'playing') await this.finish(winFor(other(me)), 'resign')
        return
      case 'abort':
        if (g.status === 'waiting' || (g.status === 'playing' && g.moves.length < 2)) await this.abort()
        return
      case 'draw':
        if (g.status !== 'playing' || g.moves.length < 2) return
        if (g.draw === other(me)) return this.finish('1/2-1/2', 'agreement')
        g.draw = me
        break
      case 'decline':
        if (g.draw !== other(me)) return
        g.draw = null
        break
      case 'rematch':
        if (g.status !== 'done' || g.reason === 'aborted' || g.next) return
        if (g.rematch === other(me)) await this.startRematch(g)
        else g.rematch = me
        break
      default:
        return this.fail(ws, 'Unknown message.')
    }
    await this.save()
    this.broadcast()
  }

  webSocketClose() { this.broadcast() }
  webSocketError() { this.broadcast() }

  async alarm() {
    const g = this.game
    if (!g) return
    if (g.status === 'waiting') {
      if (Date.now() - g.createdAt >= INVITE_TTL) await this.abort()
      else await this.schedule()
      return
    }
    if (g.status === 'done' && !g.settled) return this.settle()
    if (!(await this.flagIfOut())) await this.schedule()
  }

  private async join(ws: WebSocket, user: Seat) {
    const g = this.game!
    if (this.colorOf(user.id)) return
    if (g.status !== 'waiting' || !g.open) return this.fail(ws, 'Someone already took this seat.')
    g[g.open] = user
    g.open = null
    g.status = 'playing'
    g.movedAt = Date.now()
    if (g.white!.guest || g.black!.guest) g.rated = false
    await this.readRatings()
    await this.env.DB.prepare(`UPDATE games SET status = 'playing', white_id = ?, black_id = ?, white_name = ?, black_name = ?, rated = ?, turn_id = ?, updated_at = ? WHERE id = ?`)
      .bind(g.white!.id, g.black!.id, g.white!.name, g.black!.name, g.rated ? 1 : 0, g.white!.id, g.movedAt, g.id).run()
    await this.save()
    this.broadcast()
  }

  private async move(ws: WebSocket, g: Stored, me: Color, msg: { uci: string; ply: number }) {
    if (g.status !== 'playing' || turnOf(g) !== me || msg.ply !== g.moves.length) return this.sendTo(ws)
    const chess = this.board(g)
    try {
      chess.move({ from: msg.uci.slice(0, 2), to: msg.uci.slice(2, 4), promotion: msg.uci[4] })
    } catch { return this.sendTo(ws) }
    const now = Date.now()
    if (g.clock.kind === 'live' && ticking(g)) g.left[me] += g.clock.inc * 1000 - (now - g.movedAt)
    if (g.clock.kind === 'daily') g.left[me] = budget(g.clock)
    g.moves.push(msg.uci)
    g.movedAt = now
    g.draw = null
    if (chess.isGameOver()) {
      const reason: Reason = chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate'
        : chess.isInsufficientMaterial() ? 'material' : chess.isThreefoldRepetition() ? 'repetition' : 'fifty'
      return this.finish(reason === 'checkmate' ? winFor(me) : '1/2-1/2', reason)
    }
    await this.save()
    this.broadcast()
    this.ctx.waitUntil(this.env.DB.prepare('UPDATE games SET turn_id = ?, updated_at = ? WHERE id = ? AND status = ?')
      .bind(g[other(me)]!.id, now, g.id, 'playing').run().catch((e) => this.log('turn_update_failed', e)))
  }

  private async flagIfOut(): Promise<boolean> {
    const g = this.game
    if (!g || !ticking(g)) return false
    const side = turnOf(g)
    if (Date.now() - g.movedAt < g.left[side]) return false
    g.left[side] = 0
    // No win on time for a side that could never give mate.
    const pieces = this.board(g).board().flat().filter((p) => p && p.color === other(side)[0] && p.type !== 'k')
    const bare = pieces.length === 0 || (pieces.length === 1 && /[bn]/.test(pieces[0]!.type))
    await this.finish(bare ? '1/2-1/2' : winFor(other(side)), 'time')
    return true
  }

  private async finish(result: Result, reason: Reason) {
    const g = this.game!
    if (ticking(g) && reason !== 'time') g.left[turnOf(g)] = Math.max(0, g.left[turnOf(g)] - (Date.now() - g.movedAt))
    Object.assign(g, { status: 'done', result, reason, draw: null, movedAt: Date.now() })
    await this.save()
    await this.settle()
  }

  /** Writes the result and ratings to D1, retrying through the alarm until it lands. */
  private async settle() {
    const g = this.game!
    try {
      g.diff = await settleFriendGame(this.env.DB, {
        id: g.id, white: g.white!.id, black: g.black!.id, result: g.result!, reason: g.reason!, moves: g.moves.join(' '), rated: g.rated, opening: null,
      })
      g.settled = true
      if (g.diff) await this.readRatings()
    } catch (e) { this.log('settle_failed', e) }
    await this.save()
    this.broadcast()
  }

  /** Shown beside the names. A game is never held up because they could not be read. */
  private async readRatings() {
    const g = this.game!
    const one = async (s: Seat | null) => (s && !s.guest ? (await getRating(this.env.DB, s.id, 'friend')).rating : null)
    try {
      const [white, black] = await Promise.all([one(g.white), one(g.black)])
      g.ratings = { white, black }
    } catch (e) { this.log('ratings_failed', e) }
  }

  private async abort() {
    const g = this.game!
    Object.assign(g, { status: 'done', result: null, reason: 'aborted', settled: true, open: null })
    await this.env.DB.prepare('DELETE FROM games WHERE id = ?').bind(g.id).run()
    await this.save()
    this.broadcast()
  }

  private async startRematch(g: Stored) {
    const id = crypto.randomUUID()
    await this.env.ROOMS.getByName(id).create({ id, creator: g.black!, color: 'white', opponent: g.white!, clock: g.clock, rated: g.rated })
    g.next = id
  }

  private board(g: RoomState): Chess {
    if (!this.chess || this.chess.history().length !== g.moves.length) {
      this.chess = new Chess()
      for (const m of g.moves) this.chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
    }
    return this.chess
  }

  private colorOf(id: string): Color | null {
    return this.game?.white?.id === id ? 'white' : this.game?.black?.id === id ? 'black' : null
  }

  private async save() {
    await this.ctx.storage.put('game', this.game)
    await this.schedule()
  }

  private async schedule() {
    const g = this.game!
    const at = g.status === 'waiting' ? g.createdAt + INVITE_TTL
      : g.status === 'done' ? (g.settled ? null : Date.now() + SETTLE_RETRY)
      : ticking(g) ? g.movedAt + g.left[turnOf(g)] : null
    if (at === null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(at)
  }

  private view(user: Seat): ServerMsg {
    const { settled: _, ...game } = this.game!
    const here = new Set(this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN).map((w) => (w.deserializeAttachment() as Attachment).user.id))
    return {
      t: 'state', you: this.colorOf(user.id), now: Date.now(), game,
      online: { white: here.has(game.white?.id ?? ''), black: here.has(game.black?.id ?? '') },
    }
  }
  private sendTo(ws: WebSocket) {
    try { ws.send(JSON.stringify(this.view((ws.deserializeAttachment() as Attachment).user))) } catch { /* already closing */ }
  }
  private broadcast() { for (const ws of this.ctx.getWebSockets()) this.sendTo(ws) }
  private fail(ws: WebSocket, message: string) { ws.send(JSON.stringify({ t: 'error', message } satisfies ServerMsg)) }
  private log(event: string, e: unknown) { console.error(JSON.stringify({ event, game: this.game?.id, error: String(e) })) }
}
