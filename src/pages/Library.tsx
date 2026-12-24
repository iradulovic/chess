import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import type { Color } from '../../shared/types'
import { Board, type Arrow } from '../board/Board'
import { Loading, MoveList, Notice, PlayerBar, StepButtons } from '../board/parts'
import { other, parts, shortOpening, steps } from '../lib/chess'
import { engine } from '../lib/engine'
import { useAsync, useTitle } from '../lib/hooks'
import { classicMoves, fold, library, surname, type Classic } from '../lib/library'
import { lessons } from '../lib/lessons'
import { MENTORS } from '../lib/mentors'
import { winChance } from '../lib/review'
import { play, soundFor } from '../lib/sound'
import { EvalBar } from './Review'

const SETS: [string, string][] = [['famous', 'Famous games'], ['title', 'World championships'], ['recent', 'Recent top games'], ['', 'All games']]

export function Library() {
  useTitle('Library')
  const games = useAsync(library, [])
  const [q, setQ] = useState(() => new URLSearchParams(location.search))
  const [limit, setLimit] = useState(40)
  const who = q.get('who') ?? '', text = q.get('q') ?? ''
  const set = q.get('set') ?? (who || text ? '' : 'famous')
  const change = (next: Record<string, string>) => {
    const p = new URLSearchParams(q)
    for (const [k, v] of Object.entries(next)) p.set(k, v)
    history.replaceState(null, '', `/library?${p}`)
    setQ(p)
    setLimit(40)
  }
  const found = useMemo(() => {
    const words = fold(text).split(/\s+/).filter(Boolean)
    const list = (games.value ?? []).filter((g) => (!set || g.tags.includes(set)) && (!who || g.tags.includes(who)) &&
      words.every((w) => fold(`${g.white} ${g.black} ${g.year} ${g.event} ${g.opening} ${g.title}`).includes(w)))
    return set === 'famous' ? list : list.sort((a, b) => b.year - a.year)
  }, [games.value, set, who, text])
  return (
    <div className="page">
      <h1>Library</h1>
      <p className="lede">Great games from 1851 to today. Watch them, or sit in the winner’s chair and guess the moves.</p>
      <div className="filters">
        <label className="field"><span>Search</span><input type="search" placeholder="Fischer, Sicilian, 1972…" value={text} onChange={(e) => change({ q: e.target.value, ...(set === 'famous' && !q.get('set') && { set: '' }) })} /></label>
        <label className="field"><span>Model games of</span><select value={who} onChange={(e) => change({ who: e.target.value, set: '' })}><option value="">Anyone</option>{MENTORS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      </div>
      <fieldset className="choice"><legend className="sr">Collection</legend><div>{SETS.map(([v, l]) => <label key={l}><input type="radio" name="set" checked={set === v} onChange={() => change({ set: v })} /><span>{l}</span></label>)}</div></fieldset>
      {games.error && <Notice retry={games.reload}>{games.error}</Notice>}
      {!games.value && !games.error && <Loading />}
      {games.value && <>
        {set !== 'famous' && <p className="muted" role="status">{found.length} {found.length === 1 ? 'game' : 'games'}</p>}
        {!found.length && <p>No game matches. Try a surname, an opening or a year.</p>}
        <ul className={set === 'famous' ? 'classics' : 'rows'}>
          {found.slice(0, set === 'famous' ? 100 : limit).map((g) => (
            <li key={g.id}><Link href={`/library/${g.id}`}>
              {set === 'famous'
                ? <><span className="classic-year">{g.year}</span><span><strong>{g.title}</strong><span className="muted">{surname(g.white)} against {surname(g.black)}</span><span>{g.note}</span></span></>
                : <><span><strong>{surname(g.white)}</strong> {g.result.replace('1/2-1/2', '½–½').replace('-', '–')} <strong>{surname(g.black)}</strong><span className="muted sub">{g.title || shortOpening(g.opening)}</span></span><span className="muted">{g.year}</span></>}
            </Link></li>
          ))}
        </ul>
        {set !== 'famous' && found.length > limit && <button className="btn" onClick={() => setLimit(limit + 60)}>Show more</button>}
      </>}
    </div>
  )
}

export function ClassicGame({ id }: { id: string }) {
  const load = useAsync(async () => {
    const g = (await library()).find((x) => x.id === +id)
    if (!g) throw new Error('This game is not in the library.')
    return { g, list: steps(await classicMoves(g.id)) }
  }, [id])
  useTitle(load.value ? load.value.g.title || `${surname(load.value.g.white)} against ${surname(load.value.g.black)}` : 'Library')
  const [guess, setGuess] = useState<Color | null>(() => new URLSearchParams(location.search).get('guess') as Color | null)
  if (load.error) return <div className="page"><Notice retry={load.reload}>{load.error}</Notice><Link href="/library">Back to the library</Link></div>
  if (!load.value) return <div className="page"><Loading /></div>
  const { g, list } = load.value
  return guess ? <Guess key={guess} g={g} list={list} side={guess} stop={() => setGuess(null)} /> : <Watch g={g} list={list} guess={setGuess} />
}
type Loaded = { g: Classic; list: ReturnType<typeof steps> }

function Heading({ g }: { g: Classic }) {
  return <><h1>{g.title || `${surname(g.white)} against ${surname(g.black)}`}</h1><p className="muted">{g.event ? `${g.event}, ` : ''}{g.year}. {shortOpening(g.opening)}</p>{g.note && <p className="lede">{g.note}</p>}</>
}
function Watch({ g, list, guess }: Loaded & { guess: (c: Color) => void }) {
  const [at, setAt] = useState(0)
  const [flip, setFlip] = useState(g.result === '0-1')
  const [auto, setAuto] = useState(false)
  const taught = useAsync(async () => (await lessons()).some((l) => l.game.id === g.id), [g.id])
  const [help, setHelp] = useState(false)
  const [score, setScore] = useState<{ ply: number; cp: number; best: string } | null>(null)
  const max = list.length - 1
  useEffect(() => {
    if (!auto) return
    if (at >= max) { setAuto(false); return }
    const t = setTimeout(() => { play(soundFor(list[at + 1]!.san)); setAt(at + 1) }, 1300)
    return () => clearTimeout(t)
  }, [auto, at])
  useEffect(() => {
    if (!help) return
    let live = true
    const fen = list[at]!.fen
    if (new Chess(fen).isGameOver()) { setScore({ ply: at, cp: fen.includes(' w ') ? -10_000 : 10_000, best: '' }); return }
    engine.analyse(fen, { depth: 15, movetime: 700 }).then(([l]) => live && l && setScore({ ply: at, cp: fen.includes(' w ') ? l.cp : -l.cp, best: l.uci }), () => live && setHelp(false))
    return () => { live = false }
  }, [help, at])
  const go = (p: number) => { setAuto(false); setAt(p) }
  const step = list[at]!
  const bar = (c: Color) => <PlayerBar name={g[c]} sub={(c === 'white' ? g.whiteElo : g.blackElo) ? String(c === 'white' ? g.whiteElo : g.blackElo) : undefined} color={c} fen={step.fen} />
  const arrows: Arrow[] = help && score?.ply === at && score.best ? [{ from: score.best.slice(0, 2), to: score.best.slice(2, 4) }] : []
  return (
    <div className="table">
      <section className="table-board">
        {bar(flip ? 'white' : 'black')}
        <div className="with-bar">{help && score && <EvalBar cp={score.cp} flip={flip} />}<Board fen={step.fen} flip={flip} last={step.uci} arrows={arrows} label={`${g.white} against ${g.black}`} /></div>
        {bar(flip ? 'black' : 'white')}
      </section>
      <section className="table-side">
        <Heading g={g} />
        <div className="actions">
          <button className="btn btn-main" onClick={() => guess(g.result === '0-1' ? 'black' : 'white')}>Guess {surname(g.result === '0-1' ? g.black : g.white)}’s moves</button>
          {taught.value && <Link className="btn" href={`/lessons/${g.id}`}>Learn it move by move</Link>}
          <button className="btn" onClick={() => setFlip(!flip)}>Turn board</button>
        </div>
        <MoveList list={list} at={at} go={go} />
        <StepButtons at={at} max={max} go={go}><button className="play" onClick={() => { if (at >= max) setAt(0); setAuto(!auto) }}>{auto ? 'Pause' : 'Play'}</button></StepButtons>
        <label className="check"><input type="checkbox" checked={help} onChange={(e) => setHelp(e.target.checked)} /> Show what the engine thinks</label>
        {at === max && <p role="status"><strong>{g.result === '1-0' ? `${surname(g.white)} won` : g.result === '0-1' ? `${surname(g.black)} won` : 'Draw'}</strong></p>}
        <Link href="/library">Back to the library</Link>
      </section>
    </div>
  )
}

function Guess({ g, list, side, stop }: Loaded & { side: Color; stop: () => void }) {
  const hero = surname(g[side]), max = list.length - 1
  // The first few moves are opening theory, so start once the game takes shape.
  const from = useMemo(() => { const p = Math.min(10, max); return (p % 2 === 0) === (side === 'white') ? p : p + 1 }, [])
  const [at, setAt] = useState(from)
  const [tried, setTried] = useState<{ uci: string; verdict: 'checking' | 'same' | 'fine' | 'worse' } | null>(null)
  const [score, setScore] = useState({ same: 0, fine: 0, asked: 0 })
  const done = at >= max
  const mine = !done && (at % 2 === 0) === (side === 'white')
  useEffect(() => {
    if (done || mine || tried) return
    const t = setTimeout(() => { play(soundFor(list[at + 1]!.san)); setAt(at + 1) }, 600)
    return () => clearTimeout(t)
  }, [at, mine, done, tried])
  const real = list[at + 1]
  const attempt = async (uci: string) => {
    if (uci === real!.uci) { play('good'); setTried({ uci, verdict: 'same' }); setScore({ ...score, same: score.same + 1, asked: score.asked + 1 }); return }
    setTried({ uci, verdict: 'checking' })
    let verdict: 'fine' | 'worse' = 'worse'
    try {
      const c = new Chess(list[at]!.fen)
      c.move(parts(uci))
      if (c.isCheckmate()) verdict = 'fine'
      else if (!c.isGameOver()) {
        const [a, b] = [await engine.analyse(c.fen(), { depth: 12, movetime: 400 }), new Chess(real!.fen).isGameOver() ? null : await engine.analyse(real!.fen, { depth: 12, movetime: 400 })]
        if (b && winChance(-b[0]!.cp) - winChance(-a[0]!.cp) < 5) verdict = 'fine'
      }
    } catch { /* without the engine, only the exact move counts */ }
    play(verdict === 'fine' ? 'good' : 'bad')
    setTried({ uci, verdict })
    setScore((s) => ({ ...s, fine: s.fine + (verdict === 'fine' ? 1 : 0), asked: s.asked + 1 }))
  }
  const next = () => { setTried(null); play(soundFor(real!.san)); setAt(at + 1) }
  const san = (uci: string) => new Chess(list[at]!.fen).move(parts(uci)).san
  return (
    <div className="table">
      <section className="table-board">
        <PlayerBar name={g[other(side)]} color={other(side)} fen={list[at]!.fen} />
        <Board fen={list[at]!.fen} flip={side === 'black'} last={list[at]!.uci} turn={mine && !tried ? side : null} onMove={attempt}
          arrows={tried && tried.verdict !== 'checking' ? [...(tried.verdict === 'same' ? [] : [{ from: tried.uci.slice(0, 2), to: tried.uci.slice(2, 4), tone: tried.verdict === 'fine' ? 'accent' as const : 'bad' as const }]), { from: real!.uci.slice(0, 2), to: real!.uci.slice(2, 4), tone: 'good' as const }] : []} />
        <PlayerBar name={g[side]} sub="you" color={side} fen={list[at]!.fen} />
      </section>
      <section className="table-side">
        <Heading g={g} />
        <div className="result" role="status">
          {done ? <><p><strong>You matched {hero} on {score.same} of {score.asked} moves</strong>{score.fine > 0 && `, and ${score.fine} more were just as good`}.</p></>
            : !tried ? <p><strong>{mine ? `What did ${hero} play?` : 'The other side answers…'}</strong></p>
            : tried.verdict === 'checking' ? <p>Checking your idea…</p>
            : <><p><strong>{tried.verdict === 'same' ? `Exactly. ${hero} played ${real!.san}.` : tried.verdict === 'fine' ? `${san(tried.uci)} is just as good. ${hero} chose ${real!.san}.` : `${hero} chose ${real!.san}.`}</strong></p>
              {tried.verdict === 'worse' && <p>Compare the two arrows. What does {real!.san} do that {san(tried.uci)} does not?</p>}
              <button className="btn btn-main" autoFocus onClick={next}>Continue</button></>}
        </div>
        <dl className="figures"><div><dt>Same move</dt><dd>{score.same}</dd></div><div><dt>Just as good</dt><dd>{score.fine}</dd></div><div><dt>Tried</dt><dd>{score.asked}</dd></div></dl>
        <MoveList list={list.slice(0, at + 1)} at={at} go={() => {}} />
        <div className="actions"><button className="btn" onClick={stop}>Watch the game instead</button><Link className="btn" href="/library">Library</Link></div>
      </section>
    </div>
  )
}
