import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import { Board } from '../board/Board'
import { Face, Loading, Notice, ReadButton } from '../board/parts'
import { api, today } from '../lib/api'
import { parts, uciOf } from '../lib/chess'
import { PRAISE } from '../lib/coach'
import { engine } from '../lib/engine'
import { useAsync, useTitle } from '../lib/hooks'
import { judgeTry } from '../lib/review'
import { dueSlips, position, sitting, slipsFrom, unreviewed, type Slip, type SlipCard, type SlipGame } from '../lib/slips'
import { play, soundFor } from '../lib/sound'
import { useVoice } from '../lib/voice'

const load = async () => {
  const r = await api<{ games: SlipGame[]; cards: SlipCard[] }>('/api/slips')
  return { all: slipsFrom(r.games, r.cards), waiting: unreviewed(r.games) }
}
const count = (n: number) => `${n} ${n === 1 ? 'position' : 'positions'}`

/** On Today only while something is ready, on Puzzles always. */
export function MistakesLink({ always }: { always?: boolean }) {
  const { value } = useAsync(load, [])
  const n = value ? dueSlips(value.all, Date.now()).length : 0
  if (!n) return always && <Link href="/puzzles/mine">Practise your own mistakes</Link>
  return <div className="group"><h2>From your own games</h2><p>{count(n)} you got wrong {n === 1 ? 'is' : 'are'} ready for another try.</p><Link className="btn" href="/puzzles/mine">Try {n === 1 ? 'it' : 'them'} again</Link></div>
}

export function Mistakes() {
  useTitle('Your own mistakes')
  const slips = useAsync(load, [])
  const [queue, setQueue] = useState<Slip[] | null>(null)
  const [at, setAt] = useState(0)
  const [found, setFound] = useState(0)
  // A sitting is fixed when it starts, so answering never reorders what is left.
  const start = (from: Slip[]) => { setQueue(sitting(from).filter(position)); setAt(0); setFound(0) }
  if (slips.error) return <div className="page"><Notice retry={slips.reload}>{slips.error}</Notice></div>
  if (!slips.value) return <div className="page"><Loading /></div>

  if (queue?.[at]) return <div className="table"><Again key={queue[at].id} slip={queue[at]} number={at} of={queue.length} next={(clean) => { if (clean) setFound(found + 1); setAt(at + 1) }} /></div>
  if (queue?.length) return (
    <div className="page">
      <h1>That was the last one</h1>
      <div className="talk"><Face /><p className="lede">{found === queue.length ? `All ${queue.length === 1 ? 'done' : queue.length} on the first try! You will not fall for these so easily again.` : `${found} of ${queue.length} on the first try. The others come back soon, and that is how they stick.`}</p></div>
      <div className="actions"><Link className="btn btn-main" href="/play">Play a game</Link><button className="btn" onClick={() => { setQueue(null); slips.reload() }}>Back to my mistakes</button></div>
    </div>
  )

  const { all, waiting } = slips.value
  const open = all.filter((s) => !s.fixed)
  const due = dueSlips(all, Date.now())
  const soonest = Math.min(...open.map((s) => s.due))
  const hours = Math.max(1, Math.round((soonest - Date.now()) / 3_600_000))
  return (
    <div className="page">
      <h1>Your own mistakes</h1>
      <p className="lede">The best puzzles are your own. Positions you got wrong come back here until you get them right without thinking twice.</p>
      {all.length > 0 && <dl className="figures">
        <div><dt>Ready now</dt><dd>{due.length}</dd></div>
        <div><dt>Coming back</dt><dd>{open.length - due.length}</dd></div>
        <div><dt>Fixed</dt><dd>{all.length - open.length}</dd></div>
      </dl>}
      {due.length > 0 ? <button className="btn btn-main" onClick={() => start(due)}>Start with {count(Math.min(8, due.length))}</button>
        : open.length > 0 ? <div className="group"><p>Nothing is ready yet. The next one comes back in about {hours < 36 ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : `${Math.round(hours / 24)} days`}.</p><button className="btn" onClick={() => start(open)}>Practise now anyway</button></div>
        : all.length > 0 ? <p>Everything here is fixed. New ones come from your next games.</p>
        : !waiting.length && <div className="group"><p>Nothing here yet. Play a game and look at its review, and your biggest mistakes will wait for you here the next day.</p><Link className="btn btn-main" href="/play">Play a game</Link></div>}
      {waiting.length > 0 && <div className="group"><h2>{waiting.length === 1 ? 'One game is' : `${waiting.length} games are`} not reviewed yet</h2>
        <p>Mistakes are found when you open the review.</p>
        <ul className="rows">{waiting.slice(0, 5).map((g) => <li key={g.id}><Link href={`/review/${g.id}`}><span>{g.opponent}</span><span className="muted">{when(g.at)}</span></Link></li>)}</ul></div>}
      <p className="muted">A mistake is fixed after four right answers, spread over about two weeks. This does not change your puzzle rating.</p>
      <Link href="/puzzles">All puzzles</Link>
    </div>
  )
}

const when = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })

function Again({ slip, number, of, next }: { slip: Slip; number: number; of: number; next: (clean: boolean) => void }) {
  const [spot] = useState(() => position(slip)!)
  const [say, setSay] = useState('')
  const [tried, setTried] = useState<string | null>(null)
  const [state, setState] = useState<'ask' | 'checking' | 'done'>('ask')
  const [shown, setShown] = useState(false)
  const [saved, setSaved] = useState('')
  const [trouble, setTrouble] = useState('')
  /** Decided by the first answer: right, or wrong or shown. */
  const clean = useRef<boolean | null>(null)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const text = say || (state === 'checking' ? 'Let me look at that…' : `You had this position against ${slip.opponent.replace(/^Computer: .*/, 'the computer')} on ${when(slip.at)}, and it went wrong. Your move! What do you play this time?`)
  const voice = useVoice(state === 'checking' ? '' : text)

  const save = () => {
    setSaved('Saving…')
    api<{ step: number; due_at: number }>('/api/cards', 'POST', { line: slip.id, clean: clean.current, day: today() }).then(
      (r) => {
        const days = Math.round((r.due_at - Date.now()) / 86_400_000)
        setSaved(!clean.current ? 'This one comes back soon.' : r.step >= 4 ? 'Fixed! You have got this one for good.' : `It comes back in ${Math.max(1, days)} ${days > 1 ? 'days' : 'day'}.`)
      },
      (e: Error) => setSaved(`Not saved. ${e.message}`))
  }
  const first = (ok: boolean) => { if (clean.current === null) clean.current = ok }

  const onMove = async (uci: string) => {
    const c = new Chess(spot.before.fen)
    const { san } = c.move(parts(uci))
    play(soundFor(san))
    setTried(uci)
    setSay('')
    setTrouble('')
    setState('checking')
    try {
      const v = uci === spot.played.uci ? { good: false, why: slip.moment.why } : await judgeTry(spot.before, uci, spot.best, engine.analyse)
      if (!live.current) return
      if (v.good) {
        first(true)
        play('good')
        setSay(`${clean.current ? `${PRAISE[number % PRAISE.length]} ` : ''}${san} is the way.${uci === spot.best.uci ? '' : ` ${spot.bestSan} was strong too.`} In the game you played ${spot.played.san}. ${slip.moment.why}`)
        setState('done')
        save()
        return
      }
      first(false)
      play('bad')
      setSay(uci === spot.played.uci ? `${san} is what you played in the game! ${v.why} Look for something else.` : `Not ${san}. ${v.why} Try again.`)
      // Long enough to see the move, then back to the question.
      await new Promise((r) => setTimeout(r, 900))
    } catch (e) { if (live.current) setTrouble((e as Error).message) }
    if (live.current) { setTried(null); setState('ask') }
  }
  const show = () => { first(false); setShown(true); setSay(`${spot.bestSan} was the move. Play it on the board, so your hand remembers it too.`) }
  const now = tried ? (() => { const c = new Chess(spot.before.fen); const m = c.move(parts(tried)); return { fen: c.fen(), last: uciOf(m) } })() : { fen: spot.before.fen, last: spot.before.uci || undefined }
  return (
    <>
      <section className="table-board">
        <Board fen={now.fen} last={now.last} flip={slip.color === 'black'} turn={state === 'ask' ? slip.color : null} onMove={(u) => void onMove(u)}
          arrows={shown && state === 'ask' ? [{ from: spot.best.uci.slice(0, 2), to: spot.best.uci.slice(2, 4), tone: 'good' }] : []}
          marks={tried && state !== 'checking' ? { [tried.slice(2, 4)]: 'good' } : {}} label="A position from your own game" />
      </section>
      <section className="table-side basics-side">
        <div className="basics-head">
          <h1>From your own games</h1>
          <p className="muted">{number + 1} of {of}. You play {slip.color === 'white' ? 'White' : 'Black'}.</p>
          <Link href={`/review/${slip.game}`}>See the whole game</Link>
        </div>
        <div className="talk lesson-talk">
          <Face />
          <div>
            <p role="status" className={state === 'done' && clean.current ? 'good' : ''}>{text}</p>
            {saved && <p className="muted">{saved}{saved.startsWith('Not') && <> <button className="link" onClick={save}>Try again</button></>}</p>}
            {trouble && <Notice>{trouble}</Notice>}
            <div className="actions">
              {state === 'done' ? <button className="btn btn-main" onClick={() => next(Boolean(clean.current))}>{number + 1 === of ? 'Finish' : 'Next position'}</button>
                : !shown && <button className="btn" disabled={state === 'checking'} onClick={show}>Show me</button>}
              <ReadButton voice={voice} />
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
