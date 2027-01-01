import { dailyId, today } from '../../shared/boards.js';
import { codeFor, enter, expect, join, leave, mailTo, newEmail, openEnter, openJoin, signedIn, sql, test, typeCode } from './hub.js';

const win = (page) => page.locator('hub-account');
const toast = (page) => page.locator('.toast');
const pane = async (page, name) => { if (!/\/account\//.test(page.url())) await page.goto('/account/'); await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name }).click(); await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible(); };
const id = (email) => sql('SELECT id FROM users WHERE email = ?', email)[0][0];
/** As if the last sign-in or confirmation was long ago. */
const grow = (email) => sql('UPDATE sessions SET proved = 0 WHERE user_id = ?', id(email));
const PASSWORD = 'seven green kettles';

test('an account is made step by step, and looked after on its own page', async ({ page, hub }) => {
  hub.expectFault(/status of 4\d\d/);
  const email = newEmail('rosalind'), w = win(page);
  await page.goto('/');
  await openJoin(page);
  await w.getByRole('textbox', { name: 'Email' }).fill('rosalind@nowhere');
  await w.getByRole('button', { name: 'Send me a code' }).click();
  await expect(w.getByText('That doesn’t look like an email address. Check it for typos.')).toBeVisible();
  await w.getByRole('textbox', { name: 'Email' }).fill(`  ${email.toUpperCase()} `);
  await w.getByRole('button', { name: 'Send me a code' }).click();
  await expect(w.getByRole('textbox', { name: 'Code' })).toBeFocused();
  const code = await codeFor(page, email);
  await page.keyboard.type(String((Number(code) + 1) % 1000000).padStart(6, '0'));
  await expect(w.getByText('That isn’t the code in the email. Check it and try again.')).toBeVisible();
  await page.keyboard.type(code);
  await expect(w.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await w.getByRole('button', { name: 'Continue' }).click();
  await expect(w.getByText('Enter a name. It shows on the leaderboards.')).toBeVisible();
  await w.getByRole('textbox', { name: 'Name' }).fill('Rosalind');
  await w.getByRole('radio', { name: 'Sky' }).first().check();
  await w.getByRole('radio', { name: 'Rings' }).check();
  await w.getByRole('radio', { name: 'Ink', exact: true }).check();
  await w.getByRole('radio', { name: 'Crown' }).check();
  await page.keyboard.press('Enter');
  // The first try at a passkey is called off
  await page.evaluate(() => { const c = navigator.credentials; c.create = () => { delete c.create; return Promise.reject(new DOMException('no', 'NotAllowedError')); }; });
  await expect(w.getByRole('radio', { name: 'Passkey' })).toBeChecked();
  await w.getByRole('button', { name: 'Create account' }).click();
  await expect(w.getByText('No passkey was used. Try again when you’re ready.')).toBeVisible();
  await w.getByRole('button', { name: 'Create account' }).click();
  await expect(w.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
  await w.getByRole('switch', { name: 'Somebody takes my first place' }).check();
  await w.getByRole('button', { name: 'Play' }).click();
  await signedIn(page, 'Rosalind');
  await expect.poll(async () => (await hub.send('GET', 'me')).body.user).toMatchObject({ name: 'Rosalind', email, badge: 'rings.sky.ink.*crown', mail: { beaten: true, results: false }, hasPassword: false });

  await page.locator('#account a').click();
  const name = page.getByRole('textbox', { name: 'Name on the leaderboards' });
  await name.fill('Roz');
  await expect(toast(page)).toContainText('Name saved');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(name).toHaveValue('Rosalind');
  await expect(toast(page)).toContainText('Changed back');
  await name.fill('Roz');
  await page.getByRole('radio', { name: 'Lime' }).first().check();
  await expect(toast(page)).toContainText('Badge saved');
  await page.getByRole('radio', { name: 'Dots' }).check();
  await page.goto('/'); // at once: the change is saved on the way out
  await expect.poll(async () => (await hub.send('GET', 'me')).body.user.badge).toBe('dots.lime.ink.*crown');
  await page.goto('/account/');
  await expect(page.getByRole('heading', { name: 'Roz', level: 1 })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Lime' }).first()).toBeChecked();

  await pane(page, 'Signing in');
  await page.getByRole('button', { name: 'Make a backup code' }).click();
  await expect(page.locator('.secretcode')).toHaveText(/^([0-9A-Z]{5}-){3}[0-9A-Z]{5}$/);
  const spare = await page.locator('.secretcode').textContent();
  await leave(page);

  await openEnter(page);
  await w.getByRole('button', { name: 'Use a passkey' }).click();
  await signedIn(page, 'Roz');
  await leave(page);
  await openEnter(page);
  await w.getByRole('button', { name: 'Use a backup code' }).click();
  await w.getByRole('textbox', { name: 'Backup code' }).fill('AAAAA-AAAAA-AAAAA-AAAAA');
  await w.getByRole('button', { name: 'Sign in' }).click();
  await expect(w.getByText('No account has that backup code. Check it and try again.')).toBeVisible();
  await w.getByRole('textbox', { name: 'Backup code' }).fill(spare.toLowerCase());
  await w.getByRole('button', { name: 'Sign in' }).click();
  await signedIn(page, 'Roz');

  await pane(page, 'Scores and data');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByRole('button', { name: 'Keep my account' })).toBeFocused();
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.locator('#account')).toContainText('Create account');
  expect((await hub.send('GET', 'me')).body).toEqual({ user: null, mail: true });
  expect(sql('SELECT COUNT(*) FROM users WHERE email = ?', email)).toEqual([[0]]);
});

test('a password opens the account, and with two-step sign-in it takes a code as well', async ({ page, hub }) => {
  hub.expectFault(/status of 4\d\d/);
  const email = newEmail('hedy'), w = win(page);
  await page.goto('/');
  await openJoin(page);
  await w.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.keyboard.press('Enter');
  await typeCode(page, email);
  await w.getByRole('textbox', { name: 'Name' }).fill('Hedy');
  await page.keyboard.press('Enter');
  await w.getByRole('radio', { name: 'Password' }).check();
  await w.getByRole('textbox', { name: 'Password' }).fill('Password123');
  await w.getByRole('button', { name: 'Create account' }).click();
  await expect(w.locator('.wrong', { hasText: 'That’s too easy to guess.' })).toBeVisible();
  await w.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await expect(w.locator('.meter')).toHaveAttribute('data-n', /[34]/);
  await page.keyboard.press('Enter');
  await w.getByRole('button', { name: 'Play' }).click();
  await signedIn(page, 'Hedy');
  expect(sql('SELECT password FROM users WHERE email = ?', email)[0][0]).not.toContain('kettles');

  const signIn = async (password) => { await openEnter(page); await w.getByRole('textbox', { name: 'Email' }).fill(email); await w.getByRole('textbox', { name: 'Password' }).fill(password); await page.keyboard.press('Enter'); };
  await leave(page);
  await signIn('eight green kettles');
  await expect(w.getByText('That email and password don’t go together. Try again, or have a code sent to you.')).toBeVisible();
  await w.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await signedIn(page, 'Hedy');

  await pane(page, 'Signing in');
  await page.getByRole('switch', { name: 'Two-step sign-in' }).check();
  await expect(toast(page)).toHaveText('Two-step sign-in is on');
  await leave(page);
  await signIn(PASSWORD);
  await expect(w.getByRole('heading', { name: 'Enter the code from your email' })).toBeVisible();
  expect((await hub.send('GET', 'me')).body.user).toBeNull(); // the password alone isn't enough
  await typeCode(page, email);
  await signedIn(page, 'Hedy');
  await leave(page);
  await enter(page, email);
  await expect(w.getByRole('heading', { name: 'Enter your password too' })).toBeVisible();
  expect((await hub.send('GET', 'me')).body.user).toBeNull(); // nor is the code
  await w.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await signedIn(page, 'Hedy');
  expect((await mailTo(page, email)).map((m) => m.subject)).toContain('Two-step sign-in is on');

  await pane(page, 'Signing in');
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(toast(page)).toHaveText('Password removed');
  await expect(page.getByRole('switch', { name: 'Two-step sign-in' })).toBeDisabled();
  await leave(page);
  await enter(page, email);
  await signedIn(page, 'Hedy');
});

test('changes that matter ask who you are once the last sign-in is a while ago', async ({ page, hub }) => {
  hub.expectFault(/status of 4\d\d/);
  const w = win(page);
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Ines', { way: 'Password', password: PASSWORD });
  await pane(page, 'Signing in');

  grow(email);
  const make = page.getByRole('button', { name: 'Make a backup code' });
  await make.click();
  await expect(w.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(w.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.secretcode')).toHaveCount(0);
  await make.click();
  await w.getByRole('textbox', { name: 'Password' }).fill('not my password');
  await page.keyboard.press('Enter');
  await expect(w.getByText('That isn’t your password. Try again.')).toBeVisible();
  await w.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page.locator('.secretcode')).toBeVisible();
  await page.getByRole('button', { name: 'Add a passkey' }).click(); // still fresh
  await expect(toast(page)).toHaveText('Passkey added');

  // A new address: proof by an emailed code, then a code to the new address
  grow(email);
  await pane(page, 'Email');
  const next = newEmail('ines.new'), taken = newEmail('taken');
  sql('INSERT INTO users (id, tag, name, created, email) VALUES (?, ?, ?, 1, ?)', taken, taken, 'Taken', taken);
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByRole('textbox', { name: 'New address' }).fill(taken);
  await page.keyboard.press('Enter');
  await w.getByRole('button', { name: 'Email me a code' }).click();
  await typeCode(page, email);
  await expect(page.getByText(`We sent six digits to ${taken}.`)).toBeVisible();
  await typeCode(page, taken);
  await expect(page.getByText('Another account uses that address. Pick a different one.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByRole('textbox', { name: 'New address' }).fill(next);
  await page.keyboard.press('Enter');
  await expect(page.getByText(`We sent six digits to ${next}.`)).toBeVisible();
  expect((await hub.send('GET', 'me')).body.user.email).toBe(email); // not before the code is in
  await typeCode(page, next);
  await expect(toast(page)).toHaveText('Address changed');
  await expect(page.locator('.line', { hasText: next })).toContainText('Confirmed');
  expect((await mailTo(page, email))[0].subject).toBe('Your email address was changed');

  // Proof by passkey
  grow(next);
  await pane(page, 'Signing in');
  await page.locator('.list').first().getByRole('button', { name: 'Remove' }).click();
  await w.getByRole('button', { name: 'Use a passkey' }).click();
  await expect(toast(page)).toHaveText('Passkey removed');
  // The old address opens nothing any more: it would start a new account
  await leave(page);
  await enter(page, email);
  await expect(w.getByRole('heading', { name: 'Make your player' })).toBeVisible();
});

test('other browsers show up, can be signed out, and are when the password changes', async ({ page, hub, browser }) => {
  hub.expectFault(/status of 4\d\d/);
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Bao', { way: 'Password', password: PASSWORD });
  const other = await (await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1' })).newPage();
  await enter(other, email);
  await signedIn(other, 'Bao');
  await expect.poll(async () => (await mailTo(page, email))[0]).toMatchObject({ subject: 'New sign-in to your account', body: expect.stringContaining('Safari on iPhone') });

  await pane(page, 'Signing in');
  const row = page.locator('.list li', { hasText: 'Safari on iPhone' });
  await row.getByRole('button', { name: 'Sign out' }).click();
  await expect(row).toHaveCount(0);
  await other.reload();
  await expect(other.locator('#account')).toContainText('Sign in');

  await enter(other, email);
  await signedIn(other, 'Bao');
  await page.reload();
  await expect(row).toHaveCount(1);
  await page.locator('.part', { hasText: 'You have a password' }).getByRole('button', { name: 'Change' }).click();
  await page.getByRole('textbox', { name: 'New password' }).fill('nine purple teapots');
  await page.keyboard.press('Enter');
  await expect(toast(page)).toHaveText('Password saved. Your other devices are signed out');
  await expect(row).toHaveCount(0);
  await other.goto('/account/');
  await expect(other.getByRole('heading', { name: 'You’re signed out' })).toBeVisible();
  await other.context().close();
});

test('a player can hide, take their data along and clear a game', async ({ page, hub }) => {
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Joan', { way: 'Password', password: PASSWORD }), me = id(email);
  sql('INSERT INTO scores VALUES (\'pool.ten\', ?1, 3, 1), (\'chess.hard\', ?1, 31, 2)', me);
  const listed = async () => (await hub.board('pool.ten')).top.some((r) => r.name === 'Joan');
  expect(await listed()).toBe(true);
  await page.evaluate(() => localStorage.setItem('eight-ball', '{"bests":{"ten":3}}'));

  await pane(page, 'Scores and data');
  await expect(page.locator('.gamebest.pool')).toContainText('10 ball');
  await expect(page.locator('.gamebest.pool .crown')).toHaveText('1st');
  await page.getByRole('switch', { name: 'Show me on the leaderboards' }).uncheck();
  await expect(toast(page)).toHaveText('You’re off the boards');
  expect(await listed()).toBe(false);
  expect((await hub.board('pool.ten')).mine).toEqual({ rank: 1, score: 3 });
  await page.goto('/#pool.ten');
  await expect(page.locator('.board li.me')).toContainText('Joan');
  await expect(page.getByText('Only you see your line. You’re hidden from the boards.')).toBeVisible();

  const kept = (await hub.send('GET', 'export')).body, whole = JSON.stringify(kept);
  expect(kept).toMatchObject({ account: { name: 'Joan', email }, scores: expect.arrayContaining([expect.objectContaining({ board: 'chess.hard', score: 31 })]) });
  expect(whole).not.toContain(me); expect(whole).not.toMatch(/scrypt|hash|session/i);

  await pane(page, 'Scores and data');
  await page.getByRole('button', { name: 'Clear Pool Hall' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: 'Clear Pool Hall' }).click();
  await page.getByRole('button', { name: 'Clear Pool Hall' }).click();
  await expect(toast(page)).toHaveText('Pool Hall is cleared');
  await expect(page.locator('.gamebest.pool')).toContainText('No scores yet');
  await expect(page.locator('.gamebest.chess')).toContainText('Hard');
  expect(await page.evaluate(() => localStorage.getItem('eight-ball'))).toBeNull();
});

test('players hear about lost first places and yesterday’s results, until they stop it', async ({ page, hub, browser }) => {
  test.slow();
  // Mae asks for both emails and leads today's wave with a poor score. Yesterday Mae came second.
  const mae = await (await browser.newContext()).newPage();
  await mae.goto('/');
  await openJoin(mae);
  const email = await join(mae, 'Mae'), me = id(email), day = today(Date.now() - 86400000);
  await pane(mae, 'Email');
  await mae.getByRole('switch', { name: 'Somebody takes my first place' }).check();
  await expect(toast(mae)).toBeVisible();
  await mae.getByRole('switch', { name: 'My daily challenge results' }).check();
  await expect(toast(mae)).toHaveText('You’ll get your results in the morning');
  const rival = newEmail('rival');
  sql('INSERT INTO users (id, tag, name, created) VALUES (?1, ?1, \'Rival\', 1)', rival);
  sql('DELETE FROM scores WHERE board IN (?, ?, ?, ?)', dailyId('waves'), dailyId('waves', day), dailyId('pool', day), dailyId('football', day));
  sql('INSERT INTO scores VALUES (?1, ?2, -1, 1), (?3, ?2, -700, 1), (?3, ?4, -800, 1), (?5, ?2, 14, 1), (?6, ?2, -304, 1)', dailyId('waves'), me, dailyId('waves', day), rival, dailyId('pool', day), dailyId('football', day));

  await page.goto('/');
  await openJoin(page);
  await hub.join('Kai');
  await page.goto('/play/waves/?daily');
  await page.waitForFunction(() => window.game?.state === 'ride', null, { timeout: 40000 });
  const score = (await hub.wave()).replace('Score ', '');
  await expect(page.locator('#s-hub')).toHaveText(new RegExp(`^You’re 1st in today’s challenge with ${score}, .*See the board$`), { timeout: 15000 });
  await expect.poll(async () => (await mailTo(page, email))[0]?.subject).toBe('Kai took your first place');
  const lost = (await mailTo(page, email))[0].body;
  expect(lost).toContain(`They have ${score}. Your best is 0.01.`);

  const cron = await page.request.get('/cdn-cgi/handler/scheduled?cron=5+0+*+*+*');
  expect(cron.status()).toBe(200);
  await expect.poll(async () => (await mailTo(page, email))[0]?.subject).toBe('You won yesterday’s challenge');
  const news = (await mailTo(page, email))[0].body;
  expect(news).toContain('Pool Hall: 1st of 1, with 14 shots.'); expect(news).toContain('Overhead: 2nd of 2, with 7.00.'); expect(news).toContain('Matchday: 1st of 1, with 4–1.');
  await page.request.get('/cdn-cgi/handler/scheduled?cron=5+0+*+*+*'); // a second run says nothing new
  await page.waitForTimeout(800);
  expect((await mailTo(page, email)).filter((m) => /yesterday/.test(m.subject))).toHaveLength(1);

  // The link in the email works for somebody who isn't signed in, and only once they press the button
  await page.goto(/href="([^"]*\/api\/stop[^"]*)"/.exec(news)[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)));
  expect(sql('SELECT mail_beaten, mail_results FROM users WHERE id = ?', me)).toEqual([[1, 1]]);
  await page.getByRole('button', { name: 'Stop these emails' }).click();
  await expect(page.getByRole('heading', { name: /^Done\./ })).toBeVisible();
  expect(sql('SELECT mail_beaten, mail_results FROM users WHERE id = ?', me)).toEqual([[1, 0]]);
  await page.goto(`/api/stop?k=beaten&u=${me}-000000000000000000000000`);
  await expect(page.getByRole('heading', { name: 'This link doesn’t work any more' })).toBeVisible();
  await mae.context().close();
});

test('guessing is slowed down, and other people’s addresses stay private', async ({ page, hub }) => {
  hub.expectFault(/status of 4\d\d/);
  await page.goto('/');
  await openJoin(page);
  const email = await hub.join('Theo', { way: 'Password', password: PASSWORD });
  await hub.send('POST', 'close');
  const stranger = newEmail('stranger');
  // Asking for a code looks the same whether or not there is an account
  const [a, b] = [await hub.send('POST', 'mail/code', { email }), await hub.send('POST', 'mail/code', { email: stranger })];
  expect([a.status, Object.keys(a.body)]).toEqual([b.status, Object.keys(b.body)]);
  const [c, d] = [await hub.send('POST', 'enter', { email, password: 'wrong wrong' }), await hub.send('POST', 'enter', { email: stranger, password: 'wrong wrong' })];
  expect(c).toEqual(d);
  // Five wrong codes and the right one is no use any more
  const code = await codeFor(page, email), wrong = code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) expect((await hub.send('POST', 'mail/check', { flow: a.body.flow, code: wrong })).status).toBe(400);
  expect((await hub.send('POST', 'mail/check', { flow: a.body.flow, code })).status).toBe(410);
  // Ten wrong passwords and the account rests for a while
  let last;
  for (let i = 0; i < 10; i++) last = await hub.send('POST', 'enter', { email, password: `wrong wrong ${i}` });
  expect(last.status).toBe(429);
  expect((await hub.send('POST', 'enter', { email, password: PASSWORD })).status).toBe(429);
  expect((await hub.send('GET', 'account')).status).toBe(401);
});
