// The account page: who you are on the boards, how you get in, which emails you get, and what the hub keeps.
import './settings.css';
import { startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { COLOURS, drawBadge, partsOf } from '../shared/badge.js';
import { GAMES, boardOf, dailyId, format, ordinal } from '../shared/boards.js';
import { apiSure, onUser, openAccount, passkeyTrouble, setUser, currentUser } from './account.js';
import { api, can } from './api.js';
import { dropLocal } from './hub.js';
import { badgeMaker, digits, el, escape, field, secret, toggle } from './parts.js';

const main = document.querySelector('main'), root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const PANES = { profile: 'Profile', email: 'Email', security: 'Signing in', scores: 'Scores and data' };
const shown = () => Object.entries(PANES).filter(([id]) => id !== 'email' || can.mail);
let all; // everything the server knows about the player
let pane = '';

/* ---------- Dates ---------- */

const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
function ago(t) {
  const s = (Date.now() - t) / 1000, rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (s < 90) return 'just now';
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return s < 86400 * 30 ? rtf.format(-Math.round(s / 86400), 'day') : day(t);
}

/* ---------- Saying what happened ---------- */

let gone;
function toast(text, undo) {
  document.querySelector('.toast')?.remove(); clearTimeout(gone);
  const t = el(`<div class="toast" role="status"><span>${escape(text)}</span></div>`);
  if (undo) t.append(Object.assign(el('<button type="button">Undo</button>'), { onclick: () => { t.remove(); undo(); } }));
  document.body.append(t);
  gone = setTimeout(() => t.remove(), undo ? 7000 : 3500);
}

const btn = (text, onclick, kind = '') => Object.assign(el(`<button type="button" class="btn ${kind}">${text}</button>`), { onclick });
const part = (title, ...items) => { const p = el(`<section class="part">${title && `<h3>${title}</h3>`}</section>`); p.append(...items.filter(Boolean)); return p; };
const hint = (text) => el(`<p class="hint">${text}</p>`);
const line = (title, about, ...acts) => { const l = el(`<div class="line"><div><b>${title}</b>${about && `<p class="hint">${about}</p>`}</div><div class="acts"></div></div>`); l.lastElementChild.append(...acts.filter(Boolean)); return l; };

/** Runs something that takes a moment. Trouble goes to wrong, or to the foot of the page. */
async function work(at, f, wrong = (t) => toast(t)) {
  at?.classList.add('busy');
  try { return await f(); } catch (e) {
    if (e.status === 401) { setUser(null); return null; }
    wrong(passkeyTrouble(e) || e.message, e);
    return null;
  } finally { at?.classList.remove('busy'); }
}
const refresh = async () => { all = await api('GET', 'account'); setUser(all.user); };
/** Loads everything again and redraws the page that is open. */
const redraw = async () => { await refresh(); draw(); };

/* ---------- Profile ---------- */

function face(user) {
  const { a } = partsOf(user.badge);
  root.style.setProperty('--page', COLOURS[a]);
  document.querySelector('meta[name=theme-color]').content = COLOURS[a];
  const i = main.querySelector('.id > i'), h = main.querySelector('.id h1');
  if (i && i.dataset.badge !== user.badge) { i.innerHTML = drawBadge(user.badge); i.dataset.badge = user.badge; }
  if (h) h.textContent = user.name;
}

let unsaved = null; // a name or badge that is about to be saved
addEventListener('pagehide', () => { if (unsaved) api('PUT', 'me', unsaved, { keepalive: true }).catch(() => {}); unsaved = null; });

function profile(sheet) {
  let saving, kept = { name: all.user.name, badge: all.user.badge }, want = { ...kept };
  // Changes show at once and are saved a moment later. The toast can take the last one back.
  const save = (what, wait = 600) => {
    clearTimeout(saving); face({ ...all.user, ...want }); unsaved = { ...want };
    saving = setTimeout(async () => {
      unsaved = null;
      const before = kept, now = { ...want };
      if (before.name === now.name && before.badge === now.badge) return;
      const result = await work(null, () => api('PUT', 'me', now), (t) => name.wrong(t));
      if (!result) return;
      kept = now; all.user = result.user; setUser(result.user);
      toast(what, () => { want = { ...before }; name.input.value = before.name; maker.set(before.badge); save('Changed back', 0); });
    }, wait);
  };
  const name = field('Name on the leaderboards', 'maxlength="20" autocomplete="nickname" spellcheck="false"');
  name.input.value = kept.name;
  name.input.oninput = () => { const v = name.input.value.trim(); name.wrong(v ? '' : 'Enter a name.'); if (v) { want.name = v; save('Name saved', 900); } else { clearTimeout(saving); unsaved = null; } };
  const maker = badgeMaker(kept.badge, (b) => { want.badge = b; save('Badge saved'); });
  sheet.append(part('', name), part('Badge', el('<div></div>'), maker));
  sheet.querySelector('.part:last-child > div').append(btn('Shuffle', () => maker.shuffle(want.name)));
}

/* ---------- Email ---------- */

const localNote = (sent) => sent.inbox && el(`<p class="local">This hub runs on your own computer, so no email is really sent. <a href="${sent.inbox}" target="game-hub-inbox">Open the test inbox</a></p>`);

function email(sheet) {
  const { user } = all, address = part('Address');
  const plain = () => address.replaceChildren(el('<h3>Address</h3>'), user.email
    ? line(`${escape(user.email)}<span class="ok">Confirmed</span>`, '', btn('Change', change))
    : line('No address yet', 'With one you can sign in on any device, even without your passkey.', btn('Add an address', change, 'solid')));
  function change() {
    const f = field(user.email ? 'New address' : 'Email', 'type="email" autocomplete="email" inputmode="email" maxlength="255" spellcheck="false" autocapitalize="none"'), go = el('<button class="btn solid">Send a code there</button>');
    const form = el('<form novalidate></form>'), acts = el('<div class="acts"></div>'); acts.append(go, btn('Cancel', plain)); form.append(f, acts);
    form.onsubmit = (e) => { e.preventDefault(); work(go, async () => { const sent = await apiSure('POST', 'email', { email: f.input.value }, 'Your address is a way into your account.'); if (sent) confirm(sent); }, f.wrong); };
    address.replaceChildren(el('<h3>Address</h3>'), form); f.input.focus();
  }
  function confirm(sent) {
    const box = digits('Code', (c) => work(box, async () => { const r = await api('POST', 'email/check', { flow: sent.flow, code: c }); all.user = r.user; setUser(r.user); draw(); toast('Address changed'); }, (t) => box.wrong(t)));
    address.replaceChildren(...[el('<h3>Address</h3>'), hint(`We sent six digits to <b>${escape(sent.email)}</b>. Your address changes once you enter them.`), localNote(sent), box, btn('Cancel', plain)].filter(Boolean));
    address.lastElementChild.style.justifySelf = 'start'; box.input.focus();
  }
  plain();
  const set = (key, done) => async (on, input) => { const r = await work(null, () => api('PUT', 'me', { [key]: on }, { keepalive: true }), (t) => { input.checked = !on; toast(t); }); if (r) { all.user = r.user; setUser(r.user); toast(on ? done : 'You won’t get those emails any more'); } };
  const a = toggle('Somebody takes my first place', 'At most once a day for each leaderboard.', user.mail.beaten, set('beaten', 'You’ll hear when somebody passes you')), b = toggle('My daily challenge results', 'The morning after a day you played.', user.mail.results, set('results', 'You’ll get your results in the morning'));
  if (!user.email) a.input.disabled = b.input.disabled = true;
  sheet.append(address, part('Email me when', a, b, hint('Emails about the safety of your account always come.')));
}

/* ---------- Signing in ---------- */

function security(sheet) {
  const { user, passkeys, sessions } = all, mailed = can.mail && user.email; // whether an emailed code can open the account

  const pass = part('Password');
  const plain = () => pass.replaceChildren(el('<h3>Password</h3>'), user.hasPassword
    ? line('You have a password', '', btn('Change', edit), (mailed || passkeys.length > 0) && btn('Remove', () => work(pass, async () => { if (await apiSure('DELETE', 'password', {}, 'This removes a way into your account.')) { await redraw(); toast('Password removed'); } })))
    : line('No password', mailed ? 'You sign in with a passkey or a code from your email.' : 'You sign in with a passkey.', btn('Set a password', edit)));
  function edit() {
    const f = secret('New password', () => [user.email, user.login, user.name]), go = el('<button class="btn solid">Save password</button>'), form = el('<form novalidate></form>'), acts = el('<div class="acts"></div>');
    acts.append(go, btn('Cancel', plain)); form.append(f, acts);
    form.onsubmit = (e) => {
      e.preventDefault();
      const problem = f.check(); if (problem) { f.wrong(problem); f.input.focus(); return; }
      work(go, async () => { if (await apiSure('PUT', 'password', { password: f.input.value }, 'A new password changes how your account opens.')) { const others = user.hasPassword && sessions.length > 1; await redraw(); toast(others ? 'Password saved. Your other devices are signed out' : 'Password saved'); } }, f.wrong);
    };
    pass.replaceChildren(el('<h3>Password</h3>'), form); f.input.focus();
  }
  plain();

  const keys = part('Passkeys', hint('Your fingerprint, face or PIN instead of a password. Each device or password manager has its own.'));
  if (passkeys.length) {
    const ul = el('<ul class="list"></ul>');
    ul.append(...passkeys.map((k) => { const li = el('<li></li>'); li.append(line(escape(k.device || 'Passkey'), `Added ${day(k.created)}${k.used > k.created + 60000 ? `, last used ${ago(k.used)}` : ''}`, btn('Remove', () => work(li, async () => { if (await apiSure('DELETE', `passkey/${encodeURIComponent(k.id)}`, {}, 'This removes a way into your account.')) { await redraw(); toast('Passkey removed'); } })))); return li; }));
    keys.append(ul);
  }
  if (browserSupportsWebAuthn()) {
    const add = btn('Add a passkey', () => work(add, async () => {
      const options = await apiSure('POST', 'passkey/new', {}, 'A new passkey opens your whole account.');
      if (!options) return;
      await api('POST', 'passkey/save', await startRegistration({ optionsJSON: options }));
      await redraw(); toast('Passkey added');
    }));
    add.style.justifySelf = 'start'; keys.append(add);
  }

  const two = toggle('Two-step sign-in', user.hasPassword && mailed ? 'Your password alone isn’t enough: a code from your email is needed too. Passkeys work as before.' : 'Set a password first. Then signing in can ask for a code from your email as well.', user.twoStep,
    (on, input) => work(two, async () => { const r = await apiSure('PUT', 'two-step', { on }, 'This changes how safe your account is.'); if (!r) { input.checked = !on; return; } all.user = r.user; setUser(r.user); toast(on ? 'Two-step sign-in is on' : 'Two-step sign-in is off'); }, (t) => { input.checked = !on; toast(t); }));
  two.input.disabled = !(user.hasPassword && mailed);

  const spare = part('Backup code', hint(user.hasCode ? 'You have one. A new code stops the old one from working.' : 'Gets you in when nothing else does. Print it, or keep it with your other important papers.'));
  const make = btn(user.hasCode ? 'Make a new code' : 'Make a backup code', () => work(make, async () => {
    const r = await apiSure('POST', 'code', {}, 'A backup code opens your account by itself.');
    if (!r) return;
    all.user = r.user; setUser(r.user);
    const box = el(`<div class="sure"><output class="secretcode">${r.code}</output><p>Write this down now. It isn’t shown again.</p></div>`);
    box.append(btn('Copy', async () => { try { await navigator.clipboard.writeText(r.code); toast('Code copied'); } catch { toast('The browser didn’t allow copying. Select the code instead.'); } }));
    make.replaceWith(box); spare.querySelector('.hint').remove();
  }));
  make.style.justifySelf = 'start'; spare.append(make);

  const where = part('Where you’re signed in'), ul = el('<ul class="list"></ul>');
  ul.append(...[...sessions].sort((a, b) => b.here - a.here).map((s) => {
    const li = el('<li></li>'), about = [s.place && escape(s.place), s.here ? 'this browser, now' : `last here ${ago(s.seen)}`].filter(Boolean).join(', ');
    li.append(line(escape(s.device || 'A browser'), about, !s.here && btn('Sign out', () => work(li, async () => { await api('DELETE', `session/${s.id}`); await redraw(); toast('Signed out there') }))));
    return li;
  }));
  where.append(ul);
  if (sessions.length > 1) { const others = btn('Sign out everywhere else', () => work(others, async () => { await api('DELETE', 'session/others'); await redraw(); toast('Only this browser is signed in now'); })); others.style.justifySelf = 'start'; where.append(others); }

  sheet.append(...[user.login && part('Username', line(escape(user.login), 'Only you see this. You sign in with it and your password.')), pass, keys, can.mail && part('', two), spare, where].filter(Boolean));
}

/* ---------- Scores and data ---------- */

function scores(sheet) {
  const { user } = all, set = new Map(all.scores.map((s) => [s.board, s]));
  const hide = toggle('Show me on the leaderboards', 'Turned off, your scores still count for you, but nobody else sees them.', !user.hidden, async (on, input) => { const r = await work(null, () => api('PUT', 'me', { hidden: !on }, { keepalive: true }), (t) => { input.checked = !on; toast(t); }); if (r) { all.user = r.user; setUser(r.user); toast(on ? 'You’re on the boards again' : 'You’re off the boards'); } });
  const games = Object.entries(GAMES).map(([id, game]) => {
    const mine = [[dailyId(id), 'Today’s challenge'], ...game.boards.map((b) => [b.id, b.name])].filter(([b]) => set.has(b)), days = all.scores.filter((s) => boardOf(s.board).game === id && boardOf(s.board).date);
    const g = el(`<section class="gamebest ${id}"><header><h3>${game.name}</h3></header></section>`);
    if (mine.length) g.append(el(`<table class="bests"><tbody>${mine.map(([b, name]) => { const s = set.get(b), [n, unit = ''] = format(boardOf(b), s.score).split(' '); return `<tr><th scope="row">${name}</th><td>${s.rank === 1 ? '<span class="crown">1st</span>' : ordinal(s.rank)}</td><td><strong>${n}</strong> ${unit}</td></tr>`; }).join('')}</tbody></table>`));
    const won = days.filter((s) => s.rank === 1).length;
    if (days.length) g.append(hint(`${days.length} daily ${days.length === 1 ? 'challenge' : 'challenges'} played${won ? `, ${won} won` : ''}.`));
    if (mine.length || days.length || all.saves[id]) {
      const clear = btn('Clear', () => {
        const box = el(`<div class="sure"><p>This deletes your ${game.name} scores and saved progress on every device. It can’t be undone.</p><div class="acts"></div></div>`);
        box.lastElementChild.append(btn(`Clear ${game.name}`, () => work(box, async () => { const r = await api('DELETE', `progress/${id}`, {}); dropLocal(id); all = r; draw(); toast(`${game.name} is cleared`); }), 'danger'), btn('Keep it', () => { box.remove(); clear.hidden = false; clear.focus(); }));
        g.append(box); clear.hidden = true; box.querySelector('.btn:last-child').focus();
      });
      clear.setAttribute('aria-label', `Clear ${game.name}`); g.firstElementChild.append(clear);
    } else g.append(line('No scores yet', '', el(`<a class="btn" href="${game.path}">Play ${game.name}</a>`)));
    return g;
  });
  const end = part('Delete account');
  const plain = () => end.replaceChildren(el('<h3>Delete account</h3>'), line('', 'Your account, your scores and your saved progress go for good.', btn('Delete account', ask)));
  function ask() {
    const box = el('<div class="sure"><p>This deletes everything the hub keeps about you, right away. It can’t be undone.</p><div class="acts"></div></div>');
    box.lastElementChild.append(btn('Delete everything', () => work(box, async () => { if (await apiSure('DELETE', 'me', {}, 'Deleting your account can’t be undone.')) { setUser(null); location.href = '/'; } }), 'danger'), btn('Keep my account', plain));
    end.replaceChildren(el('<h3>Delete account</h3>'), box); box.querySelector('.btn:last-child').focus();
  }
  plain();
  sheet.append(part('', hide), ...games.map((g) => part('', g)), part('Your data', line('Download a copy', 'Your account, scores and saved progress in one file.', el('<a class="btn" href="/api/export" download="game-hub.json">Download</a>'))), end);
}

/* ---------- The page ---------- */

const DRAW = { profile, email, security, scores };
function draw(focus) {
  const sheet = main.querySelector('.sheet'), h = el(`<h2 tabindex="-1">${PANES[pane]}</h2>`);
  sheet.replaceChildren(h);
  DRAW[pane](sheet);
  for (const a of main.querySelectorAll('.menu a')) if (a.hash === `#${pane}`) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ block: 'nearest', inline: 'center' }); } else a.removeAttribute('aria-current');
  document.title = `${PANES[pane]} - Game Hub`;
  face(all.user);
  if (focus) { h.focus({ preventScroll: true }); if (!calm.matches) sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); }
}
function go() {
  const name = location.hash.slice(1), next = shown().some(([id]) => id === name) ? name : 'profile';
  if (!all || next === pane) return;
  const first = !pane; pane = next; draw(!first);
}
function frame() {
  document.getElementById('leave').hidden = false;
  main.replaceChildren(el(`<div class="side"><div class="id"><i></i><div><h1></h1><p>Playing since ${day(all.user.created)}</p></div></div><nav class="menu" aria-label="Settings">${shown().map(([id, name]) => `<a href="#${id}">${name}</a>`).join('')}</nav></div>`), el('<section class="sheet"></section>'));
  pane = ''; go();
}
function gate(problem) {
  all = null; pane = ''; document.getElementById('leave').hidden = true; root.style.setProperty('--page', '#f7b92f');
  const g = el(`<div class="gate"><h1>${problem ? 'The hub can’t be reached' : 'You’re signed out'}</h1><div></div></div>`), enter = async (signIn) => { if (await openAccount('', { signIn })) start(); };
  g.lastElementChild.append(...(problem ? [btn('Try again', start, 'solid')] : [btn('Sign in', () => enter(true), 'solid'), btn('Create account', () => enter(false))]));
  main.replaceChildren(g);
}
async function start() {
  try { await refresh(); frame(); } catch (e) { gate(e.status !== 401 && e); }
}
document.getElementById('leave').onclick = (e) => work(e.target, async () => { await api('POST', 'close'); setUser(null); location.href = '/'; });
onUser((user) => { if (all && !user) gate(); });
addEventListener('hashchange', go);
addEventListener('pageshow', (e) => { if (e.persisted) start(); });
start();
