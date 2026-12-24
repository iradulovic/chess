-- A player is a guest until they take a username. `login` is that name in a comparable form.
-- users.google_sub is no longer used; SQLite cannot drop a UNIQUE column in place.
ALTER TABLE users ADD COLUMN login TEXT;
ALTER TABLE users ADD COLUMN line_salt TEXT;
ALTER TABLE users ADD COLUMN line_hash TEXT;
ALTER TABLE users ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN tried_at INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX users_login ON users(login);
