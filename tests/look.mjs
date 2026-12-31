// Screenshots of the hub: node tests/look.mjs <folder> [names...] (needs a --dev server, see HUB; BROWSER=webkit for another browser, EXE names an installed one)
import * as browsers from '@playwright/test';
const [out, ...only] = process.argv.slice(2), url = process.env.HUB || 'http://localhost:4200';
const kind = process.env.BROWSER || 'chromium';
const b = await browsers[kind].launch(kind === 'chromium' ? { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } : { executablePath: process.env.EXE });
const D = [1440, 900], P = [390, 844];
const openJoin = (p) => (p.inGame ? null : p.getByRole('button', { name: 'Create account' }).click());
const code = async (p) => { const r = await p.request.get(`${url}/api/mail`); return new RegExp(`(\\d{6}) is your[^<]*</b><span>${p.address}<`).exec(await r.text())[1]; };
const mail = async (p) => { p.address = `look${Math.random().toString(36).slice(2)}@example.com`; await openJoin(p); await p.getByRole('textbox', { name: 'Email' }).fill(p.address); await p.getByRole('button', { name: 'Send me a code' }).click(); await p.getByRole('textbox', { name: 'Code' }).waitFor(); };
const toPlayer = async (p) => { await mail(p); await p.getByRole('textbox', { name: 'Code' }).pressSequentially(await code(p)); await p.getByRole('textbox', { name: 'Name' }).fill('Nadia'); };
const toWay = async (p) => { await toPlayer(p); await p.getByRole('button', { name: 'Continue' }).click(); };
const make = async (p) => { await toWay(p); await p.getByRole('radio', { name: /^Password/ }).check({ force: true }); await p.getByRole('textbox', { name: 'Password' }).fill('seven green kettles'); await p.getByRole('button', { name: 'Create account' }).last().click(); await p.getByText('Your account is ready').waitFor(); };
const inGame = async (p, f) => { await p.waitForTimeout(2500); await p.evaluate(() => { openAccount('Put your score on the board'); }); p.inGame = true; await f(p); };
const account = (pane) => async (p) => { await make(p); await p.goto(`${url}/account/#${pane}`); await p.locator('.sheet h2').waitFor(); };
const SHOTS = {
  menu: [D, '/'], pool: [D, '/#pool'], chess: [D, '/#chess'], waves: [D, '/#waves'], football: [D, '/#football'], today: [D, '/#pool.today'], board: [D, '/#chess.easy'], wide: [[2200, 1100], '/#waves'], small: [[1180, 620], '/#pool'], tablet: [[820, 1180], '/#chess'], side: [[844, 390], '/#chess'],
  'menu-p': [P, '/'], 'pool-p': [P, '/#pool'], 'chess-p': [P, '/#chess'], 'waves-p': [P, '/#waves'], 'football-p': [P, '/#football'], 'board-p': [P, '/#waves.today'],
  join: [D, '/#pool', openJoin], code: [D, '/#pool', mail], player: [D, '/#chess', toPlayer], way: [D, '/#waves', toWay], ready: [D, '/#pool', make],
  enter: [D, '/#pool', (p) => p.getByRole('button', { name: 'Sign in' }).click()], 'player-p': [P, '/#pool', toPlayer], 'code-p': [P, '/#pool', mail],
  profile: [D, '/', account('profile')], email: [D, '/', account('email')], security: [D, '/', account('security')], scores: [D, '/', account('scores')], 'profile-p': [P, '/', account('profile')], 'security-p': [P, '/', account('security')],
  ...Object.fromEntries(['pool', 'chess', 'waves', 'football'].flatMap((g) => [[`in-${g}`, [D, `/play/${g}/`, (p) => inGame(p, toPlayer)]], [`way-${g}`, [D, `/play/${g}/`, (p) => inGame(p, toWay)]]])),
  gate: [D, '/account/'], inbox: [D, '/api/mail'], lost: [D, '/nothing'],
};
const names = Object.keys(SHOTS).filter((n) => !only.length || only.includes(n));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let n; (n = names.shift());) {
    const [[width, height], path, act] = SHOTS[n], p = await b.newPage({ viewport: { width, height } });
    p.on('pageerror', (e) => console.log(n, 'error', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(n, m.text(), m.location().url));
    try { await p.goto(url + path); await p.waitForTimeout(900); await act?.(p); await p.waitForTimeout(900); } catch (e) { console.log(n, e.message.split('\n')[0]); }
    await p.screenshot({ path: `${out}/${n}.png`, fullPage: /-p$|profile|security|scores|email/.test(n) && !/player|code/.test(n) }); await p.close();
  }
}));
await b.close();
