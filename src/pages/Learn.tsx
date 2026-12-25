import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { Board } from '../board/Board'
import { Loading, Notice } from '../board/parts'
import { api, useMe } from '../lib/api'
import { replay } from '../lib/chess'
import { useAsync, useTitle } from '../lib/hooks'
import { library, surname } from '../lib/library'
import { BASICS, basicsDone } from '../lib/basics'
import { COACH } from '../lib/coach'
import { LINES, type Line } from '../lib/lines'
import { doneLessons, lessons, nextUp } from '../lib/lessons'
import { mentorById, MENTORS } from '../lib/mentors'
import { StartHere } from './Basics'
import { LessonList } from './Lessons'
import { StyleTeaser } from './Style'

type Card = { line_id: string; step: number; due_at: number; runs: number }
const fenAfter = (l: Line) => replay(l.moves.split(' ')).fen()

function status(c: Card | undefined): { text: string; due: boolean } {
  if (!c) return { text: 'New', due: false }
  const days = Math.ceil((c.due_at - Date.now()) / 86_400_000)
  return days <= 0 || c.step === 0 ? { text: 'Repeat now', due: true } : { text: `Next in ${days} ${days === 1 ? 'day' : 'days'}`, due: false }
}

export function Learn() {
  useTitle('Learn')
  const { me } = useMe()
  const mentor = mentorById(me.user!.mentor)
  const cards = useAsync(() => api<Card[]>('/api/cards'), [])
  const games = useAsync(library, [])
  const taught = useAsync(async () => ({ all: await lessons(), done: await doneLessons() }), [])
  const card = (l: Line) => cards.value?.find((c) => c.line_id === l.id)
  const starters = LINES.filter((l) => l.starter)
  const own = mentor ? LINES.filter((l) => mentor.lines.includes(l.id)) : []
  const rest = LINES.filter((l) => !own.includes(l) && !(l.starter))
  const due = LINES.filter((l) => card(l) && status(card(l)).due)
  const models = mentor ? (games.value?.filter((g) => g.tags.includes(mentor.id)) ?? []).sort((a, b) => Number(Boolean(b.title)) - Number(Boolean(a.title)) || a.plies - b.plies).slice(0, 4) : []
  const nextLessons = taught.value ? nextUp(taught.value.all, taught.value.done, me.ratings.bot?.rating ?? 800, me.user!.mentor).slice(0, 4) : []
  const group = (title: string, about: string, lines: Line[]) => lines.length > 0 && (
    <section className="group"><h2>{title}</h2><p className="muted">{about}</p>
      <ul className="lines">{lines.map((l) => {
        const s = status(card(l))
        return <li key={l.id}><Link href={`/openings/${l.id}${s.due ? '?test=1' : ''}`}><Board small fen={fenAfter(l)} flip={l.side === 'black'} label="" />
          <span><strong>{l.name}</strong><span className="muted">{l.side === 'white' ? 'As White' : `As Black against 1.${l.vs}`}</span><span className={s.due ? 'tag tag-on' : 'muted'}>{card(l) ? s.text : COACH[l.id]!.suits}</span></span></Link></li>
      })}</ul>
    </section>
  )
  return (
    <div className="page">
      <h1>Learn</h1>
      {cards.value && <StartHere cards={cards.value} />}
      {mentor ? (
        <section className="mentor-now">
          <div><h2>{mentor.name}</h2><p className="muted">{mentor.years} · {mentor.style}</p><p>{mentor.intro}</p><Link href="/learn/style">Learn from someone else</Link></div>
          <div><h3>Habits to copy</h3><ol>{mentor.habits.map((h) => <li key={h}>{h}</li>)}</ol></div>
          <div className="actions"><Link className="btn btn-main" href="/puzzles?style=1">Puzzles in this style</Link><Link className="btn" href={`/play?style=${mentor.id}`}>Play against this style</Link></div>
        </section>
      ) : (
        <section className="mentor-now"><div><h2>Whose chess do you like?</h2><p>Pick one of ten great players. Your openings, puzzles, model games and practice partner will follow their style.</p></div>
          <div className="actions"><Link className="btn" href="/learn/style">Choose a player</Link><Link className="btn" href="/learn/match">Find out whose chess mine is like</Link></div></section>
      )}
      {cards.error && <Notice retry={cards.reload}>{cards.error}</Notice>}
      <section className="group"><h2>Lessons from great games</h2><p className="muted">A reason for every move, and your turn at the big moments.</p>
        {taught.error ? <Notice retry={taught.reload}>{taught.error}</Notice> : !taught.value ? <Loading /> : <LessonList cards={nextLessons} done={taught.value.done} />}
        <Link href="/lessons">All lessons</Link></section>
      {cards.value && basicsDone(cards.value).size === BASICS.length && <p>You finished the basics course. <Link href="/basics">Go through it again</Link></p>}
      {mentor && <StyleTeaser />}
      {group('Ready to repeat', 'You learned these before. A quick run keeps them.', due)}
      {mentor && group(`Openings ${mentor.name} played`, 'Real choices from their games. Learn one as White and one or two as Black.', own)}
      {mentor && (
        <section className="group"><h2>Model games</h2><p className="muted">Sit in {surname(mentor.name)}’s chair and guess each move.</p>
          {games.error ? <Notice retry={games.reload}>{games.error}</Notice> : !games.value ? <Loading /> : (
            <ul className="rows">{models.map((g) => (
              <li key={g.id}><Link href={`/library/${g.id}?guess=${surname(g.white) === surname(mentor.name) || fold2(g.white, mentor.name) ? 'white' : 'black'}`}><span>{g.title || `${surname(g.white)} against ${surname(g.black)}`}</span><span className="muted">{g.year}, {Math.ceil(g.plies / 2)} moves</span></Link></li>
            ))}</ul>)}
          <Link href={`/library?who=${mentor.id}`}>All model games</Link>
        </section>
      )}
      {group('Good first openings', 'Three openings cover every game: one as White, one against each main first move as Black.', starters.filter((l) => !own.includes(l)))}
      {group('More openings', 'For when the first ones feel easy.', rest)}
    </div>
  )
}
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
const fold2 = (a: string, b: string) => plain(a).split(' ').at(-1) === plain(b).split(' ').at(-1)

export function StylePicker() {
  useTitle('Choose a style')
  const { me, refresh } = useMe()
  const [, nav] = useLocation()
  const [error, setError] = useState('')
  const choose = async (id: string | null) => {
    try { await api('/api/me', 'PATCH', { mentor: id }); await refresh(); nav('/learn') } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="page">
      <h1>Whose chess do you like?</h1>
      <p className="lede">You can change this whenever you want. Nothing you have learned is lost.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="mentors">
        {MENTORS.map((m) => (
          <li key={m.id} className={me.user!.mentor === m.id ? 'on' : ''}>
            <div><h2>{m.style}</h2><p><strong>{m.name}</strong> <span className="muted">{m.years}</span></p></div>
            <p>{m.intro}</p>
            <p className="muted">{['', 'Good for coming back to chess', 'For when the basics feel steady', 'Subtle, best with some experience'][m.level]}</p>
            <button className="btn" onClick={() => choose(m.id)}>{me.user!.mentor === m.id ? 'Keep' : 'Learn from'} {surname(m.name)}</button>
          </li>
        ))}
      </ul>
      {me.user!.mentor && <button className="link" onClick={() => choose(null)}>Learn without a particular style</button>}
    </div>
  )
}
