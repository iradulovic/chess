// Turns a position, a move and the engine's opinion into a plain sentence or two. Only says what it can check.
import { Chess } from 'chess.js'
import { material, parts, steps } from '../src/lib/chess.ts'
import { explain, winChance } from '../src/lib/review.ts'

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const name = (c) => (c === 'w' ? 'White' : 'Black')
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
const flipTurn = (fen) => { const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return f.join(' ') }
const chance = (cp) => winChance(cp)

/** Enemy pieces the moved piece truly attacks: worth more, or without a defender. */
function targets(c, sq, me) {
  const them = me === 'w' ? 'b' : 'w'
  let free
  try { free = new Chess(flipTurn(c.fen())) } catch { return [] }
  return free.moves({ verbose: true, square: sq }).filter((m) => m.captured && m.captured !== 'k')
    .filter((m) => VALUE[m.captured] > VALUE[c.get(sq).type] || !c.attackers(m.to, them).length)
    .filter((m) => m.captured !== 'p' || !c.attackers(m.to, them).length)
    .filter((m) => !m.promotion || m.promotion === 'q')
    .map((m) => ({ type: m.captured, sq: m.to }))
}
function threatensMate(c) {
  if (c.inCheck()) return null
  try { return new Chess(flipTurn(c.fen())).moves().find((s) => s.endsWith('#')) ?? null } catch { return null }
}
/** Can the other side take this piece for clearly less than it is worth? */
function offered(c, m) {
  if (VALUE[m.piece] < 3 || m.piece === 'k') return false
  const takers = c.moves({ verbose: true }).filter((x) => x.to === m.to && x.captured)
  if (!takers.length) return false
  const guarded = c.attackers(m.to, m.color).length > 0
  const cheapest = Math.min(...takers.map((x) => VALUE[x.piece]))
  const gain = VALUE[m.piece] - (guarded ? cheapest : 0) - (m.captured ? VALUE[m.captured] : 0)
  return gain >= 2
}

/** Own pieces that were attacked with no defender, and that this move now protects. */
function rescues(beforeFen, c, m) {
  const old = new Chess(beforeFen), me = m.color, them = me === 'w' ? 'b' : 'w'
  return c.board().flat().filter((p) => p && p.color === me && p.type !== 'k' && p.square !== m.to
    && old.get(p.square)?.type === p.type && old.attackers(p.square, them).length && !old.attackers(p.square, me).length && c.attackers(p.square, me).includes(m.to)).map((p) => ({ type: p.type, sq: p.square }))
}
/** A square in enemy land that no enemy pawn can ever attack, held by one of our own pawns. */
function outpost(c, m) {
  const me = m.color, f = m.to.charCodeAt(0), r = +m.to[1], up = me === 'w' ? 1 : -1
  if ((me === 'w' ? r : 9 - r) < 4) return false
  const pawns = c.board().flat().filter((p) => p?.type === 'p')
  return pawns.some((p) => p.color === me && Math.abs(p.square.charCodeAt(0) - f) === 1 && +p.square[1] === r - up)
    && !pawns.some((p) => p.color !== me && Math.abs(p.square.charCodeAt(0) - f) === 1 && (me === 'w' ? +p.square[1] > r : +p.square[1] < r))
}
/** Material the mover keeps once the engine's best replies are played out. */
function keeps(beforeFen, afterFen, pv, me) {
  const c = new Chess(afterFen)
  for (const u of (pv ?? []).slice(0, 5)) { try { c.move(parts(u)) } catch { break } }
  return (material(c.fen()) - material(beforeFen)) * (me === 'w' ? 1 : -1)
}

export function describe(before, after, prev, lineBefore, lineAfter, seen = new Map()) {
  // The first time a pattern comes up it is explained; after that, briefly.
  const once = (key, first, later) => { const n = seen.get(key) ?? 0; seen.set(key, n + 1); return n === 0 ? first : later }
  const c = new Chess(before.fen)
  const undefended = c.attackers(after.uci.slice(2, 4), c.turn() === 'w' ? 'b' : 'w').length === 0
  const wasCheck = c.inCheck()
  const wasHit = (() => { const p = c.get(after.uci.slice(0, 2)); return p.type !== 'p' && c.attackers(after.uci.slice(0, 2), p.color === 'w' ? 'b' : 'w').some((s) => VALUE[c.get(s).type] < VALUE[p.type]) })()
  const m = c.move(parts(after.uci))
  const me = m.color, who = name(me), foe = name(me === 'w' ? 'b' : 'w')
  if (c.isCheckmate()) return { text: 'Checkmate.', drop: 0 }
  const best = lineBefore?.[0]
  const cpAfter = lineAfter?.[0] ? -lineAfter[0].cp : 0
  const same = best?.uci === after.uci
  const drop = !best || same ? 0 : Math.max(0, chance(best.cp) - chance(cpAfter))
  const bestSan = best && !same ? new Chess(before.fen).move(parts(best.uci)).san : ''

  if (drop >= 14 && lineAfter?.[0]) {
    const why = explain(before, after, best, lineAfter[0]).replace('takes your', `takes the`).replace('It lets your opponent play', `It lets ${foe} play`).replace('gives them', `gives ${foe}`)
      .replace('You had', `${who} had`).replace('You could', `${who} could`)
    return { text: `${drop >= 25 ? 'A serious mistake' : 'A mistake'}. ${why} ${bestSan} was better.`, drop }
  }
  const out = []
  const back = m.captured && prev && prev.uci.slice(2, 4) === m.to && prev.san.includes('x')
  // After a capture, only a hit on a big piece is news.
  const hit = targets(c, m.to, me).filter((h) => !m.captured || VALUE[h.type] >= 5)
  const mate = threatensMate(c)
  const sac = offered(c, m)
  const forced = lineAfter?.[0]?.mate != null && lineAfter[0].mate < 0 ? -lineAfter[0].mate : 0
  const gap = lineBefore?.[1] && same ? chance(best.cp) - chance(lineBefore[1].cp) : 0

  // What the move does.
  if (m.san.startsWith('O-O')) out.push(m.san.startsWith('O-O-O') ? 'Castles long. The king steps aside and the rook lands on the d-file.' : 'Castles: the king is safer and the rook joins the game.')
  else if (m.promotion) out.push(`The pawn becomes a ${NAME[m.promotion]}.`)
  else if (m.captured && !back && prev?.took >= 3 && VALUE[m.captured] >= 3) out.push(`Takes the ${NAME[m.captured]} on ${m.to} in return.`)
  else if (back) out.push(`Takes back on ${m.to}.`)
  else if (sac) out.push(m.captured ? `Gives the ${NAME[m.piece]} for a ${NAME[m.captured]}.` : `Leaves the ${NAME[m.piece]} where it can be taken.`)
  else if (m.captured && undefended && keeps(before.fen, after.fen, lineAfter?.[0]?.pv, me) >= VALUE[m.captured]) out.push(`Wins a ${NAME[m.captured]} that nothing protected.`)
  else if (m.captured) out.push(VALUE[m.captured] === VALUE[m.piece] ? `Offers to trade ${NAME[m.piece]}s on ${m.to}.` : VALUE[m.captured] === 3 && VALUE[m.piece] === 3 ? `Trades the ${NAME[m.piece]} for a ${NAME[m.captured]}.` : `Takes the ${NAME[m.captured]} on ${m.to}.`)

  if (sac && chance(cpAfter) >= 45) out.push(`${who} can afford it: the attack is worth more than the ${NAME[m.piece]}.`.replace('the attack is worth more than', chance(cpAfter) > 65 ? 'the position is worth more than' : 'there is enough in return for'))
  if (mate) out.push(`Threatens ${mate}, which is mate.`)
  else if (hit.length > 1) out.push(`Attacks ${list(hit.map((h) => `the ${NAME[h.type]} on ${h.sq}`))} at the same time.`)
  else if (hit.length === 1) out.push(`${out.length ? 'It also attacks' : 'Attacks'} the ${NAME[hit[0].type]} on ${hit[0].sq}.`)
  if (m.san.includes('+')) out.push(once('check', 'Check: the king has to answer before anything else.', 'Check.'))
  if (wasCheck && !out.length) out.push(m.piece === 'k' ? `The king steps out of check to ${m.to}.` : `Blocks the check with the ${NAME[m.piece]}.`)

  if (!out.length) {
    const home = me === 'w' ? '1' : '8', from = m.from, rank = me === 'w' ? +m.to[1] : 9 - +m.to[1]
    const file = m.to[0], pawns = c.board().flat().filter((p) => p?.type === 'p' && p.square[0] === file)
    const saved = rescues(before.fen, c, m)
    if (saved.length) out.push(`Protects the ${NAME[saved[0].type]} on ${saved[0].sq}, which was hanging.`)
    else if (wasHit) out.push(`The ${NAME[m.piece]} was under attack and steps to ${m.to}.`)
    else if (m.piece === 'p') {
      const theirs = c.board().flat().filter((p) => p?.type === 'p' && p.color !== me)
      const passed = !theirs.some((p) => Math.abs(p.square.charCodeAt(0) - file.charCodeAt(0)) <= 1 && (me === 'w' ? +p.square[1] > +m.to[1] : +p.square[1] < +m.to[1]))
      const contact = c.board().flat().some((p) => p?.type === 'p' && p.color !== me && +p.square[1] === +m.to[1] + (me === 'w' ? 1 : -1) && Math.abs(p.square.charCodeAt(0) - file.charCodeAt(0)) === 1)
      if (passed && rank >= 5) out.push(rank === 7 ? 'One step from becoming a queen.' : once('passed', 'A passed pawn: no enemy pawn can stop it any more.', `The passed pawn runs to ${m.to}.`))
      else if (contact) out.push(once('contact', 'Challenges the enemy pawns and tries to open lines.', `Another pawn break, on the ${file}-file.`))
      else if ('de'.includes(file) && rank >= 4) out.push('Takes space in the centre.')
      else if ('de'.includes(file)) out.push('Supports the centre and opens a way out for the pieces.')
      else if (rank >= 5) out.push(once('space', 'Gains space and takes squares away from the enemy pieces.', `More space, with the pawn on ${m.to}.`))
      else out.push(`Takes control of ${[-1, 1].map((d) => String.fromCharCode(file.charCodeAt(0) + d) + (+m.to[1] + (me === 'w' ? 1 : -1))).filter((s) => /^[a-h][1-8]$/.test(s)).join(' and ')}.`)
    } else if (m.piece === 'r') {
      if (!pawns.length) out.push(once('open', `The rook takes the open ${file}-file. Rooks need open files to work.`, `The rook goes to the open ${file}-file.`))
      else if (!pawns.some((p) => p.color === me)) out.push(`The rook lines up against the pawn on ${pawns[0].square}.`)
      else if (rank === 7) out.push(once('seventh', 'A rook on the seventh rank attacks pawns from the side and cages the king.', 'The rook works along the seventh rank.'))
      else out.push(m.from[0] === file ? `The rook moves along the ${file}-file.` : Math.abs(c.findPiece({ type: 'k', color: me === 'w' ? 'b' : 'w' })[0].charCodeAt(0) - file.charCodeAt(0)) <= 1 && rank >= 3 ? `The rook swings over to face the king.` : `The rook supports the pawns on the ${file}-file.`)
    } else if (m.piece === 'k') {
      const heavy = c.board().flat().filter((p) => p && p.type === 'q').length
      {
        const mid = (s) => Math.max(Math.abs(s.charCodeAt(0) - 100.5), Math.abs(+s[1] - 4.5))
        out.push(heavy ? once('kingsafe', `The king steps aside to ${m.to}.`, `The king moves to ${m.to}.`)
          : mid(m.to) < mid(m.from) ? once('kingmid', 'With the queens gone, the king becomes a fighting piece and heads for the centre.', 'The king comes closer to the action.') : `The king goes to ${m.to}.`)
      }
    } else if ((m.piece === 'n' || m.piece === 'b') && outpost(c, m)) out.push(`The ${NAME[m.piece]} settles on ${m.to}, where no pawn can chase it away.`)
    else if ((m.piece === 'n' || m.piece === 'b') && from[1] === home && +before.fen.split(' ')[5] <= 16) out.push(`Brings the ${NAME[m.piece]} into the game.`)
    else {
      const see = (fen, sq) => { try { const x = new Chess(fen); return (x.turn() === me ? x : new Chess(flipTurn(fen))).moves({ square: sq }).length } catch { return 0 } }
      const a = see(before.fen, m.from), b = see(c.fen(), m.to)
      out.push(b >= a + 3 ? `A better square: the ${NAME[m.piece]} now has ${b} moves instead of ${a}.` : same ? once('agree', `The ${NAME[m.piece]} goes to ${m.to}, the engine’s first choice too.`, `A useful regrouping: the ${NAME[m.piece]} goes to ${m.to}.`) : `The ${NAME[m.piece]} looks for a better place on ${m.to}.`)
    }
  }
  // What the engine adds.
  if (forced) out.push(`From here mate can be forced in ${forced}.`)
  else if (gap >= 20 && !back && !wasCheck) out.push(`The only good move: anything else ${chance(cpAfter) >= 60 ? 'lets the advantage slip' : 'is much worse'}.`)
  else if (drop >= 7) out.push(`${bestSan} was a little stronger.`)
  return { text: cap(out.slice(0, 3).join(' ')), drop, gap, sac }
}

/** Notes for every move of a game, and the moments worth stopping at. */
export function annotate(g, evals, own, line) {
  const s = steps(g.moves)
  const hero = g.result === '0-1' ? 1 : 0
  const notes = [], quiz = [], seen = new Map()
  const cp = s.map((x) => { const e = evals[x.fen]?.[0]; const w = x.fen.includes(' w '); return e ? (w ? e.cp : -e.cp) : new Chess(x.fen).isCheckmate() ? (w ? -10000 : 10000) : 0 })
  for (let i = 1; i < s.length; i++) {
    const auto = describe(s[i - 1], s[i], i > 1 ? { ...s[i - 1], took: i > 1 ? Math.abs(material(s[i - 1].fen) - material(s[i - 2].fen)) : 0 } : null, evals[s[i - 1].fen], evals[s[i].fen], seen)
    const key = `${Math.ceil(i / 2)}${i % 2 ? 'w' : 'b'}`
    // On an opening line you can learn, use the same reason the opening lesson gives.
    const mine = line && i <= line.same && (i % 2 === 1) === (line.side === 'white') ? line.why[line.side === 'white' ? (i - 1) / 2 : i / 2 - 1] : ''
    // Those reasons speak to the learner; here somebody else is playing.
    const told = mine.replace('your share', 'a share').replace('on your terms', 'on good terms').replace(/\byour\b/g, 'the')
    notes.push(own?.[key] ?? (told || auto.text))
    if ((i - 1) % 2 === hero && i > 8 && auto.drop < 3 && !(i > 1 && s[i - 1].san.includes('x') && s[i].uci.slice(2, 4) === s[i - 1].uci.slice(2, 4))) {
      const only = new Chess(s[i - 1].fen).moves().length === 1
      const w = (auto.gap ?? 0) + (auto.sac ? 25 : 0) + (own?.[key] ? 20 : 0) + (s[i].san.includes('#') ? 15 : 0)
      if (!only && w >= 4 && evals[s[i - 1].fen]?.[0]) quiz.push([w, i])
    }
  }
  const ask = []
  for (const [w, i] of quiz.sort((a, b) => b[0] - a[0])) if (ask.length < (w >= 15 ? 6 : 3) && ask.every((x) => Math.abs(x - i) > 2)) ask.push(i)
  return { evals: cp, notes, ask: ask.sort((a, b) => a - b) }
}
