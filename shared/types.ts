export type Color = 'white' | 'black'
export type Result = '1-0' | '0-1' | '1/2-1/2'
export type RatingKind = 'bot' | 'friend' | 'puzzle'
export type Reason = 'checkmate' | 'resign' | 'time' | 'stalemate' | 'repetition' | 'material' | 'fifty' | 'agreement' | 'aborted'

export type Clock = { kind: 'live'; base: number; inc: number } | { kind: 'daily'; days: number } | { kind: 'none' }

export type Me = {
  user: { id: string; name: string; guest: boolean; mentor: string | null; hidden: boolean } | null
  /** Has finished a game against the computer, rated or not. */
  played: boolean
  ratings: Partial<Record<RatingKind, { rating: number; rd: number }>>
  streak: number
  today: boolean
}

export type GameRow = {
  id: string
  kind: 'bot' | 'friend'
  status: 'waiting' | 'playing' | 'done'
  white_id: string | null
  black_id: string | null
  white_name: string
  black_name: string
  level: number | null
  mentor: string | null
  rated: number
  clock: string | null
  moves: string
  result: Result | null
  reason: Reason | null
  opening: string | null
  turn_id: string | null
  white_diff: number | null
  black_diff: number | null
  created_at: number
  updated_at: number
  accuracy?: number | null
  blunders?: number | null
  mistakes?: number | null
}

export type Seat = { id: string; name: string; guest: boolean }
export type RoomState = {
  id: string
  status: 'waiting' | 'playing' | 'done'
  clock: Clock
  rated: boolean
  white: Seat | null
  black: Seat | null
  creator: string
  /** Friend ratings of signed-in players: from the start of the game, then the new ones once it is over. */
  ratings?: { white: number | null; black: number | null }
  /** Seat the next player takes. */
  open: Color | null
  moves: string[]
  /** Milliseconds left as of `movedAt`. */
  left: { white: number; black: number }
  movedAt: number
  draw: Color | null
  rematch: Color | null
  next: string | null
  result: Result | null
  reason: Reason | null
  diff: { white: number; black: number } | null
  createdAt: number
}
export type ClientMsg =
  | { t: 'join' }
  | { t: 'move'; uci: string; ply: number }
  | { t: 'resign' }
  | { t: 'abort' }
  | { t: 'draw' }
  | { t: 'decline' }
  | { t: 'rematch' }
export type ServerMsg =
  | { t: 'state'; you: Color | null; now: number; online: { white: boolean; black: boolean }; game: RoomState }
  | { t: 'error'; message: string }

/** The page of players who are online. */
export type OnlinePlayer = { id: string; name: string; friend: number | null; bot: number | null; busy: boolean }
export type Ask = { from: string; name: string; friend: number | null; clock: Clock; rated: boolean; left: number }
export type LobbyMsg =
  | { t: 'busy'; on: boolean }
  | { t: 'challenge'; to: string; clock: Clock; rated: boolean }
  | { t: 'cancel' }
  | { t: 'accept'; from: string }
  | { t: 'decline'; from: string }
export type LobbyNews =
  | { t: 'lobby'; players: OnlinePlayer[]; asks: Ask[]; mine: { to: string; left: number } | null }
  | { t: 'start'; game: string }
  | { t: 'note'; message: string }
