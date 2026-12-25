import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { BASICS, basicsDone } from '../../src/lib/basics'
import { ending } from '../../src/lib/chess'

describe('the basics course', () => {
  it('has twelve lessons with ids the server accepts', () => {
    expect(BASICS).toHaveLength(12)
    expect(new Set(BASICS.map((l) => l.id)).size).toBe(12)
    for (const l of BASICS) expect(`basics-${l.id}`).toMatch(/^[a-z0-9-]{2,40}$/)
  })
  it('uses only legal positions and moves, and never calls a move both right and wrong', () => {
    for (const l of BASICS) for (const s of l.steps) {
      const c = new Chess(s.fen)
      expect(ending(c), l.id).toBeNull()
      const legal = c.moves()
      if (s.kind === 'show') {
        for (const a of s.arrows ?? []) expect(a, l.id).toMatch(/^[a-h][1-8][a-h][1-8](:bad)?$/)
        continue
      }
      if (s.kind === 'win') continue
      expect(s.answer.length).toBeGreaterThan(0)
      for (const m of [...s.answer, ...Object.keys(s.not ?? {})]) expect(legal, `${l.id}: ${m}`).toContain(m)
      for (const m of Object.keys(s.also ?? {})) expect(s.answer, l.id).toContain(m)
      for (const m of Object.keys(s.not ?? {})) expect(s.answer, l.id).not.toContain(m)
      // A checkmate must never be refused.
      for (const m of legal) if (m.endsWith('#')) expect(s.answer, l.id).toContain(m)
      for (const m of s.answer) expect(s.ask, `${l.id} gives the answer away`).not.toContain(m)
    }
  })
  it('counts only its own cards', () => {
    expect([...basicsDone([{ line_id: 'basics-fork' }, { line_id: 'game-25' }, { line_id: 'ruy' }])]).toEqual(['fork'])
  })
})
