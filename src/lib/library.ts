import { data } from './api'

export type Classic = {
  id: number; white: string; black: string; whiteElo: number; blackElo: number; year: number; event: string; result: '1-0' | '0-1' | '1/2-1/2'
  opening: string; tags: string[]; plies: number; title: string; note: string
}
type Raw = [number, string, string, number, number, number, string, Classic['result'], string, string, number, string, string]

export async function library(): Promise<Classic[]> {
  const rows = await data<Raw[]>('games/index.json')
  return rows.map((r) => ({ id: r[0], white: r[1], black: r[2], whiteElo: r[3], blackElo: r[4], year: r[5], event: r[6], result: r[7], opening: r[8], tags: r[9].split(' '), plies: r[10], title: r[11], note: r[12] }))
}
export const classicMoves = async (id: number) => (await data<string[]>(`games/${Math.floor(id / 200)}.json`))[id % 200]!.split(' ')
export const surname = (n: string) => (n === 'NN' ? 'an amateur' : n.split(' ').at(-1)!)
/** Lowercase without accents, so "Polgar" finds "Polgár". */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
