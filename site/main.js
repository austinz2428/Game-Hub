// The front page: a title screen with a short menu. Pointing at a game fills the screen with its photo; the leaderboards slide in beside it.
import './style.css';
import { drawBadge } from '../shared/badge.js';
import { GAMES, boardOf, dailyId, dailyText, dayEnds, format, today } from '../shared/boards.js';
import { currentUser, onUser, openAccount, setUser } from './account.js';
import { api } from './api.js';
import { unwatch, watch } from './live.js';
import { el, escape } from './parts.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (q) => document.querySelector(q), page = document.body, ids = Object.keys(GAMES);

/* ---------- The photos ---------- */

const picture = (id) => el(`<picture data-game="${id}"><source media="(max-aspect-ratio: 4/5)" srcset="/photo/${id}-tall.webp"><img src="/photo/${id}-wide.webp" alt="" decoding="sync"></picture>`);
const ready = {}; // game -> a copy of its photo that can be drawn at once, so that it is there when somebody points
const prepare = (id) => { const p = picture(id); return p.querySelector('img').decode().catch(() => {}).then(() => p); };
const take = (id) => { const p = ready[id] || prepare(id); ready[id] = prepare(id); return p; };
let shown = '';

/** Sweeps a game's photo in over whatever is there. */
async function reveal(id) {
  const first = !shown;
  shown = id;
  const p = await take(id), box = $('.photos');
  if (!first) await new Promise((f) => { setTimeout(f, 60); });
  if (shown !== id) return; // only passed over, or somebody has moved on while it loaded
  const settle = () => { while (p.previousSibling) p.previousSibling.remove(); p.classList.remove('new'); };
  const still = first || calm.matches || document.hidden;
  if (!still) p.classList.add('new');
  box.append(p);
  const run = p.animate(still ? [{ opacity: 0 }, { opacity: 1 }] : [{ maskPosition: '100% 0' }, { maskPosition: '0% 0' }], { duration: calm.matches ? 160 : 620, easing: still ? 'ease-out' : 'cubic-bezier(.35, .1, .25, 1)', fill: 'forwards' });
  run.onfinish = () => { settle(); run.cancel(); };
}

/* ---------- The menu ---------- */

const items = [...document.querySelectorAll('.menu a')], boards = $('#boards');
let open = '';

/** Lights a line of the menu. A game brings its photo and its colour along. */
function light(item) {
  for (const a of items) a.classList.toggle('on', a === item);
  const id = item.dataset.game;
  if (!id || id === open) return;
  page.classList.remove(...ids); page.classList.add(id); document.documentElement.dataset.game = id;
  open = id;
  boards.href = `#${id}.today`;
  reveal(id);
}
const show = (id) => light(items.find((a) => a.dataset.game === id));

for (const a of items) {
  a.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') light(a); });
  a.addEventListener('focus', () => { if (a.matches(':focus-visible')) light(a); });
  // A finger can't point, so its tap shows the photo on the way in
  a.addEventListener('click', (e) => {
    if (!a.dataset.game || a.dataset.game === open || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); light(a); setTimeout(() => { location.href = a.href; }, calm.matches ? 0 : 480);
  });
}
// A finger sliding along the list lights whatever is under it
let slid = false;
$('.menu').addEventListener('pointerdown', () => { slid = false; });
$('.menu').addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') return;
  const a = document.elementFromPoint(e.clientX, e.clientY)?.closest('.menu a');
  if (a && (slid ||= a !== e.target.closest('a'))) light(a);
});
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || sheet.open || e.target.closest?.('hub-account')) return;
  const at = items.findIndex((a) => a.classList.contains('on')), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step) { const next = items[(at + step + items.length) % items.length]; e.preventDefault(); next.focus({ focusVisible: true }); light(next); }
  else if (e.key === 'Enter' && document.activeElement === page) items[at].click();
});

/* ---------- Leaderboards ---------- */

const sheet = $('.board');
let on = '', which = 'today', day = today(), linked = false; // the game, and its board: 'today' or a name like 'pool.nine'
const data = new Map(); // board -> its standings

const idOf = () => (which === 'today' ? dailyId(on, day) : which);

function openBoard(game, name) {
  const fresh = !sheet.open;
  if (on !== game) {
    on = game; sheet.className = `board ${game}`; tabs();
    for (const b of $('.which').children) if (b.dataset.game === game) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
  if (open !== game) show(game);
  if (fresh) {
    sheet.showModal();
    if (!calm.matches) sheet.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2, .9, .25, 1)' });
    if (!calm.matches) sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, pseudoElement: '::backdrop' });
  }
  $('.which [aria-current]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  pick(name);
}
async function closeBoard() {
  if (!sheet.open || sheet.inert) return;
  sheet.inert = true;
  if (!calm.matches) await sheet.animate([{ transform: 'none' }, { transform: 'translateX(100%)' }], { duration: 220, easing: 'cubic-bezier(.5, 0, .9, .5)' }).finished.catch(() => {});
  sheet.close(); sheet.inert = false;
}
// Back closes the sheet, so leaving it any other way goes back too
function shut() { if (linked) history.back(); else { history.replaceState(null, '', `#${on}`); closeBoard(); } }
sheet.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
sheet.addEventListener('close', () => { unwatch(); if (location.hash.includes('.')) history.replaceState(null, '', `#${on}`); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) shut(); });
$('.shut').onclick = shut;
boards.addEventListener('click', () => { linked = true; });
for (const b of $('.which').children) b.onclick = () => openBoard(b.dataset.game, 'today');

function tabs() {
  const list = [['today', 'Today'], ...GAMES[on].boards.map((b) => [b.id, b.tab || b.name])].map(([b, name]) => {
    const t = el(`<button type="button" role="tab" id="tab-${b}" data-b="${b}">${name}</button>`);
    t.onclick = () => pick(b);
    return t;
  });
  $('.tabs').replaceChildren(...list);
}
$('.tabs').onkeydown = (e) => {
  const list = [...$('.tabs').children], step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  const to = step ? list.at((list.indexOf(document.activeElement) + step) % list.length) : e.key === 'Home' ? list[0] : e.key === 'End' ? list.at(-1) : null;
  if (!to) return;
  e.preventDefault(); to.click(); to.focus();
};

function pick(name) {
  which = name;
  const id = idOf();
  for (const t of $('.tabs').children) {
    const yes = t.dataset.b === name;
    t.setAttribute('aria-selected', yes); t.tabIndex = yes ? 0 : -1;
    if (yes) { $('.standings').setAttribute('aria-labelledby', t.id); $('.tabs').scrollTo({ left: t.offsetLeft - 60, behavior: calm.matches ? 'auto' : 'smooth' }); }
  }
  foot();
  history.replaceState(history.state, '', `#${name === 'today' ? `${on}.today` : name}`);
  $('.standings').scrollTop = 0;
  paint();
  watch(id, {
    board: (now) => { data.set(id, { ...data.get(id), ...now, lost: false }); mine(id); if (idOf() === id) paint(); },
    state: (now) => {
      if (idOf() !== id) return;
      $('.state').textContent = now === 'live' ? 'Live' : now === 'lost' ? 'Reconnecting' : ''; $('.state').dataset.now = now;
      if (now === 'lost' && !data.get(id)?.top) { data.set(id, { lost: true }); paint(); }
    },
  });
}

/** What the board asks for, and the way to play for it. */
function foot() {
  const board = boardOf(idOf()), go = $('#go');
  if (board.date) {
    const m = Math.max(1, Math.ceil((dayEnds(day) - Date.now()) / 60000)), h = Math.floor(m / 60);
    $('.asks').textContent = `${dailyText(on, day)} Ends in ${[h && `${h}\u00a0h`, (m % 60 || !h) && `${m % 60}\u00a0min`].filter(Boolean).join(' ')}.`;
  } else $('.asks').textContent = `${board.asks}. ${board.how || GAMES[on].how}`;
  go.textContent = board.date ? 'Play today’s challenge' : 'Play for this board'; go.href = `${GAMES[on].path}${board.date ? '?daily' : `?board=${idOf()}`}`;
}
setInterval(() => {
  const now = today();
  if (now !== day) { day = now; if (sheet.open && which === 'today') pick('today'); }
  if (sheet.open) foot();
}, 10000);

/** Finds out where you are when you aren't among the ten best. */
async function mine(id) {
  const user = currentUser(), now = data.get(id);
  if (!now?.top) return;
  if (!user || now.top.some((r) => r.tag === user.tag) || (now.count <= now.top.length && !user.hidden)) { now.mine = null; return; }
  try { now.mine = (await api('GET', `board/${id}`)).mine; } catch { return; }
  if (idOf() === id) paint();
}

const split = (board, score) => { const [n, unit = ''] = format(board, score).split(' '); return { n, unit }; };
function paint() {
  const id = idOf(), board = boardOf(id), now = data.get(id), list = $('.board ol'), top = $('.first'), note = $('.note'), user = currentUser();
  const same = list.dataset.board === id, before = new Map(same ? [...list.children].map((li) => [li.dataset.tag, { y: li.offsetTop, score: li.dataset.score }]) : []);
  $('.standings').setAttribute('aria-busy', !now);
  const [first, ...rest] = now?.top || [];

  if (!now) top.innerHTML = '<span class="wait" style="height:3.4rem;width:34%"></span><span class="wait" style="height:2.3rem;width:46%;margin-top:.8rem"></span>';
  else if (now.lost) top.innerHTML = '<div class="none"><b>The boards can’t be reached. They’ll come back by themselves.</b></div>';
  else if (!first) top.innerHTML = `<div class="none"><i>1st</i><b>${board.date ? 'Nobody has played today’s challenge yet. Other games don’t count here, so press the button below to play it.' : 'Nobody is on this board yet. One score puts you first.'}</b></div>`;
  else {
    const { n, unit } = split(board, first.score), key = `${first.tag} ${first.score}`, changed = same && top.dataset.key !== key;
    if (!same || changed || top.dataset.look !== first.badge + first.name + user?.tag) {
      top.innerHTML = `<p class="num"><span>${n}</span>${unit && `<small>${unit}</small>`}</p><p class="by">${drawBadge(first.badge)}<span>${escape(first.name)}</span>${first.tag === user?.tag ? '<b class="you">You</b>' : ''}</p>`;
      if (changed && !calm.matches) for (const x of top.querySelectorAll('.num span, .by')) x.animate([{ transform: 'translateY(70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.9,.2,1)' });
    }
    top.dataset.key = key; top.dataset.look = first.badge + first.name + user?.tag;
  }
  if (!first) delete top.dataset.key;

  const rows = rest.map((r, i) => ({ ...r, rank: i + 2 }));
  if (now?.mine && user && !now.top.some((r) => r.tag === user.tag)) rows.push({ rank: now.mine.rank, score: now.mine.score, tag: user.tag, name: user.name, badge: user.badge, apart: true });
  list.replaceChildren(...rows.map((r) => {
    const { n } = split(board, r.score), li = el(`<li><span class="rank">${r.rank}</span>${drawBadge(r.badge)}<span class="name">${escape(r.name)}</span><span class="score" aria-label="${format(board, r.score)}">${n}</span></li>`);
    li.dataset.tag = r.tag; li.dataset.score = r.score;
    li.classList.toggle('me', r.tag === user?.tag); li.classList.toggle('apart', Boolean(r.apart));
    return li;
  }));
  if (now) list.dataset.board = id; else delete list.dataset.board;
  // A new score slides into its place and lights up, and the ones it passed make room
  if (same && before.size && !calm.matches) for (const li of list.children) {
    const was = before.get(li.dataset.tag), from = was ? was.y - li.offsetTop : -20;
    if (from) li.animate([{ transform: `translateY(${from}px)`, opacity: was ? 1 : 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    if (!was || was.score !== li.dataset.score) li.classList.add('fresh');
  }
  note.textContent = now?.top && now.count > now.top.length ? `${now.count.toLocaleString('en')} players` : now?.mine && user?.hidden ? 'Only you see your line. You’re hidden from the boards.' : '';
}

/* ---------- Account ---------- */

let asked = false;
onUser((user) => {
  if (!asked) return;
  const nav = $('#account');
  if (user) nav.replaceChildren(el(`<a class="me-link" href="/account/">${drawBadge(user.badge)}<span>${escape(user.name)}</span></a>`));
  else {
    const enter = el('<button type="button" class="btn quiet" style="background:none">Sign in</button>'), join = el('<button type="button" class="btn solid">Create account</button>');
    enter.onclick = () => openAccount('', { signIn: true }); join.onclick = () => openAccount();
    nav.replaceChildren(enter, join);
  }
  if (sheet.open) { mine(idOf()); paint(); }
});
const hello = () => api('GET', 'me').then(({ user }) => { asked = true; setUser(user); return user; });
hello().catch(() => { asked = true; return null; }).then((user) => { if (!user) setUser(undefined); if (location.hash === '#sign-in') openAccount('', { signIn: true }); });

/* ---------- Start ---------- */

// #pool lights a game, #pool.today and #pool.nine open its leaderboards
function go() {
  const name = location.hash.slice(1), [game] = name.split('.'), id = name.endsWith('.today') ? 'today' : name;
  const wants = ids.includes(game) && name !== game && (id === 'today' || (boardOf(name) && !boardOf(name).date));
  if (wants) { openBoard(game, id); return; }
  linked = false;
  closeBoard();
  if (ids.includes(game)) show(game); else if (!open) show(ids[0]);
}
page.classList.add('arrive');
go();
for (const id of ids) ready[id] ||= prepare(id);
addEventListener('hashchange', go);
addEventListener('pageshow', (e) => { if (e.persisted) hello().catch(() => {}); });
