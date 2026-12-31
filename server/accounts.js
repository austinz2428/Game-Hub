import { partsOf } from '../shared/badge.js';
import { problemWith } from '../shared/password.js';
import { HOUR, MINUTE, Refusal, forgive, hash, limit, random, text } from './common.js';
import { canMail, sendCode, tell } from './mail.js';
import { askKnown, askNew, checkCode as checkBackup, checkKnown, newCode, readNew } from './passkeys.js';
import { deviceOf, markFresh, noCookie, openSession, publicUser, wantFresh } from './sessions.js';

// Making an account, getting into it, and changing how. Getting in takes a password, a code sent by email, a passkey or a
// backup code. With two-step sign-in a password needs the emailed code as well, and the other way round.
// Where the hub can't send email, an account is made with a username, and a password, passkey or backup code opens it.

const CODE_LASTS = 10 * MINUTE;

export function wantEmail(value) {
  const email = text(value, 255).toLowerCase();
  if (!/^[^\s@<>(),;:"[\]\\]{1,64}@([a-z0-9]([a-z0-9-]{0,62})\.)+[a-z0-9-]{2,}$/.test(email)) throw new Refusal(400, 'That doesn’t look like an email address. Check it for typos.', { field: 'email' });
  return email;
}
function wantLogin(value) {
  const login = text(value, 30).toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(login)) throw new Refusal(400, 'Use 3 to 20 letters, digits, dots, dashes or underscores.', { field: 'login' });
  return login;
}
export function wantName(value) {
  const name = text(value, 20);
  if (!name) throw new Refusal(400, 'Enter a name.', { field: 'name' });
  return name;
}
export function wantBadge(value) {
  if (!partsOf(value)) throw new Refusal(400, 'That badge can’t be used. Pick another one.');
  return value;
}
function wantPassword(value, known) {
  const problem = typeof value === 'string' ? problemWith(value, known) : 'Enter a password.';
  if (problem) throw new Refusal(400, problem, { field: 'password' });
  return value;
}
const keeper = (env, name) => env.KEEPER.getByName(name.slice(0, 2)); // spreads the work over a few of them
const byEmail = (db, email) => db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
const byLogin = (db, login) => db.prepare('SELECT * FROM users WHERE login = ?').bind(login).first();
const TAKEN = ['That username is taken. Try another one.', { field: 'login' }];
const from = (request) => request.headers.get('CF-Connecting-IP') || 'unknown';
const roomy = (env) => (env.MAILBOX ? 50 : 1); // everybody shares one address on a computer of your own

/* ---------- Codes by email ---------- */

/** Sends six digits to an address. Gives the token that has to come back with them. */
async function ask({ env, db, request }, kind, email, { userId = null, passwordOk = 0, why } = {}) {
  await limit(db, `code to ${email}`, 6, HOUR);
  await limit(db, `codes from ${await hash(from(request))}`, 30 * roomy(env), HOUR);
  const token = random(24), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0'), now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM codes WHERE expires < ?').bind(now),
    db.prepare('INSERT INTO codes (id, kind, email, user_id, code_hash, password_ok, expires) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(await hash(token), kind, email, userId, await hash(token + code), passwordOk, now + CODE_LASTS),
  ]);
  await sendCode(env, email, code, why);
  return { flow: token, email, inbox: env.MAILBOX ? '/api/mail' : undefined };
}

/** Checks the digits. After this the flow counts as proof that the address is the player's. */
async function answer(db, kind, flow, typed, userId = null) {
  const row = await db.prepare('UPDATE codes SET tries = tries + 1 WHERE id = ? AND kind = ? AND done = 0 AND expires > ? AND user_id IS ? RETURNING *').bind(await hash(String(flow)), kind, Date.now(), userId).first();
  if (!row) throw new Refusal(410, 'That code has run out. Send a new one.', { over: true });
  if (row.tries > 5) throw new Refusal(410, 'That’s too many wrong tries. Send a new code.', { over: true });
  if (await hash(flow + String(typed).replace(/\D/g, '')) !== row.code_hash) throw new Refusal(400, 'That isn’t the code in the email. Check it and try again.');
  await db.prepare('UPDATE codes SET done = 1, expires = ? WHERE id = ?').bind(Date.now() + HOUR, row.id).run();
  return row;
}
/** A flow whose code was right. */
async function confirmed(db, flow) {
  const row = await db.prepare('SELECT * FROM codes WHERE id = ? AND kind = \'open\' AND done = 1 AND expires > ?').bind(await hash(String(flow)), Date.now()).first();
  if (!row) throw new Refusal(410, 'That took too long. Start again with your email address.', { over: true });
  return row;
}
const forget = (db, row) => db.prepare('DELETE FROM codes WHERE id = ?').bind(row.id).run();

/* ---------- Requests ---------- */

/** Everything that opens or makes an account. Gives { user, cookie }, or what is needed next. */
export async function door(at, does, item, body, user) {
  const { env, db, url, request } = at;
  const enter = async (userId, isNew = false) => {
    const cookie = await openSession(at, userId, isNew);
    return { user: publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first()), cookie, isNew };
  };
  // row is a confirmed address, or { login } where the hub can't send email
  const make = async (row, name, badge, more = [], password = null, id = random(16)) => {
    const { email = null, login = null } = row;
    if (email && await byEmail(db, email)) throw new Refusal(409, 'That address has an account now. Sign in instead.', { over: true });
    if (login && await byLogin(db, login)) throw new Refusal(409, ...TAKEN);
    await db.batch([db.prepare('INSERT INTO users (id, tag, name, created, email, login, password, badge) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, random(8), name, Date.now(), email, login, password, badge), ...more]);
    if (email) await forget(db, row);
    return enter(id, true);
  };
  /** Who is making an account: the address they confirmed, or the username they picked. */
  const newcomer = async () => {
    if (canMail(env)) return confirmed(db, body.flow);
    const login = wantLogin(body.login);
    if (await byLogin(db, login)) throw new Refusal(409, ...TAKEN);
    await limit(db, `accounts from ${await hash(from(request))}`, 20, HOUR);
    return { login };
  };

  if (does === 'POST mail') {
    if (item === 'code') return ask(at, 'open', wantEmail(body.email));
    if (item === 'check') { // the same code opens an account or starts a new one, so nobody can find out which addresses have one
      const row = await answer(db, 'open', body.flow, body.code), known = await byEmail(db, row.email);
      if (!known) return { need: 'player', flow: body.flow, email: row.email };
      if (known.two_step && known.password && !row.password_ok) return { need: 'password', flow: body.flow, email: row.email };
      await forget(db, row);
      return enter(known.id);
    }
  }
  if (does === 'POST name') { // whether a username is free
    if (canMail(env)) throw new Refusal(409, 'Accounts here are made with an email address.');
    await limit(db, `usernames from ${await hash(from(request))}`, 60, HOUR);
    const login = wantLogin(body.login);
    if (await byLogin(db, login)) throw new Refusal(409, ...TAKEN);
    return { login };
  }
  if (does === 'POST enter') { // with an address or a username
    const typed = text(body.email, 255).toLowerCase(), email = typed.includes('@') && wantEmail(typed), login = !email && wantLogin(typed), tries = `password for ${typed}`;
    await limit(db, tries, 10, 15 * MINUTE);
    await limit(db, `passwords from ${await hash(from(request))}`, 50 * roomy(env), 15 * MINUTE);
    const known = await (email ? byEmail(db, email) : byLogin(db, login)), proof = body.flow ? await confirmed(db, body.flow) : null;
    if (!await keeper(env, known?.id || '00').check(String(body.password ?? '').slice(0, 200), known?.password)) {
      throw new Refusal(400, proof ? 'That isn’t the password for this account. Try again.' : canMail(env) ? 'That email and password don’t go together. Try again, or have a code sent to you.' : 'That username and password don’t go together. Check both and try again.', { field: 'password' });
    }
    await forgive(db, tries);
    if (proof && proof.email === known.email) await forget(db, proof);
    else if (known.two_step) return { need: 'code', ...await ask(at, 'open', known.email, { passwordOk: 1, why: 'Finish signing in with this code' }) };
    return enter(known.id);
  }
  if (does === 'POST join') {
    const row = await newcomer(), name = wantName(body.name), badge = wantBadge(body.badge);
    if (row.login && body.password == null) throw new Refusal(400, 'Enter a password.', { field: 'password' }); // or there would be no way back in
    const password = body.password == null ? null : await keeper(env, random(1)).make(wantPassword(body.password, [row.email, row.login, name]));
    return make(row, name, badge, [], password);
  }
  if (does === 'POST passkey') {
    if (item === 'new') {
      if (user) { wantFresh(user); return askNew(db, url, user); }
      const { email, login } = await newcomer();
      return askNew(db, url, null, { name: wantName(body.name), badge: wantBadge(body.badge), ...(login ? { login } : { flow: body.flow, email }) });
    }
    if (item === 'save') {
      const { asked, store } = await readNew(db, url, body, deviceOf(request));
      if (asked.flow || asked.login) return make(asked.login ? { login: asked.login } : await confirmed(db, asked.flow), asked.name, asked.badge, [store], null, asked.user_id);
      if (user?.id !== asked.user_id) throw new Refusal(403, 'Another account was opened in the meantime. Try again.');
      await store.run();
      at.ctx.waitUntil(tell(env, user.email, 'A passkey was added to your account', [`It was made with ${deviceOf(request)}.`]));
      return { ok: true };
    }
    if (item === 'ask') return askKnown(db, url);
    if (item === 'check') return enter(await checkKnown(db, url, body));
  }
  if (does === 'POST open') {
    await limit(db, `backup codes from ${await hash(from(request))}`, 20 * roomy(env), HOUR);
    return enter(await checkBackup(db, body.code));
  }
  return null;
}

/** What a player who is signed in can do to the way in. */
export async function security(at, does, item, body, user) {
  const { env, db, url, ctx } = at;
  const mailed = Boolean(user.email && canMail(env)); // whether an emailed code can open this account
  const now = async () => ({ user: publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first()) });

  if (does === 'POST prove') { // "Confirm it's you"
    if (item === 'mail') {
      if (!user.email) throw new Refusal(409, 'This account has no email address yet.');
      return ask(at, 'prove', user.email, { userId: user.id, why: 'Confirm it’s you with this code' });
    }
    if (item === 'code') await answer(db, 'prove', body.flow, body.code, user.id);
    else if (item === 'password') {
      const tries = `password for ${user.id}`;
      await limit(db, tries, 10, 15 * MINUTE);
      if (!await keeper(env, user.id).check(String(body.password ?? '').slice(0, 200), user.password)) throw new Refusal(400, 'That isn’t your password. Try again.', { field: 'password' });
      await forgive(db, tries);
    } else if (item === 'passkey') {
      if (await checkKnown(db, url, body) !== user.id) throw new Refusal(403, 'That passkey belongs to another account.');
    } else throw new Refusal(404, 'There is nothing here.');
    await markFresh(db, user);
    return { ok: true };
  }
  if (does === 'POST email') { // a new address counts once its code comes back
    if (item === 'check') {
      const row = await answer(db, 'email', body.flow, body.code, user.id);
      if (await db.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').bind(row.email, user.id).first()) throw new Refusal(409, 'Another account uses that address. Pick a different one.', { over: true });
      await db.batch([db.prepare('UPDATE users SET email = ? WHERE id = ?').bind(row.email, user.id), db.prepare('DELETE FROM codes WHERE id = ?').bind(row.id)]);
      if (user.email) ctx.waitUntil(tell(env, user.email, 'Your email address was changed', [`Your account now uses ${row.email.replace(/^(.).*(@.*)$/, '$1•••$2')}. This address no longer opens it.`]));
      return now();
    }
    wantFresh(user);
    const email = wantEmail(body.email);
    if (email === user.email) throw new Refusal(400, 'That is already your address.', { field: 'email' });
    return ask(at, 'email', email, { userId: user.id, why: 'Use this address for your account' });
  }
  if (does === 'PUT password') {
    wantFresh(user);
    const kept = await keeper(env, user.id).make(wantPassword(body.password, [user.email, user.login, user.name]));
    await db.batch([
      db.prepare('UPDATE users SET password = ? WHERE id = ?').bind(kept, user.id),
      ...(user.password ? [db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(user.id, user.session)] : []), // whoever knew the old one is out
    ]);
    ctx.waitUntil(tell(env, user.email, user.password ? 'Your password was changed' : 'Your account has a password now', [user.password ? 'Every other device was signed out.' : 'It was set from a browser where you were signed in.']));
    return now();
  }
  if (does === 'DELETE password') {
    wantFresh(user);
    if (!mailed && !await db.prepare('SELECT 1 FROM passkeys WHERE user_id = ?').bind(user.id).first()) throw new Refusal(409, 'Add a passkey first, so you can still get in.');
    await db.prepare('UPDATE users SET password = NULL, two_step = 0 WHERE id = ?').bind(user.id).run();
    ctx.waitUntil(tell(env, user.email, 'Your password was removed', ['You can still sign in with a code sent to this address.']));
    return now();
  }
  if (does === 'PUT two-step') {
    wantFresh(user);
    if (body.on && !(user.password && mailed)) throw new Refusal(409, 'Two-step sign-in needs a password and an email address.');
    await db.prepare('UPDATE users SET two_step = ? WHERE id = ?').bind(body.on ? 1 : 0, user.id).run();
    ctx.waitUntil(tell(env, user.email, body.on ? 'Two-step sign-in is on' : 'Two-step sign-in was turned off', [body.on ? 'Signing in now takes your password and a code from your email.' : 'Your password alone opens your account again.']));
    return now();
  }
  if (does === 'DELETE passkey') {
    wantFresh(user);
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?').bind(user.id).first();
    if (n < 2 && !mailed && !user.password) throw new Refusal(409, 'This is the only way into your account. Set a password first.');
    const { meta } = await db.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').bind(item, user.id).run();
    if (meta.changes) ctx.waitUntil(tell(env, user.email, 'A passkey was removed from your account', ['It can’t be used to sign in any more.']));
    return { ok: true };
  }
  if (does === 'POST code') { wantFresh(user); return { code: await newCode(db, user), ...await now() }; }
  if (does === 'DELETE session') {
    const which = item === 'others' ? db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(user.id, user.session)
      : db.prepare('DELETE FROM sessions WHERE user_id = ? AND substr(id, 1, 16) = ?').bind(user.id, item);
    await which.run();
    return { ok: true, ...(item === user.session.slice(0, 16) && { user: null, cookie: noCookie(url) }) };
  }
  if (does === 'POST close') {
    await db.prepare('DELETE FROM sessions WHERE id = ?').bind(user.session).run();
    return { user: null, cookie: noCookie(url) };
  }
  return null;
}
