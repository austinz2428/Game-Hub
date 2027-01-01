import { GAMES, boardOf, dailyId, format, ordinal, today } from '../shared/boards.js';
import { DAY } from './common.js';
import { canMail, send } from './mail.js';
import { stopKey } from './pages.js';
import { leaderOf } from './standings.js';

// The emails a player can ask for. Each goes out at most once a day about the same thing.

const first = async (db, userId, about, day) => (await db.prepare('INSERT OR IGNORE INTO notices (user_id, about, day) VALUES (?, ?, ?)').bind(userId, about, day).run()).meta.changes > 0;
const titleOf = (board) => (board.date ? `today’s ${GAMES[board.game].name} challenge` : `${board.name} in ${GAMES[board.game].name}`);

async function note(env, user, kind, message) {
  const stop = `${env.SITE}/api/stop?k=${kind}&u=${await stopKey(user.id, kind)}`;
  await send(env, user.email, { ...message, stop, foot: [{ text: 'You asked for these emails in your account.' }, { text: 'Stop them', url: stop }] });
}

/** Tells whoever was first that somebody took their place. */
export async function beaten(env, id, was) {
  if (!was?.email || !was.mail_beaten || !canMail(env)) return;
  const now = await leaderOf(env.DB, id), board = boardOf(id);
  if (!now || now.id === was.id || !await first(env.DB, was.id, `beaten ${id}`, today())) return;
  const score = (place) => format(board, board.low ? place : -place);
  await note(env, was, 'beaten', {
    subject: `${now.name} took your first place`, title: `${now.name} beat you to first on ${titleOf(board)}`, colour: '#c6a8fa',
    lines: [`They have ${score(now.place)}. ${board.adds ? 'You have' : 'Your best is'} ${score(was.place)}.`],
    button: { text: 'Take it back', url: `${env.SITE}${GAMES[board.game].path}?${board.date ? 'daily' : `board=${id}`}` },
  });
}

/** Just after midnight: how yesterday's challenges ended, for everybody who played and asked to know. */
export async function results(env, now = Date.now()) {
  if (!canMail(env)) return;
  const day = today(now - DAY), boards = Object.keys(GAMES).map((g) => dailyId(g, day));
  const { results: rows } = await env.DB.prepare(`SELECT u.id, u.email, s.board, s.place,
      (SELECT COUNT(*) FROM scores o JOIN users p ON p.id = o.user_id WHERE o.board = s.board AND p.hidden = 0 AND o.user_id <> s.user_id AND (o.place < s.place OR (o.place = s.place AND o.set_at < s.set_at))) + 1 AS rank,
      (SELECT COUNT(*) FROM scores o WHERE o.board = s.board) AS players
    FROM scores s JOIN users u ON u.id = s.user_id WHERE s.board IN (${boards.map(() => '?')}) AND u.mail_results = 1 AND u.email IS NOT NULL ORDER BY u.id, s.board LIMIT 3000`).bind(...boards).all();
  const people = new Map();
  for (const r of rows) people.set(r.id, [...(people.get(r.id) || []), r]);
  for (const [id, mine] of people) {
    if (!await first(env.DB, id, 'results', day)) continue;
    const lines = mine.map((r) => { const b = boardOf(r.board); return `${GAMES[b.game].name}: ${ordinal(r.rank)} of ${r.players}, with ${format(b, b.low ? r.place : -r.place)}.`; });
    const best = Math.min(...mine.map((r) => r.rank));
    await note(env, { id, email: mine[0].email }, 'results', {
      subject: best === 1 ? 'You won yesterday’s challenge' : `Yesterday’s challenge: you came ${ordinal(best)}`, title: best === 1 ? 'You won yesterday’s challenge' : `You came ${ordinal(best)} yesterday`,
      colour: '#68ddc7', lines, button: { text: 'Play today’s', url: `${env.SITE}/` },
    }).catch((e) => console.error('Results were not sent', e.message));
  }
}

/** Throws away what is no longer needed. */
export const tidy = (env, now = Date.now()) => env.DB.batch([
  env.DB.prepare('DELETE FROM limits WHERE until < ?').bind(now), env.DB.prepare('DELETE FROM codes WHERE expires < ?').bind(now), env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
  env.DB.prepare('DELETE FROM challenges WHERE expires < ?').bind(now), env.DB.prepare('DELETE FROM notices WHERE day < ?').bind(today(now - 3 * DAY)),
]);
