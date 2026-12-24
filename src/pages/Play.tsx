import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { LEVELS } from '../../shared/levels'
import type { Clock, Color, GameRow } from '../../shared/types'
import { api, useMe } from '../lib/api'
import { useAsync, useTitle } from '../lib/hooks'
import { MENTORS } from '../lib/mentors'
import { savedBotGame, startBotGame } from './BotGame'
import { OnlineLink } from './Online'

type Side = Color | 'random'
export const CLOCKS: { label: string; clock: Clock }[] = [
  { label: 'No clock', clock: { kind: 'none' } },
  { label: '5 min', clock: { kind: 'live', base: 300, inc: 0 } },
  { label: '10 min', clock: { kind: 'live', base: 600, inc: 0 } },
  { label: '15 min + 10 s', clock: { kind: 'live', base: 900, inc: 10 } },
  { label: '30 min', clock: { kind: 'live', base: 1800, inc: 0 } },
]
const SLOW: typeof CLOCKS = [
  { label: '1 day a move', clock: { kind: 'daily', days: 1 } },
  { label: '3 days a move', clock: { kind: 'daily', days: 3 } },
  { label: '7 days a move', clock: { kind: 'daily', days: 7 } },
]
export const clockLabel = (c: Clock) => [...CLOCKS, ...SLOW].find((x) => JSON.stringify(x.clock) === JSON.stringify(c))?.label ?? 'Custom clock'

export function Choice<T extends string>({ legend, options, value, set }: { legend: string; options: [T, string][]; value: T; set: (v: T) => void }) {
  return (
    <fieldset className="choice"><legend>{legend}</legend>
      <div>{options.map(([v, l]) => <label key={v}><input type="radio" name={legend} checked={v === value} onChange={() => set(v)} /><span>{l}</span></label>)}</div>
    </fieldset>
  )
}
const SIDES: [Side, string][] = [['white', 'White'], ['random', 'Random'], ['black', 'Black']]

export function Play() {
  useTitle('Play')
  const [, nav] = useLocation()
  const { me } = useMe()
  const mine = me.ratings.bot?.rating ?? 800
  const near = LEVELS.reduce((a, b) => (Math.abs(b.rating - mine) < Math.abs(a.rating - mine) ? b : a))
  const [level, setLevel] = useState(near.id)
  const [style, setStyle] = useState(() => new URLSearchParams(location.search).get('style') ?? '')
  const [side, setSide] = useState<Side>('random')
  const [clock, setClock] = useState('0')
  // The first game is for finding your feet.
  const [mode, setMode] = useState<'rated' | 'friendly'>(me.played ? 'rated' : 'friendly')
  const [tuning, setTuning] = useState(false)

  const [fClock, setFClock] = useState('s1')
  const [fSide, setFSide] = useState<Side>('random')
  const [rated, setRated] = useState<'yes' | 'no'>('yes')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = useAsync(() => api<GameRow[]>('/api/friend'), [])
  const paused = savedBotGame()

  const start = () => {
    startBotGame({ level, mentor: style || null, color: side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side, clock: CLOCKS[+clock]!.clock, casual: mode === 'friendly' })
    nav('/play/computer')
  }
  const invite = async () => {
    setBusy(true)
    setError('')
    try {
      const pick = fClock[0] === 's' ? SLOW[+fClock[1]!]! : CLOCKS[+fClock]!
      const { id } = await api<{ id: string }>('/api/friend', 'POST', { clock: pick.clock, color: fSide, rated: rated === 'yes' })
      nav(`/g/${id}`)
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const chosen = LEVELS[level - 1]!
  const terms = [side !== 'random' && `you play ${side}`, clock !== '0' && CLOCKS[+clock]!.label].filter(Boolean).join(', ')
  const go = <button className="btn btn-main" onClick={start}>Start game</button>
  const slow = fClock[0] === 's'
  return (
    <div className="page">
      <h1>Play</h1>
      {paused && <div className="banner"><p>You have a game in progress. Starting another one replaces it.</p><div className="actions"><Link className="btn" href="/play/computer">Continue your game</Link></div></div>}
      {!!open.value?.length && (
        <section className="group"><h2>Your open games</h2>
          <ul className="rows">{open.value.map((g) => (
                <li key={g.id}><Link href={`/g/${g.id}`}>
                  <span>{g.status === 'waiting' ? 'Invitation not accepted yet' : g.white_id === me.user!.id ? g.black_name : g.white_name}</span>
                  <span className="muted">{g.clock && clockLabel(JSON.parse(g.clock))}</span>
                </Link></li>
              ))}</ul>
        </section>
      )}
      <div className="ways">
        <section className="way">
          <h2>Play the computer</h2>
          <p><strong>{chosen.name}</strong> <span className="muted">{chosen.rating}{level === near.id && ', your level'}{style && `, after ${MENTORS.find((m) => m.id === style)?.name}`}{terms && `, ${terms}`}</span></p>
          <p className="muted">{mode === 'rated' ? 'Counts for your rating.' : me.played ? 'Friendly, with hints and take-backs.' : 'A friendly first game, with hints and take-backs.'}</p>
          {!tuning && go}
          {/* Opened here rather than by the browser, so the button and the settings move together. */}
          <details open={tuning}><summary onClick={(e) => { e.preventDefault(); setTuning(!tuning) }}>Change level, clock or colour</summary>
          <fieldset className="ladder"><legend>Level</legend>
            {LEVELS.map((l) => (
              <label key={l.id}><input type="radio" name="level" checked={level === l.id} onChange={() => setLevel(l.id)} />
                <span className="rung" style={{ '--h': `${16 + l.id * 9}px` } as React.CSSProperties} aria-hidden="true" />
                <span className="ladder-name">{l.name}{l.id === near.id && <em>Your level</em>}</span>
                <span className="muted ladder-about">{l.about}</span><span className="ladder-rating">{l.rating}</span>
              </label>
            ))}
          </fieldset>
          <label className="field"><span>Plays in the style of</span>
            <select value={style} onChange={(e) => setStyle(e.target.value)}>
              <option value="">Nobody in particular</option>
              {MENTORS.map((m) => <option key={m.id} value={m.id}>{m.name}: {m.style.toLowerCase()}</option>)}
            </select>
          </label>
          <Choice legend="You play" options={SIDES} value={side} set={setSide} />
          <Choice legend="Your clock" options={CLOCKS.map((c, i) => [String(i), c.label])} value={clock} set={setClock} />
          <Choice legend="Kind of game" options={[['rated', 'Rated'], ['friendly', 'Friendly: hints and take-backs']]} value={mode} set={setMode} />
          </details>
          {tuning && <div className="way-go">{go}</div>}
        </section>
        <section className="way">
          <h2>Play someone online</h2>
          <p className="muted">Challenge anyone who is on the site right now.</p>
          <OnlineLink />
        </section>
        <section className="way">
          <h2>Invite a friend</h2>
          <p className="muted">Send a link. They play in the browser, no account needed. {slow ? SLOW[+fClock[1]!]!.label : CLOCKS[+fClock]!.label}.</p>
          <button className="btn" disabled={busy} onClick={invite}>Create invitation</button>
          {error && <p className="error" role="alert">{error}</p>}
          <details><summary>Change clock, colour or rating</summary>
          <Choice legend="Live, both online now" options={CLOCKS.map((c, i) => [String(i), c.label])} value={fClock} set={setFClock} />
          <Choice legend="Slow, a move when you have time" options={SLOW.map((c, i) => [`s${i}`, c.label])} value={fClock} set={setFClock} />
          <Choice legend="Your colour" options={SIDES} value={fSide} set={setFSide} />
          {me.user!.guest
            ? <p className="muted">Games between friends count for rating when both of you have a username. <Link href="/account?back=/play">Pick one</Link></p>
            : <Choice legend="Rating" options={[['yes', 'Rated'], ['no', 'Just for fun']]} value={rated} set={setRated} />}
          </details>
        </section>
      </div>
    </div>
  )
}
