import { api, data, today } from './api'
import { library, type Classic } from './library'

export type Lesson = { evals: number[]; notes: string[]; ask: number[]; idea: string; line: { id: string; depth: number } | null }
export type LessonCard = { game: Classic; line: string; written: boolean; chapter: number }
type Index = { games: [id: number, line: string, written: number, asked: number, chapter: number][]; byLine: Record<string, number[]> }

const index = () => data<Index>('lessons/index.json')
export const lesson = (id: number) => data<Lesson>(`lessons/${id}.json`)
export async function lessons(): Promise<LessonCard[]> {
  const [idx, games] = await Promise.all([index(), library()])
  const by = new Map(games.map((g) => [g.id, g]))
  return idx.games.map(([id, line, written, , chapter]) => ({ game: by.get(id)!, line, written: written === 1, chapter }))
}
/** Lessons that follow an opening, closest first. */
export async function lessonsFor(line: string): Promise<LessonCard[]> {
  const [idx, all] = await Promise.all([index(), lessons()])
  return (idx.byLine[line] ?? []).map((id) => all.find((l) => l.game.id === id)!).filter(Boolean)
}
// Finished lessons are kept with the opening cards, under their own prefix.
export const lessonDone = (id: number) => api('/api/cards', 'POST', { line: `game-${id}`, clean: true, day: today() })
export const doneLessons = async () => new Set((await api<{ line_id: string }[]>('/api/cards')).filter((c) => c.line_id.startsWith('game-')).map((c) => +c.line_id.slice(5)))

export const CHAPTERS = [
  { name: 'Short and sharp', about: 'Quick games where the attack is easy to follow.', rating: 0 },
  { name: 'A little deeper', about: 'Longer plans, and moves that prepare something.', rating: 1000 },
  { name: 'Full battles', about: 'Whole games from opening to endgame.', rating: 1300 },
  { name: 'Master class', about: 'Long, quiet or complicated. Worth the effort when you are ready.', rating: 1700 },
]
export const TO_OPEN = 3
/** Chapters reached so far: by studying lessons in the one before, or by being strong enough already. */
export function chaptersOpen(all: LessonCard[], done: Set<number>, rating: number): number {
  let n = 1
  while (n < CHAPTERS.length && (rating >= CHAPTERS[n]!.rating || all.filter((l) => l.chapter === n && done.has(l.game.id)).length >= TO_OPEN)) n++
  return n
}
/** What to study next: the newest open chapter first, hand-written lessons and your player's games before others. */
export function nextUp(all: LessonCard[], done: Set<number>, rating: number, mentor: string | null): LessonCard[] {
  const open = chaptersOpen(all, done, rating)
  const score = (l: LessonCard) => l.chapter * 4 + (l.written ? 2 : 0) + (mentor && l.game.tags.includes(mentor) ? 3 : 0)
  return all.filter((l) => l.chapter <= open && !done.has(l.game.id)).sort((a, b) => score(b) - score(a))
}
