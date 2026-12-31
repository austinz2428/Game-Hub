-- One row per player. There is no email or password: a passkey or the backup code opens an account.
-- tag is what others see to tell two players with the same name apart. id is never sent to anyone else.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  tag TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  code_hash TEXT UNIQUE,
  created INTEGER NOT NULL
);

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX passkeys_by_user ON passkeys (user_id);

-- Sessions and backup codes are kept only as hashes, so a copy of the database opens nothing.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (user_id);
CREATE INDEX sessions_by_expiry ON sessions (expires);

-- Passkey requests waiting for an answer. Each can be answered once.
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT,
  name TEXT,
  expires INTEGER NOT NULL
);
CREATE INDEX challenges_by_expiry ON challenges (expires);

-- Each player's best on each board. A lower place is better everywhere: boards where a high score wins store it negative.
CREATE TABLE scores (
  board TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  place INTEGER NOT NULL,
  set_at INTEGER NOT NULL,
  PRIMARY KEY (board, user_id)
) WITHOUT ROWID;
CREATE INDEX scores_by_place ON scores (board, place, set_at);
CREATE INDEX scores_by_user ON scores (user_id);

-- What each game keeps for a player: settings, personal bests and a game in progress.
CREATE TABLE saves (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  game TEXT NOT NULL,
  data TEXT NOT NULL,
  saved INTEGER NOT NULL,
  PRIMARY KEY (user_id, game)
) WITHOUT ROWID;
