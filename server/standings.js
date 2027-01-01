import { badgeFor } from '../shared/badge.js';
import { boardOf } from '../shared/boards.js';

const placeOf = (board, score) => (board.low ? score : -score);
const scoreOf = (board, place) => (board.low ? place : -place);
const line = (board, r) => ({ name: r.name, tag: r.tag, badge: r.badge || badgeFor(r.tag, r.name), score: scoreOf(board, r.place) });

/** The ten best on a board and how many have played it. Players who hide themselves aren't on it. */
export async function standings(db, id) {
  const board = boardOf(id);
  const [top, all] = await db.batch([
    db.prepare('SELECT u.name, u.tag, u.badge, s.place FROM scores s JOIN users u ON u.id = s.user_id WHERE s.board = ? AND u.hidden = 0 ORDER BY s.place, s.set_at LIMIT 10').bind(id),
    db.prepare('SELECT COUNT(*) AS n FROM scores s JOIN users u ON u.id = s.user_id WHERE s.board = ? AND u.hidden = 0').bind(id),
  ]);
  return { board: id, count: all.results[0].n, top: top.results.map((r) => line(board, r)) };
}

const PLACE = `(SELECT COUNT(*) FROM scores s JOIN users u ON u.id = s.user_id WHERE s.board = m.board AND u.hidden = 0 AND s.user_id <> m.user_id
  AND (s.place < m.place OR (s.place = m.place AND s.set_at < m.set_at))) + 1 AS rank`;

/** Where someone stands on a board, or null if they have no score there. */
export async function standingOf(db, id, userId) {
  const row = await db.prepare(`SELECT m.place, ${PLACE} FROM scores m WHERE m.board = ? AND m.user_id = ?`).bind(id, userId).first();
  return row && { rank: row.rank, score: scoreOf(boardOf(id), row.place) };
}

/** Every board somebody is on, newest score first. */
export async function allOf(db, userId) {
  const { results } = await db.prepare(`SELECT m.board, m.place, m.set_at, ${PLACE} FROM scores m WHERE m.user_id = ? ORDER BY m.set_at DESC LIMIT 400`).bind(userId).all();
  return results.filter((r) => boardOf(r.board)).map((r) => ({ board: r.board, rank: r.rank, score: scoreOf(boardOf(r.board), r.place), at: r.set_at }));
}

/** Who is first on a board. */
export const leaderOf = (db, id) => db.prepare('SELECT s.user_id AS id, u.name, u.tag, u.badge, u.email, u.mail_beaten, s.place FROM scores s JOIN users u ON u.id = s.user_id WHERE s.board = ? AND u.hidden = 0 ORDER BY s.place, s.set_at LIMIT 1').bind(id).first();

/** Puts [board, score] pairs on the boards, all or none: added to what is there, or kept if it is this player's best. Says which changed something. */
export async function record(db, userId, scores, now) {
  if (!scores.length) return [];
  const done = await db.batch(scores.map(([id, score]) => {
    const board = boardOf(id);
    return db.prepare(`INSERT INTO scores (board, user_id, place, set_at) SELECT ?1, id, ?3, ?4 FROM users WHERE id = ?2
      ON CONFLICT (board, user_id) DO UPDATE SET place = ${board.adds ? 'scores.place + excluded.place' : 'excluded.place'}, set_at = excluded.set_at ${board.adds ? '' : 'WHERE excluded.place < scores.place'}`)
      .bind(id, userId, placeOf(board, score), now);
  }));
  return done.map(({ meta }) => meta.changes > 0);
}
