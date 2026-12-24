// Plays the levels against each other and against Stockfish's own rated modes, then fits ratings.
// Usage: npm run calibrate -- [seconds]
import { fork } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { Chess } from 'chess.js'
import { readFileSync } from 'node:fs'
import { LEVELS } from '../shared/levels.ts'
import { pickMove } from '../src/lib/bot.ts'
import { nodeEngine } from './node-engine.mjs'

const seconds = +(process.argv[2] ?? 50)
const L = (id) => ({ level: LEVELS[id - 1], key: `L${id}` })
const A = (elo) => ({ elo, key: `SF${elo}` })
const pairs = [[L(1), L(2)], [L(2), L(3)], [L(3), L(4)], [L(4), L(5)], [L(5), L(6)], [L(6), L(7)], [L(7), L(8)], [L(1), L(3)], [L(2), L(4)], [L(4), L(6)], [L(5), A(1320)], [L(6), A(1600)], [L(7), A(1900)]]

if (process.send) {
  const engine = nodeEngine()
  const book = JSON.parse(readFileSync('public/data/books/carlsen.json', 'utf8'))
  const end = Date.now() + seconds * 1000
  let n = +process.argv[3]
  while (Date.now() < end) {
    const pair = pairs[n % pairs.length]
    const flip = Math.floor(n / pairs.length) % 2
    n += +process.argv[4]
    const c = new Chess()
    let plies = 0
    // Call the game once one side has been a queen and a rook ahead for four full moves.
    let lead = 0, streak = 0
    const watch = async (fen, o) => {
      const lines = await engine.analyse(fen, o)
      const cp = lines[0].cp * (fen.includes(' w ') ? 1 : -1)
      const now = Math.abs(cp) > 1300 ? Math.sign(cp) : 0
      streak = now && now === lead ? streak + 1 : 0
      lead = now
      return lines
    }
    while (!c.isGameOver() && streak < 8 && plies < 200 && Date.now() < end) {
      const p = pair[(c.turn() === 'w' ? 0 : 1) ^ flip]
      const m = p.level ? await pickMove(c, p.level, watch, { book })
        : await engine.limited(c.fen(), p.elo, 25)
      c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
      plies++
    }
    if (!c.isGameOver() && streak < 8 && plies < 200) break
    const white = c.isCheckmate() ? (c.turn() === 'b' ? 1 : 0) : streak >= 8 ? (lead > 0 ? 1 : 0) : 0.5
    process.send({ a: pair[0].key, b: pair[1].key, s: flip ? 1 - white : white })
  }
  engine.quit()
  process.disconnect()
} else {
  const workers = Math.max(2, Math.floor(availableParallelism() * 0.6))
  const games = []
  await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((done) => {
    const w = fork('scripts/calibrate.mjs', [String(seconds), String(i), String(workers % pairs.length === 0 ? workers + 1 : workers)])
    w.on('message', (m) => games.push(m))
    w.on('exit', done)
  })))
  const by = Map.groupBy(games, (g) => `${g.a}-${g.b}`)
  for (const [k, g] of by) console.log(k.padEnd(12), `${g.reduce((n, x) => n + x.s, 0)}/${g.length}`)
  // Maximum likelihood ratings with the Stockfish anchors held fixed, one virtual draw per pairing.
  const r = {}
  for (const g of games) for (const k of [g.a, g.b]) r[k] ??= k.startsWith('SF') ? +k.slice(2) : 1200
  const data = [...games]
  for (const k of by.keys()) { const [a, b] = k.split('-'); data.push({ a, b, s: 0.5 }) }
  for (let i = 0; i < 4000; i++) {
    const grad = {}
    for (const g of data) {
      const e = 1 / (1 + 10 ** ((r[g.b] - r[g.a]) / 400))
      grad[g.a] = (grad[g.a] ?? 0) + g.s - e
      grad[g.b] = (grad[g.b] ?? 0) - g.s + e
    }
    for (const k in r) if (!k.startsWith('SF')) r[k] += 6 * grad[k] / Math.sqrt(data.length / 40)
  }
  console.log(games.length, 'games', Object.fromEntries(Object.entries(r).sort().map(([k, v]) => [k, Math.round(v)])))
}
