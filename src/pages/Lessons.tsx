import { Chess } from 'chess.js'
import { useMemo, useState } from 'react'
import { Link } from 'wouter'
import { Board, type Arrow } from '../board/Board'
import { Loading, MoveList, Notice, PlayerBar, StepButtons } from '../board/parts'
import { parts, shortOpening, steps } from '../lib/chess'
import { engine } from '../lib/engine'
import { useAsync, useTitle } from '../lib/hooks'
import { CHAPTERS, chaptersOpen, doneLessons, lesson, lessonDone, lessons, lessonsFor, TO_OPEN, type Lesson, type LessonCard } from '../lib/lessons'
import { classicMoves, surname, type Classic } from '../lib/library'
import { lineById, LINES } from '../lib/lines'
import { mentorById } from '../lib/mentors'
import { useMe } from '../lib/api'
import { winChance } from '../lib/review'
import { play, soundFor } from '../lib/sound'
import { EvalBar } from './Review'

export const gameTitle = (g: Classic) => g.title || `${surname(g.white)} against ${surname(g.black)}`

export function LessonList({ cards, done }: { cards: LessonCard[]; done: Set<number> }) {
  return (
    <ul className="classics">
      {cards.map(({ game: g, line }) => (
        <li key={g.id}><Link href={`/lessons/${g.id}`}><span className="classic-year">{g.year}</span>
          <span><strong>{gameTitle(g)}</strong>{g.title && <span className="muted">{surname(g.white)} against {surname(g.black)}</span>}{g.note && <span>{g.note}</span>}
            <span className="muted">{lineById(line)?.name ?? shortOpening(g.opening).split(/[:,]/)[0]}{done.has(g.id) && ' · Studied'}</span></span></Link></li>
      ))}
    </ul>
  )
}

export function Lessons() {
  useTitle('Lessons')
  const { me } = useMe()
  const mentor = mentorById(me.user!.mentor)
  const load = useAsync(async () => ({ all: await lessons(), done: await doneLessons().catch(() => new Set<number>()) }), [])
  const [line, setLine] = useState('')
  const picked = useAsync(() => (line ? lessonsFor(line) : Promise.resolve(null)), [line])
  const all = load.value?.all ?? [], done = load.value?.done ?? new Set<number>()
  const open = chaptersOpen(all, done, me.ratings.bot?.rating ?? 800)
  const [early, setEarly] = useState<number[]>([])
  const own = mentor ? all.filter((l) => l.game.tags.includes(mentor.id)).sort((a, b) => a.chapter - b.chapter) : []
  const part = (title: string, about: string, cards: LessonCard[]) => cards.length > 0 && <section className="group"><h2>{title}</h2><p className="muted">{about}</p><LessonList cards={cards} done={done} /></section>
  return (
    <div className="page">
      <h1>Lessons from great games</h1>
      <p className="lede">Play through a game with a reason for every move. At the big moments the board stops and it is your turn to find the move.</p>
      <label className="field"><span>Opening</span><select value={line} onChange={(e) => setLine(e.target.value)}><option value="">Any opening</option>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      {load.error && <Notice retry={load.reload}>{load.error}</Notice>}
      {!load.value && !load.error && <Loading />}
      {load.value && (line
        ? picked.value ? part(lineById(line)!.name, 'Closest to the line you learn first.', picked.value) : <Loading />
        : <>
          {CHAPTERS.map((ch, i) => {
            const n = i + 1, cards = all.filter((l) => l.chapter === n).sort((a, b) => Number(b.written) - Number(a.written) || a.game.plies - b.game.plies)
            const studied = cards.filter((l) => done.has(l.game.id)).length
            const before = all.filter((l) => l.chapter === n - 1 && done.has(l.game.id)).length
            return (
              <section className="group" key={ch.name}>
                <h2>{n}. {ch.name}</h2>
                <p className="muted">{ch.about} {studied} of {cards.length} studied.</p>
                {n <= open || early.includes(n) ? <LessonList cards={cards} done={done} /> : <>
                  <p>{n === open + 1 ? `Opens after ${TO_OPEN - before} more ${TO_OPEN - before === 1 ? 'lesson' : 'lessons'} from chapter ${n - 1}` : `Opens after chapter ${n - 1}`}, or when your computer rating reaches {ch.rating}.</p>
                  <button className="btn" onClick={() => setEarly([...early, n])}>Open it now</button></>}
              </section>
            )
          })}
          {mentor && part(`Games of ${mentor.name}`, 'From the player you are learning from, easiest first.', own)}
        </>)}
    </div>
  )
}

export function LessonGame({ id }: { id: string }) {
  const load = useAsync(async () => {
    const card = (await lessons()).find((l) => l.game.id === +id)
    if (!card) throw new Error('There is no lesson for this game.')
    const [l, moves] = await Promise.all([lesson(+id), classicMoves(+id)])
    return { g: card.game, l, moves }
  }, [id])
  useTitle(load.value ? gameTitle(load.value.g) : 'Lesson')
  if (load.error) return <div className="page"><Notice retry={load.reload}>{load.error}</Notice><Link href="/lessons">All lessons</Link></div>
  if (!load.value) return <div className="page"><Loading /></div>
  return <Study {...load.value} />
}

type Try = { uci: string; san: string; verdict: 'checking' | 'same' | 'fine' | 'worse' }
function Study({ g, l, moves }: { g: Classic; l: Lesson; moves: string[] }) {
  const list = useMemo(() => steps(moves), [moves])
  const hero = g.result === '0-1' ? 'black' : 'white'
  const max = list.length - 1
  const [at, setAt] = useState(0)
  const [solved, setSolved] = useState<Record<number, 'found' | 'shown'>>({})
  const [tried, setTried] = useState<Try | null>(null)
  const [saved, setSaved] = useState('')
  const line = l.line && lineById(l.line.id)
  // The move about to be played is a question until it is found or shown.
  const asking = l.ask.includes(at + 1) && !solved[at + 1]
  const reached = Math.max(0, ...Object.keys(solved).map(Number))
  const wall = l.ask.find((p) => !solved[p] && p > reached) ?? max + 1
  const finish = () => { setSaved('Saving…'); lessonDone(g.id).then(() => setSaved('Lesson saved to your progress.'), (e: Error) => setSaved(`Not saved. ${e.message}`)) }
  const go = (p: number) => {
    const to = Math.min(p, wall - 1)
    setTried(null)
    if (to === at + 1) play(soundFor(list[to]!.san))
    setAt(to)
    if (to === max && !saved) finish()
  }
  const reveal = (how: 'found' | 'shown') => { setSolved({ ...solved, [at + 1]: how }); setTried(null); play(soundFor(list[at + 1]!.san)); setAt(at + 1); if (at + 1 === max && !saved) finish() }
  const real = list[at + 1]
  const attempt = async (uci: string) => {
    const c = new Chess(list[at]!.fen)
    const { san } = c.move(parts(uci))
    if (uci === real!.uci) { reveal('found'); return }
    setTried({ uci, san, verdict: 'checking' })
    let verdict: Try['verdict'] = 'worse'
    if (c.isCheckmate()) verdict = 'fine'
    else if (!c.isGameOver()) {
      try {
        const [reply] = await engine.analyse(c.fen(), { depth: 13, movetime: 600 })
        const sign = hero === 'white' ? 1 : -1
        if (winChance(l.evals[at]! * sign) - winChance(-reply!.cp) < 5) verdict = 'fine'
      } catch { /* without the engine, only the move from the game counts */ }
    }
    play(verdict === 'fine' ? 'good' : 'bad')
    setTried({ uci, san, verdict })
  }
  const star = surname(g[hero])
  const step = list[at]!
  const found = Object.values(solved).filter((s) => s === 'found').length
  const arrows: Arrow[] = tried && tried.verdict !== 'checking' ? [{ from: tried.uci.slice(0, 2), to: tried.uci.slice(2, 4), tone: tried.verdict === 'fine' ? 'good' : 'bad' }] : []
  const label = `${Math.ceil(at / 2)}${at % 2 ? '.' : '…'} ${step.san}`
  const inBook = line && at > 0 && at <= l.line!.depth
  return (
    <div className="table">
      <section className="table-board">
        <PlayerBar name={g[hero === 'white' ? 'black' : 'white']} color={hero === 'white' ? 'black' : 'white'} fen={step.fen} />
        <div className="with-bar"><EvalBar cp={l.evals[at]!} flip={hero === 'black'} />
          <Board fen={step.fen} flip={hero === 'black'} last={step.uci} turn={asking && tried?.verdict !== 'checking' ? hero : null} onMove={attempt} arrows={arrows} label={`${g.white} against ${g.black}`} /></div>
        <PlayerBar name={g[hero]} color={hero} fen={step.fen} />
      </section>
      <section className="table-side lesson-side">
        <h1>{gameTitle(g)}</h1>
        <p className="muted">{surname(g.white)} against {surname(g.black)}, {g.year}{line && <>. Opening: <Link href={`/openings/${line.id}`}>{line.name}</Link></>}</p>
        <div className="coach" role="status">
          {at === 0 ? <><h2>{g.note || `Follow ${star}, who won this game.`}</h2><p>Continue at your own pace. When the board stops, find {star}’s move.</p></>
            : <><h2>{label}{inBook && <span className="tag">Opening</span>}</h2><p>{l.notes[at - 1]}</p>{line && at === l.line!.depth && at < max && <p className="muted">From here the game goes its own way, past the {line.name} line you can learn.</p>}</>}
          {asking && (
            <div className="coach-ask">
              <p><strong>{!tried ? `Your turn. What did ${star} play here?` : tried.verdict === 'checking' ? 'Checking your idea…' : tried.verdict === 'fine' ? `${tried.san} is just as good. ${star} found something else.` : `${tried.san} is not it. Try another move.`}</strong></p>
              <button className="btn" onClick={() => reveal(tried?.verdict === 'fine' ? 'found' : 'shown')}>{tried?.verdict === 'fine' ? `See ${star}’s move` : 'Show me'}</button>
            </div>
          )}
          {at === max && (
            <div className="coach-ask">
              <p><strong>{g.result === '1/2-1/2' ? 'Drawn.' : `${star} won.`} {l.ask.length > 0 && `You found ${found} of ${l.ask.length} key moves.`}</strong></p>
              {l.idea && <p>Remember: {l.idea[0]!.toLowerCase() + l.idea.slice(1)}</p>}
              <p className="muted">{saved}</p>
              <div className="actions">{line && <Link className="btn btn-main" href={`/openings/${line.id}`}>Learn this opening</Link>}<Link className="btn" href="/lessons">Next lesson</Link></div>
            </div>
          )}
        </div>
        {!asking && at < max && <button className="btn btn-main" onClick={() => go(at + 1)}>{at === 0 ? 'Start' : 'Continue'}</button>}
        <MoveList list={list.slice(0, Math.min(wall, max + 1))} at={at} go={go} />
        <StepButtons at={at} max={Math.min(max, wall - 1)} go={go} />
      </section>
    </div>
  )
}
