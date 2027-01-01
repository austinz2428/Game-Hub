// Other browsers have to work out exactly the same shots, moves, waves and matches as the server does. This plays each game in
// WebKit and in the Firefox installed here, then replays the logs in Node: node tests/browsers.mjs (needs a --dev server).
// It also has Firefox and Chromium play soccer against each other, which only works if both see the same match.
// WEBKIT names a WebKit of Playwright's that is installed already.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, webkit } from '@playwright/test';
import { format, boardOf } from '../shared/boards.js';
import { replay, settle } from '../shared/replay.js';
import { startBroker } from './site/broker.js';
import { playChess, playMatch, playPool, playTogether, rideWave } from './site/hub.js';

const url = process.env.HUB || 'http://localhost:4200', FIREFOX = 'C:/Program Files/Mozilla Firefox/firefox.exe';
const { ws: Socket } = createRequire(import.meta.url)(path.resolve('node_modules/playwright-core/lib/utilsBundle.js'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PLAN = {
  pool: { path: '/play/pool/?board=pool.nine', start: '#go', ready: 'window.game?.phase === "menu"', begun: 'game.phase === "aim"', play: playPool },
  rack: { path: '/play/pool/?board=pool.wins', start: '#go', ready: 'window.game?.phase === "menu"', begun: 'game.phase === "aim"', play: playPool },
  chess: { path: '/play/chess/?board=chess.easy', start: '#today', ready: 'document.body.classList.contains("ready")', begun: 'dev.game.phase === "play"', play: playChess },
  waves: { path: '/play/waves/?board=waves.kaimana', start: '#heat', ready: 'window.game?.state === "menu"', begun: 'game.state === "ride"', play: rideWave },
  football: { path: '/play/football/?board=football.amateur', start: '#menu [data-do=start]', ready: 'window.game?.mode === "menu"', begun: 'window.game.run', play: playMatch },
};

async function check(browser, game, visit, evaluate) {
  const plan = PLAN[game], until = async (what) => { for (let i = 0; i < 160; i++) { if (await evaluate(`Boolean(${what})`)) return; await wait(250); } throw new Error(`waited too long for ${what}`); };
  await visit(url + plan.path);
  await until(plan.ready); await wait(600);
  for (let go = 0; go < 5; go++) {
    if (go) await evaluate('document.getElementById("again").click()'); else await evaluate(`document.querySelector("${plan.start}").click()`);
    await until(plan.begun);
    await evaluate(typeof plan.play === 'string' ? `${plan.play}.then(() => 1)` : `(${plan.play})(true).then(() => 1)`);
    await wait(1500);
    const last = JSON.parse(await evaluate('JSON.stringify(window.lastRun || null)'));
    if (!last) continue;
    const board = boardOf(last.board), { score, also, doubts } = replay(board.game, last.setup, last.log, game === 'rack');
    if (game === 'rack') { // against the computer: the server has to find the same shots for it
      const won = await evaluate('document.getElementById("overT").textContent === "You win"'), same = Boolean(also.wins) === won && doubts.every((d) => settle('pool', last.setup, last.log, d));
      console.log(`${same ? 'ok    ' : 'WRONG '} ${browser} rack against the computer: ${doubts.flat().length} of its shots worked out again`);
      if (!same) process.exitCode = 1;
      if (doubts.flat().length < 3) continue;
      return;
    }
    if (score === undefined) continue; // lost, which this board doesn't count
    const shown = await evaluate({ pool: 'String(game.s.shots)', chess: 'document.getElementById("resultWhy").textContent.match(/\\d+/)[0]', waves: 'document.getElementById("s-said").textContent.split(" ")[1]', football: '((t, s) => `${t[s].score}–${t[1 - s].score}`)(game.M.teams, game.M.o.human)' }[game]);
    const same = shown === format(board, score).split(' ')[0];
    console.log(`${same ? 'ok    ' : 'WRONG '} ${browser} ${game}: shows ${shown}, replayed ${format(board, score)}`);
    if (!same) process.exitCode = 1;
    return;
  }
  throw new Error('never won');
}

async function inWebkit(game) {
  const b = await webkit.launch({ executablePath: process.env.WEBKIT });
  try {
    const page = await b.newPage({ viewport: { width: 900, height: 600 } });
    await check('WebKit ', game, (u) => page.goto(u), (e) => page.evaluate(e));
  } finally { await b.close(); }
}

/** Opens the installed Firefox and hands over its page: play(visit, evaluate) */
async function inFirefox(port, play) {
  const profile = mkdtempSync(path.join(tmpdir(), 'hub-ff-'));
  writeFileSync(path.join(profile, 'user.js'), 'user_pref("browser.shell.checkDefaultBrowser",false);user_pref("media.volume_scale","0.0");user_pref("datareporting.policy.dataSubmissionEnabled",false);user_pref("media.peerconnection.ice.obfuscate_host_addresses",false);user_pref("media.peerconnection.ice.loopback",true);');
  const ff = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(port), '--width', '900', '--height', '600'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !ws; i++) ws = await new Promise((r) => { const w = new Socket(`ws://127.0.0.1:${port}/session`); w.on('open', () => r(w)); w.on('error', () => setTimeout(r, 300)); });
    let id = 0; const asked = new Map();
    ws.on('message', (m) => { const d = JSON.parse(m); asked.get(d.id)?.(d); });
    const send = (method, params) => new Promise((r, no) => { asked.set(++id, (d) => (d.type === 'error' ? no(new Error(d.message)) : r(d.result))); ws.send(JSON.stringify({ id, method, params })); });
    await send('session.new', { capabilities: {} });
    const { context } = (await send('browsingContext.getTree', {})).contexts[0];
    await play((u) => send('browsingContext.navigate', { context, url: u, wait: 'complete' }), async (expression) => {
      const r = await send('script.evaluate', { expression, target: { context }, awaitPromise: true });
      if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
      return r.result.value;
    });
  } finally { ws?.close(); spawn('taskkill', ['/PID', String(ff.pid), '/T', '/F'], { stdio: 'ignore' }); }
}

/** Firefox makes the link, Chromium follows it, and a bot plays each side for a minute and a half. Every two seconds of it, both have to have got to the same place. */
async function together(port) {
  const broker = await startBroker(), b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  try {
    await inFirefox(port, async (visit, evaluate) => {
      const until = async (ask) => { for (let i = 0; i < 160; i++) { if (await ask()) return; await wait(250); } throw new Error(`waited too long for ${ask}`); };
      await visit(`${url}/play/football/`); await until(() => evaluate('window.game?.mode === "menu"'));
      const link = await evaluate(`window.__test = true; window.broker = ${JSON.stringify(broker.options)}; document.querySelector('[data-do=invite]').click(); game.F.minutes(120); game.F.link`);
      const page = await b.newPage({ viewport: { width: 900, height: 600 } }); await page.addInitScript((o) => { window.broker = o; window.__test = true; }, broker.options); await page.goto(link);
      await until(() => page.evaluate('Boolean(window.game?.F?.up && game.F.room.home)')); await page.evaluate('game.F.ready()'); await evaluate('game.F.ready(), 1'); await until(() => evaluate('Boolean(game.M)'));
      const bot = `window.enough = 5400; ${playTogether}.then(JSON.stringify)`, [x, y] = (await Promise.all([evaluate(bot), page.evaluate(bot)])).map(JSON.parse);
      const both = Object.keys(x.checks).filter((f) => f in y.checks), same = both.length > 40 && both.every((f) => x.checks[f] === y.checks[f]) && !x.split && !y.split;
      console.log(`${same ? 'ok    ' : 'WRONG '} Firefox against Chromium: the same match at ${both.filter((f) => x.checks[f] === y.checks[f]).length} of ${both.length} moments`); if (!same) process.exitCode = 1;
    });
  } finally { await b.close(); broker.stop(); }
}

const only = process.argv[2], game1 = process.argv[3]; // both can be left out
const failed = (what) => (e) => { console.log(`FAILED ${what}: ${e.message}`); process.exitCode = 1; };
await Promise.all([
  ...Object.keys(PLAN).flatMap((game, i) => only !== 'friends' && (!game1 || game === game1) && [
    only !== 'firefox' && inWebkit(game).catch(failed(`WebKit  ${game}`)),
    only !== 'webkit' && inFirefox(5360 + i, (visit, evaluate) => check('Firefox', game, visit, evaluate)).catch(failed(`Firefox ${game}`)),
  ]),
  (!only || only === 'friends') && together(5370).catch(failed('Firefox against Chromium')),
]);
process.exit();
