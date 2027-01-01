// What a game uses to talk to the hub: whose progress to load, which rack, game or wave to play, and where a finished
// run landed on the board. If the hub can't be reached the game still plays, only without the board.
import { boardOf, dailyId, format, ordinal, setupFor } from '../shared/boards.js';
import { newSeed } from '../shared/random.js';
import { currentUser, onUser, openAccount, setUser } from './account.js';
import { api } from './api.js';

export { currentUser, onUser, openAccount };

if (DEV) window.openAccount = openAccount;

const asked = new URLSearchParams(location.search);
/** Whether the player came for today's challenge, or picked a board to play for. */
export const daily = asked.has('daily'), wanted = asked.get('board');

// Gives up after ms. Counted in short steps, so that a page frozen while it loads a 3D room doesn't use up the wait.
const soon = (promise, ms) => new Promise((done, fail) => {
  promise.then(done, fail);
  let left = ms / 50;
  (function step() { if (left-- > 0) setTimeout(step, 50); else done(); })();
});

/* ---------- Progress ---------- */

// What each game keeps in the browser that belongs to the player. Sound and picture quality stay with the computer.
const KEPT = {
  pool: ['eight-ball'],
  chess: ['atb', 'atb.game'],
  waves: ['overhead.best', 'overhead.rides', 'overhead.roamed', 'overhead.spot', 'overhead.look', 'overhead.stance', 'overhead.view'],
  football: ['matchday.v1'],
};
const local = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let game, merge, timer, joined = false, sent = '';

const collect = () => Object.fromEntries(KEPT[game].map((k) => [k, local.get(k)]).filter(([, v]) => v != null));

/** Brings this browser and the account together. The newer settings win, and merge() keeps the best of both scores. */
function adopt(user, save) {
  const owner = local.get('hub.owner'), stranger = owner && owner !== user.tag; // someone else's progress is on this computer
  if (stranger) for (const k of Object.values(KEPT).flat()) local.set(k, null);
  else if ((save?.cleared || 0) > (local.get(`hub.${game}.at`) || 0)) for (const k of KEPT[game]) local.set(k, null); // cleared on the account page since
  const here = collect(), there = save?.data || {}, newer = !stranger && (local.get(`hub.${game}.at`) || 0) > (save?.saved || 0);
  const both = newer ? { ...there, ...here } : { ...here, ...there };
  merge?.(both, here, there);
  for (const k of KEPT[game]) local.set(k, both[k]);
  local.set('hub.owner', user.tag);
  sent = JSON.stringify(save?.data);
  joined = true;
  push();
}

function push() {
  clearTimeout(timer); timer = 0;
  if (!joined || !currentUser()) return;
  const now = JSON.stringify(collect());
  if (now === sent) return;
  sent = now;
  api('PUT', `save/${game}`, { data: JSON.parse(now) }, { keepalive: now.length < 60000 }).catch(() => { sent = ''; });
}

/** Drops what this browser keeps of a game. */
export function dropLocal(name) { for (const k of [...KEPT[name], `hub.${name}.at`]) local.set(k, null); }

/** Call after changing anything the game keeps. */
export function changed() {
  local.set(`hub.${game}.at`, Date.now());
  clearTimeout(timer);
  timer = setTimeout(push, 1500);
}

const fetchProgress = async () => {
  const { user, save } = await api('GET', `me?save=${game}`);
  setUser(user);
  if (user) adopt(user, save);
};
const tell = () => dispatchEvent(new Event('hub:progress'));

/** Loads the player's progress before the game reads it. Waits a moment for the hub, never for long: if the progress
 *  comes later than that, the page hears hub:progress. */
export async function connect(name, mergeInto) {
  game = name; merge = mergeInto;
  addEventListener('pagehide', () => { if (timer) push(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) push(); });
  let late = false;
  await soon(fetchProgress().then(() => { if (late) tell(); }).catch(() => {}), 2500);
  late = true;
}

/** Opens the account window over the game, then brings the account's progress in. */
export async function signIn(reason) {
  const before = currentUser()?.tag, user = await openAccount(reason);
  if (user && user.tag !== before) {
    joined = false;
    await fetchProgress().then(tell).catch(() => {}); // the next visit catches up
  }
  return user;
}

/* ---------- Runs ---------- */

const waiting = new Map(); // board -> a run fetched ahead of time

async function begin(id) {
  try {
    const ticket = await api('POST', `run/${id}`), { seed } = JSON.parse(ticket.body);
    return { board: id, ticket, setup: setupFor(id, seed), at: Date.now() };
  } catch {
    return { board: id, ticket: null, setup: setupFor(id, newSeed()), at: 0 };
  }
}

/** Gets a run ready, so that it can start the moment the player asks. */
export function prepare(id) {
  const old = waiting.get(id);
  if (old && !(old.run && Date.now() - old.run.at > 3600000)) return old.promise;
  const next = {};
  next.promise = begin(id).then((run) => { next.run = run; return run; });
  waiting.set(id, next);
  return next.promise;
}

/** The next run on a board: which rack, game or wave to play. */
export async function take(id) {
  const run = await soon(prepare(id), 2500) || { board: id, ticket: null, setup: setupFor(id, newSeed()), at: 0 };
  waiting.delete(id);
  if (DEV) window.thisRun = run;
  return run;
}

export const todays = (name) => dailyId(name);

/** Sends a finished run in and writes what came of it into el. */
export async function report(el, run, log) {
  if (DEV) window.lastRun = { board: run.board, setup: run.setup, log };
  const own = boardOf(run.board);
  const say = (text, action, f) => {
    el.replaceChildren(text);
    if (action) {
      const b = document.createElement(typeof f === 'string' ? 'a' : 'button');
      if (typeof f === 'string') b.href = f; else { b.type = 'button'; b.onclick = f; }
      b.textContent = action;
      el.append(text && ' ', b);
    }
    el.hidden = false;
  };
  if (!run.ticket) return say(`The hub couldn’t be reached, so this isn’t on the leaderboards.`);
  if (!currentUser()) return say('', 'Sign in to put this on the leaderboards', async () => { if (await signIn('Put your score on the board')) report(el, run, log); });
  say('Checking your score');
  try {
    const { boards } = await api('POST', `finish/${run.board}`, { ticket: run.ticket, log });
    const all = boards.map((b) => ({ ...boardOf(b.board), ...b })), news = all.filter((b) => b.improved), first = all[0]?.id === own.id ? all[0] : news[0] || own;
    const said = news.map((b, i) => `${ordinal(b.rank)} ${b.date ? 'in today’s challenge' : i ? `on ${b.name}` : `on the ${b.name} board`} with ${format(b, b.score)}`);
    const text = [
      said.length ? `You’re ${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]}.` : first.improved === undefined ? 'Nothing new for the leaderboards this time.' : '',
      first.improved === false && `Your best ${first.date ? 'today' : `on the ${first.name} board`} is still ${format(first, first.score)}, in ${ordinal(first.rank)} place.`,
    ].filter(Boolean).join(' ');
    say(text, 'See the board', `/#${first.date ? `${first.game}.today` : first.id}`);
  } catch (e) {
    if (e.status === 401) { setUser(null); return report(el, run, log); }
    if (e.status === 0 || e.status >= 500) say(e.message, 'Send it again', () => report(el, run, log)); else say(e.message);
  }
}
