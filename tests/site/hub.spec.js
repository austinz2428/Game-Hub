import { playChess } from '../unit/play.js';
import { setupFor } from '../../shared/boards.js';
import { enter, expect, leave, openJoin, signedIn, test } from './hub.js';

test('a score appears live to everyone watching, and only honest runs count', async ({ page, hub, browser }) => {
  test.slow();
  hub.expectFault(/status of 4\d\d/);
  await page.goto('/');
  await openJoin(page);
  const name = `Hedy ${Date.now().toString(36)}`;
  await hub.join(name);
  // Finds a game the robot wins, played as fast as the server's own rules allow
  let ticket, run;
  for (let i = 0; i < 8 && !run?.won; i++) {
    ticket = (await hub.send('POST', 'run/chess.easy')).body;
    run = playChess(setupFor('chess.easy', JSON.parse(ticket.body).seed), 0, { nodes: 90000 });
  }
  expect(run.won).toBe(true);
  const finish = (t, log, board = 'chess.easy') => hub.send('POST', `finish/${board}`, { ticket: t, log });
  expect((await finish({ ...ticket, body: ticket.body.replace(/"seed":\d+/, '"seed":7') }, run.log)).status).toBe(400); // a ticket for another game
  expect((await finish(ticket, run.log, 'chess.medium')).status).toBe(400); // on another board
  expect((await finish(ticket, { ...run.log, moves: run.log.moves.slice(0, -2) })).status).toBe(422); // not finished
  expect((await finish(ticket, { side: 0, moves: 'f2f3 e7e5 g2g4 d8h4'.split(' ') })).status).toBe(422); // lost
  expect((await finish(ticket, { side: 0, moves: 'e2e4 e7e5 d1h5 a7a6 f1c4 h7h6 h5f7'.split(' ') })).status).toBe(422); // the computer wouldn't play that

  const watcher = await browser.newPage();
  await watcher.goto('/#chess.easy');
  await expect(watcher.locator('.state')).toHaveText('Live');
  await expect(watcher.locator('.board')).not.toContainText(name);
  const early = await finish(ticket, run.log);
  if (run.log.moves.length * 0.3 > (Date.now() - JSON.parse(ticket.body).issued) / 1000 + 4) expect(early.status).toBe(422); // too fast to be real
  if (early.status !== 200) {
    await page.waitForTimeout(Math.max(0, run.log.moves.length * 300 - (Date.now() - JSON.parse(ticket.body).issued)));
    const twice = await Promise.all([finish(ticket, run.log), finish(ticket, run.log)]); // sent twice at once, it counts once
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(twice.find((r) => r.status === 200).body.boards.map((b) => [b.board, b.improved])).toEqual([['chess.easy', true], ['chess.wins', true], ['chess.captures', true]]);
  }
  const { mine, top } = await hub.board('chess.easy');
  expect(mine.score).toBe(run.score);
  expect((await hub.board('chess.wins')).mine.score).toBe(1);
  const place = top.findIndex((r) => r.name === name);
  if (place > 0) await expect(watcher.locator('.board li', { hasText: name })).toContainText(String(run.score));
  if (place === 0) await expect(watcher.locator('.first')).toHaveText(new RegExp(`${run.score}\\s*moves.*${name}`, 's'));
  expect((await finish(ticket, run.log)).status).toBe(409); // once only
  // Your own line is marked, wherever you are on the board
  await page.goto('/#chess.easy');
  await expect(place === 0 ? page.locator('.first .by', { hasText: 'You' }) : page.locator('.board li.me')).toContainText(name);
  await watcher.close();
});

test('the boards refuse people who are signed out and requests from other sites', async ({ page, hub, request }) => {
  hub.expectFault(/status of 4\d\d/);
  await page.goto('/');
  const { body: ticket } = await hub.send('POST', 'run/pool.nine');
  expect((await hub.send('POST', 'finish/pool.nine', { ticket, log: {} })).status).toBe(401);
  expect((await hub.send('PUT', 'save/pool', { data: {} })).status).toBe(401);
  expect((await hub.send('GET', 'board/pool.nonsense')).status).toBe(404);
  expect((await hub.send('POST', 'run/pool.run')).status).toBe(404); // it only takes what other runs bring
  expect((await request.post('/api/run/pool.nine', { headers: { Origin: 'https://example.com' } })).status()).toBe(403);
});

/** Waits until one game's photo is all there is to see. The last one stays under it until it is covered. */
const photoIs = (page, id) => expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.photos picture')].map((p) => p.dataset.game).join())).toBe(id);
const lit = (page) => page.locator('.menu .on');

test('pointing at a line of the menu changes the photo behind it', async ({ page }) => {
  const line = (name) => page.getByRole('link', { name, exact: true }), boards = line('Leaderboards');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Game Hub' })).toBeVisible();
  await photoIs(page, 'pool'); // there is always a photo
  await expect(lit(page)).toHaveText('Pool Hall');
  const colours = new Set();
  for (const [id, name] of [['chess', 'Across the board'], ['waves', 'Overhead'], ['football', 'Matchday'], ['pool', 'Pool Hall'], ['chess', 'Across the board']]) {
    await line(name).hover();
    await photoIs(page, id);
    await expect(lit(page)).toHaveText(name);
    await expect(boards).toHaveAttribute('href', `#${id}.today`);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.menu .on')).color === getComputedStyle(document.querySelector('.brand rect')).fill)).toBe(true); // the logo takes the game's colour
    colours.add(await lit(page).evaluate((a) => getComputedStyle(a).color));
  }
  expect(colours.size).toBe(4);
  expect(await page.locator('.photos img').evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(2000);
  // It stays when the pointer leaves, and Leaderboards keeps it
  await page.mouse.move(1200, 500);
  await boards.hover();
  await expect(lit(page)).toHaveText('Leaderboards');
  await photoIs(page, 'chess');
  // Running down the list and back leaves the last one, whatever was still on its way
  for (const name of ['Pool Hall', 'Overhead', 'Across the board', 'Overhead', 'Pool Hall', 'Overhead']) await line(name).hover();
  await photoIs(page, 'waves');
  await line('Overhead').click();
  await expect(page).toHaveURL(/\/play\/waves\/$/);
});

test('on a phone a tap plays and a sliding finger changes the photo', async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  await phone.goto('/');
  await photoIs(phone, 'pool');
  expect(await phone.locator('.photos img').evaluate((i) => i.currentSrc)).toMatch(/pool-tall/);
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const middle = async (id) => { const r = await phone.locator(`.menu [data-game=${id}]`).boundingBox(); return { x: r.x + 40, y: r.y + r.height / 2 }; };
  const cdp = await phone.context().newCDPSession(phone), touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  await touch('touchStart', await middle('pool')); await touch('touchMove', await middle('chess'));
  await photoIs(phone, 'chess');
  await touch('touchMove', await middle('waves')); await touch('touchEnd');
  await photoIs(phone, 'waves');
  await expect(phone).toHaveURL(/\/$/); // sliding doesn't start anything
  const seen = phone.locator('.photos [data-game=chess]').waitFor(); // on its way in the tapped game shows its photo
  await phone.locator('.menu [data-game=chess]').tap();
  await seen;
  await expect(phone).toHaveURL(/\/play\/chess\/$/);
  await phone.context().close();
});

test('the menu and the leaderboards work from the keyboard', async ({ page }) => {
  const line = (name) => page.getByRole('link', { name, exact: true }), tab = (name) => page.getByRole('tab', { name }), board = page.getByRole('dialog', { name: 'Leaderboards' });
  await page.goto('/');
  await expect(page.locator('#account')).toContainText('Sign in');
  await page.keyboard.press('ArrowDown');
  await expect(line('Across the board')).toBeFocused();
  await photoIs(page, 'chess');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await expect(line('Leaderboards')).toBeFocused(); // round the top to the bottom
  await photoIs(page, 'pool');
  await page.keyboard.press('Shift+Tab');
  await expect(lit(page)).toHaveText('Matchday');
  await page.keyboard.press('ArrowUp');
  await photoIs(page, 'waves');
  await page.keyboard.press('ArrowUp');
  await photoIs(page, 'chess');
  await line('Leaderboards').focus();
  await page.keyboard.press('Enter');
  await expect(board).toBeVisible();
  await expect(board.getByRole('button', { name: 'Across the board' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText(/Ends in \d/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Play today’s challenge' })).toHaveAttribute('href', '/play/chess/?daily');
  await tab('Today').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Wins')).toBeFocused();
  await expect(page.getByText('Beat the computer as often as you can. Any level. Games where you use Undo don’t count.')).toBeVisible();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await expect(tab('Easy')).toBeFocused();
  await expect(tab('Easy')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/#chess\.easy$/);
  await expect(page.getByRole('link', { name: 'Play for this board' })).toHaveAttribute('href', '/play/chess/?board=chess.easy');
  // The other games are one press away, and the page behind follows
  await board.getByRole('button', { name: 'Overhead' }).press('Enter');
  await expect(tab('Kaimana')).toBeVisible();
  await expect(page).toHaveURL(/#waves\.today$/);
  await photoIs(page, 'waves');
  await page.keyboard.press('Escape');
  await expect(board).toBeHidden();
  await expect(line('Leaderboards')).toBeFocused();
  // Back closes the leaderboards, and so does a click beside them. Their address opens them again.
  await line('Leaderboards').click();
  await expect(tab('Today')).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(board).toBeHidden();
  await page.goto('/#waves.reef');
  await expect(tab('Glass Reef')).toHaveAttribute('aria-selected', 'true');
  await photoIs(page, 'waves');
  await page.mouse.click(200, 300);
  await expect(board).toBeHidden();
  await expect(page).toHaveURL(/#waves$/);
  // The account window keeps the focus inside, and gives it back
  const join = page.locator('#account').getByRole('button', { name: 'Create account' });
  await join.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('hub-account').getByRole('textbox', { name: 'Email' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(join).toBeFocused();
  // Enter plays the lit game even before anything has the focus
  await page.goto('/?again#chess');
  await photoIs(page, 'chess');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/play\/chess\/$/);
});

test('progress follows an account to another browser, and never leaks into someone else’s', async ({ page, hub, browser }) => {
  test.slow();
  await page.goto('/play/pool/');
  await expect(page.getByRole('heading', { name: '8 ball' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('eight-ball', JSON.stringify({ bests: { nine: 14, snooker: 40 }, reach: 'long' })));
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Mae');
  await page.goto('/play/pool/');
  await expect.poll(async () => (await hub.send('GET', 'me?save=pool')).body.save?.data['eight-ball'].bests).toEqual({ nine: 14, snooker: 40 });

  // A game of chess is left half way
  await page.goto('/play/chess/?board=chess.medium');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect.poll(() => page.evaluate(() => window.dev?.game.canAct()), { timeout: 30000 }).toBe(true);
  await page.evaluate(() => { const { dev } = window, { game } = dev; game.perform(game.pos.legal().find((m) => dev.uci(m) === 'd2d4')); });
  await expect.poll(async () => (await hub.send('GET', 'me?save=chess')).body.save?.data['atb.game']?.moves?.length, { timeout: 20000 }).toBe(2);

  const other = await (await browser.newContext()).newPage();
  await other.goto('/play/pool/');
  await expect(other.getByRole('heading', { name: '8 ball' })).toBeVisible();
  await other.evaluate(() => localStorage.setItem('eight-ball', JSON.stringify({ bests: { nine: 11, eight: 20, snooker: 25 } })));
  await enter(other, email);
  await signedIn(other, 'Mae');
  await other.goto('/play/pool/');
  await expect(other.getByRole('heading', { name: '8 ball' })).toBeVisible();
  const store = () => other.evaluate(() => JSON.parse(localStorage.getItem('eight-ball')));
  expect((await store()).bests).toEqual({ nine: 11, eight: 20, snooker: 40 }); // the better of the two
  await other.goto('/play/chess/');
  await other.getByRole('button', { name: /^Continue your game/ }).click();
  await expect.poll(() => other.evaluate(() => window.dev.game.moves().length)).toBe(2);
  expect(await other.evaluate(() => window.dev.game.moves()[0])).toBe('d2d4');

  // Somebody else signs in on Mae's first computer
  await leave(page);
  await openJoin(page);
  await hub.join('Joan');
  await page.goto('/play/pool/');
  await expect(page.getByRole('heading', { name: '8 ball' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('eight-ball'))?.bests ?? {})).toEqual({});
  await page.goto('/play/chess/');
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Continue your game/ })).toBeHidden();
});

test('the games still play when the hub can’t be reached', async ({ page, hub }) => {
  hub.expectFault(/./);
  await page.route('**/api/**', (r) => r.abort());
  await page.addInitScript(() => { window.WebSocket = class extends WebSocket { constructor() { super('ws://localhost:9'); } }; });
  await page.goto('/play/pool/?daily');
  await expect.poll(() => page.evaluate(() => window.game?.phase), { timeout: 15000 }).toBe('aim');
  await page.goto('/#waves.today');
  await expect(page.locator('.state')).toHaveText('Reconnecting');
});
