import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { LEVELS } from '../../shared/levels'
import type { Clock, Color, Reason, Result } from '../../shared/types'
import { Board } from '../board/Board'
import { MoveList, Notice, PlayerBar, StepButtons } from '../board/parts'
import { api, data, today, useMe } from '../lib/api'
import { pickMove, type Book } from '../lib/bot'
import { ending, openingOf, other, outcome, parts, replay, shortOpening, sideOf, steps } from '../lib/chess'
import { engine } from '../lib/engine'
import { findHint, type Hint } from '../lib/hint'
import { useNow, useTitle } from '../lib/hooks'
import { usePlaying } from '../lib/lobby'
import { MENTORS, mentorById } from '../lib/mentors'
import { play, soundFor } from '../lib/sound'
import { StyleTeaser } from './Style'

type Saved = { id: string; moves: string[]; color: Color; level: number; mentor: string | null; clock: Clock; casual: boolean; left: number; movedAt: number; ended: Reason | null }
const KEY = 'botgame'
const store = (g: Saved | null) => (g ? localStorage.setItem(KEY, JSON.stringify(g)) : localStorage.removeItem(KEY))
export function savedBotGame(): Saved | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null } catch { return null }
}
export function startBotGame(o: Pick<Saved, 'level' | 'mentor' | 'color' | 'clock' | 'casual'>) {
  store({ ...o, id: crypto.randomUUID(), moves: [], left: o.clock.kind === 'live' ? o.clock.base * 1000 : 0, movedAt: Date.now(), ended: null })
}
type Saving = { result: Result; reason: Reason; rated: boolean; diff: number | null }

export function BotGame() {
  useTitle('Game')
  const [, nav] = useLocation()
  const { me, refresh } = useMe()
  const [game, setGame] = useState(savedBotGame)
  const [view, setView] = useState<number | null>(null)
  const [saved, setSaved] = useState<Saving | null>(null)
  const [error, setError] = useState('')
  const [engineError, setEngineError] = useState('')
  const [hint, setHint] = useState<Hint | null>(null)
  /** The position a hint is being worked out for. */
  const [hinting, setHinting] = useState('')
  const [opening, setOpening] = useState('')
  const [asking, setAsking] = useState(false)
  const sending = useRef(false)

  const chess = useMemo(() => replay(game?.moves ?? []), [game?.moves])
  const list = useMemo(() => steps(game?.moves ?? []), [game?.moves])
  const over = game?.ended ?? null
  usePlaying(Boolean(game && !over))
  const yours = Boolean(game && !over && sideOf(chess) === game.color)
  const timed = game?.clock.kind === 'live'
  const running = Boolean(timed && yours && game!.moves.length > 1)
  const now = useNow(running)
  const left = game ? (running ? game.left - (now - game.movedAt) : game.left) : 0

  const update = useCallback((g: Saved) => { store(g); setGame(g) }, [])
  const push = useCallback((uci: string) => {
    const g = savedBotGame()
    if (!g || g.ended) return
    const c = replay(g.moves)
    const byYou = sideOf(c) === g.color
    const m = c.move(parts(uci))
    play(soundFor(m.san))
    const t = Date.now()
    const inc = g.clock.kind === 'live' ? g.clock.inc * 1000 : 0
    const end = ending(c)
    update({ ...g, moves: [...g.moves, uci], movedAt: t, left: byYou && g.moves.length > 1 && g.clock.kind === 'live' ? g.left - (t - g.movedAt) + inc : g.left, ended: end?.reason ?? null })
    if (end) setTimeout(() => play('end'), 250)
    setHint(null)
    setView(null)
  }, [update])

  // The computer's turn.
  useEffect(() => {
    if (!game || over || yours) return
    let live = true
    const level = LEVELS[game.level - 1]!
    const think = async () => {
      setEngineError('')
      const began = Date.now()
      const style = mentorById(game.mentor)
      // Without a chosen style, borrow a different great player's opening moves each game.
      const bookOf = style?.id ?? MENTORS[parseInt(game.id.slice(0, 4), 16) % MENTORS.length]!.id
      const book = await data<Book>(`books/${bookOf}.json`).catch(() => null)
      const uci = await pickMove(replay(game.moves), level, engine.analyse, { book, style: style?.weights })
      const wait = 450 + Math.random() * 500 - (Date.now() - began)
      setTimeout(() => live && push(uci), Math.max(0, wait))
    }
    think().catch((e: Error) => live && setEngineError(e.message))
    return () => { live = false }
  }, [game?.id, game?.moves.length, over, yours, push])

  useEffect(() => { if (running && left <= 0) { update({ ...game!, left: 0, ended: 'time' }); play('end') } }, [running, left <= 0])
  useEffect(() => { openingOf(list).then(setOpening, () => {}) }, [list])

  const save = useCallback(async () => {
    const g = savedBotGame()
    if (!g?.ended || sending.current) return
    sending.current = true
    setError('')
    try {
      const name = await openingOf(steps(g.moves)).catch(() => '')
      const out = await api<Saving>('/api/games/bot', 'POST', { ...g, opening: name, day: today() })
      store(null)
      setSaved(out)
      await refresh()
    } catch (e) { setError((e as Error).message) }
    sending.current = false
  }, [refresh])
  useEffect(() => { if (over) void save() }, [over, save])

  if (!game) return <div className="page"><h1>No game in progress</h1><Link className="btn btn-main" href="/play">Start one</Link></div>
  const level = LEVELS[game.level - 1]!
  const mentor = mentorById(game.mentor)
  const at = view ?? list.length - 1
  const step = list[at]!
  const live = at === list.length - 1
  const takeBack = () => {
    const n = yours ? 2 : 1
    if (game.moves.length < n) return
    update({ ...game, moves: game.moves.slice(0, -n), movedAt: Date.now() })
    setView(null)
  }
  const showHint = async () => {
    setHinting(chess.fen())
    try { setHint(await findHint(list, engine.analyse)) } catch (e) { setEngineError((e as Error).message) }
    setHinting('')
  }
  // The board may have moved on while the engine was thinking. A hint only counts for its own position.
  const shownHint = hint?.fen === chess.fen() && live && yours ? hint : null
  const waitingForHint = hinting === chess.fen()
  const bot = <PlayerBar name={level.name} sub={mentor ? `after ${mentor.name}` : String(level.rating)} color={other(game.color)} fen={step.fen} active={!over && !yours} />
  const you = <PlayerBar name={me.user!.name} sub={me.ratings.bot && !saved ? String(Math.round(me.ratings.bot.rating)) : undefined} color={game.color} fen={step.fen} active={yours} clock={timed ? left : null} diff={saved?.diff} />
  return (
    <div className="table">
      <section className="table-board">
        {bot}
        <Board fen={step.fen} flip={game.color === 'black'} turn={yours && live ? game.color : null} onMove={push} last={step.uci}
          arrows={shownHint ? [{ from: shownHint.uci.slice(0, 2), to: shownHint.uci.slice(2, 4) }] : []} />
        {you}
      </section>
      <section className="table-side">
        {over ? (
          <div className="result" role="status">
            <h1>{outcome(saved?.result ?? (ending(chess)?.result ?? (game.color === 'white' ? '0-1' : '1-0')), over, game.color)}</h1>
            {error ? <Notice retry={save}>{error} Your game is kept on this device until it is saved.</Notice>
              : !saved ? <p className="muted">Saving…</p>
              : <p className="lede">{saved.rated ? `Your rating is now ${Math.round(me.ratings.bot?.rating ?? 800)} (${Math.round(saved.diff!) === 0 ? 'no change' : `${saved.diff! > 0 ? '+' : '−'}${Math.abs(Math.round(saved.diff!))}`}).` : game.casual ? 'A friendly game, so your rating stays the same.' : 'Given up in the first few moves, so your rating stays the same.'}</p>}
            <div className="actions">
              {saved && <Link className="btn btn-main" href={`/review/${game.id}`}>Review your mistakes</Link>}
              <button className="btn" disabled={!saved} onClick={() => { startBotGame({ ...game, color: other(game.color) }); setSaved(null); setView(null); setGame(savedBotGame()) }}>Play again, other colour</button>
            </div>
            {saved && !me.user!.mentor && <StyleTeaser />}
          </div>
        ) : <div role="status"><h1 className="status">{yours ? (chess.inCheck() ? 'You are in check' : 'Your move') : 'Thinking…'}</h1>{(shownHint || waitingForHint) && <p>{shownHint?.text ?? 'Looking for a good move…'}</p>}</div>}
        {engineError && <Notice retry={() => setGame({ ...game, moves: [...game.moves] })}>{engineError}</Notice>}
        <p className="muted opening">{shortOpening(opening) || 'Starting position'}</p>
        <MoveList list={list} at={at} go={(p) => setView(p === list.length - 1 ? null : p)} />
        <StepButtons at={at} max={list.length - 1} go={(p) => setView(p === list.length - 1 ? null : p)} />
        {!over && (
          <div className="actions">
            {game.casual && <button className="btn" disabled={!yours || waitingForHint} onClick={showHint}>Hint</button>}
            {game.casual && <button className="btn" disabled={!yours || game.moves.length < 2} onClick={takeBack}>Take back</button>}
            {asking
              ? <><button className="btn btn-bad" onClick={() => { setAsking(false); if (game.moves.length < 2) { store(null); nav('/play') } else update({ ...game, ended: 'resign' }) }}>{game.moves.length < 2 ? 'Yes, leave' : 'Yes, resign'}</button><button className="btn" onClick={() => setAsking(false)}>Keep playing</button></>
              : <button className="btn" onClick={() => setAsking(true)}>{game.moves.length < 2 ? 'Leave game' : 'Resign'}</button>}
          </div>
        )}
      </section>
    </div>
  )
}
