import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import type { GameRow } from '../../shared/types'
import { Board, type Arrow } from '../board/Board'
import { Loading, MoveList, Notice, PlayerBar, StepButtons } from '../board/parts'
import { api, useMe } from '../lib/api'
import { openingOf, outcome, parts, pgn, shortOpening, steps } from '../lib/chess'
import { engine } from '../lib/engine'
import { useAsync, useTitle } from '../lib/hooks'
import { judgeTry, reviewGame, winChance, type Moment, type Review as Rev } from '../lib/review'
import { SLIP_DROP } from '../lib/slips'
import { play, soundFor } from '../lib/sound'
import { myColor } from './Home'

/** A game given up after a few moves says nothing about how someone plays. A quick checkmate does. */
const isTooShort = (g: GameRow) => g.moves.split(' ').length < 10 && g.reason !== 'checkmate'

export function Review({ id }: { id: string }) {
  useTitle('Game review')
  const { me } = useMe()
  const load = useAsync(() => api<{ game: GameRow; review: Rev | null }>(`/api/games/${id}`), [id])
  const [review, setReview] = useState<Rev | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [run, setRun] = useState(0)
  const [at, setAt] = useState(0)
  const [retry, setRetry] = useState<{ m: Moment; fen: string; state: 'try' | 'checking' | 'yes' | 'no'; uci?: string } | null>(null)
  const game = load.value?.game
  const color = game ? myColor(game, me.user!.id) : 'white'
  const list = useMemo(() => steps(game?.moves ? game.moves.split(' ') : []), [game])

  useEffect(() => {
    if (!load.value) return
    if (isTooShort(load.value.game)) { setAt(list.length - 1); return }
    if (load.value.review) { setReview(load.value.review); setAt(load.value.review.moments[0]?.ply ?? list.length - 1); return }
    let stop = false
    setError('')
    setReview(null)
    void (async () => {
      try {
        const r = await reviewGame(list, color, engine.analyse, (p) => !stop && setProgress(p), () => stop)
        if (!r || stop) return
        setReview(r)
        setAt(r.moments[0]?.ply ?? list.length - 1)
        const opening = await openingOf(list).catch(() => '')
        await api(`/api/games/${id}/review`, 'PUT', { accuracy: r.accuracy, blunders: r.counts.blunder, mistakes: r.counts.mistake, data: r, opening })
      } catch (e) { if (!stop) setError((e as Error).message) }
    })()
    return () => { stop = true }
  }, [load.value, run])

  if (load.error) return <div className="page"><Notice retry={load.reload}>{load.error}</Notice></div>
  if (!game) return <div className="page"><Loading /></div>
  const step = list[at]!
  const tooShort = isTooShort(game)
  const won = game.result === (color === 'white' ? '1-0' : '0-1')
  const moment = review?.moments.find((m) => m.ply === at)
  const go = (p: number) => { setRetry(null); setAt(p) }
  const san = (fen: string, uci: string) => new Chess(fen).move(parts(uci)).san

  const attempt = async (uci: string) => {
    const r = retry!
    const c = new Chess(r.fen)
    play(soundFor(c.move(parts(uci)).san))
    setRetry({ ...r, state: 'checking', uci })
    const best = { uci: r.m.best, cp: review!.evals[r.m.ply - 1]! * (color === 'white' ? 1 : -1), mate: null, pv: r.m.line }
    // Without the engine, only the best move counts.
    const good = await judgeTry(list[r.m.ply - 1]!, uci, best, engine.analyse).then((v) => v.good, () => false)
    play(good ? 'good' : 'bad')
    setRetry({ ...r, state: good ? 'yes' : 'no', uci })
  }
  const shownFen = retry ? (retry.uci ? (() => { const c = new Chess(retry.fen); c.move(parts(retry.uci)); return c.fen() })() : retry.fen) : step.fen
  const arrows: Arrow[] = !retry && moment ? [{ from: step.uci.slice(0, 2), to: step.uci.slice(2, 4), tone: 'bad' }, { from: moment.best.slice(0, 2), to: moment.best.slice(2, 4), tone: 'good' }] : []
  const save = () => {
    const text = pgn({ Event: 'Tabiya', White: game.white_name, Black: game.black_name, Date: new Date(game.created_at).toISOString().slice(0, 10).replaceAll('-', '.') }, game.moves.split(' '), game.result ?? '*')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }))
    a.download = 'game.pgn'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const flip = color === 'black'
  return (
    <div className="table">
      <section className="table-board">
        <PlayerBar name={flip ? game.white_name : game.black_name} color={flip ? 'white' : 'black'} fen={shownFen} />
        <div className="with-bar">
          {review && <EvalBar cp={review.evals[retry ? retry.m.ply - 1 : at]!} flip={flip} />}
          {/* Shown from before a bad move, so both arrows start on their pieces. */}
          <Board fen={!retry && moment ? list[at - 1]!.fen : shownFen} flip={flip} arrows={arrows} last={retry ? (retry.uci ?? list[retry.m.ply - 1]!.uci) : moment ? list[at - 1]!.uci : step.uci}
            turn={retry && (retry.state === 'try') ? color : null} onMove={attempt}
            marks={retry?.uci && retry.state !== 'checking' ? { [retry.uci.slice(2, 4)]: retry.state === 'yes' ? 'good' : 'bad' } : {}} />
        </div>
        <PlayerBar name={flip ? game.black_name : game.white_name} color={color} fen={shownFen} diff={flip ? game.black_diff : game.white_diff} />
      </section>
      <section className="table-side">
        <h1>{outcome(game.result, game.reason, color)}</h1>
        <p className="muted opening">{shortOpening(game.opening)}</p>
        {error && <Notice retry={() => setRun(run + 1)}>{error}</Notice>}
        {!review && !error && !tooShort && (
          <div className="group"><p role="status">Looking through your moves…</p><progress max={1} value={progress} aria-label="Review progress" /></div>
        )}
        {tooShort && <div className="group"><h2>Too short to judge</h2><p>This game ended before there was much to look at. Play at least five moves each and you get a review.</p></div>}
        {review && !tooShort && <>
          <dl className="figures">
            <div><dt>Accuracy</dt><dd>{Math.round(review.accuracy)}%</dd></div>
            <div><dt>Blunders</dt><dd>{review.counts.blunder}</dd></div>
            <div><dt>Mistakes</dt><dd>{review.counts.mistake}</dd></div>
          </dl>
          <EvalGraph evals={review.evals} at={at} go={go} flip={flip} moments={review.moments} />
          <div className="group">
            <h2>{review.moments.length ? (review.moments.length === 1 ? 'The moment that mattered' : `The ${review.moments.length} moments that mattered`) : 'Nothing to correct'}</h2>
            {!review.moments.length && <p>No big mistakes in your moves.{won && ' Try the next level up.'}</p>}
            <ol className="moments">
              {review.moments.map((m) => (
                <li key={m.ply} className={m.ply === at ? 'on' : ''}>
                  <button className="moment" aria-expanded={m.ply === at} onClick={() => go(m.ply)}>
                    <strong>{Math.ceil(m.ply / 2)}{m.ply % 2 ? '.' : '…'} {list[m.ply]!.san}</strong><span className={`tag tag-${m.grade}`}>{{ blunder: 'Blunder', mistake: 'Mistake', inaccuracy: 'Inaccuracy', good: 'Small slip', best: '' }[m.grade]}</span>
                  </button>
                  {m.ply === at && (
                    <div className="moment-body">
                      {retry?.state === 'try' ? <p>Find something better. It is your move on the board.</p>
                        : retry?.state === 'checking' ? <p>Checking…</p>
                        : retry?.state === 'yes' ? <p className="good">Yes, {san(retry.fen, retry.uci!)} is much better.{retry.uci !== m.best && ` ${san(retry.fen, m.best)} was also strong.`}</p>
                        : retry?.state === 'no' ? <p>Not quite. Try again, or look at the answer.</p>
                        : <p>{m.why} Better was <strong>{san(list[m.ply - 1]!.fen, m.best)}</strong>.</p>}
                      <div className="actions">
                        {(!retry || retry.state === 'no') && <button className="btn" onClick={() => setRetry({ m, fen: list[m.ply - 1]!.fen, state: 'try' })}>Try again from here</button>}
                        {retry && <button className="btn" onClick={() => setRetry(null)}>Show the answer</button>}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {review.moments.some((m) => m.drop >= SLIP_DROP) && <p className="muted">The big ones come back tomorrow for another try, in <Link href="/puzzles/mine">your own mistakes</Link>.</p>}
          </div>
        </>}
        <MoveList list={list} at={at} go={go} grades={review?.grades} />
        <StepButtons at={at} max={list.length - 1} go={go} />
        <div className="actions"><Link className="btn" href="/play">Play again</Link><button className="btn" onClick={save}>Download PGN</button></div>
      </section>
    </div>
  )
}

export function EvalBar({ cp, flip }: { cp: number; flip: boolean }) {
  const w = winChance(cp)
  const text = Math.abs(cp) > 9000 ? `M${10_000 - Math.abs(cp)}` : (Math.abs(cp) / 100).toFixed(1)
  return <div className={`evalbar ${flip ? 'evalbar-flip' : ''}`} role="img" aria-label={`${cp >= 0 ? 'White' : 'Black'} is ahead by ${text}`}><i style={{ height: `${w}%` }} /></div>
}

function EvalGraph({ evals, at, go, flip, moments }: { evals: number[]; at: number; go: (p: number) => void; flip: boolean; moments: Moment[] }) {
  const n = Math.max(1, evals.length - 1)
  const y = (cp: number) => { const v = winChance(cp); return flip ? v : 100 - v }
  const pts = evals.map((e, i) => `${(i / n) * 300},${y(e) * 0.7}`)
  const pick = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(); go(Math.round(((e.clientX - b.left) / b.width) * n)) }
  return (
    <figure className="graph">
      <figcaption>Your chances through the game</figcaption>
      <svg viewBox="0 0 300 70" preserveAspectRatio="none" onPointerDown={pick} onPointerMove={(e) => e.buttons && pick(e)} role="img" aria-label="Winning chances after each move">
        <polygon className="graph-fill" points={`0,70 ${pts.join(' ')} 300,70`} />
        <line className="graph-mid" x1="0" x2="300" y1="35" y2="35" />
        <polyline className="graph-line" points={pts.join(' ')} />
        <line className="graph-at" x1={(at / n) * 300} x2={(at / n) * 300} y1="0" y2="70" />
      </svg>
      {moments.map((m) => <i key={m.ply} className="graph-dot" style={{ left: `${(m.ply / n) * 100}%`, top: `${y(evals[m.ply]!)}%` }} />)}
    </figure>
  )
}
