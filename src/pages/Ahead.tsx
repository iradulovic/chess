import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import { Board } from '../board/Board'
import { Face, Loading, Notice, ReadButton } from '../board/parts'
import { holds, judge, LEVELS, reached, step, taskFrom, type Level, type Task } from '../lib/ahead'
import { api, today, useMe } from '../lib/api'
import { PRAISE } from '../lib/coach'
import { useTitle } from '../lib/hooks'
import { around } from '../lib/puzzles'
import { play, soundFor } from '../lib/sound'
import { useVoice } from '../lib/voice'

/** A task the player has not had this visit. A little below their puzzle rating, because seeing it in the head is the hard part. */
async function find(rating: number, level: Level, seen: Set<string>): Promise<Task | null> {
  for (const spread of [1, 3, 8]) {
    const pool = (await around(rating - 200, spread)).filter((p) => !seen.has(p.id)).sort(() => Math.random() - 0.5)
    for (const p of pool) { const t = taskFrom(p, level); if (t) return t }
  }
  return null
}

export function Ahead() {
  useTitle('See ahead')
  const { me } = useMe()
  const [level, setLevel] = useState<Level | null>(null)
  const [task, setTask] = useState<Task | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  /** Answers at this level, and all of this visit. */
  const [run, setRun] = useState<boolean[]>([])
  const [score, setScore] = useState<boolean[]>([])
  const [news, setNews] = useState('')
  const seen = useRef(new Set<string>())
  const turn = useRef(0)

  const load = useCallback(async (l: Level | null) => {
    const mine = ++turn.current
    setState('loading')
    try {
      const at = l ?? reached(await api<{ line_id: string }[]>('/api/cards'))
      const t = await find(me.ratings.puzzle?.rating ?? 800, at, seen.current)
      // A quicker change of level may have overtaken this one.
      if (mine !== turn.current) return
      if (t) seen.current.add(t.id)
      setLevel(at)
      setTask(t)
      setState(t ? 'ready' : 'empty')
    } catch { if (mine === turn.current) setState('error') }
  }, [me.ratings.puzzle?.rating])
  useEffect(() => { void load(null) }, [])

  const choose = (l: Level) => { setLevel(l); setRun([]); setNews(''); void load(l) }
  const next = (clean: boolean) => {
    const now = [...run, clean], to = step(level!, now)
    setScore([...score, clean])
    setRun(to === level ? now : [])
    setNews(to > level! ? `Three in a row! Now ${to} moves.` : to < level! ? `Let us go back to ${to} moves for a while.` : '')
    void load(to)
  }
  const side = (
    <div className="basics-head">
      <h1>See ahead</h1>
      <p className="muted">{score.length ? `${score.filter(Boolean).length} of ${score.length} without help.` : 'The pieces stay still. The moves happen in your head.'}</p>
      <fieldset className="choice"><legend>Moves to imagine</legend><div>
        {LEVELS.map((l) => <label key={l}><input type="radio" name="ahead" checked={level === l} onChange={() => choose(l)} /><span>{l}</span></label>)}
      </div></fieldset>
      <Link href="/puzzles">All puzzles</Link>
    </div>
  )
  return (
    <div className="table">
      {state === 'ready' && task && level ? <Imagine key={task.id + level} task={task} level={level} news={news} number={score.length} next={next}>{side}</Imagine> : <>
        <section className="table-board"><div className="board board-empty">{state === 'loading' ? <Loading /> : state === 'empty' ? <p>You have had all of these. Pick another number of moves.</p> : <Notice retry={() => void load(level)}>The exercise did not load.</Notice>}</div></section>
        <section className="table-side basics-side">{side}</section></>}
    </div>
  )
}

function Imagine({ task: t, level, news, number, next, children }: { task: Task; level: Level; news: string; number: number; next: (clean: boolean) => void; children: React.ReactNode }) {
  /** How many of the told moves are really played on the board. */
  const [shown, setShown] = useState(0)
  const [from, setFrom] = useState('')
  const [say, setSay] = useState('')
  const [wrong, setWrong] = useState<string[]>([])
  const [arrow, setArrow] = useState(false)
  const [clean, setClean] = useState(true)
  const [solved, setSolved] = useState<{ san: string; fen: string; uci: string } | null>(null)
  const [saved, setSaved] = useState('')
  const end = t.told.length
  const you = t.side === 'white' ? 'White' : 'Black'
  const them = t.side === 'white' ? 'Black' : 'White'
  const ask = 'What do you play now? Tap your piece where it stands after these moves, then where it goes.'
  const voice = useVoice(say || `${news} You play ${you}. ${t.told.map((m) => `${m.mine ? 'You play' : `${them} plays`} ${m.san}.`).join(' ')} ${ask}`.trim())

  // Once solved, the whole line runs on the board, so you can compare it with what you saw.
  const played = solved !== null && shown > end
  useEffect(() => {
    if (!solved || played) return
    const timer = setTimeout(() => { play(soundFor(shown < end ? t.told[shown]!.san : solved.san)); setShown(shown + 1) }, 650)
    return () => clearTimeout(timer)
  }, [solved, shown, played])

  const save = (ok: boolean) => {
    setSaved('')
    api('/api/cards', 'POST', { line: `ahead-${level}`, clean: ok, day: today() }).catch((e: Error) => setSaved(`Not saved. ${e.message}`))
  }
  const tap = (sq: string) => {
    if (solved) return
    setArrow(false)
    if (!from || holds(t, sq)) {
      if (!holds(t, sq)) { setSay(`After those moves you have no piece on ${sq}. Go through them once more.`); return }
      setFrom(sq === from ? '' : sq)
      setSay('')
      return
    }
    const v = judge(t, from, sq)
    setFrom('')
    // Not a move at all: the picture is off, but that is no wrong answer yet.
    if (v.kind === 'impossible') { setSay(`The piece on ${from} cannot go to ${sq} after those moves. Look again.`); return }
    if (v.kind === 'wrong') { play('bad'); setClean(false); setWrong([...wrong, v.san]); setSay(`${v.san} is possible, but there is something better. Go through the moves once more.`); return }
    play('good')
    setSolved(v)
    setSay(clean ? `${PRAISE[number % PRAISE.length]} ${v.san}. You saw ${level} moves ahead without touching a piece.` : `${v.san}, that is it. With a little help this time.`)
    save(clean)
  }
  const help = () => {
    setClean(false)
    setFrom('')
    if (shown < end) { play(soundFor(t.told[shown]!.san)); setShown(shown + 1); setSay('') } else { setArrow(true); setSay(`${t.answerSan} is the move. Tap it on the board.`) }
  }
  const last = shown > end ? solved!.uci : t.told[shown - 1]?.uci
  return (
    <>
      <section className="table-board">
        <Board fen={shown > end ? solved!.fen : t.fens[shown]!} flip={t.side === 'black'} last={last} onTap={solved ? undefined : tap} marks={from ? { [from]: 'hint' } : {}}
          arrows={arrow ? [{ from: t.answer.slice(0, 2), to: t.answer.slice(2, 4), tone: 'good' }] : []} label={`See ahead, you play ${you}`} />
      </section>
      <section className="table-side basics-side">
        {children}
        <div className="talk lesson-talk">
          <Face />
          <div>
            {news && !say && <p className="good">{news}</p>}
            <p>You play {you}. Imagine these moves:</p>
            <ol className="told">{t.told.map((m, i) => <li key={i} className={i < shown ? 'told-done' : ''}><span className="muted">{m.mine ? 'You' : them}</span> <strong>{m.san}</strong></li>)}</ol>
            <p role="status" className={solved && clean ? 'good' : ''}>{say || (from ? `From ${from} to where?` : ask)}</p>
            {saved && <p className="muted">{saved} <button className="link" onClick={() => save(clean)}>Try again</button></p>}
            <div className="actions">
              {solved ? <button className="btn btn-main" onClick={() => next(clean)}>Next</button>
                : !arrow && <button className="btn" onClick={help}>{shown < end ? 'Play one move for me' : 'Show me'}</button>}
              <ReadButton voice={voice} />
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
