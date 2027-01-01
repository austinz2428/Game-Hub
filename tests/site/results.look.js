// Pictures of a finished run in each game and of the board it landed on: LOOK=<folder> npx playwright test --config tests/look.config.js
import { openJoin, test } from './hub.js';
const out = process.env.LOOK;
const sign = async (page, hub, name) => { await page.goto('/'); await openJoin(page); await hub.join(name); };

for (const [w, h, tag] of [[1280, 800, ''], [390, 844, '-phone']]) {
  test(`pool${tag}`, async ({ page, hub }) => {
    await page.setViewportSize({ width: w, height: h });
    await sign(page, hub, 'Ada'); await page.goto('/play/pool/?daily');
    await page.waitForFunction(() => window.game?.phase === 'aim'); await hub.pool();
    await page.locator('#overHub').getByText(/You’re|still/).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/r-pool${tag}.png` });
    if (!tag) { await page.goto('/#pool.today'); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/r-board.png` }); }
  });
  test(`rack${tag}`, async ({ page, hub }) => {
    await page.setViewportSize({ width: w, height: h });
    await sign(page, hub, 'Joan'); await page.goto('/play/pool/?board=pool.wins'); await page.getByRole('radio', { name: '9 ball' }).check({ force: true }); await page.getByRole('radio', { name: 'Dot' }).check({ force: true }); await page.locator('#go').click();
    for (let i = 0; i < 4; i++) { if (i) await page.locator('#again').click(); await page.waitForFunction(() => window.game?.phase === 'aim'); if ((await hub.pool()).won) break; }
    await page.locator('#overHub').getByText(/You’re|still/).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/r-rack${tag}.png` });
    await page.goto('/#pool.wins'); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/r-wins${tag}.png` });
  });
  test(`chess${tag}`, async ({ page, hub }) => {
    await page.setViewportSize({ width: w, height: h });
    await sign(page, hub, 'Grace'); await page.goto('/play/chess/?daily');
    await page.waitForFunction(() => window.dev?.game.phase === 'play');
    for (let i = 0; i < 4 && !(await hub.chess()).won; i++) { await page.getByRole('button', { name: 'Play again' }).click(); await page.waitForFunction(() => window.dev.game.phase === 'play'); }
    await page.locator('#hub').getByText(/You’re|still/).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/r-chess${tag}.png` });
  });
  test(`waves${tag}`, async ({ page, hub }) => {
    await page.setViewportSize({ width: w, height: h });
    await sign(page, hub, 'Kai'); await page.goto('/play/waves/?daily');
    await page.waitForFunction(() => window.game?.state === 'ride'); await hub.wave();
    await page.locator('#s-hub').getByText(/You’re|still/).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/r-waves${tag}.png` });
  });
  test(`football${tag}`, async ({ page, hub }) => {
    await page.setViewportSize({ width: w, height: h });
    await sign(page, hub, 'Mia'); await page.goto('/play/football/?daily');
    await page.waitForFunction(() => window.game?.run); await hub.match();
    await page.locator('#hubline').getByText(/You’re|still/).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/r-football${tag}.png` });
  });
}
