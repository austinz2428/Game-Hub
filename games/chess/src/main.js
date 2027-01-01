import '@fontsource-variable/gabarito/wght.css';
import '@fontsource/kalam/latin-400.css';
import './style.css';
import * as THREE from 'three';
import { buildWorld, BOARD_Y } from './world.js';
import { SQ, HEIGHT } from './pieces.js';
import { Game, F, R, SIDES, name } from './game.js';
import { think, uci } from './engine.js';
import { LEVELS, dailyText } from '../../../shared/boards.js';
import { newSeed } from '../../../shared/random.js';
import * as Hub from '../../../site/hub.js';
import { vec as V, loadModels } from './avatar.js';
import { CAST } from './cast.js';
import { sfx, unlock, muted, setMuted } from './sound.js';
import { Table, arriving, copyLink, forget, invited, newCode } from './table.js';

const $ = s => document.querySelector(s), calm = matchMedia('(prefers-reduced-motion: reduce)');
await Hub.connect('chess');
const read1 = k => { try { return JSON.parse(localStorage[k] || 'null'); } catch { return null; } };
const keep = (k, v) => { const s = JSON.stringify(v); if (localStorage[k] !== s) { localStorage[k] = s; Hub.changed(); } };
const cfg = { mode: 'cpu', me: 'cairn', level: 'easy', side: 'w', ...read1('atb') }; if (/^chess\./.test(Hub.wanted)) { cfg.mode = 'cpu'; if (LEVELS[Hub.wanted.slice(6)]) cfg.level = Hub.wanted.slice(6); } if (!CAST[cfg.me]) cfg.me = 'cairn'; delete cfg.foe;
const foe = () => cfg.me === 'cairn' ? 'duska' : 'cairn'; // two characters, so the other one always sits opposite
await Promise.all(['600 40px "Gabarito Variable"', '400 40px Kalam'].map(f => document.fonts.load(f, 'Aa1'))).catch(() => {});

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('#scene'), antialias: true, powerPreference: 'high-performance' }); }
catch { $('#loading').textContent = 'This game needs WebGL. Turn on hardware acceleration in your browser settings, then reload.'; throw new Error('No WebGL'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .03, 14), world = buildWorld(scene);
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(world.env, .03).texture; scene.environmentIntensity = .42; }

await loadModels();
const game = new Game(scene, world, { status, turn: onTurn, moved, over: showResult, promote, played: id => T?.played(id) });

$('#me div').innerHTML = Object.values(CAST).map(c => `<label title="${c.name}"><input type="radio" name="me" value="${c.id}"><span><img src="${c.pic}" alt="${c.name}"></span></label>`).join('');

// ---- cameras -----------------------------------------------------------------------------
let view = 'seat', seat = 0, camT = 1, menuOpen = true, look = { yaw: 0, pitch: 0 }, orbit = { a: .9, r: 0 }, shift = 0;
const camPos = V(0, .6, 1), camLook = V(0, 0, 0), par = { x: 0, y: 0 };
const portrait = () => camera.aspect < .95;
function wanted() {
  const s = seat ? -1 : 1, p = portrait(), k = p ? Math.min(1, (.95 - camera.aspect) / .5) : 0;
  if (view === 'above') return { p: V(0, .86 + k * .42, s * .13), l: V(0, 0, s * .02), f: 50 };
  if (view === 'side') { const a = orbit.a * (seat ? -1 : 1) + (seat ? Math.PI : 0), r = 1.32 + k * .75; return { p: V(Math.sin(a) * r, .62 + look.pitch * -.8 + k * .2, Math.cos(a) * r), l: V(0, .13, 0), f: 48 }; }
  const eye = V(par.x * .03, .505 + k * .1, s * (.645 + k * .2)), pit = -.465 + look.pitch + par.y * .03 - k * .04, yw = look.yaw - par.x * .035, d = V(-Math.sin(yw) * Math.cos(pit) * s, Math.sin(pit), -Math.cos(yw) * Math.cos(pit) * s); eye.x *= s;
  return { p: eye, l: eye.clone().add(d), f: 64 + k * 14 };
}
let from = null;
function fly(dur = calm.matches ? 0 : .95) { from = { p: camera.position.clone(), q: camera.quaternion.clone(), f: camera.fov, t: 0, dur }; }
const tmp = new THREE.PerspectiveCamera();
function moveCamera(dt) {
  const w = wanted(); tmp.position.copy(w.p); tmp.lookAt(w.l); let f = w.f;
  if (from) { from.t += dt; const u = from.dur ? Math.min(1, from.t / from.dur) : 1, e = u * u * (3 - 2 * u); const p = from.p.clone().lerp(w.p, e); // swing round the table, not through it
    const cross = Math.abs(from.p.z - w.p.z) > .9; if (cross) { p.x += Math.sin(e * Math.PI) * .95; p.y += Math.sin(e * Math.PI) * .25; } tmp.position.copy(p); if (cross) { tmp.lookAt(0, .1, 0); const g = tmp.quaternion.clone(), b = new THREE.PerspectiveCamera(); b.position.copy(w.p); b.lookAt(w.l); tmp.quaternion.copy(e < .5 ? from.q.clone().slerp(g, Math.min(1, e * 4)) : g.slerp(b.quaternion, Math.max(0, e * 4 - 3))); } else tmp.quaternion.copy(from.q.clone().slerp(tmp.quaternion, e)); f = from.f + (w.f - from.f) * e; if (u >= 1) from = null; }
  camera.position.copy(tmp.position); camera.quaternion.copy(tmp.quaternion); camera.fov = f;
  shift += ((menuOpen && !document.body.classList.contains('joining') ? 1 : 0) - shift) * (1 - Math.exp(-dt * (calm.matches ? 99 : 6))); const W = innerWidth, H = innerHeight, m = $('#menu').getBoundingClientRect();
  if (shift > .002) portrait() ? camera.setViewOffset(W, H, 0, shift * H * .13, W, H) : camera.setViewOffset(W, H, -shift * (m.width || 440) / 2, 0, W, H); else camera.clearViewOffset();
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  for (const a of game.av) if (a) a.back = portrait() ? .4 : 0; // the phone camera sits further back, so keep the cut ends of your arms behind it
  game.av.forEach(a => a && a.visibleHead(a.neck.getWorldPosition(new THREE.Vector3()).add(V(0, .14, 0)).distanceTo(camera.position) > (view === 'seat' ? .6 : .34)));
}
function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * quality); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; }
let quality = 1; addEventListener('resize', resize);

// ---- pointer and keys --------------------------------------------------------------------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(V(0, 1, 0), -BOARD_Y), hitV = new THREE.Vector3(); let ptr = null, keySq = null, down = null;
function aim(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); par.x += (ndc.x - par.x) * .2; par.y += (ndc.y - par.y) * .2; ray.setFromCamera(ndc, camera); keySq = null;
  const held = game.held, y = held ? BOARD_Y + .02 : BOARD_Y; plane.constant = -y; const p = ray.ray.intersectPlane(plane, hitV); ptr = p && Math.abs(p.x) < SQ * 4.6 && Math.abs(p.z) < SQ * 4.6 ? p.clone() : null;
  plane.constant = -BOARD_Y; const q = ray.ray.intersectPlane(plane, new THREE.Vector3()); // the hand carries above the board, but squares are chosen on its surface
  let s = null; if (q && Math.abs(q.x) < SQ * 4 && Math.abs(q.z) < SQ * 4) s = Math.floor(q.x / SQ + 4) + 16 * Math.floor(4 - q.z / SQ);
  // A piece in front of a square wins, unless you are holding something that can go to the square itself.
  const body = pieceUnder(held?.p); if (held) { if (!game.legalTo(s) && body != null && game.legalTo(body)) s = body; } else if (body != null && !(!game.movable(body) && game.movable(s))) s = body;
  return s;
}
function pieceUnder(skip) {
  let best = null, bd = 1e9; const o = ray.ray.origin, d = ray.ray.direction, a = d.x * d.x + d.z * d.z;
  for (const p of game.pieces) { if (p.off || p === skip || p.held) continue; const c = p.mesh.position, H = HEIGHT[p.k], x = o.x - c.x, z = o.z - c.z;
    for (const [r, y0, y1] of [[.0185, 0, H * .3], [.0125, H * .3, H]]) { const b = x * d.x + z * d.z, q = b * b - a * (x * x + z * z - r * r); if (q < 0) continue; const t = (-b - Math.sqrt(q)) / a, y = o.y + d.y * t - c.y; if (t > 0 && t < bd && y > y0 - .002 && y < y1) { bd = t; best = p.sq; } } }
  return best;
}
const cv = $('#scene');
cv.addEventListener('pointermove', e => {
  if (menuOpen) { aim(e); ptr = null; return; }
  if (down?.look) { const dx = e.clientX - down.x, dy = e.clientY - down.y; down.x = e.clientX; down.y = e.clientY; if (view === 'side') { orbit.a -= dx * .006; look.pitch = THREE.MathUtils.clamp(look.pitch - dy * .002, -.5, .5); } else { look.yaw = THREE.MathUtils.clamp(look.yaw + dx * .0032, -1.7, 1.7); look.pitch = THREE.MathUtils.clamp(look.pitch + dy * .0032, -.55, .85); } ptr = null; return; }
  const s = aim(e); game.setCursor(s); if (down && s !== down.s) down.moved = true;
  cv.style.cursor = game.canAct() && (game.held ? game.legalTo(s) : s != null && game.on_(s)?.side === game.pos.turn) ? 'pointer' : 'default';
});
cv.addEventListener('pointerdown', e => {
  unlock(); if (menuOpen) return; cv.setPointerCapture(e.pointerId); const s = aim(e); game.setCursor(s);
  if (e.button === 0 && game.canAct()) {
    if (game.held) { if (game.legalTo(s)) { game.place(s); down = null; return; } const other = s != null && s !== game.held.s && game.on_(s)?.side === game.pos.turn; if (other || s === game.held.s || s == null) { const swap = other && game.letGo().then(() => game.pick(s)); down = swap ? { s, moved: false } : null; return; } nope(); return; }
    if (s != null && game.pick(s)) { down = { s, moved: false }; return; }
  }
  if (e.button === 0 || e.button === 2) { down = { look: true, x: e.clientX, y: e.clientY }; cv.style.cursor = 'grabbing'; }
});
cv.addEventListener('pointerup', e => { const d = down; down = null; if (!d) return; if (d.look) { cv.style.cursor = 'default'; return; } if (game.held && d.moved) { const s = aim(e); if (game.legalTo(s)) game.place(s); else if (s !== d.s) game.letGo(); } if (e.pointerType === 'touch' && !game.held) { ptr = null; game.setCursor(null); } });
cv.addEventListener('pointercancel', () => { down = null; game.letGo(); });
cv.addEventListener('pointerleave', () => { if (!down) { ptr = null; if (keySq == null) game.setCursor(null); } });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('dblclick', () => { if (!game.held) look = { yaw: 0, pitch: 0 }; });
cv.addEventListener('wheel', e => { if (menuOpen) return; if (e.deltaY < 0 && view === 'seat') setView('above'); else if (e.deltaY > 0 && view === 'above') setView('seat'); }, { passive: true });
function nope() { say('That piece can’t go there', 1400); }
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') { if (menuOpen) { if (started) openMenu(false); } else if (game.held) game.letGo(); else menu(); e.preventDefault(); return; }
  if (menuOpen) return; const emo = { 1: 'wave', 2: 'thumb', 3: 'clap', 4: 'five' }[e.key]; if (emo) return emote(emo); const k = e.key.toLowerCase(); if (k === 'v') return cycle(); if (k === 'u') return undo(); if (k === 'm') return mute();
  const arrow = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key], onBtn = document.activeElement?.tagName === 'BUTTON';
  if (arrow) { e.preventDefault(); unlock(); const s = seat ? -1 : 1, c = keySq ?? game.cursor ?? (seat ? 0x64 : 0x14), f = Math.min(7, Math.max(0, F(c) + arrow[0] * s)), r = Math.min(7, Math.max(0, R(c) + arrow[1] * s)); keySq = keySq == null && game.cursor == null ? c : f + r * 16; game.setCursor(keySq); ptr = V((F(keySq) - 3.5) * SQ, BOARD_Y, (3.5 - R(keySq)) * SQ); const p = game.on_(keySq); $('#live').textContent = name(keySq) + (p ? ` ${SIDES[p.side]} ${NAMES[p.k]}` : ''); if (onBtn) document.activeElement.blur(); }
  if ((e.key === 'Enter' || e.key === ' ') && keySq != null && !onBtn) { e.preventDefault(); if (!game.canAct()) return; if (game.held) { if (game.legalTo(keySq)) game.place(keySq); else if (keySq === game.held.s) game.letGo(); else nope(); } else game.pick(keySq); }
});
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

// ---- heads-up display --------------------------------------------------------------------
let sayT; function say(t, ms) { const el = $('#status'); el.textContent = t; clearTimeout(sayT); if (ms) sayT = setTimeout(status, ms); }
function status() {
  if (!game.av[0]) return; const t = game.pos.turn, chk = game.pos.inCheck(), nm = i => game.names[i], two = game.control[0] === game.control[1]; let s = '';
  if (game.phase === 'play') { if (game.human()) s = (two ? `${nm(t)} to move` : 'Your move') + (chk ? '. You’re in check' : ''); else s = chk ? `${nm(t)} is in check` : `${nm(t)} is thinking`; }
  remember(); clearTimeout(sayT); $('#status').textContent = s; $('#undo').disabled = !game.canUndo(); $('#status').dataset.side = t; title();
  document.querySelectorAll('.plate').forEach((p, i) => p.classList.toggle('thinking', game.phase === 'play' && !game.human(i) && t === i));
}
function onTurn() { if (now?.mode === 'friend' && !menuOpen && seat !== game.pos.turn) { game.you = seat = game.pos.turn; look = { yaw: 0, pitch: 0 }; game.av[seat ^ 1].hands.forEach(h => game.av[seat ^ 1].rest(h)); if (view === 'seat' || view === 'above') fly(1.25); } status(); }
function moved(san, side) { remember(); const el = $('#last'); el.textContent = san; el.dataset.side = side; el.hidden = false; if (!calm.matches) el.animate([{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' }); $('#live').textContent = `${game.names[side]} played ${san}`; }
function promote(side) { return new Promise(res => { const d = $('#promo'); d.returnValue = ''; d.onclose = () => res(+d.returnValue || 0); d.showModal(); }); }
function showResult(r) {
  if (menuOpen) return; const cpu = game.control.indexOf('cpu') >= 0 && game.control.includes('human'), w = r.winner; $('#resultTitle').textContent = w < 0 ? 'Draw' : (cpu || T) && game.human(w) ? 'You win' : `${game.names[w]} wins`;
  const won = cpu && w >= 0 && game.human(w), n = won ? game.sans.filter((_, i) => i >= game.base && i % 2 === w).length : Math.ceil(game.sans.length / 2); $('#resultWhy').textContent = `${r.why}, ${n} ${n === 1 ? 'move' : 'moves'}`; $('#result').hidden = false; $('#again').focus({ preventScroll: true }); $('#live').textContent = $('#resultTitle').textContent + '. ' + r.why; $('#change').textContent = T ? 'Leave game' : 'Change players'; title(); if (T) { news(); return; } $('#again').disabled = false; $('#again').textContent = 'Play again';
  if (now.sent) return; now.sent = true; const line = $('#hub'); line.hidden = !now.run; if (line.hidden) return;
  if (now.undone) line.textContent = 'You used Undo, so this game isn’t on the leaderboards.'; else Hub.report(line, now.run, { side: now.you, moves: game.moves() });
}
function undo() {
  if (!game.canUndo()) return; if (now.run?.ticket && !now.undone && !now.warned && Hub.currentUser()) { now.warned = true; say('Press Undo again to take it back. This game then won’t count for the leaderboards.', 5000); return; }
  const n = game.hist.length; $('#result').hidden = true; game.undo(); if (game.hist.length < n) { now.undone = true; now.sent = false; remember(); }
}
function emote(k) { unlock(); const s = now?.mode === 'watch' ? 0 : seat, a = game.av[s]; if (T && !a.emoting && !a.hands[0].busy && !game.held) T.gesture(k); game.emote(s, k); }
const VIEWS = { seat: 'From your seat', above: 'From above', side: 'From the side' };
function setView(v) { if (v === view) return; view = v; look = { yaw: 0, pitch: 0 }; if (v === 'side') orbit.a = .95; $('#viewName').textContent = VIEWS[v]; fly(.6); }
const cycle = () => setView({ seat: 'above', above: 'side', side: 'seat' }[view]);
function mute() { setMuted(!muted); $('#mute').setAttribute('aria-pressed', muted); $('#mute').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); }

// ---- menu --------------------------------------------------------------------------------
let started = false, now = null, starting = false; // now: the game on the table
/** Writes the game down after every move, so that it can be picked up again, here or on another device. */
function remember() { if (now && !T) { const { mode, me, level, you, seed, run, today, undone } = now; keep('atb.game', game.phase === 'play' && mode !== 'watch' ? { mode, me, level, you, seed, run, today, undone, base: game.base, moves: game.moves() } : false); } }
function ways() { // what to play besides a new game
  const g = !now && read1('atb.game'), n = g && Math.floor(g.moves.length / 2) + 1; $('#resume').hidden = !g;
  if (g) $('#resume span').textContent = g.mode === 'friend' ? `Move ${n}, two players` : `Move ${n} against the ${g.level} computer`;
  $('#today span').textContent = dailyText('chess');
}
function openMenu(o) { menuOpen = o; if (o) { game.letGo(); $('#result').hidden = true; ptr = null; game.setCursor(null); } document.body.classList.toggle('menu', o); $('#menu').inert = !o; $('#hud').inert = o; $('#close').hidden = !started; if (o) { $('#menu').scrollTop = 0; ways(); } else if (game.phase === 'over') game.on.over(game.over); else if (started) onTurn(); }
function read() {
  const f = new FormData($('#menu')); for (const k of ['mode', 'me', 'level', 'side']) cfg[k] = f.get(k) || cfg[k]; cfg.nick = f.get('nick');
  $('#meName').textContent = CAST[cfg.me].name;
  keep('atb', cfg); if (cfg.mode === 'cpu') Hub.prepare(`chess.${cfg.level}`); const you = cfg.mode === 'cpu' || cfg.mode === 'online'; $('#meLabel').textContent = you ? 'Play as' : 'White pieces'; $('#levelRow').hidden = cfg.mode === 'friend' || cfg.mode === 'online'; $('#sideRow').hidden = !you; $('#nickRow').hidden = cfg.mode !== 'online'; $('#menu .big').textContent = cfg.mode === 'online' ? 'Create invite link' : 'Start game'; $('#menu').dataset.mode = cfg.mode; }
function preview() { // seat the chosen avatars behind the menu; only before a game is under way
  if (started && game.phase === 'play' && game.hist.length) return; const s = (cfg.mode === 'cpu' || cfg.mode === 'online') && cfg.side === 'b' ? 1 : 0; game.gen++; game.tweens = []; game.ask = null; game.phase = 'idle'; game.busy = false; game.you = s; seat = s; game.cast(s ? [foe(), cfg.me] : [cfg.me, foe()]); for (const a of game.av) { a.emoting = false; a.hands.forEach(h => { h.locked = false; a.rest(h); }); a.mood('calm'); }
}
function fill() { $('#menu [name=nick]').value = cfg.nick ??= Hub.currentUser()?.name?.slice(0, 14) ?? ''; for (const [k, v] of Object.entries(cfg)) { if (k === 'nick') continue; const i = document.querySelector(`#menu input[name=${k}][value=${v}]`); if (i) i.checked = true; } } fill();
$('#menu').addEventListener('change', e => { const was = seat; read(); unlock(); preview(); if (seat !== was) fly(1.1); if (game.phase === 'idle' && e.target.name === 'me') { const s = seat ^ 1; game.wait(.12).then(() => game.emote(s, 'wave', false)); } });
$('#menu').addEventListener('submit', e => { e.preventDefault(); if (cfg.mode === 'online') invite(); else start(false); });
async function start(today) {
  if (starting) return; unlock(); read(); starting = true; const mode = today ? 'cpu' : cfg.mode, board = today ? Hub.todays('chess') : mode === 'cpu' ? `chess.${cfg.level}` : null;
  const run = board && await Hub.take(board), { level = cfg.level, seed = newSeed(), side, opening = [], name } = run?.setup || {}; starting = false;
  begin({ mode, me: cfg.me, level, seed, run, today, you: side ?? (mode !== 'cpu' ? 0 : cfg.side === 'b' ? 1 : cfg.side === 'r' ? +(Math.random() < .5) : 0), moves: opening, base: opening.length });
  if (name) say(`You take over from ${name}`, 3200); if (board) Hub.prepare(board);
}
function begin(g) {
  now = g; const s = g.you, was = seat, foe = g.me === 'cairn' ? 'duska' : 'cairn'; seat = s; game.you = s; $('#result').hidden = $('#hub').hidden = $('#last').hidden = true;
  started = true; menuOpen = false; const v = g.mode === 'watch' ? 'side' : 'seat'; if (v !== view || was !== s) { view = v; $('#viewName').textContent = VIEWS[v]; orbit.a = .95; fly(1.1); } look = { yaw: 0, pitch: 0 }; document.body.dataset.mode = g.mode;
  game.start({ ids: g.cast || (s && g.mode === 'cpu' ? [foe, g.me] : [g.me, foe]), names: g.names, level: g.level, seed: g.seed, moves: g.moves, base: g.base, control: g.mode === 'online' ? (s ? ['remote', 'human'] : ['human', 'remote']) : g.mode === 'cpu' ? (s ? ['cpu', 'human'] : ['human', 'cpu']) : g.mode === 'friend' ? ['human', 'human'] : ['cpu', 'cpu'], you: s }); openMenu(false);
  if (g.mode === 'cpu') game.wait(.3).then(() => game.emote(s ^ 1, 'wave', false)); cv.focus?.();
}

// ---- playing with a friend far away (see table.js) ----------------------------------------
let T = null; // the table you share
const box = id => $('#' + id), show = id => { for (const d of document.querySelectorAll('dialog.card')) if (d.id !== id && d.open) d.close(); if (id && !box(id).open) box(id).showModal(); };
function title() { document.title = T && game.phase === 'play' && T.game && game.pos.turn === T.you ? 'Your move' : 'Across the board'; }
const menu = () => { if (!T) { openMenu(true); return; } box('tableT').textContent = `Game with ${T.them}`; box('resign').hidden = game.phase !== 'play'; show('table'); };
function sit(where) { T = new Table({ ...where, nick: cfg.nick, me: cfg.me, side: cfg.side }, at); for (const i of document.querySelectorAll('.link input')) { i.value = T.link; i.onfocus = () => i.select(); } if (T.game) at.begin(T.game); at.line(); }
function invite() { unlock(); sit({ seat: 0, code: newCode() }); box('invite').querySelector('.copy').focus(); }
const at = {
  line() {
    if (T.dead) { const why = T.state; T.stop(); lay('Can’t connect', why); return; } const up = T.up, him = T.them, say = (id, t) => { box(id).querySelector('.state').textContent = t; };
    if (!T.game) {
      if (!T.seat) { say('invite', up ? 'Your friend has opened the link' : T.state); show('invite'); return; }
      document.body.classList.add('joining'); box('joinT').textContent = up && him !== 'your friend' ? `${him} wants to play chess` : 'Play chess with a friend'; const s = T.asked; say('join', !up ? T.state : T.sat ? `Waiting for ${him}` : s === 'w' ? 'You’ll play black' : s === 'b' ? 'You’ll play white' : 'Who plays white is random'); box('joinForm').hidden = !up || T.sat; if (!box('join').open) { box('joinForm').querySelector('input').value = cfg.nick; show('join'); } if (!box('joinForm').hidden && !box('joinForm').contains(document.activeElement)) box('joinForm').querySelector('input').focus(); return;
    }
    if (up && (!T.seat || T.sat)) { if (box('lost').open || box('invite').open || box('join').open) show(null); news(); return; }
    box('lostT').textContent = `Reconnecting to ${him}`; say('lost', T.state); box('lostLink').hidden = !!T.seat; show('lost');
  },
  begin(g) { show(null); document.body.classList.remove('menu', 'joining'); begin({ mode: 'online', me: g.cast[T.you], you: T.you, cast: g.cast, names: T.names, moves: [...g.moves], base: 0 }); if (g.gone !== undefined) at.over(g.gone); title(); },
  move(id, ply) { if (!game.hear(id, ply)) return false; if (document.hidden) document.title = 'Your move'; return true; },
  gesture(kind) { game.emote(T.you ^ 1, kind, false); },
  over(side) { if (box('promo').open) box('promo').close(); game.quit(side ^ 1, side === T.you ? 'You resigned' : `${T.Them} resigned`); },
  again: () => news(),
  left() { lay(`${T.Them} left`, ''); },
};
/** what your friend thinks of another game */
function news() {
  if (!T?.game || $('#result').hidden) return; const own = T.again[T.seat], line = $('#hub'), b = $('#again'); b.disabled = own; b.textContent = own ? `Waiting for ${T.them}` : 'Play again'; line.hidden = own || !T.again[1 - T.seat]; line.textContent = `${T.Them} wants to play again`;
}
/** put the game away and go back to the menu, with a few words about why if it wasn't your idea */
function lay(heading, text) {
  T = null; now = null; started = false; document.body.classList.remove('joining'); game.clear(); title(); document.body.dataset.mode = ''; if (view !== 'seat') setView('seat'); $('#last').hidden = true; preview(); openMenu(true); fly(.9);
  if (!heading) { show(null); return; } box('noticeT').textContent = heading; const p = box('notice').querySelector('p'); p.textContent = text; p.hidden = !text; show('notice');
}
function leave() { T.leave(); lay(); }
box('cancelInvite').onclick = box('cancelJoin').onclick = box('lostLeave').onclick = box('leave').onclick = leave; box('tableBack').onclick = () => show(null); box('noticeOk').onclick = () => { forget(); show(null); }; box('resign').onclick = () => { show(null); T.resign(); };
box('joinForm').onsubmit = e => { e.preventDefault(); unlock(); cfg.nick = $('#menu [name=nick]').value = e.target.querySelector('input').value; keep('atb', cfg); T.sit(cfg.nick); at.line(); };
for (const d of document.querySelectorAll('dialog.card')) { d.addEventListener('cancel', e => { if (d.id === 'invite') leave(); else if (d.id !== 'table' && d.id !== 'notice') e.preventDefault(); }); for (const b of d.querySelectorAll('.copy')) b.onclick = () => copyLink(b.parentNode.querySelector('input'), b); for (const b of d.querySelectorAll('.share')) { b.hidden = !navigator.share; b.onclick = () => navigator.share({ title: 'Across the board', text: 'Play chess with me', url: T.link }).catch(() => {}); } }
addEventListener('hashchange', () => { if (invited() && invited() !== T?.code) location.reload(); });

$('#resume').onclick = () => { const g = read1('atb.game'); if (!g) return; unlock(); Object.assign(cfg, { mode: g.mode, me: g.me, level: g.today ? cfg.level : g.level }); fill(); read(); begin(g); };
$('#today').onclick = () => start(true); addEventListener('hub:progress', ways);
$('#close').onclick = () => openMenu(false); $('#open').onclick = menu; $('#undo').onclick = undo; $('#view').onclick = cycle; $('#mute').onclick = mute; $('#again').onclick = () => T ? T.more() : start(now.today); $('#change').onclick = () => T ? leave() : openMenu(true); if (muted) { setMuted(false); mute(); }
$('#emotes').onclick = e => { const b = e.target.closest('button'); if (b) emote(b.dataset.e); };

// ---- name plates float over heads ----------------------------------------------------------
const plates = [...document.querySelectorAll('.plate')], pv = new THREE.Vector3();
function placePlates() { plates.forEach((el, i) => { const a = game.av[i], show = a && a.neck.visible && !document.querySelector('dialog[open]'); if (show) { pv.copy(a.headTop()).project(camera); } const vis = show && pv.z < 1 && Math.abs(pv.x) < 1.1 && Math.abs(pv.y) < 1.2; el.style.visibility = vis ? 'visible' : 'hidden'; if (!vis) return; const nm = game.phase !== 'idle' && game.names?.[i] || a.def.name; if (el.dataset.id !== nm) { el.dataset.id = nm; el.firstElementChild.textContent = nm; } const y = Math.max(44, (1 - pv.y) / 2 * innerHeight); el.style.transform = `translate(${((pv.x + 1) / 2 * innerWidth).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; }); }

// ---- loop --------------------------------------------------------------------------------
read(); preview(); resize(); openMenu(true); camera.position.copy(wanted().p); shift = 1;
let slow = 0, t0 = performance.now(), manual = false;
function step(dt) { if (view === 'side' && now?.mode === 'watch' && !calm.matches && !down) orbit.a += dt * .035; moveCamera(dt); game.update(dt, menuOpen ? null : ptr, menuOpen || view === 'seat' ? camera.position : null); placePlates(); }
function frame(t) { requestAnimationFrame(frame); const raw = (t - t0) / 1000; t0 = t; if (manual) return; step(Math.min(.05, Math.max(.001, raw))); renderer.render(scene, camera);
  if (raw > .03 && raw < .5) { if (++slow > 90 && quality > .55) { quality -= .2; slow = 0; resize(); } } else slow = Math.max(0, slow - .5); }
document.body.classList.add('ready'); requestAnimationFrame(frame);
if (Hub.daily) start(true); else { const came = arriving(); if (came?.bad) lay('This link is incomplete', 'Ask your friend to send it again'); else if (came) sit(came); }
if (DEV) window.dev = { think, uci, game, get T() { return T; }, camera, scene, renderer, V, THREE, look, set manual(v) { manual = v; }, step(n, dt = 1 / 60, draw = true) { for (let i = 0; i < n; i++) step(dt); if (draw) renderer.render(scene, camera); }, setView, get seat() { return seat; } };
