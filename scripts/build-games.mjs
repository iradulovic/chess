// Turns downloaded PGN collections into the compact library the site ships.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { readAll, surname } from './pgn.mjs'
import { FAMOUS } from './famous.mjs'
import { MENTORS } from './mentors.mjs'

const all = readAll('.data-cache/pgn')
console.log('games read', all.length)

// --- openings: position -> name
const epd = (fen) => fen.split(' ').slice(0, 3).join(' ')
const openings = {}
for (const l of 'abcde') {
  for (const row of readFileSync(`.data-cache/${l}.tsv`, 'utf8').trim().split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t')
    const c = new Chess()
    for (const t of pgn.replace(/\d+\./g, ' ').trim().split(/\s+/)) c.move(t)
    openings[epd(c.fen())] = `${eco} ${name}`
  }
}
mkdirSync('public/data', { recursive: true })
writeFileSync('public/data/openings.json', JSON.stringify(openings))

// --- pick games
const picked = new Map()
const errors = []
const year = (g) => +(g.h.Date ?? '').slice(0, 4) || 0
function add(g, tag, title = '', note = '') {
  const e = picked.get(g) ?? { g, tags: new Set(), title: '', note: '' }
  e.tags.add(tag)
  if (title) Object.assign(e, { title, note })
  picked.set(g, e)
}
const byYear = Map.groupBy(all, year)
for (const [w, b, y, round, moves, title, note, event] of FAMOUS) {
  let m = (byYear.get(y) ?? []).filter((g) =>
    (g.h.White.startsWith(w) || g.h.White.includes(`${w}`)) && g.h.Black.includes(b) &&
    (!round || g.h.Round === round.replace('r', '')) && (!moves || Math.ceil(g.san.length / 2) === moves) &&
    (!event || g.h.Event.includes(event)))
  const distinct = new Set(m.map((g) => g.san.slice(0, 30).join(' ')))
  if (distinct.size !== 1) errors.push(`${title}: ${m.length} matches ${m.map((g) => `${g.h.White}-${g.h.Black} ${g.h.Event} r${g.h.Round} ${g.san.length}`).join('; ')}`)
  else add(m.sort((a, c) => c.san.length - a.san.length)[0], 'famous', title, note)
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }

const elo = (s) => +s || 0
const casual = /simul|blitz|rapid|blind|bullet|online|exhib|odds|armageddon|speed|titled|clutch|KO|INT|chess\.com|lichess/i
mkdirSync('public/data/books', { recursive: true })
for (const m of MENTORS) {
  const mine = all.filter((g) => (m.re.test(g.h.White) || m.re.test(g.h.Black)))
  // Opening book: which moves this player really chose, by move order.
  const book = new Map()
  for (const g of mine) {
    const side = m.re.test(g.h.White) ? 0 : 1
    for (let p = side; p < Math.min(16, g.san.length); p += 2) {
      const key = g.san.slice(0, p).join(' ')
      const mv = g.san[p]
      if (!book.has(key)) book.set(key, new Map())
      book.get(key).set(mv, (book.get(key).get(mv) ?? 0) + 1)
    }
  }
  const out = {}
  const min = mine.length > 1500 ? 4 : 2
  for (const [k, v] of book) {
    const top = [...v].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).slice(0, 4)
    if (top.length) out[k] = top
  }
  writeFileSync(`public/data/books/${m.id}.json`, JSON.stringify(out))
  // Model games: clean wins, not too long, against the strongest or best-known opposition.
  const names = new Map()
  for (const g of all) for (const s of [g.h.White, g.h.Black]) names.set(surname(s), (names.get(surname(s)) ?? 0) + 1)
  const wins = mine.filter((g) => {
    const w = m.re.test(g.h.White)
    const n = Math.ceil(g.san.length / 2)
    return g.h.Result === (w ? '1-0' : '0-1') && n >= 17 && n <= 45 && !casual.test(g.h.Event) && !(m.id === 'petrosian' && year(g) > 1984)
  })
  const score = (g) => {
    const opp = m.re.test(g.h.White) ? 'Black' : 'White'
    return (elo(g.h[opp + 'Elo']) || 2300) / 100 + Math.log2(names.get(surname(g.h[opp])) ?? 1) - Math.abs(Math.ceil(g.san.length / 2) - 30) / 6
  }
  const perOpp = new Map()
  let kept = 0
  for (const g of wins.sort((a, b) => score(b) - score(a))) {
    const o = surname(m.re.test(g.h.White) ? g.h.Black : g.h.White)
    if ((perOpp.get(o) ?? 0) >= 5 || kept >= 80) continue
    perOpp.set(o, (perOpp.get(o) ?? 0) + 1); kept++
    add(g, m.id)
  }
  const show = (k) => (out[k] ?? []).map(([a, n]) => `${a}:${n}`).join(' ')
  console.log(`${m.id} ${mine.length} games, model ${kept} | W ${show('')} | e4: ${show('e4')} | d4: ${show('d4')} | e4e5Nf3Nc6 ${show('e4 e5 Nf3 Nc6')} | e4c5Nf3d6 ${show('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3')} | d4d5c4 ${show('d4 d5 c4')} | d4Nf6c4 ${show('d4 Nf6 c4')}`)
}
// World championship games and recent elite wins.
for (const g of all) {
  const n = Math.ceil(g.san.length / 2)
  if (/^(PCA-)?World Championship|^WCh( \d{4})?$/.test(g.h.Event) && g.h.Result !== '1/2-1/2' && n >= 15) add(g, 'title')
  if (year(g) >= 2023 && elo(g.h.WhiteElo) >= 2735 && elo(g.h.BlackElo) >= 2735 && /1-0|0-1/.test(g.h.Result) && n >= 20 && n <= 50 && !casual.test(g.h.Event)) add(g, 'recent')
}

// --- validate, name and write
rmSync('public/data/games', { recursive: true, force: true })
mkdirSync('public/data/games', { recursive: true })
const clean = (n) => {
  const [last, first] = n.split(',').map((s) => s.trim())
  return first ? `${first} ${last}` : last
}
const rows = []
const moves = []
let bad = 0
const seenMoves = new Set()
for (const e of [...picked.values()].sort((a, b) => year(a.g) - year(b.g))) {
  const c = new Chess()
  let name = ''
  try {
    e.g.san.forEach((s, i) => { c.move(s); if (i < 36) name = openings[epd(c.fen())] ?? name })
  } catch { bad++; if (e.title) throw new Error('illegal move in ' + e.title); continue }
  const text = c.history().join(' ')
  if (seenMoves.has(text)) continue
  seenMoves.add(text)
  const { h } = e.g
  const id = rows.length
  rows.push([id, clean(h.White), clean(h.Black), elo(h.WhiteElo), elo(h.BlackElo), year(e.g), h.Event, h.Result, name, [...e.tags].join(' '), e.g.san.length, e.title, e.note])
  moves.push(text)
}
writeFileSync('public/data/games/index.json', JSON.stringify(rows))
for (let i = 0; i < moves.length; i += 200) writeFileSync(`public/data/games/${i / 200}.json`, JSON.stringify(moves.slice(i, i + 200)))
const count = {}
for (const r of rows) for (const t of r[9].split(' ')) count[t] = (count[t] ?? 0) + 1
console.log(`kept ${rows.length}, rejected ${bad}`, count)
