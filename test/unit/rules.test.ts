import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { LEVELS } from '../../shared/levels'
import { rate, rest, START } from '../../shared/glicko'
import { parseInfo, pickMove, styleBonus, type Line } from '../../src/lib/bot'
import { ending, openingOf, replay, steps } from '../../src/lib/chess'
import { COACH } from '../../src/lib/coach'
import { LINES } from '../../src/lib/lines'
import { spoken } from '../../src/lib/voice'
import { MENTORS } from '../../src/lib/mentors'
import { explain, gradeOf, overall, reviewGame } from '../../src/lib/review'
import { THEMES } from '../../src/lib/puzzles'

const json = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'))
globalThis.fetch = (async (u: string) => new Response(readFileSync(`public${u}`))) as typeof fetch

describe('ratings', () => {
  it('matches Glickman’s published numbers for a single game', () => {
    // The paper's first opponent alone: 1500/200 beats 1400/30.
    const r = rate({ rating: 1500, rd: 200, vol: 0.06 }, { rating: 1400, rd: 30 }, 1)
    expect(r.rating).toBeCloseTo(1563.56, 0)
    expect(r.rd).toBeCloseTo(175.4, 0)
  })
  it('moves a new player quickly and a settled one slowly', () => {
    const fresh = rate(START, { rating: 800, rd: 60 }, 1).rating - 800
    const settled = rate({ rating: 800, rd: 50, vol: 0.06 }, { rating: 800, rd: 60 }, 1).rating - 800
    expect(fresh).toBeGreaterThan(120)
    expect(settled).toBeLessThan(12)
  })
  it('grows less certain while you are away, up to a limit', () => {
    expect(rest({ rating: 1000, rd: 60, vol: 0.06 }, 365 * 86_400_000).rd).toBeGreaterThan(80)
    expect(rest({ rating: 1000, rd: 340, vol: 0.06 }, 1e13).rd).toBe(350)
  })
})

describe('openings and styles', () => {
  it.each(LINES.map((l) => [l.id, l] as const))('%s is legal and every own move is explained', (_, l) => {
    const moves = l.moves.split(' ')
    const c = new Chess()
    moves.forEach((m) => c.move(m))
    expect(c.history()).toEqual(moves)
    expect(moves.filter((_m, i) => (i % 2 === 0) === (l.side === 'white'))).toHaveLength(l.why.length)
  })
  it('has a coach who explains every opening and never gives the answer away in a question', () => {
    expect(Object.keys(COACH).sort()).toEqual(LINES.map((l) => l.id).sort())
    for (const l of LINES) {
      const c = COACH[l.id]!
      const own = l.moves.split(' ').filter((_m, i) => (i % 2 === 0) === (l.side === 'white'))
      expect(c.say, l.id).toHaveLength(own.length)
      expect(Object.keys(c.ask).length, l.id).toBeGreaterThan(0)
      for (const [k, q] of Object.entries(c.ask)) { expect(own[+k], l.id).toBeTruthy(); expect(q, l.id).toMatch(/\?/); expect(q.split(/[^A-Za-z0-9-]+/), l.id).not.toContain(own[+k]) }
    }
  })
  it('shows a mistake in the Dragon that really loses', () => {
    const c = new Chess()
    for (const m of 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O Bb3 Na5 e5 Ne8 Bxf7+ Rxf7 Ne6'.split(' ')) c.move(m)
    expect(json('games/2.json')[COACH.dragon!.see! % 200]).toMatch(/^e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 .*Bb3 Na5 e5 Ne8 Bxf7\+/)
    // The knight attacks the queen, and taking it loses her on d8.
    expect(c.move('dxe6').captured).toBe('n')
    expect(c.move('Qxd8').captured).toBe('q')
  })
  it('reads moves the way people say them', () => {
    expect(spoken('Black answers ...Qd4, and after Bxf7+ you play 1.e4 or O-O. Then ...cxd4 and ...b5.')).toBe('Black answers queen d4, and after bishop takes f7 check you play e4 or castles. Then c takes d4 and b5.')
    expect(spoken('Qh5 comes. A quiet move! Ng5?')).toBe('queen h5 comes. A quiet move! knight g5?')
  })
  it('gives every style real openings for both colours and known puzzle themes', () => {
    for (const m of MENTORS) {
      const lines = m.lines.map((id) => LINES.find((l) => l.id === id)!)
      expect(lines.every(Boolean)).toBe(true)
      expect(new Set(lines.map((l) => l.side)).size).toBe(2)
      expect(m.themes.every((t) => THEMES[t])).toBe(true)
      expect(json(`books/${m.id}.json`)['']).toBeTruthy()
    }
  })
  it('names an opening', async () => expect(await openingOf(steps('e4 e5 Nf3 Nc6 Bb5'.split(' ')))).toMatch(/Ruy Lopez/))
})

describe('shipped data', () => {
  it('has legal library games, and results that agree with checkmates', () => {
    const rows = json('games/index.json') as unknown[][]
    const famous = rows.filter((r) => String(r[9]).includes('famous'))
    expect(famous.length).toBeGreaterThan(50)
    for (const r of famous) {
      const c = replay(json(`games/${Math.floor((r[0] as number) / 200)}.json`)[(r[0] as number) % 200].split(' '))
      const e = ending(c)
      if (e?.reason === 'checkmate') expect(e.result).toBe(r[7])
    }
  })
  it('has solvable puzzles', () => {
    for (const b of [500, 800, 1500, 2400]) for (const [, fen, moves] of json(`puzzles/${b}.json`).slice(0, 60)) expect(() => replay(moves.split(' '), fen)).not.toThrow()
  })
})

describe('computer opponent', () => {
  const lines = (c: Chess, best: string): Line[] => c.moves({ verbose: true }).map((m) => ({ uci: m.from + m.to + (m.promotion ?? ''), cp: m.san === best ? 300 : -300, mate: null, pv: [] }))
  it('plays the best move at the top level and only legal moves at the bottom', async () => {
    const c = new Chess()
    expect(await pickMove(c, LEVELS[7]!, async () => lines(c, 'd4'))).toBe('d2d4')
    const seen = new Set<string>()
    for (let i = 0; i < 60; i++) { const m = await pickMove(c, LEVELS[0]!, async () => lines(c, 'd4')); seen.add(m); expect(() => new Chess().move({ from: m.slice(0, 2), to: m.slice(2, 4) })).not.toThrow() }
    expect(seen.size).toBeGreaterThan(5)
  })
  it('opens from the book of the chosen player', async () => {
    const book = json('books/fischer.json')
    const first = await pickMove(new Chess(), LEVELS[3]!, async () => { throw new Error('should not think') }, { book })
    expect(['e2e4', 'g1f3', 'c2c4', 'b2b3']).toContain(first)
  })
  it('sees a sacrifice as Tal’s kind of move and not as Petrosian’s', () => {
    const c = new Chess('r1bq1rk1/pppn1ppp/4pn2/3p4/1b1P4/2NBPN2/PPP2PPP/R1BQK2R w KQ - 0 7')
    const sac = c.moves({ verbose: true }).find((m) => m.san === 'Bxh7+')!
    const w = (id: string) => MENTORS.find((m) => m.id === id)!.weights
    expect(styleBonus(c, sac, w('tal'))).toBeGreaterThan(styleBonus(c, sac, w('petrosian')) + 40)
    expect(c.fen()).toContain('PPP2PPP')
  })
  it('reads engine output', () => {
    expect(parseInfo('info depth 9 seldepth 11 multipv 2 score cp -31 nodes 1 pv e7e5 g1f3')).toMatchObject({ rank: 2, depth: 9, line: { uci: 'e7e5', cp: -31 } })
    expect(parseInfo('info depth 5 score mate -2 pv a1a2')!.line.cp).toBe(-9998)
    expect(parseInfo('info string hello')).toBeNull()
  })
})

describe('review', () => {
  it('grades by lost winning chances', () => expect([0, 3, 9, 16, 40].map(gradeOf)).toEqual(['best', 'good', 'inaccuracy', 'mistake', 'blunder']))
  it('finds the losing move of the fool’s mate and says why', async () => {
    const list = steps(['f3', 'e5', 'g4', 'Qh4#'])
    const evals: Record<number, Line> = {
      0: { uci: 'e2e4', cp: 30, mate: null, pv: ['e2e4'] }, 1: { uci: 'e7e5', cp: 60, mate: null, pv: ['e7e5'] },
      2: { uci: 'e2e4', cp: -80, mate: null, pv: ['e2e4'] }, 3: { uci: 'd8h4', cp: 9999, mate: 1, pv: ['d8h4'] },
    }
    const r = (await reviewGame(list, 'white', async (fen) => [evals[list.findIndex((s) => s.fen === fen)]!], () => {}, () => false))!
    expect(r.counts.blunder).toBe(1)
    expect(r.moments.at(-1)).toMatchObject({ ply: 3, grade: 'blunder', why: 'It allows checkmate on the next move.' })
    expect(r.evals.at(-1)).toBe(-10_000)
  })
  it('does not let easy moves hide one disaster', () => {
    expect(overall([100, 100, 100])).toBe(100)
    expect(overall([...Array(19).fill(100), 0])).toBeLessThan(75)
  })
  it('still finds something to learn in a game lost bit by bit', async () => {
    const list = steps(['e4', 'e5', 'Nf3', 'Nc6'])
    const cps = [60, 0, -45, -45, -45]
    const r = (await reviewGame(list, 'white', async (fen) => { const i = list.findIndex((s) => s.fen === fen); return [{ uci: i % 2 ? 'e7e5' : 'a2a3', cp: i % 2 ? -cps[i]! : cps[i]!, mate: null, pv: ['a2a3'] }] }, () => {}, () => false))!
    expect(r.counts.blunder + r.counts.mistake).toBe(0)
    expect(r.moments).toHaveLength(1)
  })
  it('does not call an even trade a loss', () => {
    const list = steps(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6'])
    const why = explain(list[6]!, list[7]!, { uci: 'b5a4', cp: 40, mate: null, pv: ['b5a4'] }, { uci: 'd7c6', cp: 0, mate: null, pv: ['d7c6'] })
    expect(why).not.toContain('loses material')
  })
  it('names the piece that is lost', () => {
    const list = steps(['e4', 'e5', 'Qh5', 'Nc6', 'Qxe5+'])
    const why = explain(list[4]!, list[5]!, { uci: 'f1c4', cp: 40, mate: null, pv: ['f1c4'] }, { uci: 'c6e5', cp: 900, mate: null, pv: ['c6e5'] })
    expect(why).toBe('It loses material: Nxe5 takes your queen.')
  })
})
