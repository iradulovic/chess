import type { Color } from '../../shared/types'

/** Opening lines to learn. `why` explains your own moves, in order. */
export type Line = { id: string; name: string; side: Color; vs: 'any' | 'e4' | 'd4'; moves: string; why: string[]; plan: string; starter?: boolean }

export const LINES: Line[] = [
  {
    id: 'italian', name: 'Italian Game', side: 'white', vs: 'any', starter: true,
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6',
    why: ['Take space in the centre and open lines for the bishop and queen.', 'Attack the e5 pawn and get ready to castle.', 'Aim at f7, the square only the king protects.', 'Prepare d4 later, and give the bishop a retreat.', 'Protect e4 so every piece can develop calmly.', 'King to safety before anything opens.', 'Support e4 and prepare to push d4 when it helps.'],
    plan: 'Bring the b1 knight to f1 and g3, play h3, then break with d4 when your pieces are ready.',
  },
  {
    id: 'london', name: 'London System', side: 'white', vs: 'any',
    moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3',
    why: ['Take space with a protected pawn.', 'Bring the bishop out before e3 closes its diagonal.', 'Support d4 and open the other bishop.', 'Hold d4 with a second pawn.', 'Develop without blocking the c3 pawn.', 'Develop and control e5.', 'Keep the bishop and let Black make the trade.', 'The best diagonal, looking at h7.'],
    plan: 'Put a knight on e5, support it with f4, and look at the black king. If Black closes things, push e4 instead.',
  },
  {
    id: 'evans', name: 'Evans Gambit', side: 'white', vs: 'any',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O',
    why: ['Open the game.', 'Hit e5.', 'Point the bishop at f7.', 'Offer a pawn to win time.', 'Attack the bishop, so c3 comes with a threat.', 'Take the whole centre while Black is behind in development.', 'Castle first. The open lines are worth more than the pawns.'],
    plan: 'Play Qb3 and Ba3 to stop Black castling, then open the e-file against the king.',
  },
  {
    id: 'ruy', name: 'Ruy Lopez', side: 'white', vs: 'any',
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
    why: ['Claim the centre.', 'Attack e5.', 'Press on the knight that guards e5.', 'Keep the bishop and the pressure.', 'Castle. The e4 pawn can be won back.', 'Now e4 is truly protected.', 'Step back to the long diagonal toward f7.', 'Prepare d4 and keep the bishop from being trapped.', 'Stop the pin with ...Bg4 before playing d4.'],
    plan: 'Play d4, then move the b1 knight to d2, f1 and g3 for a slow kingside build-up.',
  },
  {
    id: 'english-attack', name: 'Sicilian: English Attack', side: 'white', vs: 'any',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O',
    why: ['Start with space.', 'Prepare to open the centre.', 'Open it while you are ahead in development.', 'A strong central knight.', 'Protect e4 and develop.', 'Set up queen and bishop on one diagonal.', 'Step back and keep an eye on d5.', 'Hold e4 firmly and prepare g4.', 'Connect everything and clear the way to castle long.', 'Kings on opposite sides: now it is a race.'],
    plan: 'Throw the g and h pawns at the black king. Every move of the race counts.',
  },
  {
    id: 'sozin', name: 'Sicilian: Fischer’s bishop', side: 'white', vs: 'any',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4 e6 Bb3 b5 O-O Be7',
    why: ['Fischer called it “best by test”.', 'Prepare d4.', 'Open the centre.', 'Take back with a central knight.', 'Develop and protect e4.', 'The bishop looks straight at e6 and f7.', 'Step out of reach before ...b5 or ...d5 hits it.', 'King safe, then push f4 to f5.'],
    plan: 'Push f4 and f5 to break the e6 pawn, so the b3 bishop comes alive.',
  },
  {
    id: 'qgd-white', name: 'Queen’s Gambit', side: 'white', vs: 'any',
    moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3',
    why: ['Take space with a protected pawn.', 'Challenge d5 from the side.', 'Add pressure to d5.', 'Pin the knight that defends d5.', 'A solid chain that lets the f1 bishop out.', 'Develop naturally.', 'Put the rook on the file that will open.', 'The best diagonal, looking at h7.'],
    plan: 'Castle, trade on d5 when it helps, then use the c-file or push a small group of queenside pawns.',
  },
  {
    id: 'petrosian-qi', name: 'Queen’s Indian: Petrosian’s a3', side: 'white', vs: 'any',
    moves: 'd4 Nf6 c4 e6 Nf3 b6 a3 Bb7 Nc3 d5 cxd5 Nxd5',
    why: ['Space first.', 'Control d5.', 'Develop without allowing an early pin.', 'One small move that takes the b4 square away for good.', 'Now the knight can never be pinned.', 'Clear the centre so your pawns can roll.'],
    plan: 'Play Qc2 and e4 to build a broad centre. Black has no easy piece trades.',
  },
  {
    id: 'catalan', name: 'Catalan', side: 'white', vs: 'any',
    moves: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6',
    why: ['Space first.', 'Pressure on d5.', 'Prepare the long diagonal.', 'The bishop will press on d5 and b7 all game.', 'Control e5.', 'Safe king, no weaknesses.', 'Calmly win the pawn back.'],
    plan: 'Take c4 back, keep the long diagonal open and squeeze the queenside.',
  },
  {
    id: 'two-kings', name: 'Classical 1...e5', side: 'black', vs: 'e4', starter: true,
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6',
    why: ['Take your share of the centre.', 'Protect e5 and develop.', 'Mirror White and watch f2.', 'Develop with an attack on e4.', 'Support e5 and open the c8 bishop.', 'Castle before the centre opens.', 'Give the c5 bishop a safe home on a7.'],
    plan: 'Play ...Ba7, ...h6 and ...Re8, then look for ...d5 to free everything.',
  },
  {
    id: 'dragon', name: 'Sicilian: Accelerated Dragon', side: 'black', vs: 'e4',
    moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O Bb3 d6 f3 Bd7',
    why: ['Fight for d4 from the side, so the game is never symmetrical.', 'Develop and watch d4.', 'Trade a side pawn for a centre pawn.', 'Prepare the long diagonal.', 'The bishop presses on d4 and beyond.', 'Attack e4 and prepare to castle.', 'King safe behind the bishop.', 'Stop e5 and open the c8 bishop.', 'Finish developing and free c8 for the rook.'],
    plan: 'Put a rook on c8, trade knights on d4 and use the open c-file. The g7 bishop does the rest.',
  },
  {
    id: 'najdorf', name: 'Sicilian Najdorf', side: 'black', vs: 'e4',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O',
    why: ['Fight for d4 from the side, so the game is never symmetrical.', 'Control e5 and prepare the knight.', 'Trade a side pawn for a centre pawn.', 'Attack e4 and make White defend it.', 'Keep pieces off b5 and prepare ...b5.', 'Push the knight away and claim the centre.', 'Develop behind the pawns.', 'Safe king, then play on the queenside.'],
    plan: 'Use the half-open c-file and push ...b5. If you ever get ...d5 in, you are doing well.',
  },
  {
    id: 'caro', name: 'Caro-Kann', side: 'black', vs: 'e4',
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7',
    why: ['Prepare ...d5 with a solid pawn behind it.', 'Challenge the centre at once.', 'Release the tension on your terms.', 'The bishop gets out before ...e6 closes the door.', 'Keep it on the good diagonal.', 'Make room so the bishop cannot be trapped.', 'Stop Ne5 before developing further.'],
    plan: 'Finish with ...Ngf6, ...e6 and ...Bd6. Your structure is so sound that endgames favour you.',
  },
  {
    id: 'french', name: 'French Defence', side: 'black', vs: 'e4',
    moves: 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5',
    why: ['Build a wall first.', 'Hit e4.', 'Add pressure to e4.', 'Break the pin.', 'Step back, ready to attack the pawn chain.', 'Trade your less useful bishop.', 'Castle before opening the game.', 'Strike at the base of White’s chain.'],
    plan: 'Attack d4 with ...Nc6 and ...cxd4, then open the f-file with ...f6.',
  },
  {
    id: 'berlin', name: 'Berlin Defence', side: 'black', vs: 'e4',
    moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8',
    why: ['Equal share of the centre.', 'Protect e5.', 'Ignore the pin and attack e4.', 'Take the pawn. White needs time to win it back.', 'Hit the bishop on b5.', 'Open a line for your bishops.', 'A great blocking square for the knight.', 'Your king is fine here: the queens are gone.'],
    plan: 'Keep the bishop pair, tuck the king on c8 and be patient. It is hard to break.',
  },
  {
    id: 'alekhine-def', name: 'Alekhine’s Defence', side: 'black', vs: 'e4',
    moves: 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7',
    why: ['Tease the pawn forward.', 'A safe central square.', 'Start chipping at the big centre.', 'Pin a defender of d4 and e5.', 'Support the knight and free the other bishop.', 'Get ready to castle.'],
    plan: 'Keep attacking the advanced pawns. If they fall, White’s space was an illusion.',
  },
  {
    id: 'qgd-black', name: 'Queen’s Gambit Declined', side: 'black', vs: 'd4', starter: true,
    moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6',
    why: ['Take your share of the centre.', 'Keep d5 firmly protected.', 'Develop and defend d5 again.', 'Break the pin.', 'King safe.', 'Ask the bishop to decide.', 'Give your c8 bishop a home on b7.'],
    plan: 'Play ...Bb7 and ...Nbd7, then free yourself with ...c5.',
  },
  {
    id: 'slav', name: 'Slav Defence', side: 'black', vs: 'd4',
    moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O',
    why: ['Take a share of the centre.', 'Protect d5 and keep the c8 bishop’s diagonal open.', 'Develop and defend d5 again.', 'Take now, so White must spend time to win the pawn back.', 'The bishop gets out before ...e6 closes the door.', 'Open the other bishop.', 'Pin the knight and fight for e4.', 'King safe.'],
    plan: 'Finish with ...Nbd7 and ...Qe7, keep an eye on e4, and free the position with ...e5 or ...c5.',
  },
  {
    id: 'kid', name: 'King’s Indian', side: 'black', vs: 'd4',
    moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
    why: ['Develop and stop e4 for now.', 'Prepare the long diagonal.', 'The bishop will hit the centre from afar.', 'Let White build, and hold e5.', 'King safe behind the bishop.', 'Now strike the centre.', 'Force White to decide.', 'Head for the kingside, where the attack will be.'],
    plan: 'Move the f6 knight, push ...f5 and storm the king with ...f4, ...g5 and ...g4.',
  },
  {
    id: 'nimzo', name: 'Nimzo-Indian', side: 'black', vs: 'd4',
    moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6',
    why: ['Control e4 with a piece.', 'Open the bishop’s path.', 'Pin the knight so White cannot play e4.', 'Castle early and stay flexible.', 'Now take the centre with pawns.', 'Hit d4 as well.', 'Every piece is out and working.'],
    plan: 'Trade on c3 at the right moment and play against the doubled pawns.',
  },
  {
    id: 'dutch', name: 'Dutch Defence', side: 'black', vs: 'd4',
    moves: 'd4 f5 c4 e6 g3 Nf6 Bg2 Be7 Nf3 O-O O-O d6',
    why: ['Grab e4 and announce kingside plans.', 'Support the centre.', 'Tighten the grip on e4.', 'Prepare to castle.', 'King safe before the action.', 'Prepare ...e5 to open the game.'],
    plan: 'Bring the queen to h5 by way of e8, and break with ...e5.',
  },
]
export const lineById = (id: string) => LINES.find((l) => l.id === id)
