import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { parseInfo } from '../src/lib/bot.ts'

/** Stockfish in a child process, with the same interface as the browser worker. */
export function nodeEngine() {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], { stdio: ['pipe', 'pipe', 'ignore'] })
  let onLine = () => {}
  createInterface({ input: p.stdout }).on('line', (l) => onLine(l))
  const send = (s) => p.stdin.write(s + '\n')
  const go = (setup, cmd) => new Promise((done) => {
    const found = new Map()
    onLine = (l) => {
      const i = parseInfo(l)
      if (i) found.set(i.rank, i.line)
      if (l.startsWith('bestmove')) done({ best: l.split(' ')[1], lines: [...found].sort((a, b) => a[0] - b[0]).map((x) => x[1]) })
    }
    setup.forEach(send)
    send(cmd)
  })
  send('uci')
  return {
    analyse: async (fen, o) => (await go(['setoption name UCI_LimitStrength value false', `setoption name MultiPV value ${o.multipv ?? 1}`, `position fen ${fen}`], o.depth ? `go depth ${o.depth}` : `go movetime ${o.movetime}`)).lines,
    limited: async (fen, elo, movetime) => (await go(['setoption name MultiPV value 1', 'setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${elo}`, `position fen ${fen}`], `go movetime ${movetime}`)).best,
    quit: () => p.kill(),
  }
}
