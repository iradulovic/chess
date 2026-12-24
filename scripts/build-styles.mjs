// Measures how each great player's games differ from other masters', and how amateurs' games look at
// several strengths, so a visitor can be compared with their own kind. Ships only averages.
import { zstdDecompressSync, createZstdDecompress } from 'node:zlib'
import { writeFileSync, existsSync, readFileSync } from 'node:fs'
import { readAll } from './pgn.mjs'
import { MENTORS } from './mentors.mjs'
import { profileGame, TRAITS } from '../src/lib/profile.ts'
import { matchStyles } from '../src/lib/match.ts'

const PER = 500
let seed = 11
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const sample = (a, n) => a.map((x) => [rnd(), x]).sort((p, q) => p[0] - q[0]).slice(0, n).map((p) => p[1])
const stats = (ps) => Object.fromEntries(TRAITS.map((t) => {
  // Colour-specific traits are zero for the other colour; leave those out.
  const v = ps.map((p) => p[t]).filter((x) => (t === 'kingpawn' || t === 'mirror' ? x !== 0 : true))
  const m = v.reduce((a, b) => a + b, 0) / (v.length || 1)
  return [t, [+m.toFixed(4), +Math.max(0.001, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length || 1))).toFixed(4)]]
}))

const all = readAll('.data-cache/pgn')
const masters = {}, held = {}
for (const m of MENTORS) {
  const ps = sample(all.filter((g) => m.re.test(g.h.White) || m.re.test(g.h.Black)), PER).map((g) => profileGame(g.san, m.re.test(g.h.White) ? 'white' : 'black')).filter(Boolean)
  const cut = Math.floor(ps.length * 0.7)
  masters[m.id] = ps.slice(0, cut); held[m.id] = ps.slice(cut)
}

// Real amateur games: the start of one month of Lichess's CC0 database.
const cache = '.data-cache/amateurs.pgn'
if (!existsSync(cache)) {
  const r = await fetch('https://database.lichess.org/standard/lichess_db_standard_rated_2016-05.pgn.zst', { headers: { range: 'bytes=0-24000000' } })
  if (!r.ok) throw new Error('download failed ' + r.status)
  const buf = Buffer.from(await r.arrayBuffer())
  const parts = []
  if (buf.readUInt32LE(0) === 0x184d2a50) {
    for (let at = 0; at + 12 < buf.length;) { const n = buf.readUInt32LE(at + 8); if (at + 12 + n > buf.length) break; parts.push(zstdDecompressSync(buf.subarray(at + 12, at + 12 + n))); at += 12 + n }
  } else {
    await new Promise((ok) => { const z = createZstdDecompress(); z.on('data', (d) => parts.push(d)); z.on('end', ok); z.on('error', ok); z.write(buf); setTimeout(ok, 15000) })
  }
  writeFileSync(cache, Buffer.concat(parts))
}
const bands = { 900: [], 1200: [], 1500: [], 1800: [] }
const users = {}
for (const block of readFileSync(cache, 'latin1').split(/\n\n(?=\[Event )/)) {
  if (!/Event "Rated (Classical|Rapid|Blitz)/.test(block)) continue
  const h = (k) => new RegExp(`\\[${k} "(.*?)"`).exec(block)?.[1]
  const san = block.slice(block.lastIndexOf(']\n') + 1).replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ').split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/[?!]+$/, ''))
  if (san.length < 24) continue
  for (const c of ['White', 'Black']) {
    const e = +h(c + 'Elo')
    const b = e < 1050 ? 900 : e < 1350 ? 1200 : e < 1650 ? 1500 : e < 2000 ? 1800 : 0
    if (!b || bands[b].length >= 1500) continue
    const p = profileGame(san, c.toLowerCase())
    if (p) { bands[b].push(p); (users[h(c)] ??= { b, ps: [] }).ps.push(p) }
  }
  if (Object.values(bands).every((x) => x.length >= 1500)) break
}
const everyone = MENTORS.map((m) => masters[m.id]).flat()
const out = {
  masters: stats(everyone),
  mentors: Object.fromEntries(MENTORS.map((m) => [m.id, Object.fromEntries(TRAITS.map((t) => [t, stats(masters[m.id])[t][0]]))])),
  amateurs: Object.fromEntries(Object.entries(bands).map(([b, ps]) => [b, stats(ps)])),
}
writeFileSync('public/data/styles.json', JSON.stringify(out))
console.log('amateur games', Object.fromEntries(Object.entries(bands).map(([b, p]) => [b, p.length])), 'players with 3+', Object.values(users).filter((u) => u.ps.length >= 3).length)

// Check 1: unseen games of a master should point back to that master more often than chance (10%).
for (const k of [3, 6, 12, 25]) {
  let top1 = 0, top3 = 0, n = 0
  for (const m of MENTORS) for (let i = 0; i < 60; i++) {
    const r = matchStyles(sample(held[m.id], k), out, 'masters').map((x) => x.id)
    n++; if (r[0] === m.id) top1++; if (r.slice(0, 3).includes(m.id)) top3++
  }
  console.log(`masters, ${k} games: right ${Math.round(100 * top1 / n)}% (chance 10%), in top three ${Math.round(100 * top3 / n)}% (chance 30%)`)
}
// Check 2: amateurs should spread over the ten, not all land on one.
for (const naive of [false, true]) {
  const tally = {}
  for (const u of Object.values(users).filter((u) => u.ps.length >= 3)) { const id = matchStyles(u.ps, out, naive ? 'masters' : u.b)[0].id; tally[id] = (tally[id] ?? 0) + 1 }
  console.log(naive ? 'if compared with masters directly:' : 'compared with their own level:   ', tally)
}
// Check 3: does the answer hold when the same person plays other games?
let same = 0, tot = 0
for (const u of Object.values(users).filter((u) => u.ps.length >= 6)) { const a = u.ps.filter((_, i) => i % 2), b = u.ps.filter((_, i) => !(i % 2)); tot++; if (matchStyles(b, out, u.b).slice(0, 3).some((x) => x.id === matchStyles(a, out, u.b)[0].id)) same++ }
console.log(`same person, other games: first pick stays in the top three ${same}/${tot}`)
