/**
 * Computer levels. `noise` blurs the engine's judgement of every move (in centipawns), `depth` limits how
 * far it looks. The spacing between ratings comes from `npm run calibrate`, which plays the levels against each
 * other. The starting point of 400 is an estimate, so this is the site's own scale, not FIDE's.
 */
export type Level = { id: number; name: string; rating: number; depth: number; noise: number; book: number; about: string }

export const LEVELS: Level[] = [
  { id: 1, name: 'First steps', rating: 400, depth: 1, noise: 420, book: 2, about: 'Moves pieces, often leaves them hanging.' },
  { id: 2, name: 'Learner', rating: 600, depth: 2, noise: 260, book: 4, about: 'Takes free pieces, sometimes.' },
  { id: 3, name: 'Casual', rating: 800, depth: 2, noise: 170, book: 4, about: 'Sees one-move threats on a good day.' },
  { id: 4, name: 'Park player', rating: 1000, depth: 3, noise: 115, book: 6, about: 'Punishes simple mistakes.' },
  { id: 5, name: 'Club regular', rating: 1300, depth: 4, noise: 75, book: 8, about: 'Has a plan and spots short tactics.' },
  { id: 6, name: 'Tournament', rating: 1600, depth: 5, noise: 48, book: 10, about: 'Rarely gives anything away.' },
  { id: 7, name: 'Expert', rating: 1950, depth: 7, noise: 26, book: 12, about: 'Finds combinations you did not.' },
  { id: 8, name: 'Master', rating: 2300, depth: 11, noise: 6, book: 16, about: 'Close to merciless.' },
]
