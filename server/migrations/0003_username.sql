-- Where the hub can't send email, players sign in with a username instead of an address. It is lower-case, and only the
-- player sees it: the name on the leaderboards is separate.
ALTER TABLE users ADD COLUMN login TEXT;
CREATE UNIQUE INDEX users_by_login ON users (login) WHERE login IS NOT NULL;
ALTER TABLE challenges ADD COLUMN login TEXT;
