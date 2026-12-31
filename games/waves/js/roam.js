// Freestyle surfing: go anywhere. The board has a heading on the water's surface, fins, weight and a little push of its own on the flats.
// Nothing ends the session: a fall puts you straight back up on the next wave. No graphics in here, so it runs in Node.
import { clamp, mix, smooth, V } from './gl.js'; import { G, TIP, CREST } from './wave.js';
const D = Math.PI / 180, wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export class Roam {
  constructor(sea, dir = 1) { this.sea = sea; this.dir = dir; this.free = true; this.t = 0; this.ev = []; this.tricks = []; this.falls = 0; this.airs = 0; this.up = [0, 1, 0]; this.acc = [0, 0, 0]; this.start(); }
  start() { // up and riding, high on the face just ahead of where it breaks
    const w = this.w = this.sea.at(this.P ? this.P[0] : 0), z = w.zb + w.Ls * 1.0, u = .66; Object.assign(this, { mode: 'ride', over: '', om: 0, spin: 0, flip: 0, grab: 0, load: 0, pop: 0, jolt: 0, rideT: 0, airT: 0, spray: 0, cov: 0, tubeNow: 0, lipT: 0, warn: 0, warnWhy: '', paddling: 0, idle: 1, thin: 0, armed: false, big: false, stall: false, drive: false, hold: 0 });
    this.u = u; const f = this.f = w.frame(u, z); this.P = [...f.P]; const fl = V.mul(f.e2, w.flow(f.P[1])); this.h = V.norm(V.add(V.mul(f.e1, .75), f.e2, -.65)); this.V = V.add(fl, this.h, 15); this.up = [...f.N]; this.yt = undefined; this.wn = 0;
  }
  get speed() { return Math.hypot(this.V[0] + this.sea.c, this.V[2]); }
  axes() { return this.h; }
  score() { return 0; }
  say(type, name) { this.ev.push({ type, name, pts: 0, t: this.t }); }
  step(dt, inp) { const n = Math.max(1, Math.ceil(dt * 125)); this.ev.length = 0; for (let i = 0; i < n; i++) { this.sub(dt / n, inp); inp = { ...inp, jump: false, release: false }; } }
  sub(dt, inp) {
    this.sea.step(dt, this.P); this.t += dt; const w = this.sea.at(this.P[0]); if (w !== this.w) { this.w = w; this.u = w.near(this.P[0], this.P[1], this.P[2], this.P[0] > w.x0 ? .97 : .03, 60); }
    if (this.mode === 'ride') this.ride(dt, inp); else if (this.mode === 'air') this.air(dt, inp); else this.tumble(dt);
  }
  ride(dt, inp) {
    const { w } = this, z = this.P[2], ph = this.ph = w.phase(z), f = this.f, N = f.N, Ny = N[1], H = w.H * w.A, x = this.P[0] - w.x0, yn = this.yn = this.P[1] / Math.max(1, H), st = (inp.steer || 0) * this.dir; this.rideT += dt; this.pop = Math.max(0, this.pop - dt); this.jolt = this.jolt || 0;
    if (!inp.space) this.armed = true; const press = inp.space && this.armed; this.drive = !!inp.up; this.stall = !!inp.down; const white = this.white = smooth(4.3, 4.9, ph) * (1 - smooth(5.8, 6.8, ph)) * smooth(.24, .32, this.u) * smooth(.97, .9, this.u);
    const fl = V.mul(f.e2, w.flow(this.P[1]) * (1 - .5 * white)), Vw = V.add(fl, N, this.wn || 0); let rel = V.sub(this.V, Vw), v = Math.max(.1, V.len(rel)); // broken water carries you with it
    // steering
    let h = V.norm(V.sub(this.h, V.mul(N, V.dot(this.h, N)))); this.idle = Math.abs(st) > .08 ? 0 : this.idle + dt; let om = st * (this.stall ? 3.1 : 2.25) * clamp(1.2 - (v - 12) * .018, .72, 1.15);
    const steep = Math.max(smooth(.93, .8, Ny) * smooth(.42, .5, this.u) * smooth(1, .9, this.u) * smooth(5, 4.4, ph), smooth(1.5, 2, ph) * smooth(4.6, 4.3, ph) * smooth(.5, .56, this.u) * smooth(.95, .92, this.u)); /* the pocket draws you in */ if (this.idle < .15 || steep < .1) this.yt = undefined;
    else if (!press) { // hands off on a face: hold this height and run along the wave
      this.yt ??= clamp(yn, .22, .5); let along = V.dot(this.V, f.e1); const sg = z - w.zb - w.LPs(z), pocket = along > 3 && !this.drive ? smooth(1.4, 1.9, ph) * smooth(4.7, 4.3, ph) : 0;
      if (pocket > 0) { const go = clamp(w.vp + ((this.stall ? -.62 : -.36) * w.Lf - sg) * .9, 4, 16), a = clamp((go - along) * 2, -9, 9) * pocket; rel = V.add(rel, f.e1, a * dt); along = mix(along, go, pocket); } // in the pocket the board settles to the speed of the barrel; W shoots out of it
      if (Math.abs(along) > 3) { const hi = mix(this.yt, .2, smooth(2.2, 3, ph)), climb = clamp((hi - yn) * H * .8, -5, 5), g = V.norm(V.sub(V.add(V.mul(f.e1, Math.sign(along) * Math.max(pocket > 0 ? 4 : 9, Math.abs(along))), f.e2, climb), fl)), e = Math.atan2(V.dot(N, V.cross(g, h)), V.dot(h, g)); om = clamp(e * 3, -1.9, 1.9) * steep * smooth(.15, .6, this.idle); } }
    this.om = mix(this.om, om, 1 - Math.exp(-dt * 9)); h = V.norm(V.rot(h, N, -this.om * dt)); this.h = h;
    // fins turn the flow towards the board's heading; most of the speed is kept
    const dir = V.mul(rel, 1 / v), be = Math.acos(clamp(V.dot(dir, h), -1, 1)), grip = Math.min(9, 70 / v) * (this.stall && be > .3 ? .7 : 1); this.slip = be; const ax0 = V.cross(dir, h), al = V.len(ax0); let side = 0; if (al > 1e-4) { const turn = Math.min(be, grip * be * dt + .25 * dt); rel = V.rot(rel, V.mul(ax0, 1 / al), turn); side = turn / dt * v; } rel = V.mul(rel, Math.exp(-.42 * be * be / (1 + be) * dt));
    const push = this.stall ? .4 : this.drive ? 4.6 : 1.9, kd = (this.stall ? .03 : .0108) * (1 + .9 * white), fast = Math.max(0, v - 27); rel = V.add(rel, h, (push * smooth(38, 20, v) + (v < 5 ? 3 : 0)) * dt); rel = V.mul(rel, Math.exp(-(kd * v + fast * fast * .012) * dt));
    // weight and the water's surface
    const old = this.V; this.V = V.add(V.add(rel, Vw), [0, -G, 0], dt); this.P = V.add(this.P, this.V, dt); const s = this.touch(), n = s.N; let vn = V.dot(this.V, n) - this.wn; const pull = vn / dt; // how hard the water would have to hold on to the board
    if (press) this.load = Math.min(1, this.load + dt * 2.4); const hop = inp.release && this.load > .12; if (!press && !hop) this.load = Math.max(0, this.load - dt * 4);
    this.thin = n[1] < 0 ? this.thin + dt : 0; if (hop) return this.launch(n, true); const hold = press ? 5 : this.u > .54 && this.u < .9 ? 1e3 : 26; this.loose = this.V[1] > .5 && pull > hold ? (this.loose || 0) + dt : 0; if (this.loose > .012) return this.launch(n, false); /* only a crest throws you, a single knock does not */ if (this.thin > .3) return this.launch(n, false);
    const was = this.P; if (V.len(V.sub(s.P, was)) > .02 + 32 * dt) { const m = V.sub(s.P, was); this.P = V.add(was, m, (.02 + 32 * dt) / V.len(m)); vn = 0; } else this.P = s.P; // a wall of water closing on you shoves, it does not throw
    this.V = V.add(this.V, n, -vn); { const g0 = Math.hypot(old[0] + this.sea.c, old[2]), g1 = this.speed, mx = Math.min(32, Math.max(g0 + 14 * dt, 9)); if (g1 > mx) { const k = Math.max(mx / g1, 1 - 40 * dt); this.V = [(this.V[0] + this.sea.c) * k - this.sea.c, this.V[1], this.V[2] * k]; } } const a = V.mul(V.sub(this.V, old), 1 / dt); this.acc = V.mix(this.acc, a, 1 - Math.exp(-dt * 9)); this.lean(dt);
    const u = clamp((side - 6) / 24) * clamp(v / 14, 0, 1.4); this.spray = mix(this.spray, Math.max(u, white * .5), 1 - Math.exp(-dt * 12)); this.checks(dt, ph);
  }
  touch() { const { P, w } = this; this.u = w.near(P[0], P[1], P[2], this.u, 6); const f = this.f = w.frame(this.u, P[2]), k = .02; const a = w.pos(this.u, P[2], w.zb + w.vp * k); this.wn = clamp(V.dot(V.sub(a, f.P), f.N) / k, -9, 9); const q = V.dot(V.sub(P, f.P), f.T); if (Math.abs(q) < .3) f.P = V.add(f.P, f.T, q); return f; }
  lean(dt) { const N = this.f.N; let u = V.norm(V.add(V.mul(V.norm(V.add(this.acc, [0, G, 0])), .8), N, .55)); if (V.dot(u, N) < .45) u = V.norm(V.add(u, N, .7)); this.up = V.norm(V.mix(this.up, u, 1 - Math.exp(-dt * 8))); }
  covered(ph) { const { w, P } = this; if (!(ph > 2.45 && ph < 4.55) || this.u < .5 || this.u > .885) return 0; const tip = w.pos(TIP, P[2]), roof = w.pos(.585, P[2]); return tip[0] > P[0] + .35 && roof[1] > P[1] + .6 ? 1 : 0; }
  checks(dt, ph) {
    const { w } = this, P = this.P, cov = this.covered(ph); this.cov = mix(this.cov, cov, 1 - Math.exp(-dt * 7)); if (cov) this.tubeNow += dt; else if (this.tubeNow) { if (this.tubeNow > .8) this.say('tubeout'); this.tubeNow = 0; }
    let hit = 0; if (ph > 2.35 && ph < 4.2 && !cov) { const hd = V.add(P, this.up, 1.2); for (let i = 0; i < 9; i++) { const q = w.pos(.40 + i * .011, P[2]); if (Math.hypot(q[0] - hd[0], q[1] - hd[1]) < .3 + w.H * .01) hit = 1; } } this.lipT = hit ? this.lipT + dt : Math.max(0, this.lipT - dt); if (this.lipT > .22) this.fall('The lip landed on you');
  }
  launch(n, hop) {
    if (hop) this.V = V.add(V.add(this.V, n, 1.5 + 2.2 * this.load), [0, 1, 0], 1.4 * this.load); this.V[1] = Math.min(this.V[1], hop || this.load > .2 ? 11 : 9); this.mode = 'air'; this.airT = 0; this.spin = 0; this.flip = 0; this.flipV = 0; this.armW = false; this.armS = false; this.grab = 0; this.load = 0; this.big = false; this.alt = 0; this.h0 = this.h; this.n0 = V.norm(V.mix(this.f.N, [0, 1, 0], .35)); this.up = [...this.n0]; this.say('launch');
  }
  air(dt, inp) {
    const { w } = this; this.airT += dt; this.rideT += dt; this.spray *= Math.exp(-dt * 18); this.cov = mix(this.cov, this.covered(w.phase(this.P[2])), 1 - Math.exp(-dt * 8)); this.V[1] -= G * dt; this.P = V.add(this.P, this.V, dt); const tw = (inp.steer || 0) * this.dir;
    // spins with the steering, flips with W and S pressed again in the air
    if (!inp.up) this.armW = true; if (!inp.down) this.armS = true; const fw = (inp.up && this.armW ? 1 : 0) - (inp.down && this.armS ? 1 : 0); this.om = mix(this.om, tw * 6, 1 - Math.exp(-dt * 7)); this.flipV = mix(this.flipV, fw * 6.6, 1 - Math.exp(-dt * 6)); this.flip += this.flipV * dt; this.spin += this.om * dt; this.grab = mix(this.grab, inp.space ? 1 : 0, 1 - Math.exp(-dt * 9));
    const P = this.P, u0 = w.near(P[0], P[1], P[2], .5, 96), f = this.f = w.frame(u0, P[2]), d = V.dot(V.sub(P, f.P), f.N), vn = V.dot(this.V, f.N); this.u = u0; this.alt = d; if (d > 1.1) this.big = true;
    this.n0 = V.norm(V.mix(this.n0, V.norm(V.mix([0, 1, 0], f.N, smooth(3, .5, d) * smooth(-.1, .4, f.N[1]))), 1 - Math.exp(-dt * 3))); // comes down with the slope below
    const g = V.sub(this.V, V.mul(f.e2, w.flow(f.P[1]))), h1 = V.norm(V.sub(this.h0, V.mul(this.n0, V.dot(this.h0, this.n0)))); let h = V.rot(h1, this.n0, -this.spin); const gt = V.norm(V.sub(g, V.mul(this.n0, V.dot(g, this.n0)))), off = Math.atan2(V.dot(this.n0, V.cross(h, gt)), V.dot(h, gt)); if (Math.abs(tw) < .1) this.spin -= clamp((Math.abs(off) > Math.PI / 2 ? wrap(off - Math.PI) : off) * 4, -3.5, 3.5) * dt; // let go and the board lines up for the landing
    if (!fw) { const e = 2 * Math.PI * Math.round(this.flip / (2 * Math.PI)) - this.flip; this.flip += clamp(e * 5, -4, 4) * dt; } const rt = V.cross(h, this.n0); this.h = V.rot(h, rt, -this.flip); this.up = V.rot(this.n0, rt, -this.flip);
    if (d <= .03 && vn < 0 && this.airT > .06) {
      if (d < -.4) { this.P = V.add(P, f.N, Math.min(-d, 24 * dt)); this.V = V.add(this.V, f.N, -vn); return; } // came in through the side of the wave: eased out, not flung
      if (f.N[1] < 0) { this.P = V.add(P, f.N, .05 - Math.min(0, d)); this.V = V.add(this.V, f.N, -vn * 1.1); return; } // bumped the roof of the tube
      const miss = Math.abs(off) > Math.PI / 2 ? Math.PI - Math.abs(off) : Math.abs(off), tip = Math.abs(wrap(this.flip)), long = this.airT > .7; if (long && (miss > 68 * D || tip > 62 * D)) return this.fall(tip > 62 * D ? 'Landed upside down' : 'Landed sideways');
      const back = Math.abs(off) > Math.PI / 2; this.h = V.norm(V.sub(V.mul(h, back ? -1 : 1), V.mul(f.N, V.dot(h, f.N) * (back ? -1 : 1)))); this.P = f.P; this.V = V.add(this.V, f.N, -vn); this.mode = 'ride'; this.om = 0; this.idle = 0; this.armed = !inp.space; this.up = V.norm(V.mix(this.n0, f.N, .5)); if (this.big && this.airT > .5) { this.airs++; this.jolt = 1; const s = Math.round(Math.abs(this.spin) / D / 180) * 180, k = Math.round(Math.abs(this.flip) / (2 * Math.PI)); this.lastAir = { t: this.airT, spin: s, flips: k }; this.say('land'); }
    }
  }
  fall(why) { this.mode = 'wipe'; this.over = why; this.endT = this.t; this.falls++; this.V = [this.V[0] * .6 + 2, Math.max(this.V[1] * .4, 1.5), this.V[2] * .6]; this.spin = 0; this.flip = 0; this.om = 5; this.say('wipe', why); }
  tumble(dt) { const { w } = this, k = this.t - this.endT; this.V[1] -= G * dt; this.V = V.mul(this.V, Math.exp(-dt * .6)); this.P = V.add(this.P, this.V, dt); this.spin += dt * (7 * Math.exp(-k * .6) + 1.2); const u = this.u = w.near(this.P[0], this.P[1], this.P[2], .5, 96), f = this.f = w.frame(u, this.P[2]), d = V.dot(V.sub(this.P, f.P), f.N); if (d < -.3) { this.P = V.add(this.P, f.N, Math.min(12 * dt, -.3 - d)); this.V = V.mix(this.V, [-this.sea.c * .4, 0, 0], 1 - Math.exp(-dt * 2.6)); } this.cov *= Math.exp(-dt * 6); this.spray *= Math.exp(-dt * 9); }
}
/** Rides by itself: for the tests and for pictures */
export class Drifter {
  constructor(r = Math.random, sane = false) { this.r = r; this.sane = sane; this.T = 0; this.o = {}; }
  /** sane: someone who holds W, carves, jumps now and then and lets go in the air */
  input(s, dt) { if (this.sane) return this.carve(s, dt); this.T -= dt; if (this.T < 0) { const r = this.r; this.T = .4 + r() * 1.6; const q = r(); this.o = { steer: q < .36 ? 0 : (r() < .5 ? -1 : 1) * (.4 + .6 * r()), up: r() < .7, down: r() < .12, space: r() < .3 }; } const i = { ...this.o, jump: false, release: this.was && !this.o.space }; this.was = this.o.space; return i; }
  carve(s, dt) { this.T -= dt; const r = this.r; if (this.T < 0) { this.T = .5 + r() * 1.5; this.o = { steer: r() < .4 ? 0 : (r() < .5 ? -1 : 1) * (.5 + .5 * r()), up: true, down: false, space: r() < .2 }; if (s.mode === 'air' && r() < .6) this.o.steer = 0; } const i = { ...this.o, jump: false, release: this.was && !this.o.space }; this.was = this.o.space; return i; }
}
