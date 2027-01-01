import { startBroker } from './broker.js';
import { expect, playTogether, test as base } from './hub.js';

// Two people, each in a browser of their own, and a link between them. The broker that introduces them is ours, so this
// runs without the internet.
const test = base.extend({
  broker: [async ({}, use) => { const b = await startBroker(); await use(b); b.stop(); }, { scope: 'worker' }],
  /** the page of whoever makes the link is `page`, this is their friend's */
  friend: async ({ browser, page, broker, hub }, use) => {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 } }), faults = [];
    for (const c of [page.context(), context]) await c.addInitScript((o) => { window.broker = o; window.__test = true; }, broker.options);
    const friend = await context.newPage(); friend.on('pageerror', (e) => faults.push(e.message));
    await use(friend); await context.close(); expect(faults).toEqual([]);
  },
});

test.describe.configure({ mode: 'serial' }); // each of these already runs two games in 3D at once

/** Picks a piece up and puts it down, on the page of whoever's turn it is. */
const move = async (page, id) => {
  await page.waitForFunction(() => window.dev?.game.canAct());
  await page.evaluate(async (m) => { const g = window.dev.game, sq = (s) => s.charCodeAt(0) - 97 + 16 * (s[1] - 1); g.pick(sq(m.slice(0, 2))); await g.place(sq(m.slice(2, 4))); }, id);
};
const moves = (page) => page.evaluate(() => window.dev.game.moves().join(' '));

test('chess with a friend: join by link, reload, checkmate, play again, resign and leave', async ({ page, friend }) => {
  await page.goto('/play/chess/');
  await page.getByText('Invite link', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada');
  await page.getByRole('button', { name: 'Create invite link' }).click();
  await expect(page.getByText('Waiting for your friend to join')).toBeVisible();
  await friend.goto(await page.locator('#invite .link input').inputValue());
  await expect(friend.getByRole('heading', { name: 'Ada wants to play chess' })).toBeVisible({ timeout: 30000 });
  await expect(friend.getByText('You’ll play black')).toBeVisible();
  await friend.getByRole('textbox', { name: 'Your name' }).fill('Sam');
  await friend.getByRole('button', { name: 'Join game' }).click();
  await expect(page.locator('#status')).toHaveText('Your move');
  await expect(friend.locator('#status')).toHaveText('Ada is thinking');
  await expect(page.locator('#undo')).toBeHidden();
  await move(page, 'e2e4'); await move(friend, 'e7e5'); await move(page, 'f1c4');
  await expect.poll(() => moves(friend)).toBe('e2e4 e7e5 f1c4');

  await friend.reload(); // the game is still there, and a move made in the meantime isn't lost
  await move(friend, 'b8c6'); await move(page, 'd1h5');
  await page.reload();
  await move(friend, 'g8f6'); await move(page, 'h5f7');
  await expect(page.getByRole('heading', { name: 'You win' })).toBeVisible();
  await expect(friend.getByRole('heading', { name: 'Ada wins' })).toBeVisible();

  await friend.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByText('Sam wants to play again')).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(friend.locator('#status')).toHaveText('Your move'); // the colours change round
  await move(friend, 'd2d4');
  await expect.poll(() => moves(page)).toBe('d2d4');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Resign' }).click();
  await expect(friend.getByText('Ada resigned, 1 move')).toBeVisible();
  await page.getByRole('button', { name: 'Leave game' }).click();
  await expect(friend.getByRole('heading', { name: 'Ada left' })).toBeVisible();
  expect(await page.evaluate(() => [location.hash, localStorage['atb.game'] || ''])).toEqual(['', '']);
});

test('soccer with a friend: both play the same match, to the end and after a reload', async ({ page, friend }) => {
  test.slow();
  await page.goto('/play/football/');
  await page.getByRole('button', { name: 'Play a friend' }).click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada');
  await page.locator('#friend').getByRole('radio', { name: '2', exact: true }).click();
  await friend.goto(await page.locator('#friend .link input').inputValue());
  const lobby = friend.locator('#friend'), name = lobby.getByRole('textbox', { name: 'Your name' });
  await expect(lobby.getByText('Ada', { exact: true })).toBeVisible();
  await name.fill('Sam');
  await lobby.getByRole('button', { name: 'Next team' }).click();
  await expect(page.locator('#friend').getByText('Sam', { exact: true })).toBeVisible();
  await lobby.getByRole('button', { name: 'Ready' }).click();
  await expect(page.locator('#friend').getByText('Sam is ready')).toBeVisible();
  await page.locator('#friend').getByRole('button', { name: 'Ready' }).click();
  for (const p of [page, friend]) await expect.poll(() => p.evaluate(() => window.game.mode)).toBe('play');
  expect(await page.evaluate(() => window.game.M.teams.map((t) => t.d.id))).toEqual(await friend.evaluate(() => window.game.M.teams.map((t) => t.d.id)));

  await friend.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Sam paused the match' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeHidden();
  await friend.reload(); // the page comes back to the same match
  for (const p of [page, friend]) await expect.poll(() => p.evaluate(() => window.game?.mode), { timeout: 30000 }).toBe('play');

  const [a, b] = await Promise.all([page, friend].map((p) => p.evaluate(playTogether)));
  expect(a).toEqual(b); expect(a.split).toBe(false); expect(a.steps).toBeGreaterThan(14000);
  await friend.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByText('Sam wants to play again')).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  for (const p of [page, friend]) await expect.poll(() => p.evaluate(() => window.game.mode)).toBe('play');
  await friend.keyboard.press('Escape');
  await friend.getByRole('button', { name: 'Leave match' }).click();
  await expect(page.getByRole('heading', { name: 'Sam left' })).toBeVisible();
});

test('pool with a friend: the link still seats them, and a shot shows up on both tables', async ({ page, friend }) => {
  await page.goto('/play/pool/');
  await page.locator('#start label', { has: page.locator('input[name=mode][value=net]') }).click();
  await page.locator('#myName').fill('Ada');
  await page.locator('#go').click();
  await expect(page.getByText('Waiting for your friend to join')).toBeVisible();
  await friend.goto(await page.locator('#link').inputValue());
  await friend.locator('#joinName').fill('Sam');
  await friend.getByRole('button', { name: 'Join table' }).click();
  for (const p of [page, friend]) await expect.poll(() => p.evaluate(() => window.game.phase)).toBe('aim');
  const [first, other] = await page.evaluate(() => window.game.s.turn === window.game.net.seat) ? [page, friend] : [friend, page];
  const layout = (p) => p.evaluate(() => window.game.balls.map((b) => [b.n, Math.round(b.x), Math.round(b.y)].join()).join(' ')), before = await layout(other);
  await first.evaluate(() => { Object.assign(window.game, { power: 0.9, placing: false }); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); document.body.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true })); });
  await expect.poll(() => layout(other), { timeout: 20000 }).not.toBe(before);
  for (const p of [page, friend]) await expect.poll(() => p.evaluate(() => window.game.phase), { timeout: 30000 }).toBe('aim');
  expect(await layout(page)).toBe(await layout(friend));
});

test('a link that is cut short, and one that somebody else has used', async ({ page, friend, context }) => {
  await page.goto('/play/football/#join=abc');
  await expect(page.getByRole('heading', { name: 'This link is incomplete' })).toBeVisible({ timeout: 30000 });
  await page.goto('/play/chess/#join=abc');
  await expect(page.getByRole('heading', { name: 'This link is incomplete' })).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Go to the menu' }).click();
  await page.getByText('Invite link', { exact: true }).click();
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const link = await page.locator('#invite .link input').inputValue();
  await friend.goto(link);
  await friend.getByRole('button', { name: 'Join game' }).click();
  await expect(page.locator('#status')).toHaveText('Your move');
  const third = await context.newPage(); await third.goto(link);
  await expect(third.getByText('Someone has already used this link')).toBeVisible({ timeout: 30000 });
});
