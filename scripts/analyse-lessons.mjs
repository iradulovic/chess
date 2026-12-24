// Runs Stockfish over every lesson position and keeps the results in .data-cache, so it can be resumed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { steps } from '../src/lib/chess.ts'
import { chooseLessons } from './lesson-games.mjs'
import { nodeEngine } from './node-engine.mjs'
const file = '.data-cache/lesson-evals.json'
const seen = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const { games } = chooseLessons()
const todo = [...new Set(games.flatMap((g) => steps(g.moves).map((s) => s.fen)))].filter((f) => !seen[f] && !new Chess(f).isGameOver())
console.log(games.length, 'games,', todo.length, 'positions to analyse')
const start = Date.now(); let n = 0
const save = () => writeFileSync(file, JSON.stringify(seen))
await Promise.all(Array.from({ length: 6 }, async () => {
  const e = nodeEngine()
  for (let f; (f = todo.pop());) {
    seen[f] = (await e.analyse(f, { depth: 15, multipv: 2 })).map((l) => ({ uci: l.uci, cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 8) }))
    if (++n % 500 === 0) { save(); console.log(n, Math.round((Date.now() - start) / 1000) + 's') }
  }
  e.quit()
}))
save(); console.log('done', n, Math.round((Date.now() - start) / 1000) + 's')
