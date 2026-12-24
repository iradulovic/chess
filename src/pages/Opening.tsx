import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { Board } from '../board/Board'
import { MoveList } from '../board/parts'
import { api, today } from '../lib/api'
import { steps } from '../lib/chess'
import { useAsync, useTitle } from '../lib/hooks'
import { lessonsFor } from '../lib/lessons'
import { surname } from '../lib/library'
import { lineById } from '../lib/lines'
import { MENTORS } from '../lib/mentors'
import { play, soundFor } from '../lib/sound'

/** First a guided run with arrows and reasons, then the same line from memory. */
export function Opening({ id }: { id: string }) {
  const line = lineById(id)
  useTitle(line?.name ?? 'Opening')
  const list = useMemo(() => (line ? steps(line.moves.split(' ')) : []), [line])
  const [mode, setMode] = useState<'guided' | 'memory'>('guided')
  const [at, setAt] = useState(0)
  const [slips, setSlips] = useState(0)
  const [show, setShow] = useState(false)
  const [bad, setBad] = useState<string | null>(null)
  const [saved, setSaved] = useState<string>('')
  const great = useAsync(() => lessonsFor(id), [id])
  const mineAt = (ply: number) => (ply % 2 === 0) === (line?.side === 'white')
  const done = at >= list.length - 1
  const mine = !done && mineAt(at)

  useEffect(() => {
    if (!line || done || mine) return
    const t = setTimeout(() => { play(soundFor(list[at + 1]!.san)); setAt(at + 1) }, at === 0 ? 700 : 500)
    return () => clearTimeout(t)
  }, [at, mode, mine, done])
  const finish = () => {
    if (mode !== 'memory') return
    setSaved('Saving…')
    api<{ step: number; due_at: number }>('/api/cards', 'POST', { line: id, clean: slips === 0, day: today() }).then(
      (r) => { const d = Math.max(1, Math.round((r.due_at - Date.now()) / 86_400_000)); setSaved(slips ? 'Run it once more to make it stick.' : `Remembered. It comes back in ${d} ${d === 1 ? 'day' : 'days'}.`) },
      (e: Error) => setSaved(`This run was not saved. ${e.message}`))
  }
  useEffect(() => { if (done && line) finish() }, [done])
  if (!line) return <div className="page"><h1>No such opening</h1><Link href="/learn">Back to Learn</Link></div>

  const start = (m: typeof mode) => { setMode(m); setAt(0); setSlips(0); setShow(false); setBad(null); setSaved('') }
  const target = list[at + 1]
  const move = (uci: string) => {
    if (uci === target!.uci) { play(soundFor(target!.san)); setShow(false); setBad(null); setAt(at + 1) }
    else { play('bad'); setBad(uci); if (mode === 'memory') { setSlips(slips + 1); setShow(true) } }
  }
  const mineIndex = (ply: number) => Math.floor(line.side === 'white' ? ply / 2 : (ply - 1) / 2)
  // The reason for the move being asked for, or the one just played while the reply is on its way.
  const why = mine ? line.why[mineIndex(at)] : at > 0 && mineAt(at - 1) ? line.why[mineIndex(at - 1)] : ''
  const hint = mine && (mode === 'guided' || show)
  const by = MENTORS.filter((m) => m.lines.includes(line.id)).map((m) => m.name)
  return (
    <div className="table">
      <section className="table-board">
        <Board fen={list[at]!.fen} flip={line.side === 'black'} last={list[at]!.uci} turn={mine ? line.side : null} onMove={move}
          arrows={hint ? [{ from: target!.uci.slice(0, 2), to: target!.uci.slice(2, 4) }] : []} marks={bad && mine ? { [bad.slice(0, 2)]: 'bad' } : {}} />
        <div className="caption caption-tall" role="status">
          <strong>{done ? 'End of the line' : mine ? (mode === 'guided' ? `Play ${target!.san}` : bad ? `The move is ${target!.san}` : 'What comes next?') : 'Your opponent answers…'}</strong>
          <span className="wide">{done ? line.plan : mode === 'guided' || bad ? why : 'Play it from memory.'}</span>
        </div>
      </section>
      <section className="table-side">
        <h1>{line.name}</h1>
        <p className="lede">{line.side === 'white' ? 'You play White.' : `You play Black against 1.${line.vs}.`} {by.length > 0 && `Played by ${by.join(', ')}.`}</p>
        <div className="steps-two" aria-label="Training steps">
          <span className={mode === 'guided' ? 'on' : ''}>1. Follow the arrows</span><span className={mode === 'memory' ? 'on' : ''}>2. Play it from memory</span>
        </div>
        {done && (
          <div className="result">
            {mode === 'guided' ? <p>Now the same moves without arrows.</p> : <p>{slips ? `${slips} ${slips === 1 ? 'slip' : 'slips'}. ` : 'No slips. '}{saved}</p>}
            <div className="actions">
              <button className="btn btn-main" onClick={() => start('memory')}>{mode === 'guided' ? 'Play it from memory' : 'Run it again'}</button>
              {mode === 'memory' && <Link className="btn" href="/learn">Back to Learn</Link>}
            </div>
          </div>
        )}
        <MoveList list={mode === 'guided' ? list : list.slice(0, at + 1)} at={at} go={() => {}} />
        <h2>The plan after this</h2><p>{line.plan}</p>
        {great.value && great.value.length > 0 && <div className="group"><h2>See it in a great game</h2><ul className="rows">{great.value.slice(0, 3).map(({ game: g }) => (
          <li key={g.id}><Link href={`/lessons/${g.id}`}><span>{g.title || `${surname(g.white)} against ${surname(g.black)}`}</span><span className="muted">{g.year}</span></Link></li>))}</ul></div>}
        {!done && <div className="actions">{mode === 'guided' ? <button className="btn" onClick={() => start('memory')}>I know this, test me</button> : <><button className="btn" disabled={!mine} onClick={() => { setShow(true); setSlips(slips + 1) }}>Show the move</button><button className="btn" onClick={() => start('guided')}>Follow the arrows again</button></>}</div>}
      </section>
    </div>
  )
}
