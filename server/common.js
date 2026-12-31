/** Something the player can act on: sent back with its message. Anything else thrown is a fault. */
export class Refusal extends Error {
  constructor(status, message, more = {}) {
    super(message);
    this.status = status;
    this.more = more;
  }
}

export const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/** One line of text of limited length, without control or invisible characters. */
export function text(value, max) {
  return typeof value === 'string' ? [...value.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, max).join('') : '';
}

export function random(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hash(value) {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Counts a try and refuses when there have been too many. */
export async function limit(db, key, most, ms) {
  const now = Date.now();
  const row = await db.prepare(`INSERT INTO limits (key, count, until) VALUES (?1, 1, ?2) ON CONFLICT (key) DO UPDATE SET
    count = CASE WHEN until < ?3 THEN 1 ELSE count + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING count, until`).bind(key, now + ms, now).first();
  if (row.count <= most) return;
  const wait = Math.max(1, Math.ceil((row.until - now) / MINUTE));
  throw new Refusal(429, `That’s too many tries. Wait ${wait} ${wait === 1 ? 'minute' : 'minutes'} and try again.`);
}
export const forgive = (db, key) => db.prepare('DELETE FROM limits WHERE key = ?').bind(key).run();
