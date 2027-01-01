// Boot, match lifecycle and the frame loop.
import * as THREE from 'three-r188';
import { Gfx } from './gfx.js'; import { Stage } from './stage.js'; import { loadPeople, teamTextures, Person, moved } from './people.js'; import { TEAMS, shapeOf, dress } from './teams.js'; import { Match, DT, L, W, lerp } from './sim.js';
import { Input, DEFAULT_KEYS } from './input.js'; import { Director, calm } from './director.js'; import { Audio } from './audio.js'; import { Hud, Menus, Touch } from './ui.js'; import { newCup, nextTie, record, restore } from './cup.js'; import { Friends, arriving, forget, invited, newCode } from './friends.js';
import { setupFor } from '../../../shared/boards.js'; import { MatchLog } from '../../../shared/log.js'; import * as Hub from '../../../site/hub.js';
const load = document.getElementById('load'), prog = v => load.style.setProperty('--p', v), KEY = 'matchday.v1', HERE = 'matchday.here', OWN = ['quality', 'volume']; // picture quality and sound stay with the computer, the rest goes with the player
const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } }, keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: settings last for the visit */ } }; const save = () => { const o = Object.entries(opts), own = ([k]) => OWN.includes(k); keep(HERE, Object.fromEntries(o.filter(own))); keep(KEY, Object.fromEntries(o.filter(e => !own(e)))); Hub.changed(); };
const opts = {}, recall = () => { for (const k in opts) delete opts[k]; Object.assign(opts, { home: 'rav', away: 'mar', side: 'home', difficulty: 'pro', minutes: '4', quality: 'auto', camera: 'standard', volume: .7, replays: true, hints: true, keys: {} }, read(KEY), read(HERE)); if (!Object.hasOwn(TEAMS, opts.home) || !Object.hasOwn(TEAMS, opts.away) || opts.home === opts.away) { opts.home = 'rav'; opts.away = 'mar'; } opts.cup = opts.cup ? restore(opts.cup, TEAMS) : null; };
prog(.04); await Hub.connect('football'); recall(); if (/^football\./.test(Hub.wanted)) { const level = Hub.wanted.slice(9); if (['amateur', 'pro', 'legend'].includes(level)) { opts.difficulty = level; opts.minutes = '4'; } if (opts.side === 'watch') opts.side = 'home'; }
let fix = null, today = null, F = null; const now = () => F?.fixture || today || fix || opts; // F: the table you share with a friend (friends.js), today: the daily match, fix: the cup tie being played, all with {home, away}; otherwise the match set up on the main menu
let run = null, sheet = null, asking = false, stale = false; const board = () => today ? Hub.todays('football') : fix ? 'football.wins' : opts.side === 'watch' ? null : opts.minutes === '4' ? 'football.' + opts.difficulty : 'football.wins', ahead = () => { const id = board(); if (id) Hub.prepare(id); }; // a match that counts comes from the hub, and what you do in it is written down so that the server can play it again
const coarse = matchMedia('(pointer: coarse)').matches, tier = () => opts.quality === 'auto' ? (coarse ? 'low' : 'high') : opts.quality;
let gfx, stage, hud, menus, touch, input, audio, M = null, D = null, people = [], refP = null, mode = 'boot', acc = 0, last = 0, cast = [], builtFor = '', castT = 0, hurry = 0;
const v3 = new THREE.Vector3(), angl = (a, b, k) => { let d = b - a; d -= Math.round(d / 6.28318530718) * 6.28318530718; return a + d * k; };

// ---------------------------------------------------------------- textures and kits
const texCache = new Map(); function textures(t0) { const kit = t0.kit, k = t0.id + kit + t0.gk.shirt; let t = texCache.get(k); if (t) { texCache.delete(k); } else t = teamTextures(t0, kit); texCache.set(k, t); while (texCache.size > 4) { const [o, q] = texCache.entries().next().value; for (const x of Object.values(q)) x.dispose(); texCache.delete(o); } return t; }
const pair = () => dress(TEAMS[now().home], TEAMS[now().away]);
const refOf = ([c, d]) => ({ id: 'none', name: 'Referee', sponsor: '', players: [{ num: '', name: '', pos: 'REF' }], kit: 'home', home: { shirt: c, trim: d, accent: d, shorts: '#15181f', socks: '#15181f', num: d, style: 'plain' }, gk: { shirt: '#15181f', trim: '#15181f', accent: '#15181f', shorts: '#15181f', socks: '#15181f', num: '#15181f', style: 'plain' } }), refTex = {};
const world = () => { const k = now().home + now().away; if (builtFor === k) return; builtFor = k; const f = pair(); stage.build(f.home, f.away, gfx.q.crowd); };
function clear() { for (const p of [...people, ...cast, refP]) p?.dispose(); people = []; cast = []; refP = null; }

// ---------------------------------------------------------------- menu: three players from each club, walked out under the lights
function showcase(all = true) {
  for (const p of cast) p.dispose(); cast = []; const f = pair(); for (const [i, t] of [f.home, f.away].entries()) { if (F && i !== F.seat && !F.friend) continue; const tx = textures(t), s = i ? 1 : -1; [[9, 1.75, 1.0], [5, 2.75, -.5], [t.formation === '433' ? 7 : 5 + 1, 3.75, -1.5]].forEach(([k, x, z], j) => { const p = new Person({ player: t.players[k], head: t.players[k].head, tex: tx, cell: k, gk: false }); p.at = [s * x, z, s * -.32 + (i ? .05 : -.05) * j]; p.idleT = j * 1.7 + i; gfx.scene.add(p.g); cast.push(p); }); }
  castT = 0;
}
let pvT; const preview = () => { showcase(); clearTimeout(pvT); pvT = setTimeout(() => { if (mode === 'menu') world(); }, 450); };
function toMenu(screen = 'menu') { mode = 'menu'; today = run = null; if (stale) { stale = false; recall(); menus.build(); } ahead(); clear(); M = D = null; hud.el.hidden = true; touch.show(false); input.live = false; gfx.fade = 0; stage.ledGoal = 0; stage.mk.visible = stage.mk2.visible = stage.mk3.visible = stage.ld.visible = false; stage.ldA = 0; stage.party(null); world(); showcase(); menus.show(screen); audio.duck(false); }

// ---------------------------------------------------------------- match lifecycle
/** the day's fixture, the same for everyone */
function challenge() { const s = setupFor(Hub.todays('football')); return { home: s.home, away: s.away, side: s.side ? 'away' : 'home' }; }
async function startMatch() {
  if (asking) return; clearTimeout(pvT); audio.start(); audio.setVolume(opts.volume); if (today) today = challenge(); const id = board(); asking = true; menus.wait(true); run = id && await Hub.take(id); asking = false; menus.wait(false); ahead();
  const { difficulty, half: halfSeconds, seed } = { difficulty: opts.difficulty, half: opts.minutes * 60, ...run?.setup }; clear(); world(); const { home: h, away: a, ref } = pair(), human = { home: 0, away: 1, watch: -1 }[now().side], shapes = [h, a].map((t, i) => human === i || human < 0 ? shapeOf(t, opts.shapes?.[t.id]).slots : null); stage.party(null); ending = null; input.grab = human >= 0;
  sheet = run && { difficulty, half: halfSeconds, cup: !!fix && !today, home: h.id, away: a.id, side: human, shape: shapes[human], changes: [] }; M = new Match({ cup: !!fix && !today, daily: !!today, home: h, away: a, human, difficulty, halfSeconds, seed, shapes, log: run && new MatchLog() }); enter(h, a, ref); D.go('intro', { dur: 4.2 }); mode = 'intro'; audio.react(['goal2'], .5); warm();
}
/** everybody onto the pitch for the match M */
function enter(h, a, ref) {
  const human = M.o.human, tx = [textures(h), textures(a)];
  people = M.pl.map(p => { const q = new Person({ player: p.d, head: p.d.head, tex: tx[p.team], cell: p.k, gk: p.gk }); gfx.scene.add(q.g); return q; }); refTex[ref[0]] ||= teamTextures(refOf(ref), 'home'); refP = new Person({ player: { num: 3, h: 1.82, hair: '#20160f' }, head: 6, tex: refTex[ref[0]], cell: 0, ref: true }); gfx.scene.add(refP.g);
  D = new Director({ gfx, stage, match: M, persons: people, ref: refP, hud, audio, opts: F ? Object.assign(Object.create(opts), { replays: F.setup.replays }) : opts }); hud.shown = [0, 0]; hud.start(M); hud.el.classList.add('quiet'); menus.show(null); document.activeElement?.blur(); input.clear(); input.free = true; input.live = true; touch.show(input.device === 'touch' && human >= 0); acc = 0; stage.mk.material.color.set(h && human >= 0 ? M.teams[human].d.radar : '#fff'); if (F) stage.mk3.material.color.set(M.teams[F.far].d.radar); snap(); snap();
}
/** draw everything a close-up needs once, unseen, so that the first camera cut does not stall */
function warm() {
  const all = [...people, refP], c = gfx.cam, ms = []; gfx.scene.traverse(o => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; ms.push(o); } }); all.forEach((p, i) => { const s = M.pl[i] || M.ref; p.detail(true); p.showCard({ card: 'red', w: 1 }); p.animate({ x: s.x, z: s.z, vx: 0, vz: 0, yaw: s.yaw, look: null, sig: { d: [0, 1, 0], w: 1, card: i % 2 ? 'red' : 'yellow' } }, 0); });
  c.position.set(0, 3, 12); c.lookAt(0, 1, 0); c.updateMatrixWorld(); gfx.focus.set(0, 0, 0); for (const R of [10, 46]) { gfx.shadowR = R; gfx.dof = 6; gfx.dofDist = 10; stage.update(0, true, gfx.focus, gfx.q.grass); gfx.render(0); for (const p of all) p.detail(false); } for (const p of all) p.showCard(null); hud.warm(M.pl[9]); for (const o of ms) o.frustumCulled = true;
}
function pause(lost) { if (mode !== 'play' && mode !== 'intro') return; if (M.state === 'halftime' || M.state === 'fulltime') return; if (F) { if (lost === true) setTimeout(() => document.hasFocus() && !document.pointerLockElement && F?.on && !F.paused[F.seat] && F.pause(true), 80); else if (!F.paused[F.seat]) F.pause(true); return; } resumeTo = mode; mode = 'pause'; hud.el.hidden = true; input.live = false; input.clear(); touch.show(false); menus.show('pause', M); audio.duck(true); } let resumeTo = 'play';
function resume() { if (F?.on && (F.paused[0] || F.paused[1] || !F.up)) { if (F.paused[F.seat]) F.pause(false); return; } mode = resumeTo; hud.el.hidden = false; menus.show(null); document.activeElement?.blur(); input.clear(); input.live = true; touch.show(input.device === 'touch' && M.o.human >= 0); audio.duck(false); if (ending && performance.now() - ending.t > 2600) ending.go(); }
const cb = {
  preview, start: startMatch, daily() { today = challenge(); startMatch(); }, resume, restart: () => F ? again(true) : startMatch(), leave: () => F ? F.on || !M ? quit() : again(false) : toMenu(fix && !today ? 'cup' : 'menu'), menu() { forget(); toMenu(); },
  invite: () => sit({ seat: 0, code: newCode() }), club(id) { F.pick(id); opts.club = F.club; save(); }, rename(name) { F.rename(name); opts.name = name; save(); }, minutes(half) { F.minutes(half); opts.half = half; save(); }, ready: () => { audio.start(); F.ready(); },
  cup() { if (!opts.cup) { menus.pick('cup'); return; } tie(); menus.show('cup'); preview(); }, home() { fix = null; menus.show('menu'); preview(); },
  newcup(id) { opts.cup = newCup(id, TEAMS); save(); tie(); menus.show('cup'); preview(); }, cupplay: startMatch, cupnext() { tie(); toMenu('cup'); }, second() { if (F && !F.both('halves', M.half)) { F.half(M.half); return; } const f = () => { M.secondHalf(); for (const p of M.pl) { calm(p); p.greet = p.hugged = 0; } D.recN = 0; D.marks.length = 0; D.later = null; D.go('tv'); snap(); snap(); }; menus.show(null); document.activeElement?.blur(); D.dip(f); hud.el.hidden = false; mode = 'play'; input.clear(); input.live = true; touch.show(input.device === 'touch' && M.o.human >= 0); audio.whistle('mid'); if (F && document.hidden) F.pause(true); },
  shape(i, v) { const t = M.teams[i]; opts.shapes = { ...opts.shapes, [t.d.id]: v }; const { slots } = shapeOf(t.d, v); if (sheet) sheet.changes.push({ at: M.n, shape: slots }); if (F) F.duel?.reshape(slots); else M.setShape(i, slots); save(); },
  change(k, v) { if (k === 'volume') audio.setVolume(v); if (k === 'quality') { gfx.scale = 1; gfx.setQuality(tier()); builtFor = ''; world(); slow = 0; } if (k === 'keys') opts.keys = { ...v }; if (k === 'resetkeys') { input.keys = { ...DEFAULT_KEYS }; opts.keys = {}; } save(); if (mode === 'menu') ahead(); },
};

// ---------------------------------------------------------------- a match with a friend
/** sit down at a table: seat 0 has made the link, seat 1 followed it */
function sit(where) {
  if (!Object.hasOwn(TEAMS, opts.club ?? '')) opts.club = opts[opts.side === 'away' ? 'away' : 'home']; today = fix = null;
  F = new Friends({ ...where, club: opts.club, name: opts.name ?? Hub.currentUser()?.name?.slice(0, 14) ?? '', half: [120, 240, 360, 600].includes(opts.half) ? opts.half : opts.minutes * 60, replays: () => opts.replays, shape: id => shapeOf(TEAMS[id], opts.shapes?.[id]).slots }, table); menus.at(F); toMenu('friend');
}
/** what the table tells you about */
const table = {
  lobby() { if (!M && mode === 'menu') { menus.lobby(true); const k = looks(); if (k !== shown) { shown = k; preview(); } } else menus.news(); },
  line() { if (F.dead) { const why = F.state, was = M; F = null; menus.at(null); toMenu(); menus.notice('Can’t connect', why, was); return; } if (F.up && !document.hasFocus() && mode === 'menu') document.title = `${F.Them} is here`; table.lobby(); if (M) hold(); },
  start: friendly, pause: () => hold(), half() { if (!M) return; menus.news(); if (M.state === 'halftime' && mode === 'break' && F.both('halves', M.half)) cb.second(); },
  skip() { if (M && D?.seq && F.both('skips', M.n)) D.finish(); },
  left(over) { if (!over) { table.lobby(); return; } const him = F.Them, was = M; F = null; menus.at(null); toMenu(); menus.notice(`${him} left`, '', was); },
};
let shown = ''; const looks = () => F.fixture.home + F.fixture.away + !!F.friend;
function quit() { F.leave(); F = null; menus.at(null); toMenu(); }
/** after full-time: back to the lobby, and if you want the same match again you're ready for it */
function again(same) { F.over(); toMenu('friend'); if (same) F.ready(); }
/** both said yes: the same match starts on both screens. late: you reloaded the page, and it is well under way */
function friendly(setup, late) {
  clearTimeout(pvT); shown = ''; audio.setVolume(opts.volume); run = sheet = ending = null; clear(); world(); const { home: h, away: a, ref } = pair(); stage.party(null); input.grab = true; menus.wait(false);
  M = new Match({ home: h, away: a, both: true, human: F.seat, names: F.seat ? [F.Them, 'You'] : ['You', F.Them], difficulty: 'pro', halfSeconds: setup.half, seed: setup.seed, shapes: setup.shapes }); enter(h, a, ref); menus.m = M; mode = 'intro'; D.go('intro', { dur: 4.2 }); warm();
  if (late) { mode = 'late'; hud.hold('Catching up with the match'); } else audio.react(['goal2'], .5); if (document.hidden) pause(); hold();
}
/** the two matches are no longer the same, which should never happen: better to stop than to play two different ones */
function split() { const him = F.them; F.stop(); F = null; menus.at(null); const was = M; toMenu(); menus.notice('The match had to stop', `You and ${him} were no longer seeing the same match. Invite them again to play another`, was); }
/** play on to where your friend is, a little in every picture, and take it up from there */
function catchUp() {
  if (!F.duel.rush(M, 12)) return; hud.hold(''); hud.start(M); snap(); snap(); D.go('tv'); mode = 'play'; if (M.state === 'halftime' || M.state === 'fulltime') whistled({ type: M.state }); else if (M.mark && M.state === 'goal') M.resume(); hold();
}
/** the match stands still for both while one of you has paused it or the line is down */
function hold() {
  if (!M || !F?.on || mode === 'menu' || mode === 'late') return; const why = !F.up ? 'lost' : F.paused[0] || F.paused[1] ? 'pause' : '';
  if (why) { if (mode !== 'pause') { resumeTo = mode; mode = 'pause'; hud.el.hidden = true; input.live = false; input.clear(); touch.show(false); audio.duck(true); } if (menus.stack[0] !== why) menus.show(why, M); menus.news(); }
  else if (mode === 'pause') { if (resumeTo === 'break') { mode = 'break'; audio.duck(false); menus.show('half', M); table.half(); } else resume(); }
}

/** your next cup match becomes the fixture */
function tie() { const t = opts.cup && nextTie(opts.cup); fix = t && { home: t.h, away: t.a, side: t.h === opts.cup.team ? 'home' : 'away' }; }
/** after the whistle: let the scene play for a moment, then show the screen. Winning the cup gets longer, and any press moves on */
let ending = null; function whistled(e) {
  const full = e.type === 'fulltime'; let ms = 2600; if (full && F) F.setup.done = true; if (full && fix) { const last = opts.cup.rounds.length === 4; record(opts.cup, { s: M.teams.map(t => t.score), p: M.pens, x: M.half > 2 }, TEAMS); save(); if (last) { ms = 9000; hud.champions(M); if (!calm3.matches) stage.party(M.teams[M.winner].d, D.star()); } }
  if (full && M.winner === 0) audio.goal(true, .8); else if (full) { if (M.winner === 1) audio.jeer(.35, 1.2); audio.clap(.45, .3); }
  ending = { t: performance.now(), go() { if (!M || M.state !== e.type || mode !== 'play') return; ending = null; if (M.brk === 'ends') return cb.second(); mode = 'break'; if (F && !full && F.both('halves', M.half)) return cb.second(); hud.el.hidden = true; input.live = false; touch.show(false); menus.show(full ? 'full' : 'half', M); if (full) counted(); } }; const mine = ending; setTimeout(() => ending === mine && mine.go(), ms);
}

/** where the result landed on the board */
function counted() { const el = document.getElementById('hubline'); el.hidden = true; if (run) Hub.report(el, run, { ...sheet, play: String(M.log) }); }

// ---------------------------------------------------------------- simulation glue
function snap() { for (const p of [...M.pl, M.ref]) { p.ox = p.nx ?? p.x; p.oz = p.nz ?? p.z; p.oy = p.ny ?? p.yaw; p.nx = p.x; p.nz = p.z; p.ny = p.yaw; } const b = M.ball; b.ox = b.nx ?? b.x; b.oy = b.ny ?? b.y; b.oz = b.nz ?? b.z; b.nx = b.x; b.ny = b.y; b.nz = b.z; }
function events() {
  for (const e of M.ev) {
    D.event(e); hud.event(e); const home = stage.u; const ours = e.p?.team === 0; if (e.type === 'kick') { if (['throwin', 'bowl', 'roll'].includes(e.kind)) audio.touch(); else audio.kick(e.v, e.header); } else if (e.type === 'dribble') audio.touch(.5); else if (e.type === 'touch') audio.touch(); else if (e.type === 'skill') { audio.touch(); if (e.good && ours) audio.clap(.22); } else if (e.type === 'bounce') audio.bounce(e.v); else if (e.type === 'post') { audio.post(); audio.ooh(.95); } else if (e.type === 'net') { stage.netHit(e); audio.net(); } else if (e.type === 'whistle') audio.whistle(e.kind === 'fulltime' ? 'long' : e.kind === 'halftime' ? 'half' : 'short'); else if (e.type === 'save') { if (ours) audio.clap(.7, .15); else audio.ooh(.8); } else if (e.type === 'parry' || e.type === 'catch') audio.hands(e.type === 'parry'); else if (e.type === 'block') audio.ball(.5); else if (e.type === 'slide') audio.slide(); else if (e.type === 'miss') audio.ooh((e.close ? .9 : .5) * (ours ? 1 : .6)); else if (e.type === 'tackle') { audio.touch(); if (e.slide && ours) audio.clap(.3); } else if (e.type === 'offside' && ours) audio.jeer(.35, .2);
    if (e.type === 'goal') { hurry = 7; excG = e.team; audio.goal(!e.team); } if (e.type === 'foul') { if (e.o.team === 0) audio.jeer(e.card || e.pen ? .7 : .45); else if (e.card || e.pen) audio.jeer(.6, .3); }
    if (e.type === 'sokick') { if (e.good) audio.goal(!e.team, .7); else if (e.team) audio.goal(true, .75); else audio.ooh(1); }
    if (e.type === 'halftime' || e.type === 'fulltime') whistled(e);
  }
  M.ev.length = 0;
}
let excG = 0;
/** which way the referee's arm goes, and the card in hand */
function signal(r) {
  const g = r.sig; if (!g || g.t < 0) return null; const n = M.next || {}, s = M.teams[n.team ?? 0].dir, w = Math.min(1, g.t / .32), card = g.kind === 'yellow' || g.kind === 'red';
  const d = card ? [Math.sin(r.yaw) * .3, 1, Math.cos(r.yaw) * .3] : g.kind === 'penalty' ? [n.x - r.x, -1.35, n.z - r.z] : g.kind === 'freekick' ? [s, .1, 0] : [0, 1, 0]; return { d, w: w * w * (3 - 2 * w), card: card ? g.kind : null };
}
let held = false; // a friend's steps haven't come, so the match stands still
function live(dt) {
  const duel = F?.duel; acc = Math.min(acc + dt * (duel ? duel.pace : 1), DT * 5); const [fx, fz] = D.heading; let n = 0; while (acc >= DT) { if (duel) { duel.feed(() => input.take(fx, fz)); if (!duel.step(M)) { held = true; acc = DT; break; } } else M.step(M.o.human >= 0 ? input.take(fx, fz) : null); events(); snap(); acc -= DT; n++; if (!M) return; } if (duel?.split) { split(); return; } const k = acc / DT, b = M.ball, own = b.owner; const near = p => Math.hypot(p.nx - p.ox, p.nz - p.oz) < .3 ? k : 1;
  for (let i = 0; i < 23; i++) {
    const p = i < 22 ? M.pl[i] : M.ref, q = i < 22 ? people[i] : refP; q.g.visible = !p.off; if (p.off) continue; const kk = near(p); p.rx = lerp(p.ox, p.nx, kk); p.rz = lerp(p.oz, p.nz, kk); if (p.vact) { const A = p.vact; if (A.osc) { A.T += dt * A.a.rate; const u = Math.min(1, A.T / 2.2), w = .5 - .5 * Math.cos(A.T * 1.4); A.t = A.osc[0] * u + (A.osc[1] - A.osc[0]) * w * u; } else if ((A.t += dt * A.a.rate) >= A.a.to) p.vact = null; } q.shout += ((p.shout || 0) - q.shout) * Math.min(1, dt * 7);
    const set = M.state === 'ready' && M.setup.taker === p && M.setup.type === 'throwin' && !p.act; const lk = p.look || (p === own ? null : b), look = lk && (lk.x !== p.x || lk.z !== p.z) ? Math.atan2(lk.x - p.x, lk.z - p.z) : null; q.detail(D.pos.distanceTo(q.g.position) < 20); q.animate({ x: p.rx, y: 0, z: p.rz, ...moved(p, DT), yaw: angl(p.oy, p.ny, kk), act: p.act || p.vact || null, ready: p.ready && p.gk, look: D.seq && p.script ? null : look, hold: (own === p && p.gk && !p.act && !p.feet) || p.carry && !p.act, trap: own === p && p.trap && M.t - p.trap.t < (p.trap.h === 'chest' ? .34 : .24) ? p.trap.h : null, sig: i === 22 ? signal(p) : null, mood: p.mood, rest: M.state !== 'play' && !(M.setup?.taker === p) || Math.hypot(b.x - p.x, b.z - p.z) > 26, throwT: set ? .15 : null, sk: p.sk, fooled: p.fooled > M.t ? p.fooled - M.t : 0 }, dt);
  }
  const far = Math.hypot(b.nx - b.ox, b.nz - b.oz) > 2 ? 1 : k; stage.setBall(lerp(b.ox, b.nx, far), lerp(b.oy, b.ny, far), lerp(b.oz, b.nz, far)); D.record(dt);
}
const calm3 = matchMedia('(prefers-reduced-motion: reduce)');
function spots(dt) { // landing spot, and who has been called to press
  const play = M && mode !== 'intro' && (D.shot === 'tv' || D.shot === 'behind') && M.state === 'play', l = play && !M.ball.owner ? M.land : null, left = l ? l.at - M.t : 0, on = l && left > .05 && Math.abs(l.x) < L && Math.abs(l.z) < W + 3; stage.landing(on ? l : null, left, dt, calm3.matches);
  const own = M?.give?.p.team === M?.o.human ? M?.give?.p : null, q = play && D.shot === 'tv' && (M.helper || own); stage.mk2.visible = !!q; if (q) { stage.mk2.material.color.copy(stage.mk.material.color); stage.mk2.position.set(q.rx, 1.8 * (q.d.h || 1.8) / 1.8 + .55, q.rz); }
  const o = F && M && mode !== 'intro' && D.shot === 'tv' && ['play', 'ready', 'dead'].includes(M.state) && M.pad[F.far].ctrl; stage.mk3.visible = !!o && !o.off; if (o) stage.mk3.position.set(o.rx, 1.8 * (o.d.h || 1.8) / 1.8 + .55, o.rz);
}
function marker() { const p = M?.ctrl, on = p && !p.off && mode !== 'intro' && D.shot === 'tv' && (M.state === 'play' || M.state === 'ready' || M.state === 'dead'); stage.mk.visible = !!on; const pw = M && p && (M.charge > 0 || hud.held(M)) && D.shot === 'behind' && !(M.so && M.so.team !== M.o.human); if (!on && !pw) { hud.setPower(null); return; } const y = 1.8 * (p.d.h || 1.8) / 1.8 + .62; stage.mk.position.set(p.rx, y, p.rz); if (M.charge > 0 || hud.held(M)) { v3.set(p.rx, pw ? 0 : y + .75, p.rz).project(gfx.cam); hud.setPower(M, (v3.x + 1) / 2 * innerWidth, (1 - v3.y) / 2 * innerHeight + (pw ? 10 : 0)); } else hud.setPower(null); }

// ---------------------------------------------------------------- frame loop
let slow = 0, fast = 0, avg = 16; let best = 16.7, seen = 0, late = 0; function adapt(ms) { if (opts.quality !== 'auto' || document.hidden) return; best = Math.min(best + .002, Math.max(6, ms)); seen++; if (ms > best * 1.55) late++; if (seen >= 240) { const rough = late > seen * .12; seen = late = 0; if (rough && gfx.scale > .8) { gfx.scale -= .1; gfx.resize(); } } // fast screens: fewer pixels before missed frames
  avg += (ms - avg) * .05; slow = avg > 18.5 ? slow + ms : 0; if (slow > 1500) { slow = 0; avg = 16; if (gfx.scale > .75) { gfx.scale = Math.max(.7, gfx.scale - .15); gfx.resize(); } else if (gfx.q.msaa) { gfx.setQuality(gfx.q.grass > 100000 ? 'medium' : 'low'); } } }
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last; last = now; const dt = Math.min(.05, Math.max(0, raw / 1000)); if (raw < 200) adapt(raw); step(dt);
}
function step(dt) {
  input.poll(); if (mode === 'boot') return;
  if (mode === 'menu') {
    castT += dt; const t = performance.now() / 1000, asp = innerWidth / innerHeight, tall = asp < 1; for (const p of cast) p.animate({ x: p.at[0] * (tall ? .42 : 1), z: p.at[1] - (tall ? Math.abs(p.at[0]) * .5 : 0), vx: 0, vz: 0, yaw: p.at[2] + Math.sin(t * .3 + p.at[0]) * .05, look: Math.atan2(-p.at[0] * .6, 7), rest: true, mood: .25 }, dt); const c = gfx.cam; c.fov = tall ? 46 : 30; c.position.set(Math.sin(t * .16) * .35, 1.42, tall ? 7.6 : 8.2); c.lookAt(0, tall ? .55 : .74, 0); c.updateProjectionMatrix(); gfx.focus.set(0, 0, 0); gfx.shadowR = 9; gfx.dof = 6; gfx.dofDist = 7.6; stage.u.exc.value = .2; stage.u.excA.value = .24; stage.setBall(0, .112, .2); stage.mk.visible = false; stage.update(dt, true, gfx.focus, gfx.q.grass); gfx.render(dt); audio.update(.1, true); return;
  }
  if (mode === 'late') catchUp(); const run = mode === 'play' || mode === 'break' || mode === 'intro'; held = false;
  if (run) {
    if (mode === 'intro') { liveIdle(dt); if (D.shT > D.sd.dur) { mode = 'play'; D.go('tv'); audio.whistle('mid'); } } else if (D.shot !== 'replay') live(dt); if (!M) return; D.update(dt); hurry = Math.max(0, hurry - dt);
    if (F?.duel) { hud.hold(mode !== 'intro' && F.duel.waiting > .7 && !F.setup.done ? `Waiting for ${F.them}` : ''); hud.skipping(F.skips[F.seat] === M.n ? `Waiting for ${F.them}` : F.skips[F.far] === M.n ? `Skip with ${F.them}` : 'Skip'); }
    const b = M.ball, T = M.teams, att = Math.max(0, (Math.abs(b.x) - 22) / 30), toHome = b.x * T[0].dir > 0; const goalK = Math.min(1, hurry / 3); const eh = Math.max(.14 + (toHome ? att * .4 : att * .08), excG === 0 ? goalK : 0), ea = Math.max(.2 + (toHome ? att * .1 : att * .45), excG === 1 ? goalK : 0); stage.u.exc.value += (eh - stage.u.exc.value) * Math.min(1, dt * 3); stage.u.excA.value += (ea - stage.u.excA.value) * Math.min(1, dt * 3); audio.update(Math.max(att * .7, goalK)); hud.update(M, D, input, opts); if (!touch.el.hidden) { touch.shootout(M.so ? M.so.team === M.o.human ? 'take' : 'keep' : null); touch.labels(M.so ? M.so.team === M.o.human : b.owner ? b.owner.team === M.o.human : M.poss === M.o.human); } if (M.o.human >= 0 && mode === 'play' && input.device === 'touch' === touch.el.hidden) touch.show(input.device === 'touch');
  }
  F?.duel?.beat(held); if (run) input.free = mode === 'intro' || D.canSkip || !!ending && M.state === 'fulltime'; marker(); if (run) spots(dt); stage.update(run ? dt : 0, D.close, gfx.focus, gfx.q.grass); gfx.render(dt);
}
function liveIdle(dt) { M.ev.length = 0; for (let i = 0; i < 23; i++) { const p = i < 22 ? M.pl[i] : M.ref, q = i < 22 ? people[i] : refP; p.rx = p.x; p.rz = p.z; q.detail(false); q.animate({ x: p.x, z: p.z, vx: 0, vz: 0, yaw: p.yaw, look: null, rest: true }, dt); } stage.setBall(M.ball.x, M.ball.y, M.ball.z); acc = 0; }

// ---------------------------------------------------------------- boot
async function boot() {
  prog(.08); const cv = document.getElementById('game'); if (!cv.getContext || !document.createElement('canvas').getContext('webgl2')) throw Error('This browser cannot draw 3D graphics (WebGL 2). Turn on hardware acceleration in its settings, or open the game in a current version of Edge, Chrome, Firefox or Safari.');
  gfx = new Gfx(cv, tier()); stage = new Stage(gfx); prog(.25); const fonts = Promise.all(['600 20px "Saira Extra Condensed"', '700 20px "Saira Extra Condensed"', '800 20px "Saira Extra Condensed"', '500 20px "Saira Condensed"', '600 20px "Saira Condensed"'].map(f => document.fonts.load(f, 'Aéı').catch(() => 0))); let n = 0; const tick = p => p.then(v => (prog(.25 + ++n * .22), v)); await Promise.all([tick(loadPeople()), tick(stage.load()), tick(fonts)]);
  input = new Input(opts.keys); audio = new Audio(); audio.vol = opts.volume; hud = new Hud(); menus = new Menus(opts, input, cb); touch = new Touch(input); input.onpause = pause; input.onany = () => { if (ending && M?.state === 'fulltime' && performance.now() - ending.t > 1600) { ending.go(); return; } if (F) { if (D?.canSkip) F.skip(M.n); return; } if (mode === 'intro') { D.shT = 99; input.hits.clear(); return; } if (D?.skip()) input.hits.clear(); }; hud.el.querySelector('.skip').onclick = e => { e.currentTarget.blur(); if (F) { if (D?.canSkip) F.skip(M.n); } else D?.skip(); };
  addEventListener('resize', () => gfx.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); addEventListener('blur', () => { if (!F && !(DEV && window.__test)) pause(); }); addEventListener('hashchange', () => { if (invited() && invited() !== F?.code) location.reload(); }); addEventListener('focus', () => { document.title = 'Matchday'; }); // a friend would have to wait, so a match with one goes on while you look at another window cv.addEventListener('pointerdown', e => e.pointerType !== 'mouse' && input.live && input.onany()); cv.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('The graphics driver stopped responding. Reload to carry on.'); }); for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (audio.c?.state !== 'running') audio.start(); }); addEventListener('hub:progress', () => { stale = true; if (mode === 'menu' && !F) { fix = null; toMenu(); } });
  const came = arriving(); toMenu(); step(.016); prog(1); setTimeout(() => load.classList.add('done'), 350); last = performance.now(); requestAnimationFrame(frame); if (Hub.daily) cb.daily(); else if (came?.bad) menus.notice('This link is incomplete', 'Ask your friend to send it again'); else if (came) sit(came); if (DEV) Object.assign(window, { game: { get M() { return M; }, get D() { return D; }, get mode() { return mode; }, get F() { return F; }, get people() { return people; }, get run() { return run; }, step, opts, gfx, stage, input, startMatch, toMenu, get avg() { return avg; } } });
}
boot().catch(e => { console.error(e); fail(e.message || 'Something went wrong while loading. Reload to try again.'); });
