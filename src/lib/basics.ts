/** The basics course. The person at the board is always the side to move. */
export type Lesson =
  { id: string; part: 'basics' | 'endgames'; name: string; about: string; steps: Step[]; remember: string }
export type Step =
  /** The coach explains; arrows are from-to squares. */
  | { kind: 'show'; fen: string; text: string; arrows?: string[]; marks?: string[] }
  /** A question answered on the board. Every move in `answer` is right; `also` has its own words for some of them, `not` for some wrong ones. */
  | { kind: 'try'; fen: string; ask: string; answer: string[]; say: string; also?: Record<string, string>; not?: Record<string, string> }
  /** Played out against the engine. */
  | { kind: 'win'; fen: string; goal: 'mate' | 'promote'; ask: string; say: string }

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export const BASICS: Lesson[] = [
  {
    id: 'worth', part: 'basics', name: 'What the pieces are worth', about: 'So you know a good trade when you see one.',
    remember: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9. Give less, get more.',
    steps: [
      { kind: 'show', fen: '4k3/8/8/8/2PNBRQ1/8/8/4K3 w - - 0 1', text: 'Meet your team! The pawn is worth one, the knight three, the bishop three, the rook five and the queen nine. The king has no price, because without him the game is over.' },
      { kind: 'try', fen: '8/7k/2p3r1/4N3/8/8/5PPP/6K1 w - - 0 1', ask: 'Your knight can take a pawn for free, or a rook that the king protects. Do the sums! Which one is better?', answer: ['Nxg6'], say: 'You give three and get five. Protected or not, that is a wonderful trade.', not: { Nxc6: 'One free pawn is nice. But look at the rook: you would give a knight, worth three, and get five.' } },
      { kind: 'try', fen: '2kr4/ppp4n/8/8/8/3Q3P/PPP2PP1/6K1 w - - 0 1', ask: 'Now your queen can take something. One piece is protected and one is free. Choose well!', answer: ['Qxh7'], say: 'Three points and nobody can take back. That is how games are won, one free piece at a time.', not: { 'Qxd8+': 'Careful! The king takes back. You would give nine to get five.' } },
    ],
  },
  {
    id: 'count', part: 'basics', name: 'Count before you take', about: 'Is that capture safe? Two seconds of counting tells you.',
    remember: 'Count your attackers, count their defenders. More attackers than defenders? Then take, usually with the cheapest piece first.',
    steps: [
      { kind: 'show', fen: '6k1/5ppp/5n2/3p4/8/1BN5/5PPP/6K1 w - - 0 1', text: 'You want the pawn on d5. Do not guess, count! Your knight and your bishop both look at it. That is two. Black has only the knight to protect it. That is one. Two against one: the pawn is yours.', arrows: ['c3d5', 'b3d5', 'f6d5:bad'] },
      { kind: 'try', fen: '6k1/5ppp/5n2/3p4/8/1BN5/5PPP/6K1 w - - 0 1', ask: 'So go ahead. Take it!', answer: ['Nxd5', 'Bxd5'], say: 'If Black takes back, you take back too, and you are a pawn up. The counting did the work.' },
      { kind: 'try', fen: '6k1/p4ppp/3p4/4p3/8/4BN2/5PPP/6K1 w - - 0 1', ask: 'Two pawns within reach. One is a gift and one is a trap. Count the defenders, then take the gift.', answer: ['Bxa7'], say: 'Nobody protects a7, so it costs you nothing.', not: { Nxe5: 'The d6 pawn takes your knight. Three points for one, no thank you!' } },
      { kind: 'try', fen: '6k1/5ppp/5n2/3p4/4P3/8/5PPP/3R2K1 w - - 0 1', ask: 'Your pawn and your rook can both take on d5, and Black’s knight protects it. Who goes first?', answer: ['exd5'], say: 'The cheapest one first! If the knight takes back, your rook takes the knight.', not: { Rxd5: 'Then the knight takes your rook. Send somebody cheaper.' } },
    ],
  },
  {
    id: 'loose', part: 'basics', name: 'Free pieces, yours and theirs', about: 'Most games at our level are decided right here.',
    remember: 'After every move of your opponent, ask: what is not protected?',
    steps: [
      { kind: 'show', fen: 'r4rk1/ppp2ppp/3p4/q3n1b1/8/2N2N2/PPP2PPP/R2Q1RK1 w - - 0 1', text: 'Here is a secret. You do not need brilliant ideas to win games. You need to notice when a piece stands there with nobody looking after it. Yours or theirs!' },
      { kind: 'try', fen: 'r4rk1/ppp2ppp/3p4/q3n1b1/8/2N2N2/PPP2PPP/R2Q1RK1 w - - 0 1', ask: 'Your knight on f3 looks at two black pieces. Which one has no protection?', answer: ['Nxg5'], say: 'A whole bishop, free of charge. You just had to look.', not: { Nxe5: 'That knight is protected by the d6 pawn. It is only a trade. Look for the piece nobody guards.' } },
      { kind: 'try', fen: '4k3/pp3ppp/8/3p4/4N3/8/PPP2PPP/4K3 w - - 0 1', ask: 'Now it is your turn to be careful. A black pawn attacks your knight! Bring it to safety.', answer: ['Nd6+', 'Nc3', 'Nc5', 'Nd2', 'Ng3', 'Ng5'], say: 'Safe! And did you see Nd6+? It gives check and attacks b7 as well.', also: { 'Nd6+': 'Safe, and with check! You attack b7 as well. Running away and attacking at the same time, that is the best kind.' }, not: { 'Nf6+': 'Check, yes, but the g7 pawn simply takes it.' } },
    ],
  },
  {
    id: 'start', part: 'basics', name: 'How to start a game', about: 'Three jobs, and nothing to memorise.',
    remember: 'A pawn in the centre, pieces out, king safe. Then start thinking about attack.',
    steps: [
      { kind: 'show', fen: START, text: 'You do not need to know a single opening by heart. You have three jobs. Put a pawn in the centre. Bring your knights and bishops out. Castle, so your king can sleep. That is all!', marks: ['d4', 'e4', 'd5', 'e5'] },
      { kind: 'try', fen: START, ask: 'Job one: a pawn in the centre. Go on!', answer: ['e4', 'd4'], say: 'Now your bishop and your queen can breathe, and you own a piece of the middle.', not: { c4: 'Grandmasters play it too! But today we want a pawn right in the middle, on d4 or e4.', Nf3: 'Grandmasters play it too! But today we want a pawn right in the middle, on d4 or e4.', e3: 'It helps your bishop, but be bolder. Two squares!', d3: 'It helps your bishop, but be bolder. Two squares!' } },
      { kind: 'try', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ask: 'Job two: bring out a piece. Can you find a knight move that attacks something too?', answer: ['Nf3'], say: 'It comes out, it hits the e5 pawn, and it clears the way for castling. Three jobs in one move!', not: { 'Qh5': 'It attacks, but the queen comes out alone and gets chased around. Knights and bishops first.', Bc4: 'A lovely square for the bishop, and it gets there soon. First a knight that attacks something.', Nc3: 'A good healthy move. But the other knight attacks something as well.' } },
      { kind: 'try', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', ask: 'Job three: put your king to bed. How do you castle?', answer: ['O-O'], say: 'The king is safe and the rook joins the game. To castle, move the king two squares toward the rook.', },
      { kind: 'try', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', ask: 'You are Black, and somebody tries the quick mate on you! The queen and bishop both look at f7. Stop it, and chase the queen away.', answer: ['g6', 'Qe7', 'Qf6'], say: 'The mate is gone. Next you play ...Nf6, bring your pieces out, and White has only wasted time.', also: { g6: 'The mate is gone and the queen has to run. You bring your pieces out while she looks for a home.' }, not: { Nf6: 'It hits the queen, but then Qxf7 is checkmate! Guard f7 first.' } },
    ],
  },
  {
    id: 'look', part: 'basics', name: 'The look before every move', about: 'One small habit that saves more games than any opening.',
    remember: 'Checks, captures, threats. First theirs, then yours. Every single move.',
    steps: [
      { kind: 'show', fen: 'r5k1/2b2ppp/3q4/8/8/1Q6/1P3PPP/1N3RK1 w - - 0 1', text: 'Before you touch a piece, look at three things: checks, captures and threats. First ask what your opponent wants. Here the queen and the bishop stare down the same line. Can you see where it ends?', arrows: ['d6h2:bad'] },
      { kind: 'try', fen: 'r5k1/2b2ppp/3q4/8/8/1Q6/1P3PPP/1N3RK1 w - - 0 1', ask: 'Black wants to take on h2, and that would be checkmate! Close that line with a pawn.', answer: ['g3', 'f4'], say: 'The door is closed. You found the danger before it found you.', also: { g3: 'The door is closed. You found the danger before it found you.' }, not: { h3: 'Then the queen lands on h2 anyway, and it is checkmate. Put a pawn in the way of that line.' } },
      { kind: 'try', fen: '7k/6pp/8/r7/1B6/8/5PPP/4R1K1 w - - 0 1', ask: 'Now your own turn to attack. There is a free rook on a5. Tempting! But what do we look at first?', answer: ['Re8#'], say: 'Checks first! Checkmate beats any free rook. Always look for the best move, not just a good one.', not: { Bxa5: 'A free rook, true! But look at the checks first. There is something even better.' } },
    ],
  },
  {
    id: 'fork', part: 'basics', name: 'Two at once: the fork', about: 'Attack two things. They can only save one.',
    remember: 'Look for one move that attacks two things, best of all with check.',
    steps: [
      { kind: 'show', fen: '6k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1', text: 'What can your opponent do if you attack two pieces at once? Save one, and wave goodbye to the other. The knight is the master of this, because nothing can block it.', arrows: ['d5e7', 'd5f6', 'd5b6', 'd5c7'] },
      { kind: 'try', fen: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1', ask: 'King and queen, both waiting for you. Which jump attacks them together?', answer: ['Ne7+'], say: 'Check! The king must move, and then the queen is yours.', not: { 'Nf6+': 'A check, but the g7 pawn just takes your knight. Look for a safe square.', Nb6: 'That attacks the queen only, and she walks away. Bring the king into it!' } },
      { kind: 'try', fen: '6k1/5ppp/2n1b3/8/3P4/2N5/5PPP/6K1 w - - 0 1', ask: 'Even a little pawn can do it. Find the push that attacks two pieces.', answer: ['d5'], say: 'One pawn, two big pieces in trouble. And your knight protects it.' },
      { kind: 'try', fen: '8/5ppk/r6p/8/8/8/5PPP/3Q2K1 w - - 0 1', ask: 'The queen can look in two directions. Find a check that also attacks the rook.', answer: ['Qd3+'], say: 'Check along one diagonal, the rook along the other. Beautiful!', not: { 'Qb1+': 'It is a check, but the rook is not attacked. Try another square on that diagonal.', 'Qc2+': 'It is a check, but the rook is not attacked. Try another square on that diagonal.' } },
    ],
  },
  {
    id: 'pin', part: 'basics', name: 'Stuck in line: the pin', about: 'A piece that cannot move cannot defend.',
    remember: 'A pinned piece is a target. Attack it again, with a pawn if you can.',
    steps: [
      { kind: 'show', fen: '4k3/pp3ppp/3p4/4b3/8/8/PPP2PPP/4R1K1 w - - 0 1', text: 'Look at the bishop on e5. Behind it stands its own king, and in front of it your rook. It cannot leave, because that would be illegal. We call this a pin. Poor bishop!', arrows: ['e1e5', 'e5e8:bad'] },
      { kind: 'try', fen: '4k3/pp3ppp/3p4/4b3/8/8/PPP2PPP/4R1K1 w - - 0 1', ask: 'It cannot run. So do not hurry to take it, attack it with something cheap!', answer: ['f4'], say: 'The bishop sees the pawn coming and cannot do a thing. Next move you take it.', not: { 'Rxe5+': 'The d6 pawn takes back, and you gave a rook for a bishop. It cannot run, so take your time.' } },
      { kind: 'try', fen: 'r1b1k2r/ppp2ppp/2n5/8/8/5N2/PPP2PPP/R1B1KB1R w KQkq - 0 1', ask: 'Make one yourself! Which bishop move ties the knight on c6 to its king?', answer: ['Bb5'], say: 'Now that knight cannot move at all. Remember this one, you will play it a hundred times.' },
      { kind: 'try', fen: '4q3/8/8/4k3/8/8/5PPP/R5K1 w - - 0 1', ask: 'And the same trick turned around: the king in front, the queen behind him. Find the check!', answer: ['Re1+'], say: 'The king steps aside and the queen falls. This is called a skewer.' },
    ],
  },
  {
    id: 'back-rank', part: 'basics', name: 'The window for your king', about: 'The most common checkmate of all, for you and against you.',
    remember: 'If your king is stuck behind his own pawns, open a window before it is too late.',
    steps: [
      { kind: 'try', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', ask: 'The black king is hiding behind three pawns. Very cosy, and very dangerous! Finish the game.', answer: ['Rd8#'], say: 'Checkmate! His own pawns locked him in.' },
      { kind: 'try', fen: '2r3k1/5pp1/7p/3p4/8/8/5PPP/3R2K1 w - - 0 1', ask: 'That pawn on d5 is free. But if your rook leaves home, what can Black’s rook do? Give your king a window first!', answer: ['h3', 'h4', 'g3', 'g4', 'f3', 'f4'], say: 'Now the king can breathe, and you can hunt pawns in peace.', not: { Kf1: 'That works for now. But a window stays open for the whole game, so use a pawn.', Rxd5: 'Then ...Rc1 is checkmate! Your king had no way out.' } },
      { kind: 'try', fen: '3r2k1/5ppp/1q6/8/8/8/3Q1PPP/3R2K1 w - - 0 1', ask: 'Now a brave one. Black’s queen and rook both guard the back row. Can you break through? Do not be afraid to give something big!', answer: ['Qxd8+'], say: 'The queen gives herself up! Black’s queen must take, your rook takes back, and it is checkmate.' },
    ],
  },
  {
    id: 'ladder', part: 'endgames', name: 'Checkmate with two rooks', about: 'Like climbing a ladder, one step at a time.',
    remember: 'One rook holds the line, the other gives check. If the king comes close, slide far away.',
    steps: [
      { kind: 'show', fen: '8/4k3/R7/8/8/8/8/1R4K1 w - - 0 1', text: 'One rook draws a line that the king cannot cross. See the one on a6? The black king may not step onto that row. Now the other rook takes the next row, and he has to go back. And again. And again!', arrows: ['a6h6', 'b1b7'] },
      { kind: 'try', fen: '8/4k3/R7/8/8/8/8/1R4K1 w - - 0 1', ask: 'The a6 rook holds the sixth row. Push the king back with the other one.', answer: ['Rb7+'], say: 'One step up the ladder. The king has only the last row left.', not: { 'Ra7+': 'Then nobody holds the sixth row, and the king slips out. Use the other rook!' } },
      { kind: 'try', fen: '4k3/1R6/R7/8/8/8/8/6K1 w - - 0 1', ask: 'And the last step?', answer: ['Ra8#'], say: 'Checkmate! You did not even need your king.' },
      { kind: 'win', fen: '8/8/8/4k3/8/8/8/RR4K1 w - - 0 1', goal: 'mate', ask: 'Now the whole climb, from the start. Black will run and try to attack your rooks. When the king comes close, slide the rook to the far side.', say: 'Checkmate, all by yourself! You will never let a win like this slip again.' },
    ],
  },
  {
    id: 'queen', part: 'endgames', name: 'Checkmate with a queen', about: 'Make a cage, make it smaller, bring your king.',
    remember: 'Shrink the cage, bring the king, and before every move check that Black still has a move.',
    steps: [
      { kind: 'show', fen: '8/8/8/3k4/5Q2/8/8/4K3 b - - 0 1', text: 'The queen alone cannot give mate, but she can build a cage. Keep her a knight’s jump away from the king and simply copy his steps. The cage gets smaller all by itself, until he stands on the edge. Then you bring your own king.', arrows: ['f4a4', 'f4f8'] },
      { kind: 'try', fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', ask: 'Your king is there to help. Finish it! And careful, one tempting square throws the win away.', answer: ['Qg7#'], say: 'Checkmate. The king protects the queen, and there is nowhere to go.', not: { Qg6: 'Stop! Black has no legal move and is not in check. That is stalemate, a draw. This is the mistake everybody makes once.' } },
      { kind: 'win', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate', ask: 'Your turn to do it all. Build the cage, push him to the edge, bring your king, and mate. Watch out for stalemate!', say: 'Checkmate! Now a single extra pawn can win you a game, because you know what to do with the queen.' },
    ],
  },
  {
    id: 'rook', part: 'endgames', name: 'Checkmate with one rook', about: 'Slower than the queen, and very satisfying.',
    remember: 'Cut the king off, face him with your own king, then give the check.',
    steps: [
      { kind: 'try', fen: '4k3/8/4K3/8/8/8/8/R7 w - - 0 1', ask: 'This is the picture to remember. The kings look each other in the eye, on the edge of the board. What does the rook do?', answer: ['Ra8#'], say: 'Checkmate! Your king takes the three squares in front, the rook takes the row.' },
      { kind: 'try', fen: '5k2/8/4K3/8/8/8/8/6R1 w - - 0 1', ask: 'Almost the same, but the kings do not face each other yet. The rook holds the g-file, so the black king has only one step: to e8. Just wait! Make a quiet rook move on that file.', answer: ['Rg2', 'Rg3', 'Rg4', 'Rg5', 'Rg6'], say: 'Black has to step to e8, right in front of your king, and then the rook comes to g8. Waiting can be a very strong move!', not: { 'Rg8+': 'Then the king simply takes your rook. Stay on the file, but keep your distance.', 'Rf1+': 'That lets the king out to the g-file. Keep him locked in!' } },
      { kind: 'win', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', ask: 'Now the whole thing. Cut the king off with the rook, walk up with your king, and when they face each other, check! Take your time, you have fifty moves.', say: 'Checkmate with a single rook! Plenty of club players cannot do that. You can.' },
    ],
  },
  {
    id: 'pawn', part: 'endgames', name: 'Turn a pawn into a queen', about: 'The smallest advantage that wins games.',
    remember: 'The king goes first and the pawn follows.',
    steps: [
      { kind: 'try', fen: '8/8/8/P3k3/8/8/8/K7 w - - 0 1', ask: 'A race! The black king is coming. Can he still catch your pawn? Count the steps, and then decide who should move.', answer: ['a6'], say: 'The king is one step late, and your next queen is three steps away. Run, little one!', not: { Kb2: 'Too slow! Now the black king gets back in time. The pawn wins this race alone.', Ka2: 'Too slow! Now the black king gets back in time. The pawn wins this race alone.' } },
      { kind: 'show', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', text: 'Usually the other king is close, and then the pawn cannot do it alone. The trick: your king goes in front and clears the road. Never push the pawn past its own king! Here you stand perfectly.', marks: ['d7', 'e7', 'f7'] },
      { kind: 'win', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', goal: 'promote', ask: 'Step aside with your king, take control of the road, and bring the pawn home.', say: 'A new queen! Your king opened the door and the pawn walked through.' },
      { kind: 'win', fen: '4k3/8/8/4K3/8/8/4P3/8 w - - 0 1', goal: 'promote', ask: 'Now from further back. King first! Face the black king, and only push the pawn when your king has won the ground.', say: 'You turned one single pawn into a queen. And you already know how to win with her!' },
    ],
  },
]
export const basicById = (id: string) => BASICS.find((l) => l.id === id)
export const basicsDone = (cards: { line_id: string }[]) => new Set(cards.filter((c) => c.line_id.startsWith('basics-')).map((c) => c.line_id.slice(7)))
