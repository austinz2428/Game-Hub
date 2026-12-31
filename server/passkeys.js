import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { MINUTE, Refusal, hash, random } from './common.js';

const WAIT = 5 * MINUTE;
const RP = 'Game Hub';

const encode = (bytes) => btoa(String.fromCharCode(...bytes));
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function remember(db, id, kind, { userId = null, name = null, badge = null, flow = null, login = null } = {}) {
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM challenges WHERE expires < ?').bind(now),
    db.prepare('INSERT INTO challenges (id, kind, user_id, name, badge, flow, login, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, kind, userId, name, badge, flow, login, now + WAIT),
  ]);
}

/** The request this reply answers. Taking it removes it, so a reply works once. */
async function recall(db, reply, kind) {
  let challenge;
  try {
    const data = String(reply.response.clientDataJSON).replace(/-/g, '+').replace(/_/g, '/');
    challenge = JSON.parse(atob(data)).challenge;
  } catch {
    throw new Refusal(400, 'The passkey reply couldn’t be read. Try again.');
  }
  const row = await db.prepare('DELETE FROM challenges WHERE id = ? AND kind = ? AND expires > ? RETURNING *').bind(String(challenge), kind, Date.now()).first();
  if (!row) throw new Refusal(400, 'That took too long. Try again.');
  return row;
}

/** Asks the browser for a new passkey: for the account that is open, or for a new one ({ name, badge } with { flow, email } or { login }). */
export async function askNew(db, url, user, fresh) {
  const id = user?.id || random(16), whose = user || fresh;
  const { results: known } = user ? await db.prepare('SELECT id, transports FROM passkeys WHERE user_id = ?').bind(id).all() : { results: [] };
  if (known.length >= 20) throw new Refusal(409, 'This account already has 20 passkeys.');
  const options = await generateRegistrationOptions({
    rpName: RP,
    rpID: url.hostname,
    userID: new TextEncoder().encode(id),
    userName: whose.email || whose.login || whose.name,
    userDisplayName: whose.name,
    attestationType: 'none',
    excludeCredentials: known.map((k) => ({ id: k.id, transports: JSON.parse(k.transports) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    supportedAlgorithmIDs: [-7, -257],
  });
  await remember(db, options.challenge, 'new', user ? { userId: id } : { ...fresh, userId: id });
  return options;
}

/** Checks the new passkey. Gives what was asked for, and the statement that stores it. */
export async function readNew(db, url, reply, device) {
  const asked = await recall(db, reply, 'new');
  const result = await verifyRegistrationResponse({
    response: reply, expectedChallenge: asked.id, expectedOrigin: url.origin, expectedRPID: url.hostname, requireUserVerification: false,
  }).catch(() => null);
  if (!result?.verified) throw new Refusal(400, 'The passkey couldn’t be checked. Try again.');
  const { id, publicKey, counter, transports } = result.registrationInfo.credential, now = Date.now();
  return {
    asked,
    store: db.prepare('INSERT INTO passkeys (id, user_id, public_key, counter, transports, created, used, device) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, asked.user_id, encode(publicKey), counter, JSON.stringify(transports || []), now, now, device),
  };
}

export async function askKnown(db, url) {
  const options = await generateAuthenticationOptions({ rpID: url.hostname, userVerification: 'preferred' });
  await remember(db, options.challenge, 'known');
  return options;
}

/** Checks a passkey that was made before and says whose it is. */
export async function checkKnown(db, url, reply) {
  const asked = await recall(db, reply, 'known');
  const key = await db.prepare('SELECT * FROM passkeys WHERE id = ?').bind(String(reply.id)).first();
  if (!key) throw new Refusal(404, 'That passkey doesn’t open an account here. The account may have been deleted.');
  const result = await verifyAuthenticationResponse({
    response: reply,
    expectedChallenge: asked.id,
    expectedOrigin: url.origin,
    expectedRPID: url.hostname,
    requireUserVerification: false,
    credential: { id: key.id, publicKey: decode(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
  }).catch(() => null);
  if (!result?.verified) throw new Refusal(400, 'The passkey couldn’t be checked. Try again.');
  await db.prepare('UPDATE passkeys SET counter = ?, used = ? WHERE id = ?').bind(result.authenticationInfo.newCounter, Date.now(), key.id).run();
  return key.user_id;
}

// Backup codes: 100 random bits in letters and digits that can't be mistaken for one another
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export async function newCode(db, user) {
  const code = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => LETTERS[b % 32]).join('');
  await db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').bind(await hash(code), user.id).run();
  return code.match(/.{5}/g).join('-');
}

export async function checkCode(db, typed) {
  const code = String(typed || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  const row = code.length === 20 ? await db.prepare('SELECT id FROM users WHERE code_hash = ?').bind(await hash(code)).first() : null;
  if (!row) throw new Refusal(404, 'No account has that backup code. Check it and try again.');
  return row.id;
}
