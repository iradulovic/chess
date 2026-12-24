import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Board } from '../board/Board'
import { parts, sideOf, uciOf } from '../lib/chess'
import type { Puzzle } from '../lib/puzzles'
import { play, soundFor } from '../lib/sound'

export type PuzzleState = { status: 'solving' | 'wrong' | 'solved'; clean: boolean; side: 'white' | 'black'; message: string; hint: () => void; solve: () => void }

/** A puzzle you solve on the board. `onDone` fires once, on the first mistake or on a clean solve. */
export function PuzzleBoard({ puzzle, onDone, children }: { puzzle: Puzzle; onDone: (ok: boolean) => void; children: (s: PuzzleState) => React.ReactNode }) {
  const chess = useMemo(() => new Chess(puzzle.fen), [puzzle])
  const [ply, setPly] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const [clean, setClean] = useState(true)
  const [hint, setHint] = useState(false)
  const [auto, setAuto] = useState(false)
  // Wrong tries at the current move, by name.
  const [tries, setTries] = useState<string[]>([])
  const told = useRef(false)
  const solved = ply >= puzzle.moves.length
  const mine = ply % 2 === 1
  // The first move of every puzzle belongs to the opponent.
  const side = chess.turn() === 'w' === !mine ? 'black' : 'white'
  const tell = (ok: boolean) => { if (!told.current) { told.current = true; onDone(ok) } }

  const advance = (uci: string) => {
    const m = chess.move(parts(uci))
    play(soundFor(m.san))
    setHint(false)
    setTries([])
    setPly((n) => n + 1)
  }
  useEffect(() => {
    if (solved || (mine && !auto) || wrong) return
    const t = setTimeout(() => advance(puzzle.moves[ply]!), ply === 0 ? 700 : 450)
    return () => clearTimeout(t)
  }, [ply, auto, wrong, puzzle])
  useEffect(() => { if (solved) { tell(clean); if (clean) play('good') } }, [solved])
  useEffect(() => {
    if (!wrong) return
    const t = setTimeout(() => setWrong(null), 900)
    return () => clearTimeout(t)
  }, [wrong])

  const shown = useMemo(() => { if (!wrong) return chess.fen(); const c = new Chess(chess.fen()); c.move(parts(wrong)); return c.fen() }, [wrong, ply, chess])
  const fail = () => { setClean(false); tell(false) }
  const onMove = (uci: string) => {
    const want = puzzle.moves[ply]!
    const probe = new Chess(chess.fen())
    const { san } = probe.move(parts(uci))
    // Any checkmate solves the puzzle, not only the listed one.
    if (uci === want || probe.isCheckmate()) { if (probe.isCheckmate()) setPly(puzzle.moves.length - 1); advance(uci) } else { play('bad'); setWrong(uci); setTries([...tries, san]); if (tries.length >= 1) setHint(true); fail() }
  }
  const history = chess.history({ verbose: true })
  const next = puzzle.moves[ply]
  const name = side === 'white' ? 'White' : 'Black'
  const message = solved ? (clean ? 'Correct' : 'Solved, with help')
    : auto ? 'Watch the solution'
    : tries.length >= 2 ? `Not ${tries.at(-1)} either. Move the marked piece.`
    : tries.length ? `${tries[0]} is not the strongest. Only one move works here.`
    : hint ? 'Move the marked piece.'
    : ply > 1 ? 'Right! Now find the next move.'
    : `${name} to move. Find the best one.`
  return (
    <>
      <Board fen={shown} flip={side === 'black'} turn={mine && !solved && !wrong && !auto ? sideOf(chess) : null} onMove={onMove}
        last={wrong ?? (history.length ? uciOf(history.at(-1)!) : undefined)}
        marks={wrong ? { [wrong.slice(2, 4)]: 'bad' } : hint && next ? { [next.slice(0, 2)]: 'hint' } : solved ? { [puzzle.moves.at(-1)!.slice(2, 4)]: 'good' } : {}}
        label={`Puzzle, ${side} to move`} />
      {children({ status: solved ? 'solved' : wrong ? 'wrong' : 'solving', clean, side, message, hint: () => { setHint(true); fail() }, solve: () => { fail(); setAuto(true) } })}
    </>
  )
}
