import { enter, expect, openJoin, playMatch, signedIn, test } from './hub.js';

test('a rack of 9 ball played alone reaches the board', async ({ page, hub }) => {
  await page.goto('/play/pool/?board=pool.nine');
  await expect(page.getByRole('radio', { name: 'Practice' })).toBeChecked();
  await page.getByRole('button', { name: 'Break' }).click();
  await expect.poll(() => page.evaluate(() => window.game.phase)).toBe('aim');
  const played = await hub.pool();
  await expect(page.getByRole('heading', { name: 'Rack won' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in to put this on the 9 ball board' }).click();
  await hub.join('Ada');
  await expect(page.locator('#overHub')).toHaveText(new RegExp(`^${played.shots} shots puts you \\d+(st|nd|rd|th) on the 9 ball board. See the board$`), { timeout: 15000 });
  expect((await hub.board('pool.nine')).mine.score).toBe(played.shots);
});

test('a chess game reaches the board', async ({ page, hub }) => {
  await page.goto('/play/chess/?board=chess.easy');
  await page.getByRole('button', { name: 'Start game' }).click();
  for (let i = 0; i < 4; i++) {
    const played = await hub.chess();
    if (!played.won) { await page.getByRole('button', { name: 'Play again' }).click(); continue; }
    await expect(page.getByRole('heading', { name: 'You win' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in to put this on the Easy board' }).click();
    await hub.join('Grace');
    const moves = played.moves.filter((_, i) => i % 2 === played.side).length;
    await expect(page.locator('#hub')).toHaveText(new RegExp(`^${moves} moves puts you \\d+(st|nd|rd|th) on the Easy board. See the board$`), { timeout: 15000 });
    return;
  }
  throw new Error('The robot never won');
});

test('a wave reaches the board', async ({ page, hub }) => {
  await page.goto('/play/waves/?board=waves.reef');
  await expect(page.getByRole('radio', { name: /Glass Reef/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Surf a heat' }).click();
  const said = await hub.wave(), score = said.replace('Score ', '');
  await page.getByRole('button', { name: 'Sign in to put this on the Glass Reef board' }).click();
  await hub.join('Kai');
  await expect(page.locator('#s-hub')).toHaveText(new RegExp(`^${score} puts you \\d+(st|nd|rd|th) on the Glass Reef board. See the board$`), { timeout: 15000 });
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
  await page.getByRole('button', { name: 'Sign in to put this on the Legend board' }).click();
  await hub.join('Mia');
  await expect(page.locator('#hubline')).toHaveText(new RegExp(`^${result} puts you \\d+(st|nd|rd|th) on the Legend board. See the board$`), { timeout: 15000 });
  expect((await hub.board('football.legend')).mine.score).toBe((score[side] - score[1 - side]) * 100 + score[side]);
  // Another match gets a ticket of its own
  const before = await page.evaluate(() => window.thisRun.ticket.body);
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect.poll(() => page.evaluate(() => window.game.M.state)).not.toBe('fulltime');
  expect(await page.evaluate(() => window.thisRun.ticket.body)).not.toBe(before);
});

test('a short match and a cup match don’t count, and the setup follows the account', async ({ page, hub, browser }) => {
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Rosa');
  await page.goto('/play/football/');
  await page.getByRole('radio', { name: 'Amateur' }).click();
  await page.getByRole('radio', { name: '2', exact: true }).click();
  await expect.poll(async () => (await hub.send('GET', 'me?save=football')).body.save?.data['matchday.v1']?.difficulty, { timeout: 15000 }).toBe('amateur');
  await page.getByRole('button', { name: 'Kick off' }).click();
  await expect.poll(() => page.evaluate(() => window.game.mode)).toBe('intro');
  expect(await page.evaluate(() => window.game.run)).toBeNull();
  await page.evaluate(playMatch);
  await expect(page.locator('#hubline')).toHaveText('Matches with four minutes each half go on the board.');
  await page.getByRole('button', { name: 'Change teams' }).click();
  await page.getByRole('radio', { name: '4', exact: true }).click();
  await page.getByRole('button', { name: 'Play a cup' }).click();
  await page.locator('#teams .nat button').first().click();
  await page.locator('#cup [data-do=cupplay]').click();
  await expect.poll(() => page.evaluate(() => window.game.mode)).toBe('intro');
  expect(await page.evaluate(() => [window.game.run, window.game.M.o.cup])).toEqual([null, true]);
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
