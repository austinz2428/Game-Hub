-- Accounts get an email address, a password if the player wants one, a badge, and settings.
-- email is lower-case and always confirmed. It is empty only for accounts made before there were addresses.
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN password TEXT;
ALTER TABLE users ADD COLUMN badge TEXT;
ALTER TABLE users ADD COLUMN two_step INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN mail_beaten INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN mail_results INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX users_by_email ON users (email) WHERE email IS NOT NULL;

-- proved is when this browser last showed it is really the player, by signing in or by answering "Confirm it's you".
ALTER TABLE sessions ADD COLUMN created INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN seen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN proved INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN device TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN place TEXT NOT NULL DEFAULT '';

ALTER TABLE passkeys ADD COLUMN device TEXT NOT NULL DEFAULT '';
ALTER TABLE passkeys ADD COLUMN used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE challenges ADD COLUMN flow TEXT;
ALTER TABLE challenges ADD COLUMN badge TEXT;

-- When a player clears a game, copies of it in other browsers that are older than this are dropped too.
ALTER TABLE saves ADD COLUMN cleared INTEGER NOT NULL DEFAULT 0;

-- Codes sent by email. id is a hash of a token only the browser that asked has, so the six digits are no use to anyone else.
CREATE TABLE codes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  email TEXT NOT NULL,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  password_ok INTEGER NOT NULL DEFAULT 0,
  tries INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL
);
CREATE INDEX codes_by_expiry ON codes (expires);

-- How often something was tried, until when it counts.
CREATE TABLE limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID;

-- Which notifications went out, so that nobody gets the same one twice in a day.
CREATE TABLE notices (user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE, about TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (user_id, about, day)) WITHOUT ROWID;

-- Only used when the hub runs on somebody's own computer, where no email is really sent.
CREATE TABLE outbox (id INTEGER PRIMARY KEY, sent INTEGER NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, text TEXT NOT NULL, html TEXT NOT NULL);
