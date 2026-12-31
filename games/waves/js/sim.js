// The surfing. No graphics in here, so it can be run and measured from Node.
// Two directions on the face: e1 runs down the line, e2 straight up the face. theta is the board's heading between them:
// 0 = down the line, + = up towards the lip, - = down towards the trough.
import * as X from '../../../shared/fix.js'; import { clamp, mix, smooth, V } from './gl.js'; import { G, TIP, CREST, tab } from './wave.js';
const D = Math.PI / 180, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const NAMES = { bottom: 'Bottom turn', carve: 'Carve', snap: 'Snap', lip: 'Off the lip', cut: 'Cutback', round: 'Roundhouse', tube: 'Barrel', air: 'Air', late: 'Late drop' };
const WORTH = { bottom: .35, carve: .7, snap: 1.35, lip: 1.9, cut: 1.35, round: 1.7, late: .8 };
export class Surf {
  constructor(wave, dir = 1) {
    this.w = wave; this.dir = dir; this.mode = 'wait'; this.t = 0; const H = wave.H, x = 5.9 * H; this.P = [x, 0, 0]; this.V = [-wave.c, 0, 0]; this.u = .97; this.th = -Math.PI / 2; this.om = 0; this.f = wave.frame(.97, 0); this.up = [0, 1, 0]; this.acc = [0, 0, 0]; this.bank = 0; this.crouch = 0; this.pop = 0;
    const set = () => { wave.zb = -wave.peel * ((this.P[0] - .9 * H) / wave.c + .8) - .62 * wave.Ls; }; set(); this.P[0] = Math.min(x, wave.pos(.985, 0)[0]); set(); // so the peak reaches you just as the wave does
    this.u = wave.near(this.P[0], 0, 0, .9, 40); this.f = wave.frame(this.u, 0); this.P = [...this.f.P];
    this.ev = []; this.tricks = []; this.count = {}; this.sum = 0; this.tube = 0; this.tubeNow = 0; this.best = 0; this.top = 0; this.rideT = 0; this.trouble = 0; this.slow = 0; this.turn = { a: 0, y: 0, t: 0, top: 0, quiet: 0 }; this.last = {}; this.load = 0; this.spin = 0; this.grab = 0; this.airT = 0; this.spray = 0; this.slip = 0; this.idle = 1; this.z0 = 0; this.paddling = 0; this.warn = 0; this.warnWhy = ''; this.over2 = 0; this.exitT = 0; this.wish = 0; this.armed = false; this.deep = 0;
  }
  get speed() { const V0 = this.V; return X.hypot(V0[0] + this.w.c, V0[2]); }
  /** heading and right-hand side of the board on the surface */
  axes(th = this.th) { const { e1, e2 } = this.f, c = X.cos(th), s = X.sin(th); return V.add(V.mul(e1, c), e2, s); }
  say(type, name, pts) { this.ev.push({ type, name, pts, t: this.t }); }
  score() { const len = clamp((this.P[2] - this.z0) / 260); const ride = this.rideT > 1 ? .03 + .1 * len : 0; return Math.min(10, 10 * (1 - X.exp(-X.pow(this.sum / 15.2, 1.8) - ride))); }
  trick(id, mult = 1, label) { const n = this.count[id] = (this.count[id] || 0) + 1, sp = clamp(this.speed / (this.w.c * 1.35), .6, 1.25), pts = WORTH[id] * mult * sp * X.pow(.72, n - 1); this.sum += pts; this.tricks.push({ id, name: label || NAMES[id], pts, t: this.rideT }); this.say('trick', label || NAMES[id], pts); this.last[id] = this.t; }
  end(mode, why) { if (this.over) return; this.over = why; this.mode = mode; this.endT = this.t; if (this.tubeNow > .5 && mode === 'wipe') this.tubeNow = 0; this.closeTube(); this.say(mode, why); }
  closeTube() {
    const s = this.tubeNow; this.tubeNow = 0; if (s <= .45) return; const n = this.nt = (this.nt ?? -1) + 1, k = X.pow(.55, n), name = s < 1 ? 'Head dip' : `Barrel, ${s.toFixed(1)} s`;
    const pts = k * (s < 1 ? .3 : Math.min(10, .6 + 2 * X.pow(s, .95) * (.7 + .5 * (this.deepest || 0)))); this.deepest = 0; this.sum += pts; this.tube += s; this.best = Math.max(this.best, s); this.last.tube = this.t; this.tricks.push({ id: 'tube', name, pts, t: this.rideT }); this.say('trick', s < 1 ? name : `Barrel, ${s.toFixed(1)} seconds`, pts);
  }
  step(dt, inp) { const n = Math.max(1, Math.ceil(dt * 125)); this.ev.length = 0; for (let i = 0; i < n; i++) { this.sub(dt / n, inp); inp = { ...inp, jump: false, release: false }; } }
  sub(dt, inp) {
    const { w } = this; w.step(dt); this.t += dt; const M0 = this.mode;
    if (M0 === 'wait' || M0 === 'paddle') this.prone(dt, inp); else if (M0 === 'ride') this.ride(dt, inp); else if (M0 === 'air') this.air(dt, inp); else if (M0 === 'wipe') this.tumble(dt); else if (M0 === 'out') this.glide(dt);
  }
  surface(dt) { // put the point back on the water and take out the speed into it. Returns how far above the water it was
    const { P, w } = this, u0 = this.u; this.u = w.near(P[0], P[1], P[2], this.u, 5); const f = this.f = w.frame(this.u, P[2]), a = w.pos(this.u, P[2], w.zb + w.vp * .02), N = f.N, wn = V.dot(V.sub(a, f.P), N) / .02, r = V.sub(P, f.P), d = V.dot(r, N), q = V.dot(r, f.T); this.wn = wn; const vn = V.dot(this.V, N) - wn;
    if (Math.abs(q) < .08) f.P = V.add(f.P, f.T, q); // near() works in steps of about a centimetre; without this the board shivers
    return { d, vn, u0, f };
  }
  prone(dt, inp) {
    const { w } = this, slope = X.acos(clamp(this.f.N[1])), H = w.H; this.th += -(inp.steer || 0) * -this.dir * dt * .9 * (this.mode === 'paddle' ? 1 : .6); const ph0 = w.phase(this.P[2]); if (this.caught && !inp.steer) this.th += (-52 * D - this.th) * (1 - X.exp(-dt * 2.2 * smooth(.9, 1.7, ph0))); /* angles away as the lip comes round */ this.th = clamp(this.th, -150 * D, -40 * D);
    this.paddling = mix(this.paddling, inp.up ? 1 : 0, 1 - X.exp(-dt * 5)); this.mode = inp.up || this.paddling > .3 ? 'paddle' : 'wait';
    const h = this.axes(), fl = V.mul(this.f.e2, w.flow(this.P[1])), rel = V.sub(this.V, fl); let vf = V.dot(rel, h); const drag = vf > 4 ? .0125 * vf * vf + .5 : .16 * vf * vf + .3 * vf; const g = V.add([0, -G, 0], this.f.N, G * this.f.N[1]);
    const pull = this.paddling * (1.15 + 5.2 * (w.c / 12.5) * (w.c / 12.5) * smooth(.12, .34, slope)); vf += (V.dot(g, h) * (vf > 1.5 || this.paddling > .3 ? 1 : .15) + pull - drag) * dt; const side = V.sub(rel, V.mul(h, V.dot(rel, h))), k = X.exp(-dt * 3); this.V = V.add(V.add(fl, h, vf), side, k); this.P = V.add(this.P, this.V, dt);
    const s = this.surface(dt); this.P = s.f.P; this.V = V.add(this.V, s.f.N, -s.vn); this.up = V.norm(V.mix(this.up, s.f.N, 1 - X.exp(-dt * 6))); const rx = this.V[0]; this.caught = this.paddling > .2 && slope > .22 && rx > -w.c * .5; this.ready = this.caught; const ph = w.phase(this.P[2]);
    this.wish = inp.jump || inp.space ? .7 : Math.max(0, this.wish - dt); if (this.caught && this.wish > 0) { this.wish = 0; this.armed = false; this.mode = 'ride'; this.pop = .55; this.rideT = 0; this.z0 = this.P[2]; this.say('up'); if (ph > 1.45 && this.P[1] > .35 * H) this.lateDrop = 1; this.idle = 1; return; }
    if (ph > 2.6 && this.u > .3 && this.u < .95) return this.end('wipe', 'Caught inside'); if (slope > 1.12 && this.u > .4) return this.end('wipe', 'Pitched over the falls'); if (this.u < CREST - .06) this.end('out', 'The wave went by');
  }
  ride(dt, inp) {
    const { w } = this, H = w.H * w.A; this.rideT += dt; this.pop = Math.max(0, this.pop - dt); const st = (inp.steer || 0) * this.dir, ph = w.phase(this.P[2]), yn = this.P[1] / H; this.ph = ph; this.yn = yn; if (!inp.space) this.armed = true; this.coy = Math.max(0, (this.coy || 0) - dt); if (inp.release && this.load > .15 && yn > .2 && yn <= .6 && this.V[1] > 2 && ph > .35 && ph < 2.3) this.coy = .4; /* let go just before the lip: still counts */ const press = (inp.space && this.armed) || this.coy > 0;
    const fl = w.flow(this.P[1]), f = this.f, Ny = f.N[1], Vw = V.add(V.mul(f.e2, fl), f.N, this.wn || 0); let rel = V.sub(this.V, Vw); const v1 = V.dot(this.V, f.e1), spd = Math.max(.1, V.len(rel)); this.stall = !!inp.down; this.drive = !!inp.up;
    // hands off: the board settles into a line that holds its height, a little ahead of the lip
    this.idle = Math.abs(st) > .08 ? 0 : this.idle + dt; const free = this.idle > .12, tubey = smooth(2.3, 3, ph); let want; { const yt = mix(mix(.34, .12, tubey), .1, this.pop > 0 ? 1 : 0), vy = clamp((yt - yn) * H * .9 + Math.max(0, -yn) * 24, -5, 6); want = X.atan2(vy - fl, Math.max(4, Math.max(v1, w.vp * .8))); if (this.rideT < 1.1) want = mix(-78 * D, want, smooth(.25, 1.1, this.rideT)); }
    let om; const rate = (2.05 + (inp.down ? .75 : 0)) * clamp(1.15 - (spd - w.c) * .018, .75, 1.15) * (this.pop > 0 ? .35 : 1);
    if (free) { const e = want - this.th, m = 1.5 + smooth(.9, 1.8, Math.abs(e)); om = clamp(e * 3.2, -m, m) * smooth(.12, .5, this.idle); } else om = st * rate;
    const fly = press && ph < 2.15; if (om > 0) { const top = mix(60, 35, smooth(.25, .6, yn)) * (fly ? 1 : 1 - .75 * smooth(1.75, 2.4, ph)) * D; om *= 1 - smooth(top, top + 30 * D, this.th); } else om *= 1 - smooth(150 * D, 180 * D, -this.th);
    const sg = this.P[2] - w.zb + (this.V[2] - w.vp) * .45, far = mix(82, 172, smooth(0, 1.15, sg / w.Ls)) * D, past = -this.th - far; if (past > 0) om += Math.min(3, past * 4.5); // turning back towards the foam, the wave pushes the nose round before you reach it
    // the lip throws the nose back down, unless you are loading up to fly
    if (yn > .60 && om > 0 && st > 0 && ph > 1.6) om *= 1 - .55 * smooth(.6, .78, yn); if (!fly && ph > 1.3) { const q = Math.max(smooth(.62, .74, yn) * smooth(1.3, 1.9, ph), smooth(.45, 0, Ny) * smooth(1.7, 2.2, ph)); om = mix(om, Math.min(om, clamp((-1.35 - this.th) * 2.5, -3.3, .2)), q); }
    const need = this.rideT < 5 ? 1.5 : .9, leaving = this.exitT > need; if (!fly && !leaving && st < .5 && ph < 2) om = mix(om, Math.min(om, clamp((-1.2 - this.th) * 3, -4, .5)), smooth(.55, .47, this.u)); // on top of the lip the nose drops over quickly
    this.om = mix(this.om, om, 1 - X.exp(-dt * 9)); this.th += this.om * dt; // unwrapped, so turns can be added up
    // the fins turn the flow towards the board's heading; most of the speed is kept
    const h = this.axes(), dir = V.mul(rel, 1 / spd), ca = clamp(V.dot(dir, h), -1, 1), be = X.acos(ca), grip = Math.min(9, 60 / spd) * (inp.down && be > .3 ? .75 : 1); this.slip = be; let ax = V.cross(dir, h); const al = V.len(ax); let sideA = 0;
    if (al > 1e-4) { const turn = Math.min(be, grip * be * dt + .25 * dt); ax = V.mul(ax, 1 / al); rel = V.rot(rel, ax, turn); sideA = turn / dt * spd; } const loss = .30 * be * be / (1 + be); rel = V.mul(rel, X.exp(-loss * dt * 1.6));
    // deep in the barrel the board rides on churned water: the longer and deeper, the less it holds
    const s0 = w.zb - this.P[2]; this.deep = this.riskT ? clamp((s0 - .55 * w.Lf) / (.45 * w.Lf + Math.min(w.Lb, 1.1 * H) + .6), 0, 1.5) : 0; const churn = this.riskT ? .3 * this.deep * smooth(.5, 3, this.riskT) + 1.2 * smooth(4, 8, this.riskT) + .8 * Math.max(0, this.riskT - 7) + .9 * Math.max(0, this.tubeNow - 7) : 0;
    const auto = free && !inp.down ? smooth(1.45, 1.9, ph) * (1 - .5 * smooth(2.6, 3.1, ph)) * (1 - smooth(4.4, 4.7, ph)) : 0, go = Math.max(this.drive && !this.stall ? 1 : 0, auto * .9); // trimming by itself when the lip gets close
    let kd = .0118 * (this.stall ? 2.7 : mix(1, .74, go)) * (1 + churn); if (ph > 4.5) kd *= 1.7; kd *= 1 + 1.6 * smooth(.1, .9, -X.cos(this.th)); const v = V.len(rel), over = Math.max(0, v - Math.min(w.c * 1.6, 21)), push = go * (1.5 + tubey * .8) * Math.max(.45, smooth(.02, .3, X.acos(clamp(Ny)))); rel = V.add(rel, V.norm(rel), (-kd * v * v - over * over * .35 + push) * dt);
    const old = this.V; this.V = V.add(V.add(rel, Vw), [0, -G, 0], dt); this.P = V.add(this.P, this.V, dt); const old0 = this.P, s = this.surface(dt), N = s.f.N;
    if (ph > 4.1 && V.len(V.sub(s.f.P, old0)) > 30 * dt + .02) return this.end('wipe', this.tubeNow || this.cov > .3 ? 'The foam ball caught you' : 'The whitewater caught you'); // the back wall of the tube
    // pressing and releasing, for airs
    if (press) this.load = Math.min(1, this.load + dt * 2.2); const hop = inp.release && this.load > .15 && !this.pop && !this.coy; if (!press && !hop) this.load = Math.max(0, this.load - dt * 4);
    const rising = this.V[1], nearLip = yn > .60 && ph > .35 && ph < 2.3, leave = nearLip && (this.u < .52 || (s.d > .001 && s.vn > Math.max(1.4, G * N[1] * .16 + 1.1))); if (hop || (press && leave && this.load > .3 && rising > .8)) return this.launch(hop, nearLip, N);
    // going over the back has to be meant: keep turning up at the top. Otherwise the lip or the shoulder puts you back on the face
    this.exitT = st > .5 && !press && yn > .55 && ph < 1.5 ? this.exitT + dt : Math.max(0, this.exitT - dt * 3); let lim = 99; if (!leaving && ph < 2.6) lim = this.u < .53 ? clamp((this.u - .5) * H * 8, -4, 2) + .4 : 2.2 + 2.6 * Math.max(0, .70 - yn) * H * (fly ? 1.5 : 1); // the climb slows as the lip comes near, which leaves time to turn
    if (ph > 1.5 && Ny < .5) lim = Math.min(lim, (Ny + .05) * 12 + 3 * (1 - smooth(1.5, 2, ph)));
    if (lim < 99) { const c2 = V.dot(this.V, s.f.e2); if (c2 > lim) { const less = Math.min((this.u < .5 ? 200 : 90) * dt, (c2 - lim) * (1 - X.exp(-dt * (ph > 1.9 && st > .5 ? 5 : this.u < .5 ? 22 : 12)))); this.V = V.add(V.add(this.V, s.f.e2, -less), s.f.e1, v1 > 0 ? less * .35 * (1 - smooth(w.c * 1.05, w.c * 1.3, this.speed)) : 0); if (yn > .62) this.spray = Math.max(this.spray, .7 * smooth(0, 3, c2 - lim)); } }
    { const along = V.dot(this.V, s.f.e1), most = w.vp * 1.7; if (along > most) this.V = V.add(this.V, s.f.e1, (most - along) * (1 - X.exp(-dt * 1.6))); } // outrunning the wave there is less and less to ride on
    { const g = this.speed, most = w.c * 1.6; if (g > most) { const k = 1 - Math.min(.5, (g - most) / g * (1 - X.exp(-dt * (g > w.c * 1.9 ? 30 : 5)))); this.V = [(this.V[0] + w.c) * k - w.c, this.V[1] * k, this.V[2] * k]; } } // the board starts to chatter
    this.P = s.f.P; this.V = V.add(this.V, N, this.wn - V.dot(this.V, N)); { const g0 = X.hypot(old[0] + w.c, old[2]), g1 = this.speed, mx = Math.max(23.5, g0 - (g0 > 25 ? 30 * dt : 0)) + 8 * dt; if (g1 > mx) { const k = mx / g1; this.V = [(this.V[0] + w.c) * k - w.c, this.V[1], this.V[2] * k]; } } /* a wall closing behind you shoves, it does not fire you out */ this.gn = -s.vn / dt;
    const a = V.mul(V.sub(this.V, old), 1 / dt); this.acc = V.mix(this.acc, a, 1 - X.exp(-dt * 9)); this.felt(dt); this.spray = mix(this.spray, clamp((sideA - 7) / 26) * clamp(v / 14, 0, 1.4), 1 - X.exp(-dt * 12)); this.top = Math.max(this.top, this.speed); this.turns(dt, yn, ph, st); this.checks(dt, ph, yn, s.f, st);
  }
  felt(dt) { const g = V.add(this.acc, [0, G, 0]); let u = V.norm(V.add(V.mul(V.norm(g), .8), this.f.N, .55)); if (V.dot(u, this.f.N) < .45) u = V.norm(V.add(u, this.f.N, .7)); this.up = V.norm(V.mix(this.up, u, 1 - X.exp(-dt * 8))); }
  /** A turn is a stretch of steady rotation in one direction. It gets a name when it ends, from where it was made and how far it went */
  turns(dt, yn, ph, st) {
    const T = this.turn, o = this.om; if (this.lateDrop && this.rideT > 1.6) { this.lateDrop = 0; this.trick('late'); }
    if (Math.abs(o) > .5 && (T.a === 0 || Math.sign(o) === Math.sign(T.a))) { if (T.a === 0) { T.from = this.th; T.low = 9; T.by = 0; T.pow = 0; T.ph = ph; } T.a += o * dt; T.t += dt; T.quiet = 0; T.top = Math.max(T.top, yn); T.low = Math.min(T.low, yn); T.ph = Math.max(T.ph, ph); T.by += Math.abs(st) > .3 && Math.sign(st) === Math.sign(o) ? dt : 0; T.pow = Math.max(T.pow, this.spray); return; }
    if (T.a === 0) return; T.quiet += dt; if (T.quiet < .09 && Math.sign(o) === Math.sign(T.a)) return;
    this.turn = { a: 0, y: 0, t: 0, top: 0, quiet: 0 }; const a = Math.abs(T.a) / D, end = this.th / D, from = T.from / D, pw = .7 + .5 * clamp(T.pow); if (T.by < .25 * T.t || T.by < .12) return; // the board did that, not you
    let id; if (T.a > 0) { if (from < -95 && a > 55 && this.t - (this.last.cut ?? -9) < 3.5) id = 'round'; else if (T.low < .2 && a > 42 && from > -115) id = 'bottom'; }
    else if (T.top > .62 && a > 75 && end > -128 && T.ph > 1.2) id = 'lip'; else if (end < -105 && a > 85) id = 'cut'; else if (T.top > .52 && a > 75) id = 'snap'; else if (T.top > .26 && a > 55) id = 'carve';
    if (id && this.t - (this.last[id] ?? -9) > 1.2) this.trick(id, pw * (id === 'bottom' ? 1 : mix(.65, 1.2, smooth(.6, 1.6, T.ph))));
  }
  covered(ph = this.ph) { if (!(ph > 2.45 && ph < 4.55) || this.u < .5 || this.u > .885) return 0; const w = this.w, tip = w.pos(TIP, this.P[2]), roof = w.pos(.585, this.P[2]); return tip[0] > this.P[0] + .35 && roof[1] > this.P[1] + .6 ? 1 : 0; }
  checks(dt, ph, yn, f, st) {
    const { w } = this, cov = this.covered(ph); this.cov = mix(this.cov || 0, cov, 1 - X.exp(-dt * 7)); let warn = 0, why = '';
    this.riskT = cov && ph > 3 ? (this.riskT || 0) + dt : cov || (this.gap || 0) < .5 ? this.riskT || 0 : 0; // being covered counts at once, the danger only from deeper in
    if (cov) { this.tubeNow += dt; this.gap = 0; this.deepest = Math.max(this.deepest || 0, clamp(this.deep)); if (this.tubeNow - dt < .45 && this.tubeNow >= .45) this.say('tubein'); } else if (this.tubeNow) { this.gap = (this.gap || 0) + dt; if (this.gap > .5) this.closeTube(); }
    // the lip: a brush only warns, staying under it does not
    let hit = 0; if (ph > 2.35 && ph < 4.2 && this.pop <= 0 && !cov) { const hd = V.add(this.P, this.up, mix(1.45, .95, this.cov)); let m = 9; for (let i = 0; i < 9; i++) { const q = w.pos(.40 + i * .011, this.P[2]); m = Math.min(m, X.hypot(q[0] - hd[0], q[1] - hd[1])); } this.lipD = m; if (m < .38 + w.H * .012) hit = 1; }
    this.lipT = hit ? (this.lipT || 0) + dt : Math.max(0, (this.lipT || 0) - dt * .7); if (this.lipT > .2) return this.end('wipe', 'The lip landed on you'); if (this.lipT) { warn = .4 + this.lipT * 3; why = 'lip'; }
    this.over2 = f.N[1] < -.32 && ph > 1.9 ? this.over2 + dt * (f.N[1] < -.7 ? 2 : 1) : Math.max(0, this.over2 - dt); if (this.over2 > .28) return this.end('wipe', 'Sucked over the falls'); if (f.N[1] < .1 && ph > 1.6 && yn > .4) { warn = Math.max(warn, .4 + this.over2 * 2.1); why ||= 'high'; }
    const white = (ph > 4.42 || this.deep > 1.05) && this.u > .3 && this.u < .97, away = this.drive || st > .3; if (white) this.trouble += dt * (ph < 5.4 ? 1.35 : .8) * (away ? .7 : 1); else this.trouble = Math.max(0, this.trouble - dt * 1.5); if (this.trouble > 1) return this.end('wipe', this.tubeNow > .3 || this.t - (this.last.tube ?? -9) < 1 ? 'The foam ball caught you' : 'The whitewater caught you'); if (this.trouble > warn) { warn = this.trouble; why = 'foam'; }
    const v = V.len(V.sub(this.V, V.mul(f.e2, w.flow(this.P[1])))); this.slow = v < 5 ? this.slow + dt : 0; if (this.slow > 1.1) return this.end('wipe', 'You lost your speed'); this.warn = clamp(warn); this.warnWhy = why;
    if (this.u < CREST - .035) return this.end('out', this.rideT > 3 ? 'Kicked out' : 'Off the back'); if (w.A < .42) return this.end('out', 'You rode it to the end');
  }
  launch(hop, lip, N) { const w = this.w; this.mode = 'air'; this.airT = 0; this.spin = 0; this.grab = 0; this.th0 = this.th; if (hop) this.V = V.add(V.add(this.V, N, 1.6 + 1.6 * this.load), [0, 1, 0], lip ? 1.8 * this.load : 0); if (lip) { this.V[0] = Math.max(this.V[0], 1.2 + w.H * .22 + 2.2 * (1 - smooth(.7, 1.6, this.ph))); this.V[1] = clamp(this.V[1], 3.6, 7.5); this.V[2] = Math.max(this.V[2], w.vp * .9); } else { this.V[0] = Math.max(this.V[0], -2.5); this.V[1] = Math.min(this.V[1], 4); } this.coy = 0; this.load = 0; this.big = lip; this.hd = this.axes(); this.airUp = this.up; this.turn = { a: 0, y: 0, t: 0, top: 0, quiet: 0 }; this.say('launch'); this.peak = 0; }
  air(dt, inp) {
    const { w } = this; this.airT += dt; this.rideT += dt; this.spray *= X.exp(-dt * 18); this.V[1] -= G * dt; this.P = V.add(this.P, this.V, dt); const tw = (inp.steer || 0) * this.dir; this.om = mix(this.om, tw * 5.6, 1 - X.exp(-dt * 7)); this.spin += this.om * dt; if (Math.abs(tw) < .1) { const fl = V.mul(this.f.e2, w.flow(this.f.P[1])), rl = V.sub(this.V, fl); let e = wrap(X.atan2(V.dot(rl, this.f.e2), V.dot(rl, this.f.e1)) - this.th0 - this.spin); if (Math.abs(e) > Math.PI / 2) e -= Math.sign(e) * Math.PI; this.th0 += clamp(e * 4, -3, 3) * dt; } this.grab = mix(this.grab, inp.space || inp.up ? 1 : 0, 1 - X.exp(-dt * 9)); if (this.grab > .6) this.held = (this.held || 0) + dt;
    this.up = V.norm(V.mix(this.up, V.norm([.35, 1, 0]), 1 - X.exp(-dt * 2.5))); this.acc = [0, 0, 0]; const z = this.P[2], pz = w.phase(z); let u = w.near(this.P[0], this.P[1], z, this.V[1] > 0 ? .5 : this.u, 60), f = w.frame(clamp(u, .345, .98), z); if (pz > 2.2 && u > .455 && u < .62 && f.N[1] < .1) { u = w.near(this.P[0], this.P[1], z, .8, 34); f = w.frame(u, z); } /* past the lip it is the face below that counts */ let d = V.dot(V.sub(this.P, f.P), f.N); if (this.P[1] < -.3 * w.H) { u = w.near(this.P[0], 0, z, .85, 28); f = w.frame(u, z); d = 0; } this.peak = Math.max(this.peak, d); this.f = { ...f, e1: f.e1 }; this.u = u; this.alt = d;
    if (this.airT > .16 && ((d <= .04 && V.dot(this.V, f.N) < 0) || d < -.6)) {
      // which way the board is heading over the water at touchdown
      const fl = V.mul(f.e2, w.flow(f.P[1])), rel = V.sub(this.V, fl), tr = X.atan2(V.dot(rel, f.e2), V.dot(rel, f.e1)); let now = this.th0 + this.spin; const off = wrap(now - tr), rev = Math.abs(off) > Math.PI / 2, miss = rev ? Math.PI - Math.abs(off) : Math.abs(off); this.P = f.P; const t = this.airT, sp = Math.round(Math.abs(this.spin) / D / 180) * 180, held = this.held || 0; this.held = 0;
      if (this.u < CREST - .025) return this.end('out', 'Landed on the back'); if (miss > 66 * D && t > .4) return this.end('wipe', 'Landed sideways'); if (w.phase(z) > 4.2) return this.end('wipe', 'Came down in the foam'); if (f.N[1] < .02 || (pz > 2.6 && u < .5)) return this.end('wipe', 'Clipped the lip');
      this.th = wrap(rev ? now + Math.PI : now); if (this.th > 115 * D) this.th -= 2 * Math.PI; /* it straightens out as the fins bite */ this.load = 0; this.armed = false; this.V = V.add(this.V, f.N, -V.dot(this.V, f.N) + (this.wn || 0)); this.mode = 'ride'; this.om = 0; this.idle = 0; this.say('land'); this.jolt = 1; if (this.big && t > .45) { const pts = (.9 + t * 1.15 + sp / 180 * .85 + Math.min(1, held) * .7), n = this.count.air = (this.count.air || 0) + 1; this.sum += pts * X.pow(.75, n - 1); const nm = (sp >= 180 ? sp + ' ' : 'Straight ') + 'air' + (held > .2 ? ', grabbed' : ''); this.tricks.push({ id: 'air', name: nm[0].toUpperCase() + nm.slice(1), pts, t: this.rideT }); this.say('trick', nm[0].toUpperCase() + nm.slice(1), pts); }
    }
  }
  tumble(dt) { // thrown forward, then dragged along under the white water
    const { w } = this, k = this.t - this.endT, z = this.P[2]; if (k < dt * 1.5) { this.V = [Math.max(2.5, this.V[0] + 3), Math.max(this.V[1], 1.5), this.V[2] * .7]; this.om = 5; } this.V[1] -= G * dt; this.V = V.mul(this.V, X.exp(-dt * .5)); this.P = V.add(this.P, this.V, dt); this.spin += dt * (7 * X.exp(-k * .6) + 1.2); const u = w.near(this.P[0], this.P[1], z, this.u, 30), f = w.frame(u, z); this.u = u; this.f = f; const d = V.dot(V.sub(this.P, f.P), f.N); if (d < -.35) { this.P = V.add(this.P, f.N, Math.min(9 * dt, (-.35 - d) * Math.min(1, dt * 7))); this.V = V.mul(V.mix(this.V, [-.5, 0, w.vp * .25], 1 - X.exp(-dt * 2.6)), 1); this.wet = 1; }
  }
  glide(dt) { const { w } = this; this.V = V.mix(this.V, [-w.c * .55, 0, this.V[2] * .7], 1 - X.exp(-dt * .9)); this.P = V.add(this.P, this.V, dt); const s = this.surface(dt); this.P = s.f.P; this.up = V.norm(V.mix(this.up, s.f.N, 1 - X.exp(-dt * 4))); this.spray *= X.exp(-dt * 9); this.om *= X.exp(-dt * 5); this.cov *= X.exp(-dt * 7); }
}
