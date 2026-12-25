import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { Board } from '../board/Board'
import { MoveList } from '../board/parts'
import { api, today } from '../lib/api'
import { COACH, PRAISE, videoFor } from '../lib/coach'
import { steps } from '../lib/chess'
import { useAsync, useTitle } from '../lib/hooks'
import { lessonsFor } from '../lib/lessons'
import { surname } from '../lib/library'
import { lineById } from '../lib/lines'
import { MENTORS } from '../lib/mentors'
import { play, soundFor } from '../lib/sound'
import { usePieces } from '../board/pieces'
import { useVoice } from '../lib/voice'

/** The idea first, then a guided run where the coach explains and asks, then the same line from memory. */
export function Opening({ id }: { id: string }) {
  const line = lineById(id)
  useTitle(line?.name ?? 'Opening')
  const list = useMemo(() => (line ? steps(line.moves.split(' ')) : []), [line])
  const coach = line && COACH[line.id]
  const [mode, setMode] = useState<'intro' | 'guided' | 'memory'>(() => (new URLSearchParams(location.search).get('test') ? 'memory' : 'intro'))
  /** What the coach said about the answer you just found. */
  const [praise, setPraise] = useState('')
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
    if (!line || mode === 'intro' || done || mine) return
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
  const mineIndex = (ply: number) => Math.floor(line?.side === 'white' ? ply / 2 : (ply - 1) / 2)
  const asked = mode === 'guided' && mine && !show ? (coach?.ask[mineIndex(at)] ?? '') : ''
  const say = mine ? (coach?.say[mineIndex(at)] ?? '') : ''
  const words = !line || !coach ? '' : mode === 'intro' ? `${line.name}. ${coach.idea}`
    : mode === 'guided' ? `${praise} ${done ? line.plan : asked || (mine ? say : '')}`.trim() : ''
  const voice = useVoice(words)
  if (!line || !coach) return <div className="page"><h1>No such opening</h1><Link href="/learn">Back to Learn</Link></div>

  const start = (m: typeof mode) => { setMode(m); setAt(0); setSlips(0); setShow(false); setBad(null); setSaved(''); setPraise('') }
  const target = list[at + 1]
  const move = (uci: string) => {
    if (uci === target!.uci) { play(soundFor(target!.san)); setPraise(asked ? `${PRAISE[mineIndex(at) % PRAISE.length]} ${say}` : ''); setShow(false); setBad(null); setAt(at + 1) }
    else { play('bad'); setBad(uci); setShow(true); if (mode === 'memory') setSlips(slips + 1) }
  }
  const hint = mine && ((mode === 'guided' && !asked) || show)
  const by = MENTORS.filter((m) => m.lines.includes(line.id)).map((m) => m.name)
  const read = voice.can && <button className="btn" aria-pressed={voice.on} onClick={voice.toggle}>{voice.on ? 'Stop reading' : 'Read aloud'}</button>
  const video = videoFor(line.id)
  const seen = great.value && great.value.length > 0 && <div className="group"><h2>See it in a great game</h2><ul className="rows">{great.value.slice(0, 3).map(({ game: g }) => (
          <li key={g.id}><Link href={`/lessons/${g.id}`}><span>{g.title || `${surname(g.white)} against ${surname(g.black)}`}</span><span className="muted">{g.year}</span></Link></li>))}</ul></div>
  if (mode === 'intro') return (
    <div className="page opening-intro">
      <div className="intro-talk">
        <h1>{line.name}</h1>
        <p className="muted">{line.side === 'white' ? 'You play White.' : `You play Black against 1.${line.vs}.`} {coach.suits}.</p>
        <div className="talk"><Face /><p className="lede">{coach.idea}</p></div>
        <div className="actions"><button className="btn btn-main" onClick={() => start('guided')}>Show me the moves</button><button className="btn" onClick={() => start('memory')}>I know it, test me</button>{read}</div>
      </div>
      <figure className="intro-board"><Board fen={list.at(-1)!.fen} flip={line.side === 'black'} label={`${line.name}, the position you are heading for`} /><figcaption className="muted">This is where you are heading.</figcaption></figure>
      <dl className="deal">
        <div><dt>What you get</dt><dd>{coach.gain}</dd></div>
        <div><dt>What it costs</dt><dd>{coach.cost}</dd></div>
        <div><dt>The usual mistake</dt><dd>{coach.mistake}{coach.see !== undefined && <> <Link href={`/library/${coach.see}`}>Watch the game</Link></>}</dd></div>
      </dl>
      {seen}
      {video && <p>Prefer a person? <a href={video.href} target="_blank" rel="noopener">Anna Cramling explains {video.about} on YouTube</a> <span className="muted">(from {video.from})</span></p>}
    </div>
  )
  return (
    <div className="table">
      <section className="table-board">
        <Board fen={list[at]!.fen} flip={line.side === 'black'} last={list[at]!.uci} turn={mine ? line.side : null} onMove={move}
          arrows={hint ? [{ from: target!.uci.slice(0, 2), to: target!.uci.slice(2, 4) }] : []} marks={bad && mine ? { [bad.slice(0, 2)]: 'bad' } : {}} />
        <div className="caption caption-tall" role="status">
          {mode === 'guided' && praise && <p className="wide good">{praise}</p>}
          <strong>{done ? 'That is the whole opening' : !mine ? 'Your opponent answers…' : asked ? 'Your turn' : mode === 'guided' ? (bad ? `Not this time. The move is ${target!.san}` : `Play ${target!.san}`) : bad ? `The move is ${target!.san}` : 'What comes next?'}</strong>
          <span className="wide">{done ? line.plan : !mine ? '' : mode === 'guided' ? asked || say : show ? line.why[mineIndex(at)] : 'Play it from memory.'}</span>
          {asked && <button className="btn" onClick={() => setShow(true)}>Show me</button>}
        </div>
      </section>
      <section className="table-side">
        <h1>{line.name}</h1>
        {by.length > 0 && <p className="lede">Played by {by.join(', ')}.</p>}
        <div className="steps-two" aria-label="Training steps">
          <span className={mode === 'guided' ? 'on' : ''}>1. Learn the moves</span><span className={mode === 'memory' ? 'on' : ''}>2. Play it from memory</span>
        </div>
        {done && (
          <div className="result">
            {mode === 'guided' ? <p>Now the same moves, without me.</p> : <p>{slips ? `${slips} ${slips === 1 ? 'slip' : 'slips'}. ` : 'No slips. '}{saved}</p>}
            <div className="actions">
              <button className="btn btn-main" onClick={() => start('memory')}>{mode === 'guided' ? 'Play it from memory' : 'Run it again'}</button>
              {mode === 'memory' && <Link className="btn" href="/learn">Back to Learn</Link>}
            </div>
          </div>
        )}
        <MoveList list={list.slice(0, at + 1)} at={at} go={() => {}} />
        {done ? null : <><h2>Keep in mind</h2><p>{coach.mistake}</p></>}
        {seen}
        {!done && <div className="actions">{read}{mode === 'guided' ? <button className="btn" onClick={() => start('memory')}>I know this, test me</button> : <><button className="btn" disabled={!mine} onClick={() => { setShow(true); setSlips(slips + 1) }}>Show the move</button><button className="btn" onClick={() => start('guided')}>Learn the moves again</button></>}</div>}
      </section>
    </div>
  )
}

/** The coach: a knight, because it sees around corners. */
function Face() {
  const set = usePieces()
  return <span className="face" aria-hidden="true"><img src={`/pieces/${set}/wN.svg`} alt="" /></span>
}
