import { enter, expect, older, openJoin, playMatch, signedIn, test } from './hub.js';

test('a rack of 9 ball played alone reaches the board', async ({ page, hub }) => {
  await page.goto('/play/pool/?board=pool.nine');
  await expect(page.getByRole('radio', { name: 'Practice' })).toBeChecked();
  await page.getByRole('button', { name: 'Break' }).click();
  await expect.poll(() => page.evaluate(() => window.game.phase)).toBe('aim');
  const played = await hub.pool();
  await expect(page.getByRole('heading', { name: 'Rack won' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in to put this on the leaderboards' }).click();
  await hub.join('Ada');
  await expect(page.locator('#overHub')).toHaveText(new RegExp(`^You’re \\d+(st|nd|rd|th) on the 9 ball board with ${played.shots} shots[ ,.].*See the board$`), { timeout: 15000 });
  expect((await hub.board('pool.nine')).mine.score).toBe(played.shots);
});

test('racks against the computer count, won or lost, and wins add up', async ({ page, hub }) => {
  test.slow();
  await page.goto('/');
  await openJoin(page);
  await hub.join('Joan');
  await page.goto('/play/pool/?board=pool.wins');
  await expect(page.getByRole('radio', { name: 'Computer' })).toBeChecked();
  await page.getByRole('radio', { name: '9 ball' }).check({ force: true });
  await page.getByRole('radio', { name: 'Rocco' }).check({ force: true });
  await page.getByRole('button', { name: 'Break' }).click();
  let wins = 0;
  for (let rack = 0; rack < 6 && wins < 2; rack++) {
    if (rack) await page.locator('#again').click();
    await expect.poll(() => page.evaluate(() => window.game.phase)).toBe('aim');
    const { won } = await hub.pool();
    if (won) wins++;
    const line = page.locator('#overHub');
    if (won) await expect(line).toHaveText(new RegExp(`^You’re \\d+(st|nd|rd|th) on the Wins board with ${wins} wins?[ .].*See the board$`), { timeout: 20000 });
    else await expect(line).toHaveText(/^(You’re \d+(st|nd|rd|th) on the Best run board with|Nothing new for the leaderboards this time\.).* See the board$/, { timeout: 20000 });
  }
  expect(wins).toBe(2);
  expect((await hub.board('pool.wins')).mine.score).toBe(2);
  expect((await hub.board('pool.run')).mine.score).toBeGreaterThan(0);
});

test('a chess game reaches the board', async ({ page, hub }) => {
  await page.goto('/play/chess/?board=chess.easy');
  await page.getByRole('button', { name: 'Start game' }).click();
  for (let i = 0; i < 4; i++) {
    const played = await hub.chess();
    if (!played.won) { await page.getByRole('button', { name: 'Play again' }).click(); continue; }
    await expect(page.getByRole('heading', { name: 'You win' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in to put this on the leaderboards' }).click();
    await hub.join('Grace');
    const moves = played.moves.filter((_, i) => i % 2 === played.side).length;
    await expect(page.locator('#hub')).toHaveText(new RegExp(`^You’re \\d+(st|nd|rd|th) on the Easy board with ${moves} moves[ ,.].*See the board$`), { timeout: 15000 });
    return;
  }
  throw new Error('The robot never won');
});

test('a wave reaches the board', async ({ page, hub }) => {
  await page.goto('/play/waves/?board=waves.reef');
  await expect(page.getByRole('radio', { name: /Glass Reef/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Surf a heat' }).click();
  const said = await hub.wave(), score = said.replace('Score ', '');
  await page.getByRole('button', { name: 'Sign in to put this on the leaderboards' }).click();
  await hub.join('Kai');
  await expect(page.locator('#s-hub')).toHaveText(new RegExp(`^You’re \\d+(st|nd|rd|th) on the Glass Reef board with ${score}[ ,.].*See the board$`), { timeout: 15000 });
  expect((await hub.board('waves.reef')).mine.score).toBe(Math.round(score * 100));
});

test('a match reaches the board, with a change of formation on the way', async ({ page, hub }) => {
  await page.goto('/play/football/?board=football.legend');
  await expect(page.getByRole('radio', { name: 'Legend' })).toBeChecked();
  await page.getByRole('button', { name: 'Kick off' }).click();
  await expect.poll(() => page.evaluate(() => window.game?.mode)).toBe('play');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Formation' }).click();
  await page.getByRole('radio', { name: /^3-5-2/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Resume' }).click();
  const { score, side } = await hub.match(), result = `${score[side]}–${score[1 - side]}`;
  await expect(page.getByRole('heading', { name: 'Full-time' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in to put this on the leaderboards' }).click();
  await hub.join('Mia');
  await expect(page.locator('#hubline')).toHaveText(new RegExp(`^You’re \\d+(st|nd|rd|th) on the Legend board with ${result}[ ,.].*See the board$`), { timeout: 15000 });
  expect((await hub.board('football.legend')).mine.score).toBe((score[side] - score[1 - side]) * 100 + score[side]);
  // Another match gets a ticket of its own
  const before = await page.evaluate(() => window.thisRun.ticket.body);
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect.poll(() => page.evaluate(() => window.game.M.state)).not.toBe('fulltime');
  expect(await page.evaluate(() => window.thisRun.ticket.body)).not.toBe(before);
});

test('short matches and cup matches count too, and the setup follows the account', async ({ page, hub, browser }) => {
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Rosa');
  await page.goto('/play/football/');
  await page.getByRole('radio', { name: 'Amateur' }).click();
  await page.getByRole('radio', { name: '2', exact: true }).click();
  await expect.poll(async () => (await hub.send('GET', 'me?save=football')).body.save?.data['matchday.v1']?.difficulty, { timeout: 15000 }).toBe('amateur');
  await page.getByRole('button', { name: 'Kick off' }).click();
  await expect.poll(() => page.evaluate(() => window.game.mode)).toBe('intro');
  expect(await page.evaluate(() => window.game.run.board)).toBe('football.wins');
  await page.evaluate((t) => { window.thisRun.ticket = t; }, older(await page.evaluate(() => window.thisRun.ticket), 900));
  await page.evaluate(playMatch);
  await expect(page.locator('#hubline')).toHaveText(/^You’re \d+(st|nd|rd|th) on the (Wins|Goals) board with|^Nothing new/, { timeout: 15000 });
  await page.getByRole('button', { name: 'Change teams' }).click();
  await page.getByRole('radio', { name: '4', exact: true }).click();
  await page.getByRole('button', { name: 'Play a cup' }).click();
  await page.locator('#teams .nat button').first().click();
  await page.locator('#cup [data-do=cupplay]').click();
  await expect.poll(() => page.evaluate(() => window.game.mode)).toBe('intro');
  expect(await page.evaluate(() => [window.game.run.board, window.game.M.o.cup])).toEqual(['football.wins', true]);
  const other = await (await browser.newContext()).newPage();
  await enter(other, email);
  await signedIn(other, 'Rosa');
  await other.goto('/play/football/');
  await expect(other.getByRole('radio', { name: 'Amateur' })).toBeChecked();
  await expect(other.getByRole('button', { name: /cup/i }).first()).toHaveText(/continue|resume/i);
  await other.context().close();
});

for (const [id, playing] of [
  ['pool', () => window.game?.phase === 'aim'],
  ['chess', () => window.dev?.game.phase === 'play'],
  ['waves', () => window.game?.state === 'ride' && window.game.scene === 'ride'],
  ['football', () => window.game?.mode === 'play'],
]) {
  test(`today’s ${id} challenge starts straight from the hub, on a slow computer too`, async ({ page }) => {
    // Freezes the page for three seconds as soon as it asks for the run, the way loading a 3D room can
    await page.addInitScript(() => {
      const ask = window.fetch;
      window.fetch = (...a) => {
        if (String(a[0]).includes('/run/')) setTimeout(() => { const t = performance.now(); while (performance.now() - t < 3000); }, 0);
        return ask(...a);
      };
    });
    await page.goto(`/#${id}.today`);
    await page.getByRole('link', { name: 'Play today’s challenge' }).click();
    await page.waitForFunction(playing, null, { timeout: 40000 });
    const run = await page.evaluate(() => window.thisRun);
    expect(run.board).toMatch(new RegExp(`^daily\\..*\\.${id}$`));
    expect(run.ticket).toBeTruthy();
  });
}
