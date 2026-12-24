import { TRAITS, type Profile, type Stats, type Trait } from './profile.ts'

export type StyleData = { masters: Stats; mentors: Record<string, Profile>; amateurs: Record<string, Stats> }
export type Match = { id: string; score: number; shared: { trait: Trait; more: boolean }[] }
export const GAMES_NEEDED = 3

/** Strength band whose games the player is compared with. */
export const bandFor = (rating: number) => (rating < 1050 ? '900' : rating < 1350 ? '1200' : rating < 1650 ? '1500' : '1800')
const opening = (t: Trait) => t === 'kingpawn' || t === 'mirror'

/**
 * Compares directions, not amounts: how you differ from players like you, against how each great player
 * differed from other masters. Few games means shaky averages, so each trait is shrunk toward ordinary.
 */
export function matchStyles(games: Profile[], data: StyleData, band: string): Match[] {
  const base = band === 'masters' ? data.masters : data.amateurs[band]!
  const mine = new Map<Trait, number>()
  for (const t of TRAITS) {
    const v = games.map((g) => g[t]).filter((x) => !opening(t) || x !== 0)
    if (!v.length) { mine.set(t, 0); continue }
    const z = (v.reduce((a, b) => a + b, 0) / v.length - base[t][0]) / base[t][1]
    mine.set(t, z * (v.length / (v.length + 2)))
  }
  const len = (f: (t: Trait) => number) => Math.sqrt(TRAITS.reduce((n, t) => n + f(t) ** 2, 0)) || 1
  // Spread of the ten players on each trait, so no single trait decides everything.
  const ids = Object.keys(data.mentors)
  const spread = (t: Trait) => {
    const v = ids.map((id) => data.mentors[id]![t]), m = v.reduce((a, b) => a + b, 0) / v.length
    return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1] as const
  }
  const sp = new Map(TRAITS.map((t) => [t, spread(t)]))
  return ids.map((id) => {
    const theirs = (t: Trait) => (data.mentors[id]![t] - sp.get(t)![0]) / sp.get(t)![1]
    const dot = TRAITS.reduce((n, t) => n + mine.get(t)! * theirs(t), 0)
    const shared = TRAITS.map((trait) => ({ trait, w: mine.get(trait)! * theirs(trait), more: mine.get(trait)! > 0 }))
      .filter((s) => s.w > 0.05).sort((a, b) => b.w - a.w).slice(0, 3).map(({ trait, more }) => ({ trait, more }))
    return { id, score: dot / (len((t) => mine.get(t)!) * len(theirs)), shared }
  }).sort((a, b) => b.score - a.score)
}
