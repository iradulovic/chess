import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import type { Ask, LobbyMsg, LobbyNews, OnlinePlayer } from '../../shared/types'
import { useMe } from './api'
import { play } from './sound'

/** A tab in the background, or one nobody touches, stops counting as online. */
const HIDDEN_FOR = 2 * 60_000
const IDLE_FOR = 10 * 60_000

type Lobby = {
  /** Null while connecting. */ players: OnlinePlayer[] | null
  asks: (Ask & { until: number })[]
  mine: { to: string; until: number } | null
  note: string
  send: (m: LobbyMsg) => void
  setPlaying: (on: boolean) => void
}
const LobbyContext = createContext<Lobby>(null!)
export const useLobby = () => useContext(LobbyContext)

/** Tells the others you are at the board, so nobody challenges you mid-game. */
export function usePlaying(on: boolean) {
  const { setPlaying } = useLobby()
  useEffect(() => { setPlaying(on); return () => setPlaying(false) }, [on, setPlaying])
}

function useActive(): boolean {
  const [active, set] = useState(true)
  useEffect(() => {
    let used = Date.now(), hidden = document.hidden ? Date.now() : 0
    const check = () => set(Date.now() - used < IDLE_FOR && (!hidden || Date.now() - hidden < HIDDEN_FOR))
    const touch = () => { used = Date.now(); if (!document.hidden) set(true) }
    const seen = () => { if (document.hidden) hidden ||= Date.now(); else { hidden = 0; touch() } }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
    events.forEach((e) => addEventListener(e, touch, { passive: true }))
    document.addEventListener('visibilitychange', seen)
    const t = setInterval(check, 15_000)
    return () => { events.forEach((e) => removeEventListener(e, touch)); document.removeEventListener('visibilitychange', seen); clearInterval(t) }
  }, [])
  return active
}

export function LobbyProvider({ children }: { children: ReactNode }) {
  const { me } = useMe()
  const [, nav] = useLocation()
  const active = useActive()
  const [players, setPlayers] = useState<OnlinePlayer[] | null>(null)
  const [asks, setAsks] = useState<Lobby['asks']>([])
  const [mine, setMine] = useState<Lobby['mine']>(null)
  const [note, setNote] = useState('')
  const ws = useRef<WebSocket | null>(null)
  const playing = useRef(false)
  const go = useRef(nav)
  go.current = nav
  const u = me.user!
  // The server reads name and scores when a connection opens, so a change means a new one.
  const key = [u.id, u.name, u.guest, u.hidden, me.ratings.friend?.rating, me.ratings.bot?.rating].join('|')

  useEffect(() => {
    if (!active) return
    let stop = false, tries = 0, alive = Date.now(), known = new Set<string>()
    let retry: ReturnType<typeof setTimeout>
    const connect = () => {
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/lobby`)
      ws.current = s
      s.onopen = () => { tries = 0; alive = Date.now(); if (playing.current) s.send(JSON.stringify({ t: 'busy', on: true })) }
      s.onmessage = (e) => {
        if (ws.current !== s) return
        alive = Date.now()
        if (e.data === 'pong') return
        const m = JSON.parse(e.data as string) as LobbyNews
        if (m.t === 'note') return setNote(m.message)
        if (m.t === 'start') { setNote(''); return go.current(`/g/${m.game}`) }
        if (m.asks.some((a) => !known.has(a.from))) play('good')
        known = new Set(m.asks.map((a) => a.from))
        setPlayers(m.players)
        setAsks(m.asks.map((a) => ({ ...a, until: Date.now() + a.left })))
        setMine(m.mine && { to: m.mine.to, until: Date.now() + m.mine.left })
      }
      s.onclose = () => {
        if (stop || ws.current !== s) return
        setPlayers(null); setAsks([]); setMine(null)
        retry = setTimeout(connect, Math.min(60_000, 1000 * 2 ** tries++))
      }
    }
    connect()
    const beat = setInterval(() => {
      const s = ws.current
      if (s?.readyState !== WebSocket.OPEN) return
      if (Date.now() - alive > 50_000) s.close()
      else s.send('ping')
    }, 20_000)
    return () => { stop = true; clearTimeout(retry); clearInterval(beat); ws.current?.close(); ws.current = null; setPlayers(null); setAsks([]); setMine(null) }
  }, [active, key])

  // Challenges run out by themselves.
  useEffect(() => {
    const next = Math.min(...asks.map((a) => a.until), mine?.until ?? Infinity)
    if (next === Infinity) return
    const t = setTimeout(() => {
      const now = Date.now()
      setAsks((l) => l.filter((a) => a.until > now))
      if (mine && mine.until <= now) { setMine(null); setNote('No answer this time.') }
    }, Math.max(0, next - Date.now()) + 20)
    return () => clearTimeout(t)
  }, [asks, mine])
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 6000); return () => clearTimeout(t) }, [note])

  const send = useCallback((m: LobbyMsg) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m))
    else setNote('Not connected. Try again in a moment.')
  }, [])
  const setPlaying = useCallback((on: boolean) => {
    if (playing.current === on) return
    playing.current = on
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ t: 'busy', on }))
  }, [])
  const value = useMemo(() => ({ players, asks, mine, note, send, setPlaying }), [players, asks, mine, note, send, setPlaying])
  return <LobbyContext.Provider value={value}>{children}</LobbyContext.Provider>
}
