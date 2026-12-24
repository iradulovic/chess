CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  google_sub TEXT UNIQUE,
  mentor TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE ratings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  rating REAL NOT NULL,
  rd REAL NOT NULL,
  vol REAL NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind)
);
CREATE TABLE rating_history (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL,
  rating REAL NOT NULL,
  rd REAL NOT NULL
);
CREATE INDEX rating_history_user ON rating_history(user_id, kind, at);
CREATE TABLE games (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  white_id TEXT,
  black_id TEXT,
  white_name TEXT NOT NULL,
  black_name TEXT NOT NULL,
  level INTEGER,
  mentor TEXT,
  rated INTEGER NOT NULL,
  clock TEXT,
  moves TEXT NOT NULL DEFAULT '',
  result TEXT,
  reason TEXT,
  opening TEXT,
  turn_id TEXT,
  white_diff REAL,
  black_diff REAL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX games_white ON games(white_id, updated_at);
CREATE INDEX games_black ON games(black_id, updated_at);
CREATE TABLE reviews (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  blunders INTEGER NOT NULL,
  mistakes INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (game_id, user_id)
);
CREATE TABLE puzzle_attempts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL,
  ok INTEGER NOT NULL,
  puzzle_rating INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, puzzle_id)
);
CREATE TABLE cards (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  line_id TEXT NOT NULL,
  step INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  runs INTEGER NOT NULL,
  PRIMARY KEY (user_id, line_id)
);
CREATE TABLE days (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
