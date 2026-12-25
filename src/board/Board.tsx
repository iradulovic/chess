import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { Color } from '../../shared/types'
import { usePieces } from './pieces'

type Piece = { key: number; code: string; square: Square }
export type Arrow = { from: string; to: string; tone?: 'accent' | 'good' | 'bad' }
type Props = {
  fen: string
  flip?: boolean
  /** Which side the person may move right now. */
  turn?: Color | 'both' | null
  onMove?: (uci: string) => void
  /** Reports squares instead of moving pieces, for questions about a position that is not on the board. */
  onTap?: (square: string) => void
  last?: string
  arrows?: Arrow[]
  marks?: Record<string, 'good' | 'bad' | 'hint'>
  label?: string
  small?: boolean
}
const FILES = 'abcdefgh'
const NAMES: Record<string, string> = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' }

function parse(fen: string): Map<Square, string> {
  const m = new Map<Square, string>()
  fen.split(' ')[0]!.split('/').forEach((row, r) => {
    let f = 0
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch
      else m.set((FILES[f++]! + (8 - r)) as Square, (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase())
    }
  })
  return m
}
let nextKey = 1
/** Keeps each piece's identity between positions, so moves slide instead of blinking. */
function track(old: Piece[], fen: string): Piece[] {
  const want = parse(fen)
  const kept: Piece[] = []
  const loose: Piece[] = []
  for (const p of old) if (want.get(p.square) === p.code) { kept.push(p); want.delete(p.square) } else loose.push(p)
  for (const [square, code] of want) {
    const near = (p: Piece) => Math.hypot(p.square.charCodeAt(0) - square.charCodeAt(0), +p.square[1]! - +square[1]!)
    const from = loose.filter((p) => p.code === code).sort((a, b) => near(a) - near(b))[0]
    if (from) loose.splice(loose.indexOf(from), 1)
    kept.push({ key: from?.key ?? nextKey++, code, square })
  }
  return kept.sort((a, b) => a.key - b.key)
}

export function Board({ fen, flip = false, turn = null, onMove, onTap, last, arrows = [], marks = {}, label = 'Chessboard', small = false }: Props) {
  const set = usePieces()
  const ref = useRef<HTMLDivElement>(null)
  const pieces = useRef<Piece[]>([])
  const list = useMemo(() => (pieces.current = track(pieces.current, fen)), [fen])
  const [picked, pick] = useState<Square | null>(null)
  const [drag, setDrag] = useState<{ square: Square; x: number; y: number; moved: boolean; wasPicked: boolean } | null>(null)
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null)
  const [cursor, setCursor] = useState<Square>('e2')
  const [keys, setKeys] = useState(false)
  const instant = useRef<string | null>(null)

  const chess = useMemo(() => new Chess(fen), [fen])
  const mine = (sq: Square) => {
    const p = chess.get(sq)
    return p && turn && (turn === 'both' || p.color === turn[0]) && p.color === chess.turn() ? p : null
  }
  const targets = useMemo(() => (picked && turn ? new Map(chess.moves({ square: picked, verbose: true }).map((m) => [m.to, Boolean(m.captured)])) : new Map<Square, boolean>()), [picked, chess, turn])
  useEffect(() => { pick(null); setPromo(null); setDrag(null) }, [fen, turn])
  // A dropped piece is already where it belongs; only animate the others.
  useEffect(() => { const t = setTimeout(() => (instant.current = null), 60); return () => clearTimeout(t) }, [fen])

  const at = (sq: string) => {
    const f = FILES.indexOf(sq[0]!), r = +sq[1]! - 1
    return flip ? { x: 7 - f, y: r } : { x: f, y: 7 - r }
  }
  const squareAt = (e: { clientX: number; clientY: number }): Square | null => {
    const b = ref.current!.getBoundingClientRect()
    let x = Math.floor(((e.clientX - b.left) / b.width) * 8), y = Math.floor(((e.clientY - b.top) / b.height) * 8)
    if (x < 0 || x > 7 || y < 0 || y > 7) return null
    if (flip) { x = 7 - x; y = 7 - y }
    return (FILES[x]! + (8 - y)) as Square
  }
  const attempt = (from: Square, to: Square, dropped = false) => {
    const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to)
    if (!moves.length) return false
    if (dropped) instant.current = to
    if (moves[0]!.promotion) { setPromo({ from, to }); pick(null) } else { pick(null); onMove?.(from + to) }
    return true
  }
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !turn || promo) return
    setKeys(false)
    const sq = squareAt(e)
    if (!sq) return
    if (picked && picked !== sq && targets.has(sq)) { attempt(picked, sq); return }
    if (!mine(sq)) { pick(null); return }
    ref.current!.setPointerCapture(e.pointerId)
    setDrag({ square: sq, x: e.clientX, y: e.clientY, moved: false, wasPicked: picked === sq })
    pick(sq)
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5
    if (moved) setDrag({ ...drag, x: e.clientX, y: e.clientY, moved })
  }
  const up = (e: PointerEvent) => {
    if (!drag) return
    setDrag(null)
    const to = squareAt(e)
    if (!drag.moved) { if (drag.wasPicked) pick(null); return }
    if (to && to !== drag.square) attempt(drag.square, to, true)
  }
  const key = (e: KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
    const d = step[e.key]
    if (d) {
      e.preventDefault()
      e.stopPropagation()
      setKeys(true)
      const s = flip ? -1 : 1
      const f = Math.max(0, Math.min(7, FILES.indexOf(cursor[0]!) + d[0] * s)), r = Math.max(1, Math.min(8, +cursor[1]! + d[1] * s))
      setCursor((FILES[f]! + r) as Square)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (onTap) onTap(cursor)
      else if (picked && targets.has(cursor)) attempt(picked, cursor)
      else pick(mine(cursor) && picked !== cursor ? cursor : null)
    } else if (e.key === 'Escape') { pick(null); setPromo(null) }
  }
  const active = Boolean(turn || onTap)
  const place = (sq: string): CSSProperties => { const p = at(sq); return { transform: `translate(${p.x * 100}%, ${p.y * 100}%)` } }
  const checked = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : undefined
  const describe = (sq: Square) => { const p = chess.get(sq); return `${sq}, ${p ? `${p.color === 'w' ? 'white' : 'black'} ${NAMES[p.type.toUpperCase()]}` : 'empty'}` }
  const over = drag?.moved ? squareAt({ clientX: drag.x, clientY: drag.y }) : null

  return (
    <div className={`board ${small ? 'board-small' : ''} ${turn ? 'board-live' : ''}`} ref={ref} data-fen={fen}
      role={active ? 'application' : 'img'} aria-label={active ? `${label}. Use arrow keys to move and Enter to pick.` : label} tabIndex={active ? 0 : undefined}
      onClick={onTap && ((e) => { const sq = squareAt(e); if (sq) { setKeys(false); onTap(sq) } })}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={active ? key : undefined}>
      <div className="squares" aria-hidden="true" />
      {last && [last.slice(0, 2), last.slice(2, 4)].map((s) => <i key={`l${s}`} className="sq sq-last" style={place(s)} />)}
      {Object.entries(marks).map(([s, t]) => <i key={`m${s}`} className={`sq sq-${t}`} style={place(s)} />)}
      {checked && <i className="sq sq-check" style={place(checked)} />}
      {picked && <i className="sq sq-picked" style={place(picked)} />}
      {over && targets.has(over) && <i className="sq sq-over" style={place(over)} />}
      {[...targets].map(([s, hit]) => <i key={`t${s}`} className={`sq ${hit ? 'sq-hit' : 'sq-dot'}`} data-target={s} style={place(s)} />)}
      {keys && active && <i className="sq sq-cursor" style={place(cursor)} />}
      {!small && <Coords flip={flip} />}
      {list.map((p) => {
        const held = drag?.moved && drag.square === p.square
        let style = place(p.square)
        if (held) {
          const b = ref.current!.getBoundingClientRect()
          const s = b.width / 8
          style = { transform: `translate(${drag.x - b.left - s / 2}px, ${drag.y - b.top - s / 2}px) scale(1.12)` }
        }
        return <img key={p.key} alt="" draggable={false} src={`/pieces/${set}/${p.code}.svg`} data-square={p.square}
          className={`piece ${held ? 'piece-held' : ''} ${instant.current === p.square ? 'piece-instant' : ''}`} style={style} />
      })}
      {arrows.length > 0 && (
        <svg className="arrows" viewBox="0 0 8 8" aria-hidden="true">
          {arrows.map((a) => {
            const p = at(a.from), q = at(a.to)
            const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1
            const ux = dx / len, uy = dy / len
            const x1 = p.x + 0.5 + ux * 0.28, y1 = p.y + 0.5 + uy * 0.28, x2 = q.x + 0.5 - ux * 0.42, y2 = q.y + 0.5 - uy * 0.42
            return (
              <g key={a.from + a.to} className={`arrow arrow-${a.tone ?? 'accent'}`}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} />
                <polygon points={`${x2 + ux * 0.32},${y2 + uy * 0.32} ${x2 - uy * 0.2},${y2 + ux * 0.2} ${x2 + uy * 0.2},${y2 - ux * 0.2}`} />
              </g>
            )
          })}
        </svg>
      )}
      {promo && (
        <div className="promo" role="dialog" aria-label="Promote to" onPointerDown={(e) => e.stopPropagation()}>
          {(['q', 'r', 'b', 'n'] as const).map((t) => (
            <button key={t} autoFocus={t === 'q'} aria-label={NAMES[t.toUpperCase()]} onClick={() => { const { from, to } = promo; setPromo(null); onMove?.(from + to + t) }}>
              <img alt="" src={`/pieces/${set}/${chess.turn()}${t.toUpperCase()}.svg`} />
            </button>
          ))}
          <button className="promo-cancel" onClick={() => setPromo(null)}>Cancel</button>
        </div>
      )}
      {active && <span className="sr" aria-live="polite">{keys ? `${describe(cursor)}${picked ? `, moving from ${picked}` : ''}` : ''}</span>}
    </div>
  )
}

function Coords({ flip }: { flip: boolean }) {
  const files = flip ? [...FILES].reverse() : [...FILES]
  const ranks = flip ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1]
  return (
    <div className="coords" aria-hidden="true">
      {ranks.map((r, i) => <span key={r} className={i % 2 ? 'on-dark' : 'on-light'} style={{ top: `${i * 12.5}%`, left: 0 }}>{r}</span>)}
      {files.map((f, i) => <span key={f} className={`file ${i % 2 ? 'on-light' : 'on-dark'}`} style={{ left: `${i * 12.5}%`, bottom: 0 }}>{f}</span>)}
    </div>
  )
}
