// The account window: making an account, signing in, and confirming it's you. The hub and all four games open this same
// window. It lives in a shadow root, so a game's own styles can't reach it, and takes its look from a few --hub-
// properties the page sets. Looking after an account is done on its own page, /account/.
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { COLOURS, drawBadge, partsOf, someBadge } from '../shared/badge.js';
import { problemWith } from '../shared/password.js';
import { api, can } from './api.js';
import { badgeMaker, digits, el, escape, field, secret, toggle } from './parts.js';
import controls from './controls.css?text';
import css from './account.css?text';
import figures from '@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const PASSKEY = browserSupportsWebAuthn();
const ICONS = {
  key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="14.500" r="4.500"/><path d="m11.500 11.500 8-8M16 7l3 3"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9.500" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="m4.500 7.500 7.500 6 7.500-6"/></svg>',
};

/* ---------- Who is signed in ---------- */

let user = null;
const watchers = new Set();
/** Runs now and whenever someone signs in or out. */
export const onUser = (f) => { watchers.add(f); f(user); };
export const currentUser = () => user;
export function setUser(u) {
  const same = JSON.stringify(u) === JSON.stringify(user);
  user = u;
  if (!same) for (const f of watchers) f(user);
}

/* ---------- The window ---------- */

let root, dialog, page, card, settled = null, busy = false, turn = 0;
let made; // the account being made: { name, badge } with { flow, email }, or { login } where the hub can't send email

function build() {
  // Names and codes are set in the hub's figures. The games don't load that typeface themselves, and a shadow root can't.
  if (![...document.fonts].some((f) => /Extra Condensed/.test(f.family))) document.fonts.add(new FontFace('Sofia Sans Extra Condensed Variable', `url(${figures})`, { weight: '1 1000' }));
  const host = document.createElement('hub-account');
  root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${controls}${css}</style><dialog aria-labelledby="t"><div class="card" aria-hidden="true"><div class="face"></div><p class="who"></p><ol class="steps"><li></li><li></li><li></li><li></li></ol></div><div class="page"></div>
    <button class="close" type="button" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></dialog>`;
  document.body.append(host);
  dialog = root.querySelector('dialog'); page = root.querySelector('.page'); card = root.querySelector('.card');
  // The games listen for keys on the whole page. Typing a name must not move a chess piece.
  for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());
  root.querySelector('.close').onclick = () => dialog.close();
  let pressed = false; // only a press that starts outside closes the window, so selecting text can't
  dialog.addEventListener('pointerdown', (e) => { const r = dialog.getBoundingClientRect(); pressed = e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); });
  dialog.addEventListener('click', () => { if (pressed && !made?.name) dialog.close(); });
  dialog.addEventListener('close', () => { turn++; settled?.(); settled = null; });
}

/** Puts the player card beside the page up to date. step 0 hides it. */
function showCard(step, name = made?.name, badge = made?.badge) {
  dialog.classList.toggle('two', step > 0);
  if (!step) return;
  const { a } = partsOf(badge);
  card.style.setProperty('--card', COLOURS[a]);
  const face = card.querySelector('.face'), draw = drawBadge(badge);
  if (face.dataset.badge !== badge) {
    face.dataset.badge = badge; face.innerHTML = draw;
    if (!calm.matches) face.firstElementChild.animate([{ transform: 'rotate(-24deg) scale(.9)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,1.5,.4,1)' });
  }
  card.querySelector('.who').textContent = name || 'Your name';
  card.querySelector('.who').classList.toggle('blank', !name);
  card.querySelectorAll('.steps li').forEach((li, i) => li.classList.toggle('on', i < step));
}

/** Shows one page of the window. parts are put in order; the first field gets the focus. */
function show(title, parts, { step = 0, back } = {}) {
  const h = el(`<h2 id="t" tabindex="-1">${escape(title)}</h2>`), old = page.dataset.title;
  showCard(step);
  page.replaceChildren(...(back ? [Object.assign(el('<button type="button" class="link back">Back</button>'), { onclick: back })] : []), h, ...parts.filter(Boolean));
  page.dataset.title = title; page.scrollTop = 0;
  if (old && old !== title && dialog.open && !calm.matches) page.animate([{ opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
  (page.querySelector('input:not([type=radio]):not([type=checkbox])') || h).focus({ preventScroll: true });
}

const button = (text, onclick, kind = '') => Object.assign(el(`<button type="button" class="btn ${kind}">${text}</button>`), { onclick });
const link = (text, onclick) => Object.assign(el(`<button type="button" class="link">${text}</button>`), { onclick });
const row = (...items) => { const r = el('<div class="row"></div>'); r.append(...items); return r; };
const line = (html, action) => { const p = el(`<p class="hint">${html} </p>`); if (action) p.append(action); return p; };
const alarm = () => el('<p class="wrong" role="alert"></p>');
function form(items, submit) {
  const f = el('<form novalidate></form>');
  f.append(...items.filter(Boolean));
  f.onsubmit = (e) => { e.preventDefault(); submit(); };
  return f;
}

export const passkeyTrouble = (e) => ({ NotAllowedError: 'No passkey was used. Try again when you’re ready.', AbortError: 'No passkey was used. Try again when you’re ready.', InvalidStateError: 'This device already has a passkey for your account.' }[e.cause?.name || e.name]);

/** Does something that takes a moment, once at a time. What goes wrong is shown where it belongs. */
async function work(at, wrong, f) {
  if (busy) return;
  const mine = turn; busy = true; page.setAttribute('aria-busy', 'true'); at?.classList.add('busy'); wrong('');
  try { await f(() => mine === turn); } catch (e) {
    if (mine !== turn) return;
    wrong(passkeyTrouble(e) || e.message, e);
  } finally { busy = false; page.removeAttribute('aria-busy'); at?.classList.remove('busy'); }
}

/** Where every way in ends up: signed in, or one more thing to do. */
function next(result) {
  if (result.user) { setUser(result.user); if (result.isNew) done(); else dialog.close(); return; }
  if (result.need === 'player') { made = { ...made, flow: result.flow, email: result.email }; made.badge ||= randomBadge(); player(); }
  if (result.need === 'password') withPassword(result);
  if (result.need === 'code') code(result, { title: 'Enter the code from your email' });
}
const randomBadge = () => someBadge((n) => Math.floor(Math.random() * n));

/* ---------- Making an account ---------- */

let reason = '';
const copyButton = (text) => { const b = button('Copy', async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Select the code to copy it'; } }); return b; };

/** The first step where the hub can't send email. */
function pickLogin() {
  const f = field('Username', 'name="username" autocomplete="username" maxlength="20" spellcheck="false" autocapitalize="none"', 'You sign in with this. The name others see comes next.');
  f.input.value = made?.typed || '';
  made = { ...made, badge: made?.badge || randomBadge() };
  const go = el('<button class="btn solid">Continue</button>');
  show(reason || 'Create your account', [
    form([f, go], () => {
      if (!f.input.value.trim()) { f.wrong('Pick a username.'); f.input.focus(); return; }
      work(go, f.wrong, async () => { made.typed = f.input.value.trim(); made.login = (await api('POST', 'name', { login: made.typed })).login; made.name ??= made.typed; player(); });
    }),
    line('Already have an account?', link('Sign in', () => enter(f.input.value))),
  ], { step: 1 });
}

function join(email = '') {
  if (!can.mail) { if (email) made = { ...made, typed: email }; pickLogin(); return; }
  made = { badge: made?.badge || randomBadge() };
  const f = field('Email', 'type="email" name="email" autocomplete="email" inputmode="email" maxlength="255" spellcheck="false" autocapitalize="none"'); f.input.value = email;
  const go = el('<button class="btn solid">Send me a code</button>');
  show(reason || 'Create your account', [
    form([f, go], () => work(go, f.wrong, async () => { made.typed = f.input.value.trim(); code(await api('POST', 'mail/code', { email: made.typed }), { step: 2 }); })),
    line('Already have an account?', link('Sign in', () => enter(f.input.value))),
  ], { step: 1 });
}

/** Waits for the six digits from an email. sent is what the server said about it. */
function code(sent, { step = 0, title = 'Check your email', check = (c) => api('POST', 'mail/check', { flow: sent.flow, code: c }), again, after = next, back } = {}) {
  let left = 30;
  const box = digits('Code', (c) => work(null, (t, e) => { box.wrong(t); if (e?.data?.over) { left = 0; tick(); } }, async () => after(await check(c))));
  const resend = link('Send a new code', () => work(resend, (t) => box.wrong(t), async () => {
    Object.assign(sent, again ? await again() : await api('POST', 'mail/code', { email: sent.email }));
    left = 30; tick(); box.wrong(''); box.input.value = ''; box.input.dispatchEvent(new Event('input')); box.input.focus();
  }));
  const tick = () => { resend.disabled = left > 0; resend.textContent = left > 0 ? `Send a new code in ${left} s` : 'Send a new code'; };
  const clock = setInterval(() => { if (!resend.isConnected) return clearInterval(clock); if (left > 0) { left--; tick(); } }, 1000);
  tick();
  show(title, [
    line(`We sent six digits to <b>${escape(sent.email)}</b>.`),
    sent.inbox && el(`<p class="local">This hub runs on your own computer, so no email is really sent. <a href="${sent.inbox}" target="game-hub-inbox">Open the test inbox</a></p>`),
    form([box], () => { if (box.input.value.length < 6) box.wrong('Enter all six digits.'); }),
    row(resend),
  ], { step, back: back || (() => (step ? join(sent.email) : enter(sent.email))) });
}

function player() {
  const name = field('Name', 'name="name" maxlength="20" autocomplete="nickname" spellcheck="false"');
  name.input.value = made.name || '';
  const step = can.mail ? 3 : 2;
  const maker = badgeMaker(made.badge, (b) => { made.badge = b; made.touched = true; showCard(step); });
  const named = () => {
    made.name = name.input.value.trim();
    if (!made.touched) { const p = partsOf(made.badge); made.badge = `${p.pattern}.${p.a}.${p.b}.${(/[\p{L}\p{N}]/u.exec(made.name)?.[0] || '').toUpperCase()}`; maker.set(made.badge); }
    showCard(step);
  };
  name.input.addEventListener('input', named);
  show('Make your player', [
    form([name, row(button('Shuffle the badge', () => maker.shuffle(made.name))), maker, el('<button class="btn solid">Continue</button>')], () => {
      if (!name.input.value.trim()) { name.wrong('Enter a name. It shows on the leaderboards.'); name.input.focus(); return; }
      made.name = name.input.value.trim(); wayIn();
    }),
  ], { step, back: () => join(made.email) });
  if (made.name) named();
}

function wayIn() {
  const known = [made.email, made.login, made.name], pass = secret('Password', () => known), wrong = alarm();
  const ways = [
    ['passkey', ICONS.key, 'Passkey', 'Your fingerprint, face or PIN. Nothing to remember.', PASSKEY],
    ['password', ICONS.lock, 'Password', 'Works in any browser.', true],
    ['email', ICONS.mail, 'Email code', 'We email you six digits each time.', can.mail],
  ].filter((w) => w[4]);
  let way = made.way || ways[0][0];
  const list = el(`<div class="ways" role="radiogroup" aria-labelledby="t">${ways.map(([id, icon, name, hint]) => `<label>${icon}<b>${name}</b><span class="hint">${hint}</span><input type="radio" name="way" value="${id}"></label>`).join('')}</div>`);
  const paint = () => { made.way = way; pass.hidden = way !== 'password'; list.querySelector(`[value=${way}]`).checked = true; };
  list.onchange = (e) => { way = e.target.value; wrong.textContent = ''; paint(); if (way === 'password') pass.input.focus(); };
  const user = el(`<input class="ghost" type="text" autocomplete="username" value="${escape(made.email || made.login)}" tabindex="-1" aria-hidden="true" readonly>`); // so a password manager files it under the right account
  const go = el('<button class="btn solid">Create account</button>');
  paint();
  show('How do you want to sign in?', [form([user, list, pass, wrong, go], () => {
    const problem = way === 'password' && (pass.check() || problemWith(pass.input.value, known));
    if (problem) { pass.wrong(problem); pass.input.focus(); return; }
    work(go, (t, e) => { if (e?.data?.field === 'password') pass.wrong(t); else wrong.textContent = t; }, async () => {
      const { flow, login, name, badge } = made;
      if (way !== 'passkey') return next(await api('POST', 'join', { flow, login, name, badge, ...(way === 'password' && { password: pass.input.value }) }));
      const options = await api('POST', 'passkey/new', { flow, login, name, badge });
      next(await api('POST', 'passkey/save', await startRegistration({ optionsJSON: options })));
    });
  })], { step: can.mail ? 4 : 3, back: player });
  list.querySelector(':checked').focus();
}

function done() {
  const wrong = alarm();
  const set = (key) => async (on, input) => { try { setUser((await api('PUT', 'me', { [key]: on }, { keepalive: true })).user); } catch (e) { input.checked = !on; wrong.textContent = e.message; } };
  const { name, badge } = user, spare = el('<div class="spare" aria-live="polite"></div>');
  made = null;
  // Nobody can be emailed a way back in here, so the backup code comes along at once
  const code = async () => {
    try {
      const r = await api('POST', 'code'); setUser(r.user);
      spare.replaceChildren(line('Keep this backup code somewhere safe. If you can’t sign in any other way, it’s the only thing that lets you back in, and it isn’t shown again.'), el(`<output class="secretcode">${r.code}</output>`), row(copyButton(r.code)));
    } catch (e) { spare.replaceChildren(line(`Your backup code couldn’t be made. ${escape(e.message)}`, link('Try again', code))); }
  };
  if (!can.mail) code();
  show('Your account is ready', [
    ...(can.mail ? [el('<p class="legend">Email me when</p>'),
      toggle('Somebody takes my first place', '', false, set('beaten')),
      toggle('My daily challenge results are in', '', false, set('results'))] : [spare]),
    wrong, button(reason ? 'Send in my score' : 'Play', () => dialog.close(), 'solid'),
  ]);
  showCard(4, name, badge);
  dialog.classList.add('won');
  if (!calm.matches) card.querySelector('.badge').animate([{ transform: 'rotate(-360deg) scale(.6)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2,1.2,.3,1)' });
}

/* ---------- Signing in ---------- */

function enter(email = '') {
  made = null;
  const what = can.mail ? 'email address' : 'username';
  const mail = can.mail ? field('Email', 'type="email" name="email" autocomplete="username" inputmode="email" maxlength="255" spellcheck="false" autocapitalize="none"')
    : field('Username', 'name="username" autocomplete="username" maxlength="255" spellcheck="false" autocapitalize="none"');
  const pass = secret('Password'), wrong = alarm();
  mail.input.value = email;
  const go = el('<button class="btn solid">Sign in</button>');
  const say = (t, e) => { mail.wrong(); pass.wrong(); wrong.textContent = ''; (['email', 'login'].includes(e?.data?.field) ? mail.wrong : e?.data?.field === 'password' ? pass.wrong : (x) => { wrong.textContent = x; })(t); };
  const emailed = button(`${ICONS.mail}Email me a code`, () => {
    if (!mail.input.value.trim()) { mail.wrong('Enter your email address first.'); mail.input.focus(); return; }
    work(emailed, say, async () => code(await api('POST', 'mail/code', { email: mail.input.value })));
  });
  const passkey = button(`${ICONS.key}Use a passkey`, () => work(passkey, say, async () => next(await api('POST', 'passkey/check', await startAuthentication({ optionsJSON: await api('POST', 'passkey/ask') })))));
  show('Sign in', [
    form([mail, pass, wrong, go], () => {
      if (!mail.input.value.trim()) { mail.wrong(`Enter your ${what}.`); mail.input.focus(); return; }
      if (!pass.input.value) { pass.wrong(can.mail ? 'Enter your password, or have a code sent to you.' : 'Enter your password, or use a passkey.'); pass.input.focus(); return; }
      work(go, say, async () => next(await api('POST', 'enter', { email: mail.input.value, password: pass.input.value })));
    }),
    row(...(can.mail ? [emailed] : []), ...(PASSKEY ? [passkey] : [])),
    el('<hr>'),
    line('New here?', link('Create an account', () => join(mail.input.value))),
    line('Lost everything else?', link('Use a backup code', backup)),
  ]);
  if (email) pass.input.focus();
}

function withPassword({ flow, email }) { // two-step sign-in that began with the emailed code
  const pass = secret('Password'), go = el('<button class="btn solid">Sign in</button>');
  show('Enter your password too', [line('Your account has two-step sign-in.'), form([pass, go], () => work(go, pass.wrong, async () => next(await api('POST', 'enter', { email, password: pass.input.value, flow }))))], { back: () => enter(email) });
}

function backup() {
  const f = field('Backup code', 'name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX"'), go = el('<button class="btn solid">Sign in</button>');
  show('Use a backup code', [form([f, go], () => work(go, f.wrong, async () => next(await api('POST', 'open', { code: f.input.value }))))], { back: () => enter() });
}

/* ---------- Confirming it's you ---------- */

function proof(why, ready) {
  made = null;
  const wrong = alarm(), pass = user.hasPassword && secret('Password'), go = el('<button class="btn solid">Confirm</button>');
  const say = (t, e) => { if (pass && e?.data?.field === 'password') pass.wrong(t); else wrong.textContent = t; };
  const emailed = can.mail && user.email && button(`${ICONS.mail}Email me a code`, () => work(emailed, say, async () => {
    const send = () => api('POST', 'prove/mail');
    const sent = await send();
    code(sent, { title: 'Confirm it’s you', check: (c) => api('POST', 'prove/code', { flow: sent.flow, code: c }), again: send, after: ready, back: () => proof(why, ready) });
  }), pass ? '' : 'solid');
  const passkey = PASSKEY && button(`${ICONS.key}Use a passkey`, () => work(passkey, say, async () => { await api('POST', 'prove/passkey', await startAuthentication({ optionsJSON: await api('POST', 'passkey/ask') })); ready(); }));
  show('Confirm it’s you', [
    line(escape(why)),
    pass && form([pass, go], () => work(go, pass.wrong, async () => { await api('POST', 'prove/password', { password: pass.input.value }); ready(); })),
    wrong, row(...[emailed, passkey].filter(Boolean)),
  ]);
}

function open(first) {
  if (!root) build();
  settled?.(); settled = null; turn++; busy = false;
  dialog.classList.remove('won'); page.dataset.title = ''; dialog.dataset.made = '';
  if (!dialog.open) dialog.showModal();
  first();
}

/** Whether the hub can send email decides what the window asks for. The page has usually heard by now. */
const known = async () => { if (can.mail === undefined) await api('GET', 'me').catch(() => {}); };

/** Opens the window. The promise gives whoever is signed in once it closes, or null. */
export function openAccount(why = '', { signIn = false } = {}) {
  return known().then(() => new Promise((finish) => { open(() => { reason = why; if (signIn) enter(); else join(); }); settled = () => finish(user); }));
}

/** Has the player show it is them. Gives whether they did. */
export function prove(why = 'This change needs more than an open browser.') {
  return new Promise((finish) => {
    let sure = false;
    open(() => proof(why, () => { sure = true; dialog.close(); }));
    settled = () => finish(sure);
  });
}

/** Sends a request, and has the player confirm it's them if the server asks for that first. Gives null if they don't. */
export async function apiSure(method, path, body, why) {
  try { return await api(method, path, body); } catch (e) {
    if (!e.data?.prove) throw e;
    return await prove(why) ? api(method, path, body) : null;
  }
}
