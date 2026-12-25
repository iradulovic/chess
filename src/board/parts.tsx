import { useEffect, useRef, type ReactNode } from 'react'
import type { Color } from '../../shared/types'
import type { Step } from '../lib/chess'
import { material } from '../lib/chess'
import type { Grade } from '../lib/review'
import type { useVoice } from '../lib/voice'
import { usePieces } from './pieces'

export function MoveList({ list, at, go, grades }: { list: Step[]; at: number; go: (ply: number) => void; grades?: (Grade | null)[] }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-current]')
    // Scroll only the list itself; scrollIntoView would drag the whole page on phones.
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.clientHeight / 2
  }, [at, list.length])
  const rows: ReactNode[] = []
  for (let i = 1; i < list.length; i += 2) {
    rows.push(<li key={i}><span className="num">{(i + 1) / 2}</span>{[i, i + 1].map((p) => list[p] && (
      <button key={p} aria-current={p === at || undefined} onClick={() => go(p)} className={grades?.[p] ? `g-${grades[p]}` : ''}>{list[p].san}</button>
    ))}</li>)
  }
  return <div className="moves" ref={box}>{rows.length ? <ol>{rows}</ol> : <p className="muted">Moves appear here.</p>}</div>
}

export function StepButtons({ at, max, go, children }: { at: number; max: number; go: (p: number) => void; children?: ReactNode }) {
  useEffect(() => {
    const f = (e: globalThis.KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea, [role=application]')) return
      if (e.key === 'ArrowLeft') go(Math.max(0, at - 1))
      if (e.key === 'ArrowRight') go(Math.min(max, at + 1))
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [at, max, go])
  return (
    <div className="steps">
      <button aria-label="First move" disabled={at === 0} onClick={() => go(0)}>⏮︎</button>
      <button aria-label="Previous move" disabled={at === 0} onClick={() => go(at - 1)}>◀︎</button>
      {children}
      <button aria-label="Next move" disabled={at === max} onClick={() => go(at + 1)}>▶︎</button>
      <button aria-label="Last move" disabled={at === max} onClick={() => go(max)}>⏭︎</button>
    </div>
  )
}

export const formatClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  if (s >= 86_400) { const h = Math.ceil(s / 3600); return `${Math.floor(h / 24)}d ${h % 24}h` }
  if (s >= 3600) return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
export function PlayerBar({ name, sub, color, fen, clock, active, online, diff }: {
  name: string; sub?: string; color: Color; fen: string; clock?: number | null; active?: boolean; online?: boolean; diff?: number | null
}) {
  const lead = material(fen) * (color === 'white' ? 1 : -1)
  return (
    <div className={`player ${active ? 'player-active' : ''}`}>
      <i className={`chip chip-${color}`} aria-label={color} />
      <div className="player-name"><strong>{name}</strong>{online !== undefined && <i className={`dot ${online ? 'dot-on' : ''}`} title={online ? 'Here now' : 'Away'} />}{sub && <span className="muted">{sub}</span>}</div>
      {diff != null && Math.round(diff) !== 0 && <span className={diff >= 0 ? 'up' : 'down'}>{diff >= 0 ? '+' : '−'}{Math.abs(Math.round(diff))}</span>}
      {lead > 0 && <span className="muted" title="Points of material ahead">+{lead}</span>}
      {clock != null && <span className={`clock ${clock < 20_000 ? 'clock-low' : ''}`} role="timer">{formatClock(clock)}</span>}
    </div>
  )
}
export const Notice = ({ children, retry }: { children: ReactNode; retry?: () => void }) => (
  <div className="notice" role="alert"><p>{children}</p>{retry && <button className="btn" onClick={retry}>Try again</button>}</div>
)
export const Loading = ({ what = 'Loading' }: { what?: string }) => <p className="loading" role="status">{what}…</p>
/** The coach: a knight, because it sees around corners. */
export function Face() {
  const set = usePieces()
  return <span className="face" aria-hidden="true"><img src={`/pieces/${set}/wN.svg`} alt="" /></span>
}
export const ReadButton = ({ voice }: { voice: ReturnType<typeof useVoice> }) =>
  voice.can ? <button className="btn" aria-pressed={voice.on} onClick={voice.toggle}>{voice.on ? 'Stop reading' : 'Read aloud'}</button> : null
