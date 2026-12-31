import { expect, test } from './hub.js';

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

for (const [id, playing] of [
  ['pool', () => window.game?.phase === 'aim'],
  ['chess', () => window.dev?.game.phase === 'play'],
  ['waves', () => window.game?.state === 'ride' && window.game.scene === 'ride'],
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
