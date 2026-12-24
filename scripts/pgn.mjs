import { readdirSync, readFileSync } from 'node:fs'

/** Minimal PGN reader: headers plus SAN tokens. Legality is checked later, on the games we keep. */
export function readPgn(file) {
  const text = readFileSync(file, 'latin1').replace(/\r/g, '')
  return text.split(/\n(?=\[Event )/).flatMap((block) => {
    const h = {}
    for (const m of block.matchAll(/^\[(\w+) "(.*)"\]/gm)) h[m[1]] = m[2].trim()
    const body = block.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\$\d+/g, ' ')
    if (/[()]/.test(body)) return []
    const san = body.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
    return h.White && san.length ? [{ h, san }] : []
  })
}
export function readAll(dir) {
  const seen = new Set()
  const all = []
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.pgn'))) {
    for (const g of readPgn(`${dir}/${f}`)) {
      const key = `${surname(g.h.White)}|${surname(g.h.Black)}|${g.h.Date?.slice(0, 4)}|${g.san.join(' ')}`
      if (seen.has(key)) continue
      seen.add(key)
      all.push(g)
    }
  }
  return all
}
export const surname = (n) => n.split(',')[0].trim()
