import { badgeFor } from '../shared/badge.js';
import { DAY, HOUR, MINUTE, Refusal, hash, random, text } from './common.js';
import { tell } from './mail.js';

const SESSION = 180 * DAY;
const FRESH = 15 * MINUTE;

// The prefix has browsers refuse this cookie from anywhere but this exact site, over HTTPS. A local server has no HTTPS.
const cookieName = (url) => (url.protocol === 'https:' ? '__Host-hub' : 'hub');
const cookie = (url, value, seconds) => `${cookieName(url)}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
export const noCookie = (url) => cookie(url, '', 0);

/** "Firefox on Windows" */
export function deviceOf(request) {
  const ua = request.headers.get('User-Agent') || '';
  const browser = [['Edg', 'Edge'], ['OPR/', 'Opera'], ['SamsungBrowser', 'Samsung Internet'], ['Firefox/', 'Firefox'], ['FxiOS', 'Firefox'], ['CriOS', 'Chrome'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']].find(([k]) => ua.includes(k))?.[1] || 'A browser';
  const system = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows'], ['CrOS', 'Chromebook'], ['Mac OS', 'Mac'], ['Linux', 'Linux']].find(([k]) => ua.includes(k))?.[1];
  return system ? `${browser} on ${system}` : browser;
}
const placeOf = (request) => {
  const { city, country } = request.cf || {};
  let land = '';
  try { land = country ? new Intl.DisplayNames(['en'], { type: 'region' }).of(country) : ''; } catch { /* not a country */ }
  return text([city, land].filter(Boolean).join(', '), 60);
};

/** Signs somebody in. Gives the cookie to send. */
export async function openSession({ env, db, url, request, ctx }, userId, isNew = false) {
  const token = random(32), now = Date.now(), device = deviceOf(request), place = placeOf(request);
  const known = isNew || await db.prepare('SELECT 1 FROM sessions WHERE user_id = ? AND device = ? AND place = ?').bind(userId, device, place).first();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    db.prepare('INSERT INTO sessions (id, user_id, expires, created, seen, proved, device, place) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(await hash(token), userId, now + SESSION, now, now, now, device, place),
  ]);
  if (!known) {
    const { email } = await db.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first();
    ctx.waitUntil(tell(env, email, 'New sign-in to your account', [`${device}${place ? `, in or near ${place}` : ''}.`]));
  }
  return cookie(url, token, SESSION / 1000);
}

/** Whoever sent this request, or null. */
export async function whoIs({ db, url, request }) {
  const name = `${cookieName(url)}=`;
  const token = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(name))?.slice(name.length);
  if (!token) return null;
  const session = await hash(token);
  const row = await db.prepare('SELECT u.*, s.expires, s.seen, s.proved FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires > ?').bind(session, Date.now()).first();
  return row && { ...row, session, token };
}

/** Keeps somebody who comes back signed in, and notes when they were here. Gives a new cookie when it is time for one. */
export async function renew({ db, url }, user) {
  const now = Date.now(), old = user.expires - now < SESSION / 2;
  if (old || now - user.seen > HOUR) await db.prepare('UPDATE sessions SET expires = ?, seen = ? WHERE id = ?').bind(old ? now + SESSION : user.expires, now, user.session).run();
  return old ? cookie(url, user.token, SESSION / 1000) : null;
}

/** Changes that matter need proof from the last few minutes that this is still the player, not somebody at their computer. */
export function wantFresh(user) {
  if (Date.now() - user.proved > FRESH) throw new Refusal(403, 'Confirm it’s you to go on.', { prove: true });
}
export const markFresh = (db, user) => db.prepare('UPDATE sessions SET proved = ? WHERE id = ?').bind(Date.now(), user.session).run();

/** What the player's own pages get to know about them. */
export const publicUser = (u) => ({
  name: u.name, tag: u.tag, badge: u.badge || badgeFor(u.tag, u.name), email: u.email, login: u.login, created: u.created, hasPassword: Boolean(u.password), hasCode: Boolean(u.code_hash),
  twoStep: Boolean(u.two_step), hidden: Boolean(u.hidden), mail: { beaten: Boolean(u.mail_beaten), results: Boolean(u.mail_results) },
});
