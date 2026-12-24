/** The secret chess line: three pieces on three squares, in order. It is what a player shows to prove who they are. */
export const PIECE_NAMES = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'] as const
export type LineStep = { piece: (typeof PIECE_NAMES)[number]; square: string }

/** Reads a line however it was typed: any case, any separators. Null unless it is exactly three steps. */
export function parseLine(input: string): LineStep[] | null {
  const words = input.toLowerCase().match(/[a-z]+(?:\s*\d)?|\d/g)?.join(' ') ?? ''
  const found = [...words.matchAll(/(king|queen|rook|bishop|knight|pawn)\s*([a-h])\s*([1-8])/g)]
  const rest = words.replace(/(king|queen|rook|bishop|knight|pawn)\s*([a-h])\s*([1-8])/g, '').trim()
  return found.length === 3 && !rest ? found.map((m) => ({ piece: m[1] as LineStep['piece'], square: m[2]! + m[3]! })) : null
}
export const lineText = (l: LineStep[]) => l.map((s) => `${s.piece} ${s.square}`).join(', ')
