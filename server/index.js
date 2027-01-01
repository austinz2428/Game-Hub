import { GAMES, boardOf, dailyId, starts } from '../shared/boards.js';
import { door, security, wantBadge, wantName } from './accounts.js';
import { Refusal } from './common.js';
import { canMail } from './mail.js';
import { results, tidy } from './notices.js';
import { inbox, stopPage } from './pages.js';
import { noCookie, publicUser, renew, wantFresh, whoIs } from './sessions.js';
import { allOf, standingOf, standings } from './standings.js';

export { Board } from './board.js';
export { Keeper } from './keeper.js';
export { Referee } from './referee.js';

// Everything under /api. All other addresses are plain files.

const LARGEST_RUN = 1900000;
const LARGEST_SAVE = 65536;

function reply({ cookie, ...body }, status = 200, headers = {}) {
  const all = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  if (cookie) all.set('Set-Cookie', cookie);
  return new Response(JSON.stringify(body), { status, headers: all });
}

async function raw(request, most) {
  if (Number(request.headers.get('Content-Length')) > most) throw new Refusal(413, 'That is too much to save at once.');
  const body = await request.text();
  if (body.length > most) throw new Refusal(413, 'That is too much to save at once.');
  return body;
}
async function read(request) {
  if (request.method === 'GET') return {};
  try {
    const body = JSON.parse((await raw(request, 100000)) || '{}');
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch (e) {
    if (e instanceof Refusal) throw e;
  }
  throw new Refusal(400, 'The request couldn’t be read.');
}

async function saveOf(db, userId, game) {
  const row = await db.prepare('SELECT data, saved, cleared FROM saves WHERE user_id = ? AND game = ?').bind(userId, game).first();
  return row && { data: JSON.parse(row.data), saved: row.saved, cleared: row.cleared };
}

/** Has every board someone is on that people may be looking at shown again. */
async function refreshBoards(env, boards) {
  const live = new Set(Object.keys(GAMES).map((g) => dailyId(g)));
  await Promise.all(boards.filter((id) => live.has(id) || !id.startsWith('daily.')).map((id) => env.BOARDS.getByName(id).changed(id)));
}
const boardsOf = async (db, userId) => (await db.prepare('SELECT board FROM scores WHERE user_id = ?').bind(userId).all()).results.map((r) => r.board);

function wantBoard(id) {
  const board = boardOf(id);
  if (!board) throw new Refusal(404, 'There is no such board.');
  return board;
}
function wantGame(game) {
  if (!Object.hasOwn(GAMES, game)) throw new Refusal(404, 'There is no such game.');
  return game;
}

/** Everything the account page shows. */
async function details(db, user) {
  const [keys, sessions, saves, scores] = await Promise.all([
    db.prepare('SELECT id, device, created, used FROM passkeys WHERE user_id = ? ORDER BY created').bind(user.id).all(),
    db.prepare('SELECT substr(id, 1, 16) AS id, device, place, created, seen FROM sessions WHERE user_id = ? AND expires > ? ORDER BY seen DESC LIMIT 50').bind(user.id, Date.now()).all(),
    db.prepare('SELECT game, saved FROM saves WHERE user_id = ? AND data <> \'{}\'').bind(user.id).all(),
    allOf(db, user.id),
  ]);
  const here = user.session.slice(0, 16);
  return { user: publicUser(user), passkeys: keys.results, sessions: sessions.results.map((s) => ({ ...s, here: s.id === here })), saves: Object.fromEntries(saves.results.map((s) => [s.game, s.saved])), scores };
}

async function route(request, env, ctx) {
  const db = env.DB, url = new URL(request.url), at = { env, db, url, request, ctx };
  const [, , part = '', item = ''] = url.pathname.replace(/\/+$/, '').split('/').map(decodeURIComponent);
  const does = `${request.method} ${part}`;

  if (part === 'stop' && ['GET', 'POST'].includes(request.method)) return stopPage(request, env, url); // mail programs send this one, from nowhere in particular
  if (does === 'GET mail' && env.MAILBOX) {
    if (url.searchParams.has('last')) return reply({ last: (await db.prepare('SELECT MAX(id) AS n FROM outbox').first()).n ?? 0 });
    return inbox(env);
  }

  // A page on another site can make a browser send requests here, but can't hide where they come from
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) throw new Refusal(403, 'Requests have to come from this site.');

  if (does === 'GET live') {
    wantBoard(item);
    if (request.headers.get('Upgrade') !== 'websocket') throw new Refusal(426, 'This address is for live updates.');
    return env.BOARDS.getByName(item).fetch(request);
  }

  const user = await whoIs(at);

  if (does === 'GET me') { // with ?save=pool, what that game has saved comes along
    if (!user) return reply({ user: null, mail: canMail(env) });
    const game = url.searchParams.get('save');
    return reply({ cookie: await renew(at, user), user: publicUser(user), mail: canMail(env), save: game ? await saveOf(db, user.id, wantGame(game)) : undefined });
  }
  if (does === 'GET board') {
    wantBoard(item);
    const [now, mine] = await Promise.all([standings(db, item), user && standingOf(db, item, user.id)]);
    return reply({ ...now, mine });
  }
  if (does === 'POST run') {
    const { date } = wantBoard(item);
    if (!starts(boardOf(item))) throw new Refusal(404, 'Runs don’t start on this board.');
    if (date && item !== dailyId(boardOf(item).game)) throw new Refusal(409, 'That challenge is over. Today’s is on the hub.');
    return reply(await env.BOARDS.getByName(item).ticket(item));
  }
  if (does === 'POST finish') {
    if (!user) throw new Refusal(401, 'Sign in first.');
    wantBoard(item);
    const { status = 200, ...result } = await env.BOARDS.getByName(item).finish(item, user.id, await raw(request, LARGEST_RUN));
    return reply(result, status);
  }

  const body = await read(request);
  const opened = await door(at, does, item, body, user);
  if (opened) return reply(opened);
  if (!user) throw new Refusal(401, 'Sign in first.');
  const secured = await security(at, does, item, body, user);
  if (secured) return reply(secured);

  if (does === 'GET account') return reply({ ...await details(db, user), mail: canMail(env), cookie: await renew(at, user) });
  if (does === 'PUT save') {
    const data = JSON.stringify(body.data ?? null);
    if (data.length > LARGEST_SAVE) throw new Refusal(413, 'That is too much to save.');
    await db.prepare('INSERT INTO saves (user_id, game, data, saved) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, game) DO UPDATE SET data = excluded.data, saved = excluded.saved')
      .bind(user.id, wantGame(item), data, Date.now()).run();
    return reply({ ok: true });
  }
  if (does === 'PUT me') { // whichever settings are sent
    const set = {};
    if ('name' in body) set.name = wantName(body.name);
    if ('badge' in body) set.badge = wantBadge(body.badge);
    if ('hidden' in body) set.hidden = body.hidden ? 1 : 0;
    if ('beaten' in body) set.mail_beaten = body.beaten ? 1 : 0;
    if ('results' in body) set.mail_results = body.results ? 1 : 0;
    const names = Object.keys(set);
    if (!names.length) throw new Refusal(400, 'There is nothing to change.');
    await db.prepare(`UPDATE users SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(set), user.id).run();
    if (['name', 'badge', 'hidden'].some((n) => n in set)) ctx.waitUntil(boardsOf(db, user.id).then((boards) => refreshBoards(env, boards)));
    return reply({ user: publicUser({ ...user, ...set }) });
  }
  if (does === 'DELETE progress') { // one game, on every board and in every browser
    const game = wantGame(item), boards = (await boardsOf(db, user.id)).filter((id) => boardOf(id)?.game === game), now = Date.now();
    await db.batch([
      ...boards.map((id) => db.prepare('DELETE FROM scores WHERE user_id = ? AND board = ?').bind(user.id, id)),
      db.prepare('INSERT INTO saves (user_id, game, data, saved, cleared) VALUES (?1, ?2, \'{}\', ?3, ?3) ON CONFLICT (user_id, game) DO UPDATE SET data = \'{}\', saved = ?3, cleared = ?3').bind(user.id, game, now),
    ]);
    ctx.waitUntil(refreshBoards(env, boards));
    return reply(await details(db, user));
  }
  if (does === 'GET export') {
    const { results: saves } = await db.prepare('SELECT game, data, saved FROM saves WHERE user_id = ?').bind(user.id).all();
    const { user: account, passkeys, sessions, scores } = await details(db, user), when = (t) => new Date(t).toISOString();
    return new Response(JSON.stringify({
      made: when(Date.now()), account: { ...account, created: when(account.created) }, scores: scores.map((s) => ({ ...s, at: when(s.at) })),
      progress: Object.fromEntries(saves.map((s) => [s.game, JSON.parse(s.data)])), passkeys: passkeys.map((k) => ({ device: k.device, created: when(k.created) })),
      signedIn: sessions.map(({ device, place, created, seen }) => ({ device, place, created: when(created), seen: when(seen) })),
    }, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="game-hub.json"', 'Cache-Control': 'no-store' } });
  }
  if (does === 'DELETE me') {
    wantFresh(user);
    const boards = await boardsOf(db, user.id);
    await db.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
    ctx.waitUntil(refreshBoards(env, boards));
    return reply({ user: null, cookie: noCookie(url) });
  }
  throw new Refusal(404, 'There is nothing here.');
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      if (err instanceof Refusal) return reply({ error: err.message, ...err.more }, err.status);
      console.error(err);
      return reply({ error: 'The hub can’t be reached right now. Try again in a few minutes.' }, 503);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tidy(env));
    ctx.waitUntil(results(env, event.scheduledTime));
  },
};
