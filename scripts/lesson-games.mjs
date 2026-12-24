// Picks the games that become lessons: every famous one, plus the best examples of each opening taught.
import { readFileSync } from 'node:fs'
import { steps } from '../src/lib/chess.ts'
import { LINES } from '../src/lib/lines.ts'
import { MENTORS } from '../src/lib/mentors.ts'
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const key = (fen) => fen.split(' ').slice(0, 3).join(' ')

export function lessonGames() {
  const rows = read('public/data/games/index.json')
  const chunks = new Map()
  const games = rows.map((r) => {
    const n = Math.floor(r[0] / 200)
    if (!chunks.has(n)) chunks.set(n, read(`public/data/games/${n}.json`))
    return { id: r[0], white: r[1], black: r[2], year: r[5], result: r[7], tags: r[9].split(' '), plies: r[10], title: r[11], note: r[12], moves: chunks.get(n)[r[0] % 200].split(' ') }
  })
  for (const g of games) g.keys = steps(g.moves.slice(0, 24)).map((s) => key(s.fen))
  // How far each game follows each line, by position, so move order does not matter.
  const lines = LINES.map((l) => {
    const want = steps(l.moves.split(' ')).map((s) => key(s.fen))
    const won = l.side === 'white' ? '1-0' : '0-1'
    const fans = MENTORS.filter((m) => m.lines.includes(l.id)).map((m) => m.id)
    const all = games.map((g) => { let d = 0; for (let i = 1; i < want.length; i++) if (g.keys.includes(want[i])) d = i; return { g, d } })
      .filter((x) => x.d >= Math.min(6, want.length - 1) || (x.g.title && x.d >= 5))
      .map((x) => ({ ...x, s: x.d + (x.g.title ? 4 : 0) + (x.g.result === won ? 3 : 0) + (x.g.tags.some((t) => fans.includes(t)) ? 1 : 0) - Math.max(0, x.g.plies - 70) / 15 }))
      .sort((a, b) => b.s - a.s)
    return { id: l.id, side: l.side, length: want.length - 1, all }
  })
  return { games, lines }
}

/** The set of games to teach, and for each opening its lessons in order, best first. */
export function chooseLessons() {
  const { games, lines } = lessonGames()
  const chosen = new Map(games.filter((g) => g.title && g.plies <= 150).map((g) => [g.id, g]))
  const byLine = {}
  for (const l of lines) {
    const pick = l.all.filter((x) => x.g.plies <= 100).slice(0, 3)
    for (const x of pick) chosen.set(x.g.id, x.g)
    // Famous games that share only the first moves still belong here, but after the closer ones.
    byLine[l.id] = [...pick, ...l.all.filter((x) => x.g.title && chosen.has(x.g.id) && !pick.includes(x))].slice(0, 5).map((x) => ({ id: x.g.id, depth: x.d }))
  }
  return { games: [...chosen.values()], byLine }
}
