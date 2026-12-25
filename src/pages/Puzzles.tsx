import { useCallback, useEffect, useRef, useState } from 'react'
import { Loading, Notice } from '../board/parts'
import { Link } from 'wouter'
import { api, today, useMe } from '../lib/api'
import { useTitle } from '../lib/hooks'
import { mentorById } from '../lib/mentors'
import { nextPuzzle, THEMES, type Puzzle } from '../lib/puzzles'
import { MistakesLink } from './Mistakes'
import { PuzzleBoard } from './PuzzleBoard'

const GROUPS: [string, string][] = [['all', 'Mixed'], ['mateIn1', 'Mate in one'], ['mateIn2', 'Mate in two'], ['fork', 'Forks'], ['pin', 'Pins'], ['hangingPiece', 'Hanging pieces'], ['endgame', 'Endgames'], ['defensiveMove', 'Defence']]

export function Puzzles() {
  useTitle('Puzzles')
  const { me, refresh } = useMe()
  const mentor = mentorById(me.user!.mentor)
  const [theme, setTheme] = useState(() => (mentor && new URLSearchParams(location.search).get('style') ? 'mentor' : 'all'))
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const [diff, setDiff] = useState<number | null>(null)
  const [run, setRun] = useState<boolean[]>([])
  // Solved without help, and the player likes to keep going: the next puzzle comes by itself.
  const [flow, setFlow] = useState(() => localStorage.getItem('puzzle-flow') !== 'off')
  const [finished, setFinished] = useState<string | null>(null)
  const seen = useRef<Set<string> | null>(null)
  const [firstTime] = useState(!me.ratings.puzzle)
  const rating = useRef(me.ratings.puzzle?.rating ?? 800)

  const next = useCallback(async () => {
    setState('loading')
    setDiff(null)
    try {
      seen.current ??= new Set(await api<string[]>('/api/puzzles'))
      const p = await nextPuzzle(rating.current, seen.current, theme === 'all' ? null : theme === 'mentor' ? mentor!.themes : [theme])
      setPuzzle(p)
      setState(p ? 'ready' : 'empty')
    } catch { setState('error') }
  }, [theme])
  useEffect(() => { void next() }, [next])

  useEffect(() => {
    if (!flow || !finished || finished !== puzzle?.id) return
    const t = setTimeout(() => void next(), 1600)
    return () => clearTimeout(t)
  }, [flow, finished, puzzle, next])

  const done = async (ok: boolean) => {
    const p = puzzle!
    if (ok) setFinished(p.id)
    seen.current!.add(p.id)
    setRun((r) => [...r, ok])
    try {
      const out = await api<{ rating: number; diff: number }>('/api/puzzles', 'POST', { id: p.id, rating: p.rating, ok, day: today() })
      rating.current = out.rating
      setDiff(out.diff)
      void refresh()
    } catch { setDiff(null) }
  }
  return (
    <div className="table">
      <section className="table-board">
        {state === 'ready' && puzzle ? (
          <PuzzleBoard key={puzzle.id} puzzle={puzzle} onDone={done}>
            {(s) => (
              <div className="caption caption-tall">
                <strong className={s.status === 'solved' && s.clean ? 'good' : ''} role="status">
                  {s.message}
                </strong>
                {s.status === 'solved'
                  ? <button className="btn btn-main" autoFocus onClick={() => void next()}>Next puzzle</button>
                  : <span className="actions"><button className="btn" onClick={s.hint}>Hint</button><button className="btn" onClick={s.solve}>Show solution</button></span>}
                {s.status === 'solved' && <span className="muted wide">Rated {puzzle.rating}. {puzzle.themes.map((t) => THEMES[t]).filter(Boolean).join(', ')}</span>}
              </div>
            )}
          </PuzzleBoard>
        ) : <div className="board board-empty">{state === 'loading' ? <Loading /> : state === 'empty' ? <p>You have solved every puzzle of this kind. Pick another.</p> : <Notice retry={() => void next()}>The puzzles did not load.</Notice>}</div>}
      </section>
      <section className="table-side">
        <h1>Puzzles</h1>
        {firstTime && <p className="lede">Each move has one right answer, and most puzzles take two or three moves. A wrong first try counts, thinking does not.</p>}
        <dl className="figures"><div><dt>Puzzle rating</dt><dd>{Math.round(me.ratings.puzzle?.rating ?? 800)}</dd>{diff !== null && diff !== 0 && <small className={diff > 0 ? 'up' : 'down'}>{diff > 0 ? '+' : '−'}{Math.abs(Math.round(diff))}</small>}</div>
          <div><dt>This session</dt><dd>{run.filter(Boolean).length}/{run.length}</dd></div></dl>
        <label className="check"><input type="checkbox" checked={flow} onChange={(e) => { setFlow(e.target.checked); localStorage.setItem('puzzle-flow', e.target.checked ? 'on' : 'off') }} /> Go to the next puzzle after a correct answer</label>
        <fieldset className="choice"><legend>Practise</legend><div>
          {[...(mentor ? [['mentor', `In the style of ${mentor.name}`] as [string, string]] : []), ...GROUPS].map(([v, l]) => (
            <label key={v}><input type="radio" name="theme" checked={theme === v} onChange={() => setTheme(v)} /><span>{l}</span></label>
          ))}</div>
        </fieldset>
        <div className="group"><h2>See ahead</h2><p>Follow a few moves in your head, then find the next one.</p><Link className="btn" href="/puzzles/ahead">Train seeing ahead</Link></div>
        <MistakesLink always />
      </section>
    </div>
  )
}
