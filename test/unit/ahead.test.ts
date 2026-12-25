import { Chess } from 'chess.js'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { holds, judge, LEVELS, reached, step, taskFrom, type Task } from '../../src/lib/ahead'

const DIR = 'public/data/puzzles/'
const puzzles = readdirSync(DIR).flatMap((f) => (JSON.parse(readFileSync(DIR + f, 'utf8')) as [string, string, string, number, string][]).filter((_, i) => i % 50 === 0))
  .map((r) => ({ id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: [] }))
const tasks = (l: 2 | 3 | 4) => puzzles.map((p) => taskFrom(p, l)).filter((t): t is Task => t !== null)

describe('see ahead', () => {
  it('tells the right number of moves and accepts the answer, for every level', () => {
    for (const l of LEVELS) {
      const all = tasks(l)
      expect(all.length).toBeGreaterThan(25)
      for (const t of all) {
        expect(t.told).toHaveLength(l)
        expect(t.fens).toHaveLength(l + 1)
        expect(new Chess(t.fens.at(-1)!).turn()).toBe(t.side[0])
        expect(t.told.at(-1)!.mine).toBe(false)
        expect(holds(t, t.answer.slice(0, 2))).toBe(true)
        expect(judge(t, t.answer.slice(0, 2), t.answer.slice(2, 4)).kind).toBe('right')
      }
    }
  })
  it('never asks for a move that is already there on the board', () => {
    for (const t of tasks(2)) {
      const now = new Chess(t.fens[0]!)
      expect(now.moves({ verbose: true }).some((m) => m.from + m.to === t.answer.slice(0, 4)), t.id).toBe(false)
    }
  })
  it('tells a weaker move from an impossible one', () => {
    const t = tasks(2)[0]!
    const other = new Chess(t.fens.at(-1)!).moves({ verbose: true }).find((m) => m.from + m.to !== t.answer.slice(0, 4) && !m.san.includes('#'))!
    expect(judge(t, other.from, other.to).kind).toBe('wrong')
    expect(judge(t, t.answer.slice(0, 2), t.answer.slice(0, 2)).kind).toBe('impossible')
  })
  it('goes further after three clean answers and back after two misses', () => {
    expect(step(2, [true, true])).toBe(2)
    expect(step(2, [false, true, true, true])).toBe(3)
    expect(step(4, [true, true, true])).toBe(4)
    expect(step(3, [true, false, false])).toBe(2)
    expect(step(2, [false, false])).toBe(2)
    expect(reached([{ line_id: 'ruy' }])).toBe(2)
    expect(reached([{ line_id: 'ahead-2' }, { line_id: 'ahead-3' }])).toBe(3)
  })
})
