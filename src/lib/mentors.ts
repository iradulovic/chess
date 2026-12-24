/** Players whose style you can learn from. Weights steer the sparring computer, in centipawns of preference. */
export type Style = { capture: number; check: number; sacrifice: number; attack: number; quiet: number; trade: number; pawn: number }
export type Mentor = {
  id: string; name: string; years: string; style: string; intro: string; habits: [string, string, string]
  lines: string[]; themes: string[]; level: 1 | 2 | 3; weights: Style
}
const w = (s: Partial<Style>): Style => ({ capture: 0, check: 0, sacrifice: 0, attack: 0, quiet: 0, trade: 0, pawn: 0, ...s })

export const MENTORS: Mentor[] = [
  {
    id: 'morphy', name: 'Paul Morphy', years: '1837–1884', style: 'Fast development', level: 1,
    intro: 'The clearest teacher for a returning player. Morphy got every piece out, opened the centre, and the attack played itself.',
    habits: ['Move a new piece every turn until all are out.', 'If their king is still in the centre, open the centre.', 'Trade pawns for time when you are ahead in development.'],
    lines: ['evans', 'italian', 'two-kings', 'dutch'], themes: ['attraction', 'sacrifice', 'kingsideAttack', 'exposedKing', 'mateIn2'], weights: w({ sacrifice: 30, attack: 14, check: 10 }),
  },
  {
    id: 'capablanca', name: 'José Raúl Capablanca', years: '1888–1942', style: 'Simple and clear', level: 1,
    intro: 'Capablanca made winning look easy. He traded into positions he understood and let small advantages grow.',
    habits: ['When ahead, trade pieces and keep pawns.', 'Bring your king into the endgame early.', 'Improve your worst piece before starting anything.'],
    lines: ['qgd-white', 'ruy', 'two-kings', 'caro', 'nimzo'], themes: ['endgame', 'rookEndgame', 'pawnEndgame', 'advantage', 'hangingPiece'], weights: w({ trade: 26, quiet: 10 }),
  },
  {
    id: 'alekhine', name: 'Alexander Alekhine', years: '1892–1946', style: 'Building an attack', level: 2,
    intro: 'Alekhine’s combinations came from positions he had carefully prepared. He attacked on one side, then switched to the other.',
    habits: ['Line up heavy pieces on one file.', 'Create a second target before you strike.', 'Look one move further after the “last” move.'],
    lines: ['qgd-white', 'ruy', 'alekhine-def', 'french', 'qgd-black'], themes: ['sacrifice', 'deflection', 'kingsideAttack', 'doubleCheck', 'intermezzo'], weights: w({ attack: 18, sacrifice: 14, pawn: 5 }),
  },
  {
    id: 'tal', name: 'Mikhail Tal', years: '1936–1992', style: 'Sacrifice and chaos', level: 2,
    intro: 'The Magician from Riga. Tal gave up pieces for the initiative and trusted that his opponent would get lost first.',
    habits: ['Ask “what if I just take it?” on every move.', 'Count attackers near the king, not points.', 'Keep it complicated when your opponent is short of time.'],
    lines: ['ruy', 'sozin', 'najdorf', 'kid', 'nimzo'], themes: ['sacrifice', 'attraction', 'exposedKing', 'clearance', 'mateIn2', 'mateIn3'], weights: w({ sacrifice: 48, attack: 22, check: 14, trade: -20 }),
  },
  {
    id: 'petrosian', name: 'Tigran Petrosian', years: '1929–1984', style: 'Prevention', level: 3,
    intro: 'Iron Tigran saw your idea before you did and quietly removed it. He is the best cure for one-move blunders.',
    habits: ['Before moving, name your opponent’s best plan.', 'A small quiet move that stops it is a strong move.', 'A rook for a great knight can be a fair deal.'],
    lines: ['petrosian-qi', 'caro', 'french', 'qgd-black', 'nimzo'], themes: ['defensiveMove', 'quietMove', 'hangingPiece', 'trappedPiece', 'endgame'], weights: w({ quiet: 26, trade: 6, attack: -8 }),
  },
  {
    id: 'fischer', name: 'Bobby Fischer', years: '1943–2008', style: 'Direct and exact', level: 2,
    intro: 'Fischer played the most principled move and followed it to the end. Clear plans, active bishops, no wasted time.',
    habits: ['Know your few openings deeply.', 'Give your bishops open diagonals.', 'Play every game to win, with either colour.'],
    lines: ['sozin', 'ruy', 'najdorf', 'kid'], themes: ['fork', 'pin', 'skewer', 'advantage', 'bishopEndgame', 'discoveredAttack'], weights: w({ attack: 10, capture: 8, check: 4 }),
  },
  {
    id: 'karpov', name: 'Anatoly Karpov', years: 'born 1951', style: 'The slow squeeze', level: 3,
    intro: 'Karpov took away one good square after another until nothing was left. He won without seeming to attack.',
    habits: ['Take away your opponent’s best square.', 'Do not rush when they have no active plan.', 'Weak pawns first, material second.'],
    lines: ['ruy', 'caro', 'two-kings', 'nimzo', 'qgd-black'], themes: ['quietMove', 'zugzwang', 'endgame', 'trappedPiece', 'rookEndgame'], weights: w({ quiet: 20, trade: 10, pawn: 6 }),
  },
  {
    id: 'kasparov', name: 'Garry Kasparov', years: 'born 1963', style: 'Energy and initiative', level: 3,
    intro: 'Kasparov wanted active pieces above everything, and was happy to pay for them. Deep preparation, relentless pressure.',
    habits: ['Activity is worth a pawn.', 'Every move should make a threat or prepare one.', 'When the initiative is yours, never pause.'],
    lines: ['ruy', 'evans', 'najdorf', 'kid'], themes: ['sacrifice', 'kingsideAttack', 'advancedPawn', 'discoveredAttack', 'attraction'], weights: w({ attack: 22, sacrifice: 20, pawn: 8, check: 6 }),
  },
  {
    id: 'polgar', name: 'Judit Polgár', years: 'born 1976', style: 'Fearless attack', level: 2,
    intro: 'The strongest woman in chess history beat eleven world champions by playing straight for the king.',
    habits: ['Castle on opposite sides and race.', 'Bring one more piece than they can defend with.', 'Trust your calculation over the opponent’s name.'],
    lines: ['english-attack', 'ruy', 'najdorf', 'kid'], themes: ['kingsideAttack', 'sacrifice', 'mateIn2', 'fork', 'exposedKing'], weights: w({ attack: 28, sacrifice: 22, check: 12, trade: -8 }),
  },
  {
    id: 'carlsen', name: 'Magnus Carlsen', years: 'born 1990', style: 'Pressure without end', level: 2,
    intro: 'Carlsen plays almost any opening, reaches an equal position, and keeps asking questions until someone cracks.',
    habits: ['Equal is not a draw. Keep playing.', 'Set one small problem every move.', 'Learn endgames: that is where the points are.'],
    lines: ['italian', 'catalan', 'berlin', 'two-kings', 'nimzo'], themes: ['endgame', 'rookEndgame', 'hangingPiece', 'fork', 'quietMove'], weights: w({ quiet: 10, trade: 10, pawn: 6 }),
  },
]
export const mentorById = (id: string | null | undefined) => MENTORS.find((m) => m.id === id)
