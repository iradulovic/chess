import { useMemo, useState } from 'react'
import { Link } from 'wouter'
import type { Color, RatingKind, Result } from '../../shared/types'
import { Loading, Notice } from '../board/parts'
import { api, today, useMe } from '../lib/api'
import { shortOpening } from '../lib/chess'
import { useAsync, useTitle } from '../lib/hooks'

type Point = { kind: RatingKind; at: number; rating: number; rd: number }
type G = { id: string; kind: string; color: Color; result: Result; opening: string | null; at: number; accuracy: number | null; blunders: number | null }
type Data = { history: Point[]; games: G[]; puzzles: { total: number; solved: number }; days: string[] }
const KINDS: [RatingKind, string][] = [['bot', 'Computer'], ['friend', 'Friends'], ['puzzle', 'Puzzles']]
const date = (t: number, year = false) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) })
const tally = (gs: G[]) => {
  const win = gs.filter((g) => g.result === (g.color === 'white' ? '1-0' : '0-1')).length
  const draw = gs.filter((g) => g.result === '1/2-1/2').length
  return { win, draw, loss: gs.length - win - draw, n: gs.length }
}

export function Progress() {
  useTitle('Progress')
  const { me } = useMe()
  const load = useAsync(() => api<Data>('/api/progress'), [])
  const [kind, setKind] = useState<RatingKind>('bot')
  if (load.error) return <div className="page"><Notice retry={load.reload}>{load.error}</Notice></div>
  if (!load.value) return <div className="page"><Loading /></div>
  const { history, games, puzzles, days } = load.value
  const points = history.filter((h) => h.kind === kind)
  const reviewed = games.filter((g) => g.blunders !== null).slice(0, 20).reverse()
  const openings = [...Map.groupBy(games.filter((g) => g.opening), (g) => `${g.color}|${shortOpening(g.opening).split(':')[0]}`)].map(([k, gs]) => ({ color: k.split('|')[0]!, name: k.split('|')[1]!, ...tally(gs) })).sort((a, b) => b.n - a.n).slice(0, 8)
  const all = tally(games)
  return (
    <div className="page">
      <h1>Progress</h1>
      <dl className="figures">
        <div><dt>Games</dt><dd>{all.n}</dd></div>
        <div><dt>Won</dt><dd>{all.n ? `${Math.round((all.win / all.n) * 100)}%` : '—'}</dd></div>
        <div><dt>Puzzles solved</dt><dd>{puzzles.solved}</dd></div>
        <div><dt>Days in a row</dt><dd>{me.streak}</dd></div>
      </dl>
      <section className="group">
        <fieldset className="choice"><legend>Rating</legend><div>{KINDS.map(([k, l]) => <label key={k}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /><span>{l}</span></label>)}</div></fieldset>
        {points.length ? <RatingChart points={points} /> : <p className="muted">{kind === 'puzzle' ? <>Solve your first puzzle to start this graph. <Link href="/puzzles">Go to puzzles</Link></> : <>Finish a rated game to start this graph. <Link href="/play">Play</Link></>}</p>}
      </section>
      <div className="split">
        <section className="group"><h2>Results by colour</h2>
          {all.n ? (['white', 'black'] as const).map((c) => <Wdl key={c} name={c === 'white' ? 'With White' : 'With Black'} t={tally(games.filter((g) => g.color === c))} />) : <p className="muted">Your wins, draws and losses appear after your first game.</p>}
        </section>
        <section className="group"><h2>Blunders per game</h2>
          {reviewed.length ? <Blunders games={reviewed} /> : <p className="muted">Review a finished game and its blunders are counted here. Fewer is the clearest sign of improvement.</p>}
        </section>
      </div>
      <section className="group"><h2>Your openings</h2>
        {openings.length ? <div className="scroll"><table><thead><tr><th>Opening</th><th>As</th><th>Games</th><th>Won</th><th>Drawn</th><th>Lost</th></tr></thead>
          <tbody>{openings.map((o) => <tr key={o.color + o.name}><td>{o.name}</td><td>{o.color === 'white' ? 'White' : 'Black'}</td><td>{o.n}</td><td>{o.win}</td><td>{o.draw}</td><td>{o.loss}</td></tr>)}</tbody></table></div> : <p className="muted">The openings you play collect here.</p>}
      </section>
      <section className="group"><h2>Days you played</h2><Calendar days={days} /></section>
      <section className="group"><h2>All games</h2>
        {games.length ? <GameList games={games} /> : <Link className="btn btn-main" href="/play">Play your first game</Link>}
      </section>
    </div>
  )
}

function GameList({ games }: { games: G[] }) {
  const [n, setN] = useState(15)
  return <><ul className="rows">{games.slice(0, n).map((g) => {
    const t = tally([g])
    return <li key={g.id}><Link href={`/review/${g.id}`}><span><strong>{t.win ? 'Won' : t.draw ? 'Draw' : 'Lost'}</strong> with {g.color === 'white' ? 'White' : 'Black'}<span className="muted sub">{shortOpening(g.opening)}</span></span><span className="muted">{g.accuracy !== null ? `${Math.round(g.accuracy)}% accurate` : 'Not reviewed'} · {date(g.at)}</span></Link></li>
  })}</ul>{games.length > n && <button className="btn" onClick={() => setN(n + 30)}>Show more</button>}</>
}

function RatingChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 720, H = 220, L = 44, R = 64, T = 14, B = 26
  const { x, y, ticks } = useMemo(() => {
    const lo = Math.min(...points.map((p) => p.rating)), hi = Math.max(...points.map((p) => p.rating))
    const step = hi - lo > 500 ? 200 : hi - lo > 200 ? 100 : 50
    const a = Math.floor((lo - 15) / step) * step, b = Math.ceil((hi + 15) / step) * step
    const n = Math.max(1, points.length - 1)
    return {
      // Evenly spaced games read better than calendar gaps.
      x: (i: number) => L + (points.length === 1 ? 0.5 : i / n) * (W - L - R),
      y: (r: number) => T + (1 - (r - a) / (b - a)) * (H - T - B),
      ticks: Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step),
    }
  }, [points])
  const last = points.length - 1
  const at = hover ?? last
  const p = points[at]!
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - b.left) / b.width) * W
    setHover(Math.max(0, Math.min(last, Math.round(((px - L) / (W - L - R)) * last))))
  }
  return (
    <figure className="chart">
      <figcaption role="status"><strong>{Math.round(p.rating)}</strong> <span className="muted">{hover === null ? 'now' : date(p.at, true)}{p.rd > 110 ? ', still settling' : `, give or take ${Math.round(p.rd * 2)}`}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Rating from ${Math.round(points[0]!.rating)} to ${Math.round(points[last]!.rating)} over ${points.length} results`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        <polyline className="series" points={points.map((q, i) => `${x(i)},${y(q.rating)}`).join(' ')} />
        <line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} opacity={hover === null ? 0 : 1} />
        <circle className="mark" cx={x(at)} cy={y(p.rating)} r="5" />
        {hover === null && <text className="end" x={x(last) + 11} y={y(p.rating) + 5}>{Math.round(p.rating)}</text>}
        <text x={L} y={H - 6}>{date(points[0]!.at)}</text>
        {last > 0 && <text x={W - R} y={H - 6} textAnchor="end">{date(points[last]!.at)}</text>}
      </svg>
    </figure>
  )
}

function Wdl({ name, t }: { name: string; t: ReturnType<typeof tally> }) {
  return (
    <div className="wdl"><span>{name}</span>
      {t.n ? <div className="wdl-bar" role="img" aria-label={`${t.win} won, ${t.draw} drawn, ${t.loss} lost`}>{t.win > 0 && <i className="w" style={{ flex: t.win }} />}{t.draw > 0 && <i className="d" style={{ flex: t.draw }} />}{t.loss > 0 && <i className="l" style={{ flex: t.loss }} />}</div> : <div className="wdl-bar" />}
      <span className="muted">{t.win} won, {t.draw} drawn, {t.loss} lost</span></div>
  )
}
function Blunders({ games }: { games: G[] }) {
  const max = Math.max(3, ...games.map((g) => g.blunders!))
  return (
    <div className="bars" role="img" aria-label={`Blunders in your last ${games.length} reviewed games: ${games.map((g) => g.blunders).join(', ')}`}>
      {games.map((g) => <Link key={g.id} href={`/review/${g.id}`} title={`${date(g.at)}: ${g.blunders} ${g.blunders === 1 ? 'blunder' : 'blunders'}`}><span>{g.blunders}</span><i style={{ height: `${(g.blunders! / max) * 90}px` }} /></Link>)}
    </div>
  )
}
function Calendar({ days }: { days: string[] }) {
  const set = new Set(days)
  const end = Date.parse(today())
  // Whole weeks, Monday first, ending with this one.
  const monday = end - ((new Date(end).getUTCDay() + 6) % 7) * 86_400_000
  const weeks = Array.from({ length: 18 }, (_, w) => Array.from({ length: 7 }, (_, d) => monday - (17 - w) * 7 * 86_400_000 + d * 86_400_000))
  const n = weeks.flat().filter((t) => set.has(new Date(t).toISOString().slice(0, 10))).length
  return <div className="calendar" role="img" aria-label={`Played on ${n} days in the last 18 weeks`}>{weeks.map((w) => <div key={w[0]}>{w.map((t) => { const d = new Date(t).toISOString().slice(0, 10); return <i key={d} title={d} className={t > end ? 'future' : set.has(d) ? 'on' : ''} /> })}</div>)}</div>
}
