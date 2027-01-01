import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test as base } from '@playwright/test';
import { L } from '../../games/football/js/sim.js';
import { footballer } from '../unit/play.js';

// Adds a device that can keep passkeys, a way to make an account and read its email, and robots that play each game in
// its own page.

const STATE = process.env.HUB_STATE || path.join(tmpdir(), 'game-hub-4210');
const db = (...args) => {
  const run = spawnSync('python', ['tests/db.py', STATE, ...args], { encoding: 'utf8' });
  if (run.status) throw new Error(run.stderr || String(run.error));
  return JSON.parse(run.stdout);
};
/** Runs one statement on the test server's database, for what would take a day or a leaderboard full of people to happen. */
export const sql = (text, ...values) => db(text, JSON.stringify(values));
/** The same permission to play, given out that many seconds earlier. The server doesn't believe a match of nine minutes that took one. */
export const older = (ticket, seconds) => db('--age', JSON.stringify(ticket), String(seconds));

let made = 0;
export const newEmail = (name = 'someone') => `${name.toLowerCase().split(' ')[0]}.${Date.now().toString(36)}${process.pid}${++made}@example.com`;
const plain = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));

/** The emails in the test inbox for an address, newest first. */
export async function mailTo(page, email) {
  const html = await (await page.request.get('/api/mail')).text();
  return [...html.matchAll(/<summary><b>(.*?)<\/b><span>(.*?)<\/span>.*?srcdoc="(.*?)"/gs)].map(([, subject, to, body]) => ({ subject: plain(subject), to: plain(to), body: plain(body) })).filter((m) => m.to === email);
}
export async function codeFor(page, email) {
  const mail = (await mailTo(page, email)).find((m) => /is your Game Hub code$/.test(m.subject));
  return mail.subject.slice(0, 6);
}

const box = (page) => page.locator('hub-account');
/** Types the code that was just sent. */
export async function typeCode(page, email) {
  const field = page.getByRole('textbox', { name: 'Code', exact: true });
  await expect(field).toBeVisible();
  await field.pressSequentially(await codeFor(page, email));
}
/** Goes through making an account, in the window that is open. way: Passkey, Password or Email code. */
export async function join(page, name, { way = 'Email code', password, email = newEmail(name) } = {}) {
  const w = box(page);
  await w.getByRole('textbox', { name: 'Email' }).fill(email);
  await w.getByRole('button', { name: 'Send me a code' }).click();
  await typeCode(page, email);
  await w.getByRole('textbox', { name: 'Name' }).fill(name);
  await w.getByRole('button', { name: 'Continue' }).click();
  await w.getByRole('radio', { name: way }).check();
  if (password) await w.getByRole('textbox', { name: 'Password' }).fill(password);
  await w.getByRole('button', { name: 'Create account' }).click();
  await expect(w.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
  await w.getByRole('button', { name: /^(Play|Send in my score)$/ }).click();
  await expect(w.getByRole('dialog')).toBeHidden();
  return email;
}
export const openJoin = (page) => page.locator('#account').getByRole('button', { name: 'Create account' }).click();
export const openEnter = (page) => page.locator('#account').getByRole('button', { name: 'Sign in' }).click();
/** Waits until the front page says who is signed in. */
export const signedIn = (page, name) => expect(page.locator('#account').getByRole('link', { name, exact: true })).toBeVisible();
/** Signs in from the front page with a code sent by email. */
export async function enter(page, email) {
  await page.goto('/');
  await openEnter(page);
  await box(page).getByRole('textbox', { name: 'Email' }).fill(email);
  await box(page).getByRole('button', { name: 'Email me a code' }).click();
  await typeCode(page, email);
}
export async function leave(page) {
  await page.goto('/account/');
  await page.getByRole('button', { name: 'Sign out', exact: true }).first().click();
  await expect(page.locator('#account')).toContainText('Sign in');
}

export const test = base.extend({
  hub: async ({ page }, use) => {
    const faults = [], expected = [];
    page.on('pageerror', (e) => faults.push(`error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') faults.push(`console: ${m.text()} ${m.location().url}`); });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    const hub = {
      expectFault: (re) => expected.push(re),
      join: (name, options) => join(page, name, options),
      /** Talks to the server as this page would. */
      send: (method, path, body) => page.evaluate(async ([m, p, b]) => {
        const res = await fetch(`/api/${p}`, { method: m, body: b === undefined ? undefined : JSON.stringify(b) });
        return { status: res.status, body: await res.json() };
      }, [method, path, body]),
      board: async (id) => (await hub.send('GET', `board/${id}`)).body,
      pool: () => page.evaluate(playPool),
      chess: () => page.evaluate(playChess),
      wave: () => page.evaluate(rideWave),
      match: async () => {
        const ticket = older(await page.evaluate(() => window.thisRun.ticket), 900);
        await page.evaluate((t) => { window.thisRun.ticket = t; }, ticket);
        return page.evaluate(playMatch);
      },
    };
    await use(hub);
    expect(faults.filter((f) => !expected.some((re) => re.test(f)))).toEqual([]);
  },
});
export { expect };

/** Plays the rack on the table to its end with the computer's own eye for a shot, through the page's keys. A computer opponent plays its own turns. */
export async function playPool(hurry) {
  const { game: G, Brain, Physics, Rules } = window, began = performance.now(), rest = (ms) => new Promise((r) => setTimeout(r, ms));
  let least = 0;
  G.coach = null; document.getElementById('coach').hidden = true;
  while (G.phase !== 'over') {
    if (G.phase === 'aim' && !G.cpu) {
      const plan = Brain.plan(G.s, Physics.cloneBalls(G.balls), 'vera');
      let r;
      do r = plan.next(); while (!r.done);
      const { pos, angle, speed, side = 0, lift = 0, call = null } = r.value;
      if (G.s.hand && pos && Physics.isFree(G.balls, pos.x, pos.y)) Object.assign(G.balls[0], Rules.clampHand(G.s.hand, pos.x, pos.y));
      Object.assign(G, { angle, power: Math.min(1, Physics.powerFor(speed)), spin: { x: side, y: lift }, call, placing: false });
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    }
    G.step(0.02); least += 20;
    if (!hurry && least > performance.now() - began + 500) { G.paused = true; await rest(least - (performance.now() - began)); G.paused = false; } // no faster than a person at a real table, and the page doesn't play on meanwhile
    if (Math.random() < 0.01) await rest(0);
  }
  return { won: G.s.solo ? null : document.getElementById('overT').textContent === 'You win', shots: G.s.shots, points: G.s.pts[0], title: document.getElementById('overT').textContent };
}

/** Plays the chess game on the table until somebody wins, a little better than the computer does. */
export async function playChess(hurry) {
  const { dev } = window, { game } = dev, rest = (ms) => new Promise((r) => setTimeout(r, ms)), began = performance.now();
  dev.manual = true;
  while (game.phase !== 'over') {
    if (game.canAct()) {
      const wait = game.hist.length * 320 - (performance.now() - began);
      if (!hurry && wait > 0) await rest(wait);
      game.perform(dev.think(game.pos, { nodes: 90000 }).move);
    }
    dev.step(6, 1 / 20, false);
    await rest(0);
  }
  dev.step(60, 1 / 20);
  await rest(0);
  dev.manual = false;
  return { won: game.over.winner === game.you, moves: game.moves(), base: game.base, side: game.you };
}

/** Surfs waves with the page's own autopilot until one is ridden to its end. */
export async function rideWave() {
  const { game } = window, rest = (ms) => new Promise((r) => setTimeout(r, ms));
  game.auto = true;
  while (game.state !== 'sheet') {
    if (game.state === 'pause') game.pause(false);
    await rest(50);
  }
  return document.getElementById('s-said').textContent;
}

/** Plays the match on the pitch to its end, in the page's own input, faster than the clock. Skips what can be skipped. */
export const playMatch = `(async () => {
  const L = ${L}, { game: G } = window, act = (${footballer})(Math.random), rest = (ms) => new Promise((r) => setTimeout(r, ms)), idle = { x: 0, z: 0, sprint: false, held: {}, hit: {} };
  G.input.take = () => (G.M.mark ? idle : act(G.M));
  const { render } = G.gfx; G.gfx.render = () => {};
  for (let i = 0; !document.getElementById('full').classList.contains('on'); i++) {
    if (G.mode === 'intro') G.D.shT = 99;
    if (G.mode === 'pause') document.querySelector('[data-do=resume]').click();
    if (G.mode === 'break' && document.getElementById('half').classList.contains('on')) document.querySelector('#half [data-do=second]').click();
    if (G.D?.canSkip) G.D.skip();
    G.step(0.05);
    if (i % 40 === 0) await rest(0);
  }
  G.gfx.render = render; delete G.input.take;
  return { score: G.M.teams.map((t) => t.score), side: G.M.o.human, steps: G.M.n };
})()`;

/** Plays one side of a friend match, as fast as the two pages can tell each other what they do. Run it in both at once. It goes on to full-time, or for window.enough steps. */
export const playTogether = `(async () => {
  const L = ${L}, { game: G } = window, act = (${footballer})(Math.random), bell = new MessageChannel(), rest = () => new Promise((r) => { bell.port1.onmessage = r; bell.port2.postMessage(0); });
  G.input.take = () => act(G.M);
  const { render } = G.gfx; G.gfx.render = () => {};
  const checks = {};
  while (!document.getElementById('full').classList.contains('on') && !(G.F?.duel.f >= window.enough)) {
    if (!G.M || document.getElementById('notice').classList.contains('on')) throw new Error(document.getElementById('notice').innerText);
    if (G.mode === 'intro') G.D.shT = 99;
    const on = document.querySelector('#half.on [data-do=second]:not(:disabled)'); if (on) on.click();
    if (G.D.canSkip) G.F.skip(G.M.n);
    G.step(0.05); await rest(); if (G.F?.duel?.last) checks[G.F.duel.last[0]] = G.F.duel.last[1];
  }
  G.gfx.render = render; delete G.input.take;
  return { score: G.M.teams.map((t) => t.score), steps: G.M.n, split: G.F.duel.split, stats: G.M.teams.map((t) => t.st), checks };
})()`;
