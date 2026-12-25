import { useState } from 'react'
import { Link } from 'wouter'
import type { GameRow } from '../../shared/types'
import { Loading, Notice } from '../board/parts'
import { api, today, useMe } from '../lib/api'
import { outcome } from '../lib/chess'
import { useAsync, useTitle } from '../lib/hooks'
import { mentorById } from '../lib/mentors'
import { daily, THEMES } from '../lib/puzzles'
import { StyleTeaser } from './Style'
import { PuzzleBoard } from './PuzzleBoard'
import { MistakesLink } from './Mistakes'
import { OnlineLink } from './Online'
import { savedBotGame } from './BotGame'

export const myColor = (g: GameRow, id: string) => (g.white_id === id ? 'white' : 'black') as 'white' | 'black'

export function Home() {
  useTitle('')
  const { me, refresh } = useMe()
  const user = me.user!
  const mentor = mentorById(user.mentor)
  const [rating] = useState(Math.round(me.ratings.puzzle?.rating ?? 800))
  const puzzle = useAsync(() => daily(rating, today()), [rating])
  const open = useAsync(() => api<GameRow[]>('/api/friend'), [])
  const recent = useAsync(() => api<GameRow[]>('/api/games'), [])
  const [paused] = useState(savedBotGame)
  const done = async (ok: boolean) => {
    const p = puzzle.value!
    await api('/api/puzzles', 'POST', { id: p.id, rating: p.rating, ok, day: today() }).then(refresh, () => {})
  }
  const settled = open.value !== null || open.error !== null
  const yourTurn = open.value?.find((g) => g.status === 'playing' && g.turn_id === user.id)
  const rated = Object.keys(me.ratings).length > 0
  const waiting = open.value?.filter((g) => g.status === 'playing') ?? []
  const finished = recent.value?.filter((g) => g.status === 'done').slice(0, 4) ?? []
  return (
    <div className="table today">
      <section className="today-head">
        <h1>{me.today ? `Good to see you${user.guest ? '' : `, ${user.name}`}` : finished.length ? `Your move${user.guest ? '' : `, ${user.name}`}` : 'Welcome back to chess'}</h1>
        <p className="lede">
          {yourTurn ? `${yourTurn.white_id === user.id ? yourTurn.black_name : yourTurn.white_name} is waiting for your move.`
            : me.streak > 0 ? `${me.streak} ${me.streak === 1 ? 'day' : 'days'} in a row${me.today ? '' : '. Play something today to keep it going'}.` : 'One game or a few puzzles is enough for today.'}
        </p>
        {/* One suggestion, and it waits until we know which, so it never changes under a finger. */}
        <div className="actions" style={settled ? undefined : { visibility: 'hidden' }}>
          {yourTurn ? <Link className="btn btn-main" href={`/g/${yourTurn.id}`}>Make your move</Link>
            : paused ? <Link className="btn btn-main" href="/play/computer">Continue your game</Link>
            : <Link className="btn btn-main" href="/play">Play a game</Link>}
        </div>
      </section>
      <section className="table-board" aria-label="Puzzle of the day">
        {puzzle.error && <Notice retry={puzzle.reload}>{puzzle.error}</Notice>}
        {!puzzle.value && !puzzle.error && <div className="board board-empty" />}
        {puzzle.value && (
          <PuzzleBoard puzzle={puzzle.value} onDone={done}>
            {(s) => (
              <div className="caption caption-tall"><span className="muted wide">Puzzle of the day</span>
                <strong role="status">{s.message}</strong>
                {s.status === 'solved'
                  ? <span className="muted">{puzzle.value!.themes.map((t) => THEMES[t]).filter(Boolean).slice(0, 3).join(', ')} · <Link href="/puzzles">More puzzles</Link></span>
                  : <span className="actions"><button className="btn" onClick={s.hint}>Hint</button><button className="btn" onClick={s.solve}>Show solution</button></span>}
              </div>
            )}
          </PuzzleBoard>
        )}
      </section>
      <section className="table-side">
        {rated && <dl className="figures">
          {([['bot', 'Computer'], ['friend', 'Friends'], ['puzzle', 'Puzzles']] as const).map(([k, name]) => {
            const r = me.ratings[k]
            return <div key={k}><dt>{name}</dt><dd>{r ? Math.round(r.rating) : '—'}</dd>{r && r.rd > 110 && <small className="muted">still settling</small>}</div>
          })}
        </dl>}
        <OnlineLink />
        <MistakesLink />

        {waiting.length > 0 && (
          <div className="group">
            <h2>Games with friends</h2>
            <ul className="rows">
              {waiting.map((g) => (
                <li key={g.id}><Link href={`/g/${g.id}`}>
                  <span>{g.white_id === user.id ? g.black_name : g.white_name}</span>
                  <span className={g.turn_id === user.id ? 'tag tag-on' : 'muted'}>{g.turn_id === user.id ? 'Your move' : 'Waiting'}</span>
                </Link></li>
              ))}
            </ul>
          </div>
        )}

        {mentor && (
          <div className="group">
            <h2>Learning from {mentor.name}</h2>
            <p>{mentor.habits[Math.floor(Date.now() / 86_400_000) % 3]}</p>
            <Link href="/learn">Today’s practice</Link>
          </div>
        )}
        {/* One request at a time: keep your progress first, a player to learn from after that. */}
        {user.guest ? (rated || me.played
          ? <div className="banner"><p>Your progress is only in this browser. A username keeps it, with no email or password.</p><div className="actions"><Link className="btn" href="/account">Pick a username</Link></div></div>
          : <p className="muted">Played here before? <Link href="/account?known=1">Sign in with your username</Link></p>)
          : !mentor && <StyleTeaser />}

        {recent.value === null && !recent.error ? <Loading /> : finished.length > 0 && (
          <div className="group">
            <h2>Last games</h2>
            <ul className="rows">
              {finished.map((g) => (
                <li key={g.id}><Link href={`/review/${g.id}`}>
                  <span>{g.white_id === user.id ? g.black_name : g.white_name}</span>
                  <span className="muted">{outcome(g.result, g.reason, myColor(g, user.id))}</span>
                </Link></li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}
