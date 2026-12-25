import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import { Board, type Arrow } from '../board/Board'
import { Face, Loading, Notice, ReadButton } from '../board/parts'
import { api, today } from '../lib/api'
import { basicById, BASICS, basicsDone, type Lesson, type Step } from '../lib/basics'
import { parts, sideOf, uciOf } from '../lib/chess'
import { PRAISE } from '../lib/coach'
import { engine } from '../lib/engine'
import { useAsync, useTitle } from '../lib/hooks'
import { play, soundFor } from '../lib/sound'
import { useVoice } from '../lib/voice'

type Cards = { line_id: string }[]
const PARTS = [['basics', 'The basics', 'What decides most games: seeing what is free, what is safe and what is threatened.'], ['endgames', 'Essential endgames', 'Four wins you play out yourself, against the engine.']] as const

function Row({ l, done }: { l: Lesson; done: boolean }) {
  return <li><Link href={`/basics/${l.id}`}><span><strong>{l.name}</strong><span className="muted sub">{l.about}</span></span><span className={done ? 'good' : 'muted'}>{done ? '✓ Done' : l.steps.some((s) => s.kind === 'win') ? 'Play it out' : `${l.steps.length} steps`}</span></Link></li>
}

/** The first thing on Learn, until the course is finished. */
export function StartHere({ cards }: { cards: Cards }) {
  const done = basicsDone(cards)
  const next = BASICS.find((l) => !done.has(l.id))
  if (!next) return null
  return (
    <section className="mentor-now start-here">
      <div><h2>{done.size ? 'Your basics course' : 'Start here'}</h2>
        <p>{done.size ? `${done.size} of ${BASICS.length} lessons done. Next: ${next.name}.` : 'Twelve short lessons on the board. They will win you more games than any opening.'}</p></div>
      <div className="actions"><Link className="btn btn-main" href={`/basics/${next.id}`}>{done.size ? 'Next lesson' : 'Start the first lesson'}</Link><Link className="btn" href="/basics">See all twelve</Link></div>
    </section>
  )
}

export function Basics() {
  useTitle('Basics and endgames')
  const cards = useAsync(() => api<Cards>('/api/cards'), [])
  const done = basicsDone(cards.value ?? [])
  return (
    <div className="page">
      <h1>Basics and endgames</h1>
      <p className="lede">Twelve short lessons, a few minutes each. Take them in order, or jump to what you need.</p>
      {cards.error && <Notice retry={cards.reload}>{cards.error}</Notice>}
      {!cards.value && !cards.error ? <Loading /> : PARTS.map(([part, name, about]) => (
        <section className="group" key={part}><h2>{name}</h2><p className="muted">{about}</p>
          <ul className="rows">{BASICS.filter((l) => l.part === part).map((l) => <Row key={l.id} l={l} done={done.has(l.id)} />)}</ul></section>
      ))}
    </div>
  )
}

export function BasicLesson({ id }: { id: string }) {
  const lesson = basicById(id)
  useTitle(lesson?.name ?? 'Lesson')
  const [at, setAt] = useState(0)
  const [saved, setSaved] = useState('')
  const save = () => {
    setSaved('Saving…')
    api('/api/cards', 'POST', { line: `basics-${id}`, clean: true, day: today() }).then(() => setSaved('Saved to your progress.'), (e: Error) => setSaved(`Not saved. ${e.message}`))
  }
  if (!lesson) return <div className="page"><h1>No such lesson</h1><Link href="/basics">All lessons</Link></div>
  const next = BASICS[BASICS.indexOf(lesson) + 1]
  const over = at >= lesson.steps.length
  if (over) return <Finished lesson={lesson} next={next} saved={saved} retry={save} />
  const forward = () => { setAt(at + 1); if (at + 1 === lesson.steps.length) save() }
  return (
    <div className="table">
      <StepView key={at} step={lesson.steps[at]!} number={at} last={at === lesson.steps.length - 1} forward={forward}>
        <h1>{lesson.name}</h1>
        <ol className="pips" aria-label={`Step ${at + 1} of ${lesson.steps.length}`}>{lesson.steps.map((_, i) => <li key={i} className={i <= at ? 'on' : ''}>{i + 1}</li>)}</ol>
        <Link href="/basics">All lessons</Link>
      </StepView>
    </div>
  )
}

function Finished({ lesson, next, saved, retry }: { lesson: Lesson; next?: Lesson; saved: string; retry: () => void }) {
  const voice = useVoice(`Well done! Remember this. ${lesson.remember}`)
  return (
    <div className="page">
      <h1>Well done!</h1>
      <div className="talk"><Face /><p className="lede">{lesson.remember}</p></div>
      <p className="muted" role="status">{saved}{saved.startsWith('Not') && <> <button className="link" onClick={retry}>Try again</button></>}</p>
      <div className="actions">
        {next ? <Link className="btn btn-main" href={`/basics/${next.id}`}>Next: {next.name}</Link> : <Link className="btn btn-main" href="/play">That was the last one. Play a game!</Link>}
        <Link className="btn" href="/basics">All lessons</Link><ReadButton voice={voice} />
      </div>
    </div>
  )
}

const toArrow = (a: string): Arrow => ({ from: a.slice(0, 2), to: a.slice(2, 4), tone: a.endsWith(':bad') ? 'bad' : 'accent' })

function StepView({ step, number, last, forward, children }: { step: Step; number: number; last: boolean; forward: () => void; children: React.ReactNode }) {
  const [fens, setFens] = useState([step.fen])
  const [move, setMove] = useState<string>()
  const [say, setSay] = useState('')
  const [solved, setSolved] = useState(step.kind === 'show')
  /** The game cannot be won any more and has to be tried again. */
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const [wrong, setWrong] = useState('')
  const [arrow, setArrow] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [trouble, setTrouble] = useState('')
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const fen = fens.at(-1)!
  const chess = new Chess(fen)
  const you = sideOf(new Chess(step.fen))
  const text = say || (step.kind === 'show' ? step.text : step.ask)
  const voice = useVoice(text)
  const good = (t: string) => { setSolved(true); setSay(`${PRAISE[number % PRAISE.length]} ${t}`); setArrow(''); play('good') }
  const lost = (t: string) => { setFailed(true); setSay(t); play('bad') }

  const reply = async (position: string, before: string[]) => {
    setWaiting(true)
    setTrouble('')
    try {
      const [[best]] = await Promise.all([engine.analyse(position, { depth: 12, movetime: 300 }), new Promise((r) => setTimeout(r, 350))])
      if (!live.current) return
      const c = new Chess(position)
      const m = c.move(parts(best!.uci))
      play(soundFor(m.san))
      setFens([...before, position, c.fen()])
      setMove(best!.uci)
      if (c.isInsufficientMaterial()) lost('Oh no, your last fighter is gone, and now nobody can win. Keep it away from the king. Try again!')
      else if (c.isDraw()) lost('That is a draw. Fifty moves without progress. Try again, and ask for a hint if you get stuck.')
    } catch (e) { if (live.current) setTrouble((e as Error).message) }
    if (live.current) setWaiting(false)
  }
  const onMove = (uci: string) => {
    const c = new Chess(fen)
    const m = c.move(parts(uci))
    setArrow('')
    if (step.kind === 'try') {
      if (step.answer.includes(m.san)) { play(soundFor(m.san)); setFens([...fens, c.fen()]); setMove(uci); setWrong(''); good(step.also?.[m.san] ?? step.say); return }
      play('bad')
      setWrong(uci)
      setTries(tries + 1)
      setSay(step.not?.[m.san] ?? (tries ? 'Not that one either. Follow the arrow and see why.' : 'Not that one. Look again, you are close!'))
      if (tries) point(step.answer[0]!)
      return
    }
    if (step.kind !== 'win') return
    play(soundFor(m.san))
    setSay('')
    setFens([...fens, c.fen()])
    setMove(uci)
    if (c.isCheckmate()) return good(step.goal === 'mate' ? step.say : 'Checkmate! Even better than we asked for.')
    if (c.isStalemate()) return lost('Stalemate! Black is not in check and has no legal move, so it is a draw. Take that move back and leave him a square.')
    if (c.isInsufficientMaterial()) return lost('Now nobody has enough left to win. Take it back and try again.')
    if (c.isDraw()) return lost('That is a draw. Too many moves without progress. Start again, and ask for a hint if you get stuck.')
    if (step.goal === 'promote' && m.promotion && !c.moves({ verbose: true }).some((r) => r.to === m.to)) {
      if (m.promotion === 'q' || m.promotion === 'r') return good(step.say)
      return lost('That is a brave choice, but one knight or bishop cannot win alone. Take it back and choose the queen!')
    }
    void reply(c.fen(), fens)
  }
  const point = (san: string) => setArrow(uciOf(new Chess(step.fen).move(san)))
  const hint = async () => {
    if (step.kind === 'try') return point(step.answer[0]!)
    setWaiting(true)
    try { const best = (await engine.analyse(fen, { depth: 16, movetime: 600 }))[0]!.uci; if (live.current) setArrow(best) } catch (e) { if (live.current) setTrouble((e as Error).message) }
    if (live.current) setWaiting(false)
  }
  /** Back to the last position where it was your move. */
  const takeBack = () => { const n = chess.turn() === you[0] ? 2 : 1; setFens(fens.slice(0, -n)); setMove(undefined); setSay(''); setFailed(false); setArrow('') }
  const restart = () => { setFens([step.fen]); setMove(undefined); setSay(''); setFailed(false); setArrow('') }
  const stuck = trouble && chess.turn() !== you[0]
  const arrows = arrow ? [toArrow(arrow)] : step.kind === 'show' ? (step.arrows ?? []).map(toArrow) : []
  const marks = wrong && !solved ? { [wrong.slice(0, 2)]: 'bad' as const } : step.kind === 'show' ? Object.fromEntries((step.marks ?? []).map((s) => [s, 'hint' as const])) : {}
  return (
    <>
      <section className="table-board">
        <Board fen={fen} flip={you === 'black' && step.kind !== 'show'} last={move} arrows={arrows} marks={marks} turn={!solved && !failed && !waiting && chess.turn() === you[0] ? you : null} onMove={onMove} />
      </section>
      <section className="table-side basics-side">
        <div className="basics-head">{children}</div>
        <div className="talk lesson-talk">
          <Face />
          <div>
            <p role="status" className={solved && step.kind !== 'show' ? 'good' : ''}>{text}</p>
            {trouble && <Notice retry={stuck ? () => void reply(fen, fens.slice(0, -1)) : undefined}>{trouble}</Notice>}
            <div className="actions">
              {solved && <button className="btn btn-main" onClick={forward}>{last ? 'Finish the lesson' : 'Continue'}</button>}
              {!solved && !failed && <button className="btn" disabled={waiting} onClick={() => void hint()}>{step.kind === 'win' ? 'Hint' : 'Show me'}</button>}
              {step.kind === 'win' && !solved && fens.length > 1 && <><button className="btn" disabled={waiting} onClick={takeBack}>Take back</button><button className="btn" disabled={waiting} onClick={restart}>Start again</button></>}
              <ReadButton voice={voice} />
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
