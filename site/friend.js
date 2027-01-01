// Playing with a friend: one of you sends a link, and the two browsers talk straight to each other from then on.
// PeerJS's public broker introduces them, then messages go over WebRTC. This file finds the friend and keeps the line
// open. Each game decides what is said.
//
// open(game, code, seat, id, on) gives { send, blast, stop }. seat 0 made the link, seat 1 followed it. Handlers:
//   up() the line opened, down() it dropped, message(m), status(kind) while it is closed:
//   'ready'   the host is reachable and waiting     'absent'  the host is not there
//   'blocked' both are there but cannot connect     'offline' the broker cannot be reached
//   'full'    someone else has the seat             'unsupported' this browser has no WebRTC
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const BEAT = 2500, SILENCE = 12000, PATIENCE = 14000;
const FAST = { negotiated: true, id: 99, ordered: false, maxRetransmits: 0 };

export const random = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (v) => LETTERS[v % LETTERS.length]).join('');
export const isCode = (s) => /^[a-z2-9]{12}$/.test(s);
export const newCode = () => random(12);

/* ---------- The link ---------- */

export const linkFor = (code) => `${location.origin + location.pathname}#join=${code}`;
/** The code in the address, when somebody came by a link. */
export const invited = () => (location.hash.match(/^#join=(.+)$/) || [])[1];
export const clearLink = () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); };
export const cleanName = (s, other = 'Friend') => { const n = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 14); return !n || /^you$/i.test(n) ? other : n; };
/** What to call a friend in the middle of a sentence. Somebody who left their name out arrives as 'Friend'. */
export const called = (friend) => (friend && friend !== 'Friend' ? friend : 'your friend');
/** The same at the start of one. */
export const capital = (s) => s[0].toUpperCase() + s.slice(1);

/** What a page remembers about its table, so that a reload comes back to it. */
export const memory = (key) => ({
  get() { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
  set(v) { try { if (v) sessionStorage.setItem(key, JSON.stringify(v)); else sessionStorage.removeItem(key); } catch { /* private mode */ } },
});

/** Copies the link in a field, and says so on the button. */
export async function copyLink(field, button) {
  try { await navigator.clipboard.writeText(field.value); }
  catch { // clipboard blocked: fall back to selecting it
    field.focus(); field.select();
    if (!document.execCommand('copy')) return;
  }
  if (button.dataset.label) return;
  button.dataset.label = button.textContent; button.textContent = 'Copied';
  setTimeout(() => { button.textContent = button.dataset.label; delete button.dataset.label; }, 1600);
}

/** What to tell the player while the line is closed. friend: their name, once they have been there. */
export const saying = (kind, friend) => ({
  ready: friend ? `Waiting for ${friend} to come back` : 'Waiting for your friend to join',
  absent: friend ? `Waiting for ${friend} to come back` : 'Your friend isn’t there yet. Keep this page open and you’ll connect when they are',
  blocked: 'Still trying. One of your networks may be blocking direct connections, so try another Wi-Fi or mobile data',
  offline: 'Can’t reach the internet. Trying again',
  full: 'Someone has already used this link. Ask for a new one',
  unsupported: 'This browser can’t connect to other players. Try a current version of Chrome, Edge, Firefox or Safari',
}[kind]);
/** Nothing more will come of it. */
export const hopeless = (kind) => kind === 'full' || kind === 'unsupported';

/* ---------- The line ---------- */

let loading;
const load = () => loading ||= window.Peer ? Promise.resolve() : new Promise((done, fail) => {
  const s = document.createElement('script');
  s.src = '/vendor/peerjs.min.js'; s.onload = done;
  s.onerror = () => { loading = null; s.remove(); fail(new Error('PeerJS did not load')); };
  document.head.append(s);
});

/** fast: also open a second channel for blast(), where late messages are dropped instead of holding up the next ones. */
export function open(game, code, seat, id, on, { fast = false } = {}) {
  let peer = null, line = null, born = 0, dialled = 0, heard = 0, closed = false;
  const say = (c, m) => { try { if (c && c.open) c.send(m); } catch { /* the heartbeat will notice */ } };
  const make = (name) => { const at = DEV ? window.broker : undefined; return name ? new Peer(name, at) : new Peer(at); };

  async function start() {
    if (closed) return;
    if (!window.RTCPeerConnection) { on.status('unsupported'); return; }
    born = Date.now();
    try { await load(); } catch { if (!closed) on.status('offline'); return; }
    if (closed) return;
    if (peer) peer.destroy();
    const p = peer = make(seat === 0 && `${game}-${code}`);
    p.on('open', () => { if (p !== peer) return; if (seat === 0) { if (!line) on.status('ready'); } else dial(); });
    p.on('connection', (c) => { if (p === peer && seat === 0) answer(c); else c.close(); });
    p.on('error', (e) => {
      if (p !== peer || line) return;
      if (e.type === 'peer-unavailable') { dialled = 0; on.status('absent'); }
      else if (e.type === 'browser-incompatible') on.status('unsupported');
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') on.status('offline');
    });
  }

  function dial() {
    if (line || closed) return;
    dialled = Date.now();
    const c = peer.connect(`${game}-${code}`, { serialization: 'json', reliable: true, metadata: { id } });
    if (c) attach(c);
  }

  // One guest at a time. The same guest coming back replaces their old line.
  function answer(c) {
    const who = c.metadata && c.metadata.id;
    if (line && line.who !== who) {
      c.on('open', () => { say(c, { t: 'full' }); setTimeout(() => c.close(), 800); });
      return;
    }
    c.who = who;
    attach(c);
  }

  function hear(c, m) {
    if (c !== line || !m || typeof m !== 'object') return;
    heard = Date.now();
    if (m.t === 'ping') return;
    if (m.t === 'full') { stop(); on.status('full'); return; }
    on.message(m);
  }

  function attach(c) {
    c.on('open', () => {
      if (closed) { c.close(); return; }
      const old = line;
      line = c; heard = Date.now();
      if (old && old !== c) { old.close(); on.down(); }
      if (fast) {
        try {
          c.fast = c.peerConnection.createDataChannel('fast', FAST);
          c.fast.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } hear(c, m); };
        } catch { /* blast() falls back to the ordinary channel */ }
      }
      on.up();
    });
    c.on('data', (m) => hear(c, m));
    c.on('close', () => drop(c));
    c.on('error', () => drop(c));
  }
  function drop(c) {
    if (c !== line || closed) return;
    line = null; dialled = 0;
    c.close(); on.down();
  }

  // Everything that can fail is retried from here.
  function tick() {
    if (closed) return;
    if (!peer) { if (Date.now() - born > BEAT * 2) start(); return; }
    if (line) {
      say(line, { t: 'ping' });
      if (Date.now() - heard > SILENCE) drop(line);
    }
    if (peer.destroyed) { if (!line) start(); }
    else if (peer.disconnected) { try { peer.reconnect(); } catch { /* next tick */ } }
    else if (!line && !peer.open && Date.now() - born > PATIENCE) start();
    else if (!line && seat === 1 && peer.open) {
      if (!dialled) dial();
      else if (Date.now() - dialled > PATIENCE) { on.status('blocked'); dial(); }
    }
  }
  const timer = setInterval(tick, BEAT);
  const wake = () => { if (!document.hidden) tick(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake);

  function stop() {
    if (closed) return;
    closed = true; clearInterval(timer);
    document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake);
    setTimeout(() => peer && peer.destroy(), 400); // let a last message out
  }
  /** For what is out of date a moment later: sent at once, and lost if it gets lost. */
  function blast(m) {
    const f = line && line.fast;
    if (!f || f.readyState !== 'open') say(line, m);
    else if (f.bufferedAmount < 65536) try { f.send(JSON.stringify(m)); } catch { /* the next one goes */ }
  }
  start();
  return { send: (m) => say(line, m), blast, stop };
}
