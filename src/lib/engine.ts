import { parseInfo, type Analyse, type Line } from './bot'

/** Stockfish in a web worker. Requests run one at a time, in order. */
class Engine {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private tail: Promise<unknown> = Promise.resolve()
  private onLine: (l: string) => void = () => {}
  private onFail: (e: Error) => void = () => {}

  private boot(): Promise<void> {
    return (this.ready ??= new Promise((ok, fail) => {
      const w = new Worker('/engine/stockfish-19-lite-single.js')
      this.worker = w
      const die = () => {
        const e = new Error('The chess engine could not start. Reload the page to try again.')
        this.ready = null
        w.terminate()
        fail(e)
        this.onFail(e)
      }
      w.onerror = die
      this.onLine = (l) => { if (l === 'uciok') ok() }
      w.onmessage = (e: MessageEvent<string>) => this.onLine(String(e.data))
      w.postMessage('uci')
    }))
  }

  analyse: Analyse = (fen, { depth, movetime, multipv = 1 }) => {
    const run = async () => {
      await this.boot()
      return new Promise<Line[]>((done, fail) => {
        this.onFail = fail
        const found = new Map<number, Line>()
        this.onLine = (l) => {
          const i = parseInfo(l)
          if (i) found.set(i.rank, i.line)
          if (l.startsWith('bestmove')) done([...found].sort((a, b) => a[0] - b[0]).map((x) => x[1]))
        }
        const w = this.worker!
        w.postMessage(`setoption name MultiPV value ${multipv}`)
        w.postMessage(`position fen ${fen}`)
        w.postMessage(`go${depth ? ` depth ${depth}` : ''}${movetime ? ` movetime ${movetime}` : ''}`)
      })
    }
    const p = this.tail.then(run, run)
    this.tail = p.catch(() => {})
    return p
  }
}
export const engine = new Engine()
