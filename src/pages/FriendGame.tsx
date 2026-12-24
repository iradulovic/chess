import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'wouter'
import type { ClientMsg, Color, ServerMsg } from '../../shared/types'
import { Board } from '../board/Board'
import { Loading, MoveList, PlayerBar, StepButtons } from '../board/parts'
import { useMe } from '../lib/api'
import { openingOf, other, outcome, parts, replay, shortOpening, sideOf, steps } from '../lib/chess'
import { useNow, useTitle } from '../lib/hooks'
import { play, soundFor } from '../lib/sound'
import { usePlaying } from '../lib/lobby'
import { clockLabel } from './Play'

type State = Extract<ServerMsg, { t: 'state' }> & { skew: number }

function useRoom(id: string) {
  const [state, setState] = useState<State | null>(null)
  const [link, setLink] = useState<'connecting' | 'open' | 'lost' | 'missing'>('connecting')
  const [error, setError] = useState('')
  const ws = useRef<WebSocket | null>(null)
  useEffect(() => {
    let stop = false, tries = 0, seen = false
    let retry: ReturnType<typeof setTimeout>, beat: ReturnType<typeof setInterval>
    let alive = Date.now()
    setState(null)
    const connect = () => {
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/friend/${id}/ws`)
      ws.current = s
      s.onopen = () => { tries = 0; alive = Date.now(); setLink('open'); setError('') }
      s.onmessage = (e) => {
        alive = Date.now()
        if (e.data === 'pong') return
        const m = JSON.parse(e.data as string) as ServerMsg
        if (m.t === 'error') setError(m.message)
        else { seen = true; setError(''); setState({ ...m, skew: Date.now() - m.now }) }
      }
      s.onclose = () => {
        if (stop || ws.current !== s) return
        tries++
        // A game that never answered probably does not exist.
        if (!seen && tries >= 3) return setLink('missing')
        setLink('lost')
        retry = setTimeout(connect, Math.min(8000, 400 * 2 ** tries))
      }
    }
    connect()
    beat = setInterval(() => {
      const s = ws.current
      if (s?.readyState !== WebSocket.OPEN) return
      if (Date.now() - alive > 40_000) s.close()
      else s.send('ping')
    }, 15_000)
    return () => { stop = true; clearTimeout(retry); clearInterval(beat); ws.current?.close() }
  }, [id])
  const send = useCallback((m: ClientMsg) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m)) }, [])
  return { state, link, error, send }
}

export function FriendGame({ id }: { id: string }) {
  useTitle('Game with a friend')
  const { me, refresh } = useMe()
  const [, nav] = useLocation()
  const { state, link, error, send } = useRoom(id)
  const [view, setView] = useState<number | null>(null)
  const [sent, setSent] = useState<{ uci: string; ply: number } | null>(null)
  const [asking, setAsking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [opening, setOpening] = useState('')
  const g = state?.game
  const server = g?.moves.join(' ') ?? ''
  // Only counts until the server has a move at that point, or it would be played twice.
  const pending = sent && g && sent.ply === g.moves.length ? sent.uci : null
  // Show your own move at once; the server's answer replaces it.
  const moves = useMemo(() => [...(server ? server.split(' ') : []), ...(pending ? [pending] : [])], [server, pending])
  const list = useMemo(() => steps(moves), [moves])
  const before = useRef<number | null>(null)

  useEffect(() => { setSent(null) }, [state])
  useEffect(() => {
    if (!g) return
    if (before.current !== null && g.moves.length > before.current) { if (state.you !== (g.moves.length % 2 ? 'white' : 'black')) play(soundFor(steps(g.moves).at(-1)!.san)); setView(null) }
    before.current = g.moves.length
  }, [server])
  useEffect(() => { openingOf(list).then(setOpening, () => {}) }, [list])
  useEffect(() => { if (g?.status === 'done' && state?.you) { play('end'); void refresh() } }, [g?.status, g?.diff !== null])
  usePlaying(Boolean(g?.status === 'playing' && state?.you))
  useEffect(() => { if (g?.next && state?.you) nav(`/g/${g.next}`) }, [g?.next])

  const ticking = Boolean(g && g.status === 'playing' && g.clock.kind !== 'none' && (g.clock.kind === 'daily' || g.moves.length >= 2))
  const now = useNow(ticking)

  if (link === 'missing') return <div className="page"><h1>This game is not here</h1><p>The invitation may have been cancelled, or the link is incomplete. Ask your friend for a new one.</p><Link className="btn btn-main" href="/play">Play something else</Link></div>
  if (!state || !g) return <div className="page"><Loading what="Opening the game" /></div>

  const you = state.you
  const flip = you === 'black'
  const turn: Color = g.moves.length % 2 ? 'black' : 'white'
  const at = view ?? list.length - 1
  const step = list[at]!
  const isLast = at === list.length - 1
  const left = (c: Color) => (g.clock.kind === 'none' ? null : g.left[c] - (ticking && turn === c ? now - state.skew - g.movedAt : 0))
  const move = (uci: string) => { play(soundFor(replay(moves).move(parts(uci)).san)); setSent({ uci, ply: g.moves.length }); send({ t: 'move', uci, ply: g.moves.length }) }
  const bar = (c: Color) => (
    <PlayerBar name={g[c]?.name ?? 'Waiting for a friend'} sub={[g[c] && (g[c].guest ? 'guest' : g.ratings?.[c] != null ? String(Math.round(g.ratings[c])) : ''), you === c && 'you'].filter(Boolean).join(' · ') || undefined} color={c} fen={step.fen} clock={left(c)}
      active={g.status === 'playing' && turn === c} online={g[c] ? state.online[c] : undefined} diff={g.diff?.[c]} />
  )
  const url = `${location.origin}/g/${g.id}`
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Chess?', text: `${me.user!.name} invites you to a game of chess`, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }
  const kind = `${clockLabel(g.clock)}, ${g.rated ? 'rated' : 'not rated'}`
  const canJoin = g.status === 'waiting' && !you
  return (
    <div className="table">
      <section className="table-board">
        {bar(flip ? 'white' : 'black')}
        <Board fen={step.fen} flip={flip} last={step.uci} onMove={move} turn={g.status === 'playing' && you === turn && isLast && !pending && link === 'open' && sideOf(replay(moves)) === you ? you : null} />
        {bar(flip ? 'black' : 'white')}
      </section>
      <section className="table-side">
        {link === 'lost' && <p className="banner" role="status">Connection lost. Reconnecting…</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {canJoin && (
          <div className="result"><h1>{(g.white ?? g.black)!.name} invites you to play</h1>
            <p className="lede">You would play {g.open}. {clockLabel(g.clock)}{g.rated ? (me.user!.guest ? '. It counts for rating if you pick a username first' : ', rated') : ', not rated'}.</p>
            <div className="actions"><button className="btn btn-main" onClick={() => send({ t: 'join' })}>Accept and play</button>
              {g.rated && me.user!.guest && <Link className="btn" href={`/account?back=/g/${g.id}`}>Pick a username first</Link>}</div>
          </div>
        )}
        {g.status === 'waiting' && you && (
          <div className="result"><h1>Send this to your friend</h1>
            <p className="lede">You play {you}. {kind}. The game starts when they accept.</p>
            <label className="field"><span>Invitation link</span><input readOnly value={url} onFocus={(e) => e.target.select()} /></label>
            <div className="actions"><button className="btn btn-main" onClick={share}>{copied ? 'Link copied' : 'Share link'}</button><button className="btn" onClick={() => send({ t: 'abort' })}>Cancel invitation</button></div>
          </div>
        )}
        {g.status === 'playing' && <div role="status"><h1 className="status">{you ? (turn === you ? 'Your move' : `Waiting for ${g[other(you)]!.name}`) : `You are watching. ${turn === 'white' ? 'White' : 'Black'} to move`}</h1></div>}
        {g.status === 'done' && (
          <div className="result" role="status"><h1>{outcome(g.result, g.reason, you)}</h1>
            {g.reason !== 'aborted' && you && (
              <div className="actions">
                <Link className="btn btn-main" href={`/review/${g.id}`}>Review the game</Link>
                <button className="btn" disabled={g.rematch === you} onClick={() => send({ t: 'rematch' })}>{g.rematch === you ? 'Rematch offered' : g.rematch ? 'Accept rematch' : 'Offer rematch'}</button>
              </div>
            )}
            {(g.reason === 'aborted' || !you) && <Link className="btn btn-main" href="/play">Play a game</Link>}
          </div>
        )}
        {g.draw && you && g.status === 'playing' && (g.draw === you ? <p className="muted">You offered a draw.</p> : (
          <div className="banner"><p>{g[other(you)]!.name} offers a draw.</p><div className="actions"><button className="btn btn-main" onClick={() => send({ t: 'draw' })}>Accept draw</button><button className="btn" onClick={() => send({ t: 'decline' })}>Decline</button></div></div>
        ))}
        {g.status !== 'waiting' && <>
          <p className="muted opening">{shortOpening(opening) || kind}</p>
          <MoveList list={list} at={at} go={(p) => setView(p === list.length - 1 ? null : p)} />
          <StepButtons at={at} max={list.length - 1} go={(p) => setView(p === list.length - 1 ? null : p)} />
        </>}
        {g.status === 'playing' && you && (
          <div className="actions">
            {g.moves.length < 2 ? <button className="btn" onClick={() => send({ t: 'abort' })}>Cancel game</button> : asking
              ? <><button className="btn btn-bad" onClick={() => { setAsking(false); send({ t: 'resign' }) }}>Yes, resign</button><button className="btn" onClick={() => setAsking(false)}>Keep playing</button></>
              : <><button className="btn" disabled={Boolean(g.draw)} onClick={() => send({ t: 'draw' })}>Offer draw</button><button className="btn" onClick={() => setAsking(true)}>Resign</button></>}
          </div>
        )}
      </section>
    </div>
  )
}
