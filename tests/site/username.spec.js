import { expect, openEnter, openJoin, signedIn, test } from './hub.js';

// The hub as it runs without a domain of its own: it can't send email, so accounts have a username.

const PASSWORD = 'seven green kettles', newLogin = (name) => `${name}${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 1000)}`;
const win = (page) => page.locator('hub-account'), toast = (page) => page.locator('.toast');
const leave = async (page) => { await page.goto('/account/'); await page.getByRole('button', { name: 'Sign out', exact: true }).first().click(); await expect(page.locator('#account')).toContainText('Sign in'); };

test('an account is made with a username and a password, and the backup code gets back in', async ({ page, hub }) => {
  hub.expectFault(/status of 4\d\d/);
  const w = win(page), login = newLogin('Hedy');
  await page.goto('/');
  await openJoin(page);
  await expect(w.getByText(/email/i)).toHaveCount(0);
  const username = w.getByRole('textbox', { name: 'Username' });
  await username.fill('h!');
  await page.keyboard.press('Enter');
  await expect(w.getByText('Use 3 to 20 letters, digits, dots, dashes or underscores.')).toBeVisible();
  await username.fill(login);
  await page.keyboard.press('Enter');
  await expect(w.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(login); // a first idea for the public name
  await w.getByRole('textbox', { name: 'Name', exact: true }).fill('Hedy');
  await w.getByRole('button', { name: 'Continue' }).click();
  await expect(w.getByRole('radio')).toHaveCount(2);
  await w.getByRole('radio', { name: 'Password' }).check();
  await w.getByRole('textbox', { name: 'Password' }).fill(`${login}123`);
  await w.getByRole('button', { name: 'Create account' }).click();
  await expect(w.locator('.wrong', { hasText: 'That’s too easy to guess.' })).toBeVisible();
  await w.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(w.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
  await expect(w.locator('.secretcode')).toHaveText(/^([0-9A-Z]{5}-){3}[0-9A-Z]{5}$/);
  const spare = await w.locator('.secretcode').textContent();
  await w.getByRole('button', { name: 'Play' }).click();
  await signedIn(page, 'Hedy');
  expect((await hub.send('GET', 'me')).body).toMatchObject({ mail: false, user: { name: 'Hedy', login: login.toLowerCase(), email: null, hasPassword: true, hasCode: true } });
  // Nobody else gets to see the username
  expect(JSON.stringify((await hub.board('pool.ten')))).not.toContain(login.toLowerCase());

  await leave(page);
  const signIn = async (name, password) => { await openEnter(page); await w.getByRole('textbox', { name: 'Username' }).fill(name); await w.getByRole('textbox', { name: 'Password' }).fill(password); await page.keyboard.press('Enter'); };
  await signIn(login, 'eight green kettles');
  await expect(w.getByText('That username and password don’t go together. Check both and try again.')).toBeVisible();
  await expect(w.getByRole('button', { name: 'Email me a code' })).toHaveCount(0);
  await w.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await signedIn(page, 'Hedy');

  await leave(page);
  await openJoin(page);
  await w.getByRole('textbox', { name: 'Username' }).fill(login.toUpperCase());
  await page.keyboard.press('Enter');
  await expect(w.getByText('That username is taken. Try another one.')).toBeVisible();
  await w.getByRole('button', { name: 'Sign in' }).click();
  await w.getByRole('button', { name: 'Use a backup code' }).click();
  await w.getByRole('textbox', { name: 'Backup code' }).fill(spare);
  await page.keyboard.press('Enter');
  await signedIn(page, 'Hedy');
});

test('a passkey opens an account too, and the last way in can’t be removed', async ({ page, hub }) => {
  hub.expectFault(/status of 4\d\d/);
  const w = win(page), login = newLogin('ines');
  await page.goto('/');
  await openJoin(page);
  await w.getByRole('textbox', { name: 'Username' }).fill(login);
  await page.keyboard.press('Enter');
  await w.getByRole('textbox', { name: 'Name', exact: true }).fill('Ines');
  await page.keyboard.press('Enter');
  await expect(w.getByRole('radio', { name: 'Passkey' })).toBeChecked();
  await w.getByRole('button', { name: 'Create account' }).click();
  await expect(w.locator('.secretcode')).toBeVisible();
  await w.getByRole('button', { name: 'Play' }).click();
  await leave(page);
  await openEnter(page);
  await w.getByRole('button', { name: 'Use a passkey' }).click();
  await signedIn(page, 'Ines');

  await page.goto('/account/#email'); // there is no such page here
  await expect(page.getByRole('heading', { name: 'Profile', level: 2 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Settings' }).getByRole('link')).toHaveText(['Profile', 'Signing in', 'Scores and data']);
  await page.getByRole('link', { name: 'Signing in' }).click();
  await expect(page.locator('.part', { hasText: 'Username' })).toContainText(login);
  await expect(page.getByRole('switch', { name: 'Two-step sign-in' })).toHaveCount(0);
  const keys = page.locator('.part', { hasText: 'Passkeys' }), pass = page.locator('.part').filter({ has: page.getByRole('heading', { name: 'Password' }) });
  await keys.getByRole('button', { name: 'Remove' }).click();
  await expect(toast(page)).toHaveText('This is the only way into your account. Set a password first.');
  await pass.getByRole('button', { name: 'Set a password' }).click();
  await page.getByRole('textbox', { name: 'New password' }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(toast(page)).toHaveText('Password saved');
  await keys.getByRole('button', { name: 'Remove' }).click();
  await expect(toast(page)).toHaveText('Passkey removed');
  await expect(pass.getByRole('button', { name: 'Remove' })).toHaveCount(0); // now the password is the last one
  expect((await hub.send('DELETE', 'password', {})).status).toBe(409);
});

test('requests that skip the window are refused', async ({ page, hub }) => {
  hub.expectFault(/status of [45]\d\d/);
  await page.goto('/');
  const login = newLogin('theo'), join = (more) => hub.send('POST', 'join', { login, name: 'Theo', badge: 'plain.amber.ink.T', ...more });
  expect((await join({})).status).toBe(400); // without a password nothing would open the account
  expect((await join({ password: PASSWORD, login: 'a@b.example' })).status).toBe(400);
  expect((await hub.send('POST', 'mail/code', { email: 'theo@example.com' })).status).toBe(503);
  expect((await hub.send('GET', 'mail')).status).toBe(401);
  expect((await join({ password: PASSWORD })).body).toMatchObject({ isNew: true, user: { login } });
  expect((await join({ password: PASSWORD })).status).toBe(409);
  await hub.send('POST', 'close');
  const [a, b] = [await hub.send('POST', 'enter', { email: login, password: 'wrong wrong' }), await hub.send('POST', 'enter', { email: newLogin('nobody'), password: 'wrong wrong' })];
  expect(a).toEqual(b);
  for (let i = 0; i < 10; i++) await hub.send('POST', 'enter', { email: login, password: `wrong wrong ${i}` });
  expect((await hub.send('POST', 'enter', { email: login, password: PASSWORD })).status).toBe(429);
});
