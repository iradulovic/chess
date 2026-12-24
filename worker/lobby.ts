import { DurableObject } from 'cloudflare:workers'
import type { Clock, LobbyMsg, LobbyNews, OnlinePlayer, Seat } from '../shared/types'

export type Visitor = { id: string; name: string; guest: boolean; hidden: boolean; friend: number | null; bot: number | null }
/** An open challenge lives with the connection that made it, so it disappears together with its maker. */
type Challenge = { to: string; clock: Clock; rated: boolean; at: number }
type Attachment = { who: Visitor; busy: boolean; since: number; out: Challenge | null; asked: number }

export const CHALLENGE_TTL = 60_000
const STALE = 60_000
const SWEEP = 60_000
const MAX_SOCKETS = 500
const MAX_TABS = 6

const seat = (v: Visitor): Seat => ({ id: v.id, name: v.name, guest: v.guest })
const listed = (a: Attachment) => !a.who.guest && !a.who.hidden

/** Who is on the site right now, and the challenges between them. One for the whole site; it stores nothing. */
export class Lobby extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    const who = JSON.parse(decodeURIComponent(request.headers.get('x-visitor') ?? '')) as Visitor
    const all = this.sockets()
    if (all.length >= MAX_SOCKETS || all.filter((s) => s.a.who.id === who.id).length >= MAX_TABS) return new Response('Too many connections', { status: 503 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ who, busy: false, since: Date.now(), out: null, asked: 0 } satisfies Attachment)
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP)
    this.broadcast()
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 300) return ws.close(1009, 'message too large')
    let msg: LobbyMsg
    try { msg = JSON.parse(raw) } catch { return }
    const a = ws.deserializeAttachment() as Attachment
    switch (msg.t) {
      case 'busy':
        if (a.busy === Boolean(msg.on)) return
        // Someone who starts playing takes their own challenge back.
        this.set(ws, { ...a, busy: Boolean(msg.on), out: msg.on ? null : a.out })
        break
      case 'challenge': {
        if (a.who.guest) return this.say(ws, 'Pick a username first.')
        const clock = lobbyClock(msg.clock)
        if (!clock || typeof msg.to !== 'string' || msg.to === a.who.id) return
        if (Date.now() - a.asked < 2000) return this.say(ws, 'One challenge at a time. Wait a moment.')
        const them = this.player(msg.to)
        if (!them) return this.say(ws, 'They just left.')
        if (them.busy) return this.say(ws, `${them.name} is in a game.`)
        this.set(ws, { ...a, asked: Date.now(), out: { to: msg.to, clock, rated: Boolean(msg.rated), at: Date.now() } })
        break
      }
      case 'cancel':
        this.set(ws, { ...a, out: null })
        break
      case 'decline':
        for (const s of this.from(msg.from, a.who.id)) { this.set(s.ws, { ...s.a, out: null }); this.say(s.ws, `${a.who.name} cannot play right now.`) }
        break
      case 'accept': {
        const s = this.from(msg.from, a.who.id)[0]
        if (!s) { this.say(ws, 'That challenge is over.'); break }
        const { clock, rated } = s.a.out!
        // Taken off the table before anything can wait, so it cannot be accepted twice.
        this.set(s.ws, { ...s.a, out: null })
        const id = crypto.randomUUID()
        try {
          await this.env.ROOMS.getByName(id).create({
            id, creator: seat(s.a.who), opponent: seat(a.who), clock, rated,
            color: crypto.getRandomValues(new Uint8Array(1))[0]! % 2 ? 'white' : 'black',
          })
        } catch (e) {
          console.error(JSON.stringify({ event: 'challenge_failed', error: String(e) }))
          for (const x of [ws, s.ws]) this.say(x, 'The game could not be started. Try again.')
          break
        }
        for (const x of [ws, s.ws]) this.send(x, { t: 'start', game: id })
        break
      }
      default: return
    }
    this.broadcast()
  }
  webSocketClose(ws: WebSocket) { this.broadcast(ws) }
  webSocketError(ws: WebSocket) { this.broadcast(ws) }

  /** Phones drop off without saying goodbye, so silent connections are cleared out. */
  async alarm() {
    const now = Date.now()
    let gone = 0
    for (const { ws, a } of this.sockets()) {
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? a.since
      if (now - heard > STALE) { ws.close(4000, 'silent'); gone++ }
    }
    if (gone) this.broadcast()
    if (this.sockets().length) await this.ctx.storage.setAlarm(now + SWEEP)
  }

  private sockets(leaving?: WebSocket) {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN).map((ws) => ({ ws, a: ws.deserializeAttachment() as Attachment }))
  }
  private from(challenger: string, to: string) {
    return this.sockets().filter((s) => s.a.who.id === challenger && s.a.out?.to === to && Date.now() - s.a.out.at < CHALLENGE_TTL)
  }
  private player(id: string) { return this.players(this.sockets()).find((p) => p.id === id) }
  /** One entry per person, however many tabs they have open. */
  private players(all: { a: Attachment }[]): OnlinePlayer[] {
    const by = new Map<string, OnlinePlayer>()
    for (const { a } of all) {
      if (!listed(a)) continue
      const p = by.get(a.who.id)
      by.set(a.who.id, { id: a.who.id, name: a.who.name, friend: a.who.friend, bot: a.who.bot, busy: a.busy || Boolean(p?.busy) })
    }
    return [...by.values()]
  }
  private broadcast(leaving?: WebSocket) {
    const all = this.sockets(leaving), players = this.players(all), now = Date.now()
    const live = all.filter((s) => s.a.out && now - s.a.out.at < CHALLENGE_TTL)
    for (const { ws, a } of all) {
      const mine = a.out && now - a.out.at < CHALLENGE_TTL ? { to: a.out.to, left: CHALLENGE_TTL - (now - a.out.at) } : null
      const asks = live.filter((s) => s.a.out!.to === a.who.id).map(({ a: { who, out } }) => ({
        from: who.id, name: who.name, friend: who.friend, clock: out!.clock, rated: out!.rated, left: CHALLENGE_TTL - (now - out!.at),
      }))
      this.send(ws, { t: 'lobby', players, asks, mine })
    }
  }
  private set(ws: WebSocket, a: Attachment) { ws.serializeAttachment(a) }
  private say(ws: WebSocket, message: string) { this.send(ws, { t: 'note', message }) }
  private send(ws: WebSocket, m: LobbyNews) { try { ws.send(JSON.stringify(m)) } catch { /* already closing */ } }
}

function lobbyClock(v: unknown): Clock | null {
  const k = v as Clock | undefined
  if (k?.kind === 'live' && [300, 600, 900, 1800].includes(k.base) && [0, 10].includes(k.inc)) return { kind: 'live', base: k.base, inc: k.inc }
  return k?.kind === 'none' ? { kind: 'none' } : null
}
