import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { LINES } from '../../src/lib/lines'
import { chaptersOpen, nextUp, type LessonCard } from '../../src/lib/lessons'
import { bandFor, matchStyles, type StyleData } from '../../src/lib/match'
import { MENTORS } from '../../src/lib/mentors'
import { profileGame, TRAITS } from '../../src/lib/profile'

const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'))
const dir = 'public/data/lessons'
const index = read(`${dir}/index.json`) as { games: [number, string, number, number, number][]; byLine: Record<string, number[]> }
const moves = (id: number) => (read(`public/data/games/${Math.floor(id / 200)}.json`)[id % 200] as string).split(' ')

describe('lessons', () => {
  it('explain every move, and ask only for moves the winner played', () => {
    const rows = read('public/data/games/index.json') as unknown[][]
    for (const [id] of index.games) {
      const l = read(`${dir}/${id}.json`) as { notes: string[]; evals: number[]; ask: number[] }
      const n = moves(id).length
      expect(l.notes, `game ${id}`).toHaveLength(n)
      expect(l.evals).toHaveLength(n + 1)
      expect(l.notes.every((t) => t.length >= 6 && !/undefined|NaN|your /.test(t)), `game ${id}`).toBe(true)
      const hero = rows.find((r) => r[0] === id)![7] === '0-1' ? 0 : 1
      expect(l.ask.every((p) => p % 2 === hero && p <= n), `game ${id}`).toBe(true)
    }
    expect(readdirSync(dir)).toHaveLength(index.games.length + 1)
  })
  it('cover every opening you can learn', () => {
    for (const l of LINES) {
      expect(index.byLine[l.id]!.length, l.id).toBeGreaterThan(0)
      expect(index.byLine[l.id]!.every((id) => existsSync(`${dir}/${id}.json`)), l.id).toBe(true)
    }
  })
  it('only name squares and moves that exist', () => {
    // Moves quoted as mate threats must really be mate if the other side does nothing.
    let seen = 0
    for (const [id] of index.games) {
      const l = read(`${dir}/${id}.json`) as { notes: string[] }
      const c = new Chess()
      moves(id).forEach((m, i) => {
        c.move(m)
        const t = /Threatens (\S+), which is mate/.exec(l.notes[i]!)
        if (!t) return
        const f = c.fen().split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'
        expect(new Chess(f.join(' ')).moves()).toContain(t[1])
        seen++
      })
    }
    expect(seen).toBeGreaterThan(5)
  })
})

describe('chapters', () => {
  const card = (id: number, chapter: number) => ({ game: { id, tags: [] }, line: '', written: false, chapter }) as unknown as LessonCard
  const all = [1, 2, 3, 4].flatMap((c) => [1, 2, 3, 4].map((n) => card(c * 10 + n, c)))
  it('open by studying, or by strength', () => {
    expect(chaptersOpen(all, new Set(), 800)).toBe(1)
    expect(chaptersOpen(all, new Set([11, 12]), 800)).toBe(1)
    expect(chaptersOpen(all, new Set([11, 12, 13]), 800)).toBe(2)
    expect(chaptersOpen(all, new Set(), 1350)).toBe(3)
    expect(nextUp(all, new Set([11]), 800, null).map((l) => l.game.id)).toEqual([12, 13, 14])
  })
  it('hold about the same number of lessons, with the Opera Game in the first', () => {
    for (const c of [1, 2, 3, 4]) expect(index.games.filter((g) => g[4] === c).length).toBeGreaterThan(20)
    expect(index.games.find((g) => g[0] === 25)![4]).toBe(1)
  })
})

describe('style match', () => {
  const data = read('public/data/styles.json') as StyleData
  it('knows every player and every habit', () => {
    expect(Object.keys(data.mentors).sort()).toEqual(MENTORS.map((m) => m.id).sort())
    for (const p of Object.values(data.mentors)) expect(Object.keys(p).sort()).toEqual([...TRAITS].sort())
  })
  it('sends a player who copies someone to that someone', () => {
    // Someone who differs from their peers exactly as Tal differed from his.
    const base = data.amateurs['900']!, all = Object.values(data.mentors)
    for (const id of ['tal', 'petrosian', 'capablanca']) {
      const p = Object.fromEntries(TRAITS.map((t) => {
        const v = all.map((x) => x[t]), m = v.reduce((a, b) => a + b, 0) / v.length
        const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1
        return [t, base[t][0] + ((data.mentors[id]![t] - m) / sd) * base[t][1]]
      })) as ReturnType<typeof profileGame>
      const r = matchStyles([p!, p!, p!], data, '900')
      expect(r[0]!.id).toBe(id)
      expect(r[0]!.shared.length).toBeGreaterThan(0)
    }
  })
  it('ignores games too short to say anything', () => {
    expect(profileGame(['e2e4', 'e7e5'], 'white')).toBeNull()
    expect(bandFor(800)).toBe('900')
    expect(bandFor(2400)).toBe('1800')
  })
})
