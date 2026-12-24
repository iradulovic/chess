// Writes public/data/lessons from the analysed games. Run analyse-lessons.mjs first.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { LINES } from '../src/lib/lines.ts'
import { steps } from '../src/lib/chess.ts'
import { annotate } from './commentary.mjs'
import { chooseLessons } from './lesson-games.mjs'
import { NOTES } from './lesson-notes.mjs'
const evals = JSON.parse(readFileSync('.data-cache/lesson-evals.json', 'utf8'))
const { games, byLine } = chooseLessons()
rmSync('public/data/lessons', { recursive: true, force: true }); mkdirSync('public/data/lessons', { recursive: true })
const index = [], hard = new Map()
for (const g of games) {
  // The opening lesson this game follows furthest.
  let line = null
  for (const l of LINES) {
    const d = byLine[l.id].find((x) => x.id === g.id)?.depth ?? 0
    const want = l.moves.split(' '), sans = steps(g.moves.slice(0, want.length)).slice(1).map((s) => s.san)
    let same = 0; while (same < want.length && sans[same] === want[same]) same++
    if (d && (!line || d > line.depth)) line = { id: l.id, depth: d, same, side: l.side, why: l.why }
  }
  const own = NOTES[g.title]
  if (own) for (const k of Object.keys(own)) if (k !== 'idea' && +k.slice(0, -1) * 2 - (k.endsWith('w') ? 1 : 0) > g.plies) throw new Error(`${g.title} has no move ${k}`)
  const a = annotate(g, evals, own, line)
  writeFileSync(`public/data/lessons/${g.id}.json`, JSON.stringify({ evals: a.evals, notes: a.notes, ask: a.ask, idea: own?.idea ?? '', line: line && { id: line.id, depth: line.depth } }))
  index.push([g.id, line?.id ?? '', own ? 1 : 0, a.ask.length])
  // Easier to follow: short, ends in mate or a rout, and the key moves are checks and captures, not quiet ones.
  const quiet = a.ask.filter((p) => !/[x+#]/.test(g.moves[p - 1])).length / Math.max(1, a.ask.length)
  hard.set(g.id, g.plies / 2 + quiet * 15 - (g.moves.at(-1).endsWith('#') ? 8 : 0) - (own ? 6 : 0) + (g.result === '1/2-1/2' ? 20 : 0))
}
// Four chapters, easiest first.
const order = [...hard].sort((a, b) => a[1] - b[1]).map((x) => x[0])
for (const row of index) row.push(1 + Math.floor((order.indexOf(row[0]) * 4) / order.length))
writeFileSync('public/data/lessons/index.json', JSON.stringify({ games: index, byLine: Object.fromEntries(Object.entries(byLine).map(([k, v]) => [k, v.map((x) => x.id)])) }))
for (const t of Object.keys(NOTES)) if (!games.some((g) => g.title === t)) throw new Error('No game for ' + t)
console.log(index.length, 'lessons,', index.filter((i) => i[2]).length, 'hand-written, questions per lesson', (index.reduce((n, i) => n + i[3], 0) / index.length).toFixed(1))
