// Takes a balanced sample from Lichess's CC0 puzzle database.
// The file is ordered by random id, so the first chunks are a fair sample.
// It is a pzstd file: each compressed frame follows a 12-byte skippable frame holding its size.
import { zstdDecompressSync } from 'node:zlib'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'

const PER_BUCKET = 350 // per 100 rating points
const MIN = 500, MAX = 2500
const BYTES = 45_000_000
const res = await fetch('https://database.lichess.org/lichess_db_puzzle.csv.zst', { headers: { range: `bytes=0-${BYTES}` } })
if (!res.ok) throw new Error(`download failed: ${res.status}`)
const file = Buffer.from(await res.arrayBuffer())
const buckets = new Map()
let rows = 0, rest = ''
for (let at = 0; at + 12 < file.length; ) {
  if (file.readUInt32LE(at) !== 0x184d2a50) throw new Error('unexpected file layout')
  const size = file.readUInt32LE(at + 8)
  if (at + 12 + size > file.length) break
  const lines = (rest + zstdDecompressSync(file.subarray(at + 12, at + 12 + size)).toString()).split('\n')
  rest = lines.pop()
  at += 12 + size
  for (const line of lines) {
    if (rows++ === 0) continue
    const [id, fen, moves, rating, rd, pop, plays, themes] = line.split(',')
    const r = +rating
    if (r < MIN || r >= MAX || +rd > 90 || +pop < 90 || +plays < 800) continue
    if (/veryLong|equality/.test(themes)) continue
    const b = Math.floor(r / 100) * 100
    if (!buckets.has(b)) buckets.set(b, [])
    const list = buckets.get(b)
    if (list.length < PER_BUCKET) list.push([id, fen, moves, r, themes])
  }
}
if (!rows) throw new Error('no puzzles read')
rmSync('public/data/puzzles', { recursive: true, force: true })
mkdirSync('public/data/puzzles', { recursive: true })
const sorted = [...buckets].sort((a, b) => a[0] - b[0])
for (const [b, list] of sorted) writeFileSync(`public/data/puzzles/${b}.json`, JSON.stringify(list))
console.log(`read ${rows} rows; kept`, sorted.map(([b, l]) => `${b}:${l.length}`).join(' '))
