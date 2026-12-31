import { init, gl, V, clamp, mix, smooth } from './gl.js'; import { Renderer } from './render.js'; import { Wave } from './wave.js'; import { Surf } from './sim.js'; import { Pilot } from './pilot.js'; import { SPOTS } from './spots.js'; import { boardMesh } from './boardmesh.js'; import { Surfer, LOOKS } from './surfer.js'; import { Fx } from './fx.js'; import { Sound } from './audio.js'; import { Input } from './input.js'; import { UI } from './ui.js'; import { Camera } from './camera.js'; import { Ocean } from './ocean.js'; import { Roam, Drifter } from './roam.js'; import { RideLog } from '../../../shared/log.js'; import * as Hub from '../../../site/hub.js';
await Hub.connect('waves', (both, here, there) => { // the best of both, whichever device it was surfed on
  const a = here['overhead.best'] || {}, b = there['overhead.best'] || {}, best = both['overhead.best'] = {}; for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) best[id] = { wave: Math.max(a[id]?.wave || 0, b[id]?.wave || 0), heat: Math.max(a[id]?.heat || 0, b[id]?.heat || 0) };
  for (const k of ['overhead.rides', 'overhead.roamed']) both[k] = Math.max(here[k] || 0, there[k] || 0);
});
const canvas = document.getElementById('view'), store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('overhead.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('overhead.' + k, JSON.stringify(v)); } catch { } Hub.changed(); } };
const Q = [{ name: 'Low', px: .7, ms: 0, fx: .45 }, { name: 'Medium', px: 1, ms: 2, fx: .8 }, { name: 'High', px: 1.35, ms: 4, fx: 1 }];
export const game = { spot: SPOTS.find(s => 'waves.' + s.id === Hub.wanted) || SPOTS[clamp(store.get('spot', 0) | 0, 0, SPOTS.length - 1)], look: clamp(store.get('look', 0) | 0, 0, LOOKS.length - 1), stance: store.get('stance', 1) === -1 ? -1 : 1, quality: clamp(store.get('quality', 2) | 0, 0, 2), volume: clamp(+store.get('volume', .8)), best: store.get('best', {}), rides: store.get('rides', 0), state: 'menu', time: 0, scores: [], heat: true, view: store.get('view', 0) | 0, store, SPOTS, LOOKS, Q };
const cam = new Camera(); let R, fx, actor, surf, wave, pilot, ui, shoreX = 0, under = 0, wet = 0, white = 0, fade = 1, fadeTo = 0, rec = [], rep = null, slowT = 1, shownH, burst = 0, spit = 0, kept = [0, 0], clock = 0, warm = true; const sound = game.sound = new Sound(), input = new Input(canvas);
let sea = null, landP = [0, 0], ends = 0; // Freestyle
let run = null, log = null, scored = null, hold = false, asks = 0; // a scored wave comes from the hub, and every step of the ride is written down so the server can surf it again
let scene = 'menu', place = game.spot; // what is on screen. game.state and game.spot change at once, these when the picture has faded out
const flip = () => place.dir < 0, aspect = () => R.w / Math.max(1, R.h);
const seedOf = () => Math.random() * 60 + 1;

function newWave(seed = seedOf(), H) { const sp = place; slowT = 1; burst = spit = clock = 0; kept = [0, 0]; under = white = 0; warm = true; cam.back = false; log = new RideLog(); scored = null; wave = new Wave({ ...sp, seed, H: H || sp.H }); wave.c = 4.73 * Math.sqrt(wave.H); surf = new Surf(wave, sp.dir); if (R.landId !== sp.land) { R.land(sp.land); R.landId = sp.land; } shoreX = 60; fx.clear(); shownH = null; actor.look = LOOKS[game.look]; actor.reg = game.stance * sp.dir; actor.cur = null; actor.pr = undefined; }
function snap(s) { // everything a picture of this moment needs
  let h = s.axes(); if (s.mode === 'air') { const n = V.norm(s.up); h = V.rot(s.hd, n, -(s.spin + s.th0 - s.thL)); h = V.norm(V.sub(h, V.mul(n, V.dot(h, n) - clamp(s.V[1] * .035, -.35, .4)))); } if (s.mode === 'wipe') h = shownH || h; const w = s.w;
  return { P: [...s.P], N: s.mode === 'air' ? [...s.up] : [...s.f.N], h, up: [...s.up], V: [...s.V], mode: s.mode, om: s.om, load: s.load, drive: s.drive ? 1 : 0, stall: s.stall ? 1 : 0, cov: s.cov || 0, spin: s.spin, grab: s.grab, pop: s.pop, paddling: s.paddling, rideT: s.rideT, high: s.P[1] / w.H, speed: s.speed, spray: s.spray, u: s.u, th: s.th, jolt: s.jolt || 0, claim: s.mode === 'out' && s.score() > 6.5 ? 1 : 0, burst: 0, spit: 0, w: { zb: w.zb, t: w.t, A: w.A, Lf: w.Lf, Lb: w.Lb, Ls: w.Ls }, shoreX };
}
const num = (a, b, k) => Array.isArray(a) ? a.map((q, i) => q + (b[i] - q) * k) : typeof a === 'number' ? a + (b - a) * k : a && typeof a === 'object' ? Object.fromEntries(Object.keys(a).map(q => [q, num(a[q], b[q], k)])) : a;
function show(dt, s, w) { // body and spray for one snapshot
  if (!shownH || s.cut) shownH = s.h; else { const k = 1 - Math.exp(-dt * (s.mode === 'air' ? 25 : 12)); let q = V.mix(shownH, s.h, k); if (V.len(q) < .15) q = V.add(q, V.cross(s.h, s.N), .3); shownH = V.norm(q); } const v = { ...s, h: V.norm(V.sub(shownH, V.mul(s.N, V.dot(shownH, s.N) * (s.mode === 'air' ? 0 : 1)))) }; actor.update(dt, v); fx.quality = Q[game.quality].fx; fx.update(dt, w, v, place.wind, cam.p); return v;
}
// ---------------------------------------------------------------- flow
let pending = null; function cut(f) { if (!hold && (fade > .97 || !game.time)) { pending = null; f(); fadeTo = 0; } else { pending = f; fadeTo = 1; } }
function beach() { scene = 'menu'; place = game.spot; rep = null; rec = []; newWave(4 + SPOTS.indexOf(game.spot) * 3); wave.len = 1e9; wave.zb = 0; wet = 0; }
game.menu = () => { game.state = 'menu'; game.daily = false; game.scores = []; hold = false; asks++; Hub.prepare(board()); cut(beach); ui.menu(); };
const board = () => game.daily ? Hub.todays('waves') : 'waves.' + game.spot.id;
Object.defineProperty(game, 'here', { get: () => place });
game.pick = i => { if (SPOTS[i] === game.spot) return; game.spot = SPOTS[i]; store.set('spot', i); Hub.prepare('waves.' + game.spot.id); cut(beach); };
game.set = (k, v) => { game[k] = v; store.set(k, v); if (k === 'quality') size(); if (k === 'volume') sound.vol = v * v; };
game.start = heat => { game.heat = heat; game.daily = !heat; game.scores = []; sound.start(); game.next(); };
/** Freestyle: an endless sea, no score, no finish. A fall only costs a moment */
game.free = () => { game.heat = game.daily = false; game.scores = []; sound.start(); game.state = 'ride'; ui.ride(); input.flush(); cut(() => { scene = 'free'; rep = null; rec = []; place = game.spot; sea = new Ocean(place); surf = new Roam(sea, place.dir); if (R.landId !== place.land) { R.land(place.land); R.landId = place.land; } landP = [surf.P[0], surf.P[2]]; actor.look = LOOKS[game.look]; actor.reg = game.stance * place.dir; fx.clear(); wet = under = white = 0; slowT = 1; ends = 0; again(); }); };
function again() { wave = surf.w; actor.cur = null; actor.pr = undefined; shownH = null; warm = true; ends = 0; under = white = 0; fx.trail = []; cam.back = false; }
function roam(dt, inp) {
  const live = game.state === 'ride' && !pending, i = DEV && game.auto ? drifter.input(surf, dt) : live ? inp : { steer: 0 }, high = surf.mode === 'air' && surf.big && surf.alt > 1.4; slowT = mix(slowT, high ? .7 : 1, 1 - Math.exp(-dt * 5)); const d = dt * slowT, s = surf; s.step(d, i); wave = s.w; let burst = 0, spit = 0; s.jolt = Math.max(0, (s.jolt || 0) - d * 2.5);
  for (const e of s.ev) { if (e.type === 'launch' && s.speed > 9) burst = Math.max(burst, .3); if (e.type === 'land') { burst = 1; sound.hit('hit2', .4, 1.4); } if (e.type === 'tubeout') { spit = 1; wet = Math.max(wet, .5); sound.hit('hit2', .5, 1.25); } if (e.type === 'wipe') { burst = 1.3; sound.hit('hit1', .9); } }
  const air = s.mode === 'air', v = { P: [...s.P], N: air ? [...s.up] : [...s.f.N], h: [...s.h], up: [...s.up], V: [...s.V], mode: s.mode, om: s.om, load: s.load, drive: s.drive, stall: s.stall, cov: s.cov, spin: s.spin, grab: s.grab, pop: s.pop, paddling: 0, rideT: s.rideT, high: air ? 0 : clamp(s.yn || 0) * smooth(4.6, 4, s.ph || 0), speed: s.speed, spray: s.spray, u: s.u, jolt: s.jolt, claim: 0, burst, spit, free: true, cut: warm };
  actor.update(d, v); fx.quality = Q[game.quality].fx; const near = sea.list.filter(w => w !== wave && Math.abs(w.x0 - cam.p[0]) < sea.D * 1.3 && w.A > .5); fx.update(d, wave, v, place.wind, cam.p, near); cam.roam(d, v, sea, warm, game.view === 1, aspect()); warm = false;
  landP = [mix(landP[0], s.P[0], 1 - Math.exp(-d * .12)), s.P[2] - 600 * Math.sin(s.P[2] / 1500)]; const g = sea.water(cam.p); wet = clamp(wet + dt * ((g.d < .7 ? .8 : 0) + s.spray * .10 - .16), 0, .8); if (live) ui.roam(s, dt);
  if (s.mode === 'wipe') { ends += dt; under = smooth(.75, .95, ends) * .9; white = .7 * smooth(.45, .85, ends) * smooth(1.25, .9, ends); if (live && (ends > 1.35 || (ends > .4 && inp.skip))) cut(() => { surf.start(); again(); }); }
}
const drifter = new Drifter();
game.next = () => {
  const mine = ++asks, id = board(); hold = true; Hub.take(id).then(r => { if (mine !== asks) return; run = r; hold = false; Hub.prepare(id); }); // the picture stays dark until the wave is known
  game.state = 'ride'; ui.ride(); cut(() => { scene = 'ride'; rep = null; rec = []; place = SPOTS.find(s => s.id === run.setup.spot); newWave(run.setup.seed, run.setup.H); wet = 0; }); input.flush();
};
game.pause = on => { if (on && game.state === 'ride') { game.state = 'pause'; ui.pause(); } else if (!on && game.state === 'pause') { game.state = 'ride'; ui.ride(true); input.flush(); } };
function finish() {
  const sc = Math.round(scored * 100) / 100, out = { score: sc, why: surf.over, wipe: surf.mode === 'wipe', tricks: surf.tricks, top: surf.top, tube: surf.tube, time: surf.rideT, len: surf.P[2] - surf.z0, H: wave.H, rode: true };
  game.rides++; store.set('rides', game.rides); game.scores.push(sc); const id = place.id, b = game.best[id] ||= {}; if (sc > (b.wave || 0)) { out.record = b.wave > 0; b.wave = sc; } if (game.heat && game.scores.length === 5) { const tot = game.total(); if (tot > (b.heat || 0)) { out.heatRecord = b.heat > 0; b.heat = tot; } } store.set('best', game.best);
  game.state = scene = 'sheet'; under = white = 0; cam.back = false; film(); ui.sheet(out); if (sc > 0) Hub.report(document.getElementById('s-hub'), run, { ride: String(log) });
}
game.total = () => { const a = [...game.scores].sort((x, y) => y - x); return (a[0] || 0) + (a[1] || 0); };
function events() {
  for (const e of surf.ev) { if (e.type === 'trick') { ui.trick(e.name, e.pts); if (/^Barrel/.test(e.name) && surf.mode === 'ride') { spit = 1; wet = Math.max(wet, .5); sound.hit('hit2', .5, 1.25); } } if (e.type === 'launch') burst = .35; if (e.type === 'land') { burst = .8; sound.hit('hit2', .35, 1.5); } if (e.type === 'up') sound.hit('hit2', .15, 1.6); if (e.type === 'wipe') { burst = 1.2; sound.hit('hit1', .95); } }
}
// ---------------------------------------------------------------- the replay
function film() { // the whole ride, cut between three angles, slowest at the best moment
  rep = null; const from = rec.findIndex(r => r.rideT > 0); if (from < 0) return; const over = rec.findIndex(r => r.mode === 'wipe'), a = rec.slice(Math.max(0, from - 18), over < 0 ? undefined : over + 62); rec = []; if (a.length < 40) return;
  const t0 = a[0].T, t1 = a[a.length - 1].T - .05, up = a.find(r => r.rideT > 0), b = surf.tricks.reduce((m, q) => !m || q.pts > m.pts ? q : m, null), at = b ? up.T - up.rideT + b.t : (t0 + t1) / 2, tube = b?.id === 'tube', slow = tube ? [at - 1.9, at + .1] : [at - .95, at + .2];
  const cuts = []; let t = t0, n = tube ? 0 : 1; while (t < t1) { let e = t + 5.2; if (e > slow[0] - .7 && e < slow[1] + .9) e = slow[1] + .9; if (t1 - e < 2.5) e = t1 + 1; const has = t < at && e > at; cuts.push({ t: e, shot: has ? tube ? 2 : 0 : n % 3 }); n = (has ? tube ? 2 : 0 : n) + 1; t = e; }
  rep = { a, t0, t1, slow, cuts, t: Math.max(t0, slow[0] - 4), i: 0, k: -1, cut: true, last: -1 };
}
function playback(dt) {
  const a = rep.a, [p, q] = rep.slow, k = smooth(p - .5, p, rep.t) * smooth(q + .6, q, rep.t), d = dt * mix(.85, .3, k); if (!rep.cut) rep.t = Math.min(rep.t + d, a[a.length - 1].T); if (rep.t >= rep.t1 - .15 && !pending && game.state === 'sheet') { const r = rep; cut(() => { r.t = r.t0; r.i = 0; r.last = -1; r.cut = true; }); }
  let i = rep.i; while (i < a.length - 2 && a[i + 1].T <= rep.t) i++; rep.i = i; const A = a[i], B = a[i + 1], u = clamp((rep.t - A.T) / Math.max(1e-4, B.T - A.T)); let s = { ...num(A, B, u), mode: A.mode, h: V.norm(V.mix(A.h, B.h, u)), N: V.norm(V.mix(A.N, B.N, u)), up: V.norm(V.mix(A.up, B.up, u)), burst: 0, spit: 0 }; if (A.mode !== B.mode) s.spin = A.spin;
  if (rep.last >= 0) for (let j = rep.last + 1; j <= i; j++) { s.burst = Math.max(s.burst, a[j].burst); s.spit = Math.max(s.spit, a[j].spit); } rep.last = i; Object.assign(wave, s.w); wave.vp = (B.w.zb - A.w.zb) / Math.max(1e-4, B.T - A.T); shoreX = s.shoreX; if (rep.cut) { fx.clear(); actor.cur = null; actor.pr = undefined; shownH = null; }
  s = show(d, { ...s, cut: rep.cut }, wave); let c = rep.cuts.findIndex(x => rep.t < x.t); if (c < 0) c = rep.cuts.length - 1; const asp = aspect(), wide = asp > 1.15; cam.photo(d, s, wave, rep.cut || c !== rep.k, rep.cuts[c].shot, asp, wide ? .46 * place.dir : 0, wide ? 0 : .42); rep.k = c; rep.cut = false; return s;
}
// ---------------------------------------------------------------- one picture
const DOWN = .95, UP = 2.0, END = 3.2; // wiped out: thrown about, held under, back up behind the wave, score
function ride(dt, inp) {
  const live = game.state === 'ride' && !pending; if (surf.over) clock += dt; const air = surf.mode === 'air' && surf.big; slowT = mix(slowT, air ? .72 : 1, 1 - Math.exp(-dt * 6)); const d = dt * slowT; if (surf.mode === 'ride' && surf.thL === undefined) surf.thL = surf.th; const before = surf.mode, was = surf.th;
  const inputs = DEV && game.auto ? pilot.input(surf, d) : live ? inp : { steer: 0 }; surf.step(...(surf.over ? [d, inputs] : log.step(d, inputs))); if (surf.over) scored ??= surf.score(); if (surf.mode === 'air' && before !== 'air') surf.thL = was; surf.jolt = Math.max(0, (surf.jolt || 0) - d * 2.5); events(); shoreX += wave.c * d; let s = snap(surf); s.burst = burst; s.spit = spit; burst = spit = 0;
  kept = [Math.max(kept[0], s.burst), Math.max(kept[1], s.spit)]; if (!rec.length || surf.t - rec[rec.length - 1].T > .0155) { rec.push({ ...s, T: surf.t, burst: kept[0], spit: kept[1] }); kept = [0, 0]; if (rec.length > 60 * 80) rec.shift(); }
  s = show(d, { ...s, cut: warm }, wave); const rode = surf.rideT > 0, wipe = surf.mode === 'wipe', q = clock; if (wipe && q > UP) cam.behind(d, s, wave, !cam.back, aspect(), (q - UP) * wave.c * .55); else cam.chase(d, s, wave, warm, game.view === 1, aspect()); cam.back = wipe && q > UP; warm = false;
  const close = smooth(3.6, 4.6, wave.phase(cam.p[2])) * smooth(3 * wave.H, wave.H, cam.p[0]); wet = clamp(wet + dt * (close * .5 + surf.spray * .12 - .16), 0, .85); if (game.state === 'ride') ui.hud(surf, wave, dt); if (!surf.over) return;
  if (wipe && rode) { under = smooth(DOWN - .1, DOWN + .05, q) * smooth(UP + .12, UP, q); white = Math.max(.8 * smooth(DOWN - .4, DOWN - .05, q) * smooth(DOWN + .32, DOWN, q), .7 * smooth(UP - .2, UP, q) * smooth(UP + .55, UP + .05, q)); if (q > UP) wet = Math.max(wet, .7 - (q - UP) * .4); if (live && (q > END || (q > .6 && inp.skip))) cut(finish); }
  else if (live && (q > (rode ? 2.4 : 1.1) || (q > .6 && inp.skip))) { if (rode) cut(finish); else { ui.missed(surf.over); game.next(); } }
}
function tick(dt) {
  game.time += dt; const inp = input.read(dt); if (inp.pause) { if (game.state === 'ride') game.pause(true); else if (game.state === 'pause') game.pause(false); else if (game.state === 'sheet') ui.back(); } if (inp.view && game.state === 'ride') game.set('view', (game.view + 1) % 2);
  const still = game.state === 'pause'; if (!still) { if (pending && fade > .97 && !hold) { const f = pending; pending = null; fadeTo = 0; f(); } fade = clamp(fade + clamp(fadeTo - fade, -dt * 2.6, dt * 6)); }
  let v = null; if (scene === 'menu') { wave.step(dt); wave.set(clamp(place.hollow + .18)); wave.vp = 0; shoreX = 90; fx.quality = Q[game.quality].fx; fx.update(dt, wave, null, place.wind, cam.p); const asp = aspect(), wide = asp > 1.1; cam.drift(dt, wave, asp, wide ? .38 * place.dir : 0, wide ? .16 : .22); wet = Math.max(0, wet - dt); if (wave.zb > 700 && !pending && game.state === 'menu') cut(beach); }
  else if (scene === 'ride') { if (game.state === 'ride') ride(dt, inp); } else if (scene === 'free') { if (game.state === 'ride') roam(dt, inp); } else if (rep) { v = playback(dt); wet = Math.max(0, wet - dt * .5); }
  const near = smooth(-2.2 * wave.Ls, 0, -(cam.p[2] - wave.zb)) * smooth(9 * wave.H, 2 * wave.H, Math.abs(cam.p[0])) * wave.A, on = (scene === 'ride' || scene === 'free') && !still; sound.vol = game.volume ** 2;
  sound.update({ near, size: place.H, speed: on && surf.mode === 'ride' ? surf.speed : v?.mode === 'ride' ? v.speed : 0, spray: on ? surf.spray : v?.spray || 0, cov: on ? surf.cov || 0 : 0, under: on ? under : 0, still, scene, paddle: on && surf.mode === 'paddle' ? surf.paddling : 0, slow: scene === 'sheet' });
}
function draw() {
  const me = scene !== 'menu' && !cam.back && actor.cur; const L = place.light, acts = me ? [{ B: actor.B, board: actor.board, look: actor.look, kit: actor.look.kit, kit2: actor.look.kit2, dim: 1 - .55 * (rep ? 0 : surf.cov || 0) }] : []; const sh = Math.sin(game.time * 31) * .5 + Math.sin(game.time * 47); const am = (scene === 'ride' || scene === 'free') && game.state === 'ride' && !surf.over ? .012 * clamp((surf.speed - 14) / 10) + .010 * (surf.cov || 0) : 0;
  R.draw({ wave, sea: scene === 'free' ? sea.list : null, landZ: scene === 'free' ? landP[1] : 0, cam: { p: cam.p, t: V.add(cam.t, [0, sh * am, sh * am]), fov: cam.fov }, focus: me ? actor.P : cam.t, light: L, actors: acts, time: game.time + 30, shoreX: scene === 'free' ? 170 - landP[0] : Math.min(shoreX, 330), wake: fx, post: { uFlip: flip() ? 1 : 0, uWet: wet, uUnder: under, uWhite: white, uFade: smooth(0, 1, fade) } });
}
function size() { const q = Q[game.quality], d = Math.min(devicePixelRatio || 1, 2) * q.px, w = canvas.clientWidth, h = canvas.clientHeight; const k = Math.min(1, 2560 / (Math.max(w, h) * Math.max(1, d))); const px = Math.max(.5, Math.min(d, q.px * 1.5) * k); canvas.width = Math.max(2, Math.round(w * px)); canvas.height = Math.max(2, Math.round(h * px)); R.resize(canvas.width, canvas.height, q.ms); }
let lastT = 0; function loop(t) { requestAnimationFrame(loop); const dt = Math.min(.05, (t - lastT) / 1000 || .016); lastT = t; if (game.manual || game.lost || gl.isContextLost()) return; tick(dt); draw(); ui.frame(dt); }
async function boot() {
  ui = game.ui = new UI(game, input); if (!init(canvas)) return ui.fail('This game needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings.');
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); game.lost = true; game.pause(true); sound.ac?.suspend(); ui.fail('The graphics card was reset. Reload the page to carry on; your best scores are kept.'); });
  R = new Renderer(); R.boardM = boardMesh(); await R.surfers(); fx = new Fx(R.spray); actor = new Surfer(R.rig, LOOKS[game.look], 1); pilot = new Pilot(); addEventListener('resize', size); size(); beach(); game.menu(); document.body.classList.add('ready');
  canvas.addEventListener('webglcontextrestored', () => { try { const t = +sessionStorage.getItem('overhead.lost') || 0; sessionStorage.setItem('overhead.lost', Date.now()); if (Date.now() - t > 60000) location.reload(); } catch { } });
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => sound.start(), { once: true }); // browsers keep a page silent until it is touched
  addEventListener('blur', () => game.pause(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(true); if (sound.ac) document.hidden ? sound.ac.suspend() : sound.ac.resume(); });
  Object.assign(game, { tick, draw, R, cam, fx, pilot }); for (const [k, f] of Object.entries({ surf: () => surf, sea: () => sea, wave: () => wave, actor: () => actor, rep: () => rep, scene: () => scene, under: () => under, pending: () => pending, fade: () => fade })) Object.defineProperty(game, k, { get: f }); if (DEV) window.game = game; requestAnimationFrame(loop);
  addEventListener('hub:progress', () => { game.best = store.get('best', {}); game.rides = store.get('rides', 0); ui.mend(); ui.bests(); });
  if (Hub.daily) game.start(false);
}
boot().catch(e => { console.error(e); (ui || new UI(game, input)).fail(/load|fetch/i.test(e.message) ? 'Some of the game files did not load. Check your connection, then reload.' : 'The game could not start: ' + e.message); });
