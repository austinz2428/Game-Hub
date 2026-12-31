// Spray, mist and the wake. Drops fall, sheets tear up into drops, mist hangs and is carried off by the wind.
import { V, clamp, mix, smooth } from './gl.js'; import { TIP, CREST, tab } from './wave.js'; import { MAXP } from './render.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R(), D = 8, DROP = 0, MIST = 1, SHEET = 2, WAKE = 36, SOFT = MAXP * .72;
const GX = 96, GY = 48, CELL = Math.PI * 2 / GX, GN = GX * GY; // the view round the camera cut into small tiles, to keep count of how thick the mist is in each
const byte = v => v < -31.7 ? 1 : v > 31.7 ? 255 : Math.round(v * 4) + 128, swell = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export class Fx {
  constructor(sp) { this.sp = sp; this.p = new Float32Array(MAXP * 3); this.v = new Float32Array(MAXP * 3); this.d = new Float32Array(MAXP * D); this.grid = new Float32Array(GN); this.gridB = new Float32Array(GN); this.ord = new Uint16Array(MAXP); this.far = new Float32Array(MAXP); this.ang = new Float32Array(MAXP * 3); this.quality = 1; this.clear(); } // d: life, age, size, alpha, kind, seed, drag, growth
  clear() { this.n = 0; this.trail = []; this.tick = 0; this.t = 0; this.wu = undefined; this.pc = null; this.cv = [0, 0, 0]; this.grid.fill(0); this.wakeA = new Float32Array(WAKE * 4); this.wakeN = 0; }
  add(x, y, z, vx, vy, vz, life, size, alpha, kind, drag, grow = 0) { if (this.n >= MAXP) return; const i = this.n++, a = i * 3, b = i * D, { p, v, d } = this; p[a] = x; p[a + 1] = y; p[a + 2] = z; v[a] = vx; v[a + 1] = vy; v[a + 2] = vz; d[b] = life; d[b + 1] = 0; d[b + 2] = size; d[b + 3] = alpha; d[b + 4] = kind; d[b + 5] = Math.floor(R() * 997); d[b + 6] = drag; d[b + 7] = grow; }
  many(rate, dt, f) { let n = rate * this.quality * dt; n = Math.floor(n) + (R() < n % 1 ? 1 : 0); for (let i = 0; i < n; i++) f(); }
  update(dt, w, s, wind, cam, more) { // more: other waves in sight that also throw spray
    if (dt <= 0) return; this.t += dt; if (this.pc) { const q = V.mul(V.sub(cam, this.pc), 1 / dt); if (V.len(q) < 60) this.cv = V.mix(this.cv, q, 1 - Math.exp(-dt * 12)); } this.pc = [...cam];
    this.crest(dt, w, wind, cam); if (more) for (const q of more) this.crest(dt * .6, q, wind, cam); if (s) this.board(dt, w, s, Math.sqrt(w.H / 7)); this.move(dt, -w.c - wind, w.H); this.show(s, cam);
  }
  crest(dt, w, wind, cam) {
    const { H, zb, Lf, Lb, c, A } = w, k = Math.sqrt(H / 7), air = -c - wind, room = this.n < SOFT, near = z => Math.abs(z - cam[2]) < 90, puff = (z, a = 0) => .5 + .5 * Math.sin(z * .83 + this.t * 2.1 + a) * Math.sin(z * .31 - this.t * 1.3 + a * 2); // comes in bursts along the wave
    {
      // threads and beads off the falling edge of the lip
      if (room) this.many(700 * A, dt, () => { const z = zb - Lf * Math.pow(R(), 1.3) + .8; if (!near(z)) return; const q = w.pos(TIP + rr(-.018, .010), z); this.add(q[0], q[1], q[2], rr(0, 4.5) * k, rr(-2.5, 2.5) * k, rr(-1, 1.5), rr(.35, .9), rr(.006, .02), .8, DROP, rr(.6, 2)); });
      this.many(46 * A, dt, () => { const z = zb - Lf * R() + .6; if (!near(z)) return; const q = w.pos(TIP + rr(-.02, .006), z); this.add(q[0], q[1], q[2], rr(0, 3) * k, rr(-2, 1) * k, rr(-.5, 1), rr(.4, .8), rr(.2, .45) * k, .28, SHEET, 2.4, .5 * k); });
      // offshore wind tears the crest backwards
      const W = 1 + wind * .12; if (room) this.many(1300 * A * W, dt, () => { const sg = rr(-Lf * .8, w.Ls * .7), z = zb + sg, g = puff(z); if (!near(z) || R() > g * g * 1.5) return; const a = smooth(w.Ls * .75, 0, sg), q = w.pos(CREST + rr(-.01, .06), z); this.add(q[0], q[1] + .02, q[2], air * rr(.05, .3), rr(1, 5) * k * (.4 + .6 * g), rr(-.5, 2), rr(.5, 1.3), rr(.005, .014), .7 * a, DROP, rr(1.4, 4.5)); });
      this.many(120 * A * W, dt, () => { const sg = rr(-Lf * .8, w.Ls * .65), z = zb + sg, g = puff(z); if (!near(z) || R() > g * g * 1.4) return; const a = smooth(w.Ls * .7, 0, sg), q = w.pos(CREST + rr(0, .05), z), m = R() < .5; this.add(q[0] - .3 * k, q[1] + .5 * k, q[2], air * .3, rr(1, 3.6) * k * (.4 + .6 * g), rr(0, 1.5), m ? rr(.9, 2) : rr(.5, 1.1), rr(.5, 1.1) * k, (m ? .75 : .7) * a, m ? MIST : SHEET, m ? 3 : 2.8, (m ? 1.3 : .8) * k); });
      // where the lip lands
      if (room) this.many(1000 * A, dt, () => { const z = zb - Lf - rr(-1, 6) * k, g = puff(z, 2); if (!near(z) || R() > .35 + g) return; const q = w.pos(rr(.845, .9), z), e = rr(.35, 1); this.add(q[0], q[1], q[2], rr(-1, 8) * k * e, rr(4, 13) * k * e * (.6 + .6 * g), rr(-2, 4), rr(.6, 1.7), rr(.008, .032), .85, DROP, rr(.3, 1.6)); });
      this.many(85 * A, dt, () => { const z = zb - Lf - rr(-1, 6) * k, g = puff(z, 2); if (!near(z) || R() > .3 + g) return; const q = w.pos(rr(.84, .9), z), m = R() < .72; this.add(q[0], q[1] + rr(.3, 1.8) * k, q[2], rr(0, 6) * k, rr(3, 10) * k * (.6 + .6 * g), rr(-1, 3), m ? rr(1.1, 2.3) : rr(.6, 1.2), rr(.9, 2) * k, m ? .85 : .85, m ? MIST : SHEET, m ? 2.2 : .8, (m ? 1.2 : .9) * k); });
      // the rolling foam behind
      if (room) this.many(600 * A, dt, () => { const z = zb - Lf - Lb - 2 - 55 * R() * R(), g = puff(z, 4); if (!near(z) || R() > .2 + g) return; const q = w.pos(rr(.36, .84), z); this.add(q[0], q[1], q[2], rr(-2, 5) * k, rr(2, 8.5) * k * (.5 + .6 * g), rr(-1.5, 2), rr(.5, 1.3), rr(.008, .03), .85, DROP, rr(.4, 1.8)); });
      this.many(90 * A, dt, () => { const z = zb - Lf - Lb - 2 - 55 * R() * R(), g = puff(z, 4); if (!near(z) || R() > .2 + g) return; const q = w.pos(rr(.36, .84), z), m = R() < .75; this.add(q[0], q[1] + rr(.4, 2.2) * k, q[2], rr(0, 4) * k, rr(1.5, 7.5) * k * (.5 + .6 * g), rr(-1, 2), m ? rr(.9, 1.9) : rr(.5, 1.1), rr(.8, 1.8) * k, m ? .8 : .8, m ? MIST : SHEET, m ? 2 : .9, (m ? 1.1 : .8) * k); });
    }
  }
  move(dt, air, H) {
    const { p, v, d } = this; let n = this.n; for (let i = 0; i < n;) {
      const a = i * 3, b = i * D; d[b + 1] += dt; if (d[b + 1] > d[b] || p[a + 1] < -.35 * H) { const l = --n; if (l !== i) { const x = l * 3, y = l * D; p[a] = p[x]; p[a + 1] = p[x + 1]; p[a + 2] = p[x + 2]; v[a] = v[x]; v[a + 1] = v[x + 1]; v[a + 2] = v[x + 2]; for (let j = 0; j < D; j++) d[b + j] = d[y + j]; } continue; }
      const dr = Math.min(1, dt * d[b + 6]), m = d[b + 4] === MIST; v[a] += (air - v[a]) * dr; v[a + 1] -= v[a + 1] * dr + (m ? 2.2 : 9.8) * dt; v[a + 2] -= v[a + 2] * dr; p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt; d[b + 2] += dt * d[b + 7]; i++;
    } this.n = n;
  }
  /** Hands the sprites to the renderer: mist from far to near, then sheets, then drops, none of it thicker than it should be */
  show(s, cam) {
    const { p, v, d, ord, far, ang, grid, gridB, cv } = this, o = this.sp, n = this.n; let m = 0; gridB.fill(0);
    const sx = s ? s.P[0] - cam[0] : 0, sy = s ? s.P[1] + .8 - cam[1] : 0, sz = s ? s.P[2] - cam[2] : 0, sd = Math.hypot(sx, sy, sz) || 1; // the line from the camera to the surfer
    for (let i = 0; i < n; i++) { const b = i * D; if (d[b + 4] === DROP) continue; const a = i * 3, x = p[a] - cam[0], y = p[a + 1] - cam[1], z = p[a + 2] - cam[2], r = Math.sqrt(x * x + y * y + z * z) + .01; ord[m++] = i; far[i] = r;
      const gx = (Math.atan2(x, z) / CELL + GX) % GX, gy = clamp(Math.asin(clamp(y / r, -1, 1)) / CELL + GY / 2, 0, GY - 1.01), h = Math.min(5, d[b + 2] * .7 / r / CELL); ang[a] = gx; ang[a + 1] = gy; const t = d[b + 1] / d[b], al = d[b + 3] * (1 - t) * .55; ang[a + 2] = al;
      if (h < .5) gridB[(gy | 0) * GX + (gx | 0)] += al * h * h * 4; else { const y0 = Math.max(0, Math.round(gy - h)), y1 = Math.min(GY - 1, Math.round(gy + h - 1)), x0 = Math.round(gx - h), x1 = Math.round(gx + h - 1); for (let j = y0; j <= y1; j++) for (let q = x0; q <= x1; q++) gridB[j * GX + (q + GX) % GX] += al; } }
    for (let i = 0; i < GN; i++) grid[i] += (gridB[i] - grid[i]) * .3;
    const sub = ord.subarray(0, m); sub.sort((a, b) => far[b] - far[a]); let e = 0;
    const put = (i, al, pull) => { const a = i * 3, b = i * D, q = e * 4, kd = d[b + 4], t = d[b + 1] / d[b], M = kd === MIST ? 0 : 1; o.pos[q] = p[a]; o.pos[q + 1] = p[a + 1]; o.pos[q + 2] = p[a + 2]; o.pos[q + 3] = d[b + 2]; o.a[q] = al; o.a[q + 1] = kd + .25 + pull * .74; o.a[q + 2] = d[b + 5] + Math.min(.99, t); o.a[q + 3] = byte(v[a] - cv[0] * M) + 256 * byte(v[a + 1] - cv[1] * M) + 65536 * byte(v[a + 2] - cv[2] * M); e++; };
    for (let j = 0; j < m; j++) { const i = sub[j], a = i * 3, b = i * D, t = d[b + 1] / d[b], r = far[i], size = d[b + 2]; let al = d[b + 3] * Math.min(1, t * 10) * swell((1 - t) * 1.5), pull = d[b + 6] > 2.7 ? -.3 : d[b + 6] > 2.3 ? 0 : .96 * (1 - .85 * (s?.cov || 0)); const gx = ang[a], gy = ang[a + 1], x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0, x1 = (x0 + 1) % GX, g = (grid[y0 * GX + x0] * (1 - fx) + grid[y0 * GX + x1] * fx) * (1 - fy) + (grid[(y0 + 1) * GX + x0] * (1 - fx) + grid[(y0 + 1) * GX + x1] * fx) * fy; if (g > 1.5) al *= 1.5 / g * (1 + .3 * Math.log(g / 1.5));
      if (s) { const x = p[a] - cam[0], y = p[a + 1] - cam[1], z = p[a + 2] - cam[2], q = (x * sx + y * sy + z * sz) / sd, off = Math.sqrt(Math.max(0, r * r - q * q)) * sd / Math.max(q, .3), room = 1.3 + size * 1.15 * sd / Math.max(q, .5); if (q > 0 && off < room) { const mid = 1 - swell((off / room - .55) / .45); if (q < sd + .4) al *= 1 - .985 * mid; pull = Math.min(pull, Math.max(clamp((q - sd - .6) / size), 1 - mid) * .96); } } // keep the surfer in sight
      if (al > .004) put(i, al, pull); }
    for (let i = 0; i < n; i++) { const b = i * D; if (d[b + 4] !== DROP) continue; const t = d[b + 1] / d[b]; let al = d[b + 3] * Math.min(1, t * 14) * Math.min(1, (1 - t) * 2.2);
      if (s) { const a = i * 3, x = p[a] - cam[0], y = p[a + 1] - cam[1], z = p[a + 2] - cam[2], q = (x * sx + y * sy + z * sz) / sd; if (q > .3 && q < sd) { const off2 = (x * x + y * y + z * z - q * q) * sd * sd / (q * q); if (off2 < 1.4) al *= .3 + .5 * off2; } } put(i, al, 0); } o.n = e;
  }
  board(dt, w, s, k) {
    const on = s.mode === 'ride' && s.pop <= .2, sp = s.speed, { P, N, h } = s, S = V.cross(h, N), sgn = Math.sign(s.om || 1), U = s.V; // water leaves on the outside of the turn
    const from = (a, b, vs, vn, vh, keep, life, size, alpha, kind, drag, grow) => this.add(P[0] + h[0] * a + S[0] * b, P[1] + h[1] * a + S[1] * b, P[2] + h[2] * a + S[2] * b, S[0] * vs + N[0] * vn + h[0] * vh + U[0] * keep, S[1] * vs + N[1] * vn + h[1] * vh + U[1] * keep, S[2] * vs + N[2] * vn + h[2] * vh + U[2] * keep, life, size, alpha, kind, drag, grow);
    if (on) {
      // the fan off the rail: a handful of jets, each thrown at its own angle, so it reads as strings and not as a cloud
      const f = clamp(s.spray, 0, 1.4), T = this.t; if (f > .03) { const jet = () => { const j = Math.floor(R() * 9), q = Math.sin(j * 12.9 + Math.floor(T * 7 + j * .37) * 4.1) * .5 + .5, el = .28 + .95 * (j / 9) + .2 * q, pw = (3.5 + 9 * f) * (.55 + .45 * q) * Math.pow(R(), .45); return [el + rr(-.06, .06), pw, -.95 + .11 * j]; };
        this.many(4200 * f * Math.min(1, f + .25), dt, () => { const [el, pw, a] = jet(); from(a, sgn * .2, sgn * Math.cos(el) * pw, Math.sin(el) * pw, pw * rr(.0, .35), .55, rr(.35, 1.1), .004 + .018 * R() * R(), .9, DROP, rr(.5, 2.6), 0); });
        this.many(115 * f, dt, () => { const [el, pw, a] = jet(); from(a, sgn * .22, sgn * Math.cos(el) * pw * .8, Math.sin(el) * pw * .8, pw * .15, .6, rr(.3, .65), rr(.16, .34) * (.7 + f * .5), .7, SHEET, .9, 1.1); });
        this.many(26 * f * f, dt, () => { const [el, pw, a] = jet(); from(a, sgn * .3, sgn * Math.cos(el) * pw * .7, Math.sin(el) * pw * .7, 0, .5, rr(.5, 1.1), rr(.3, .6), .26, MIST, 2.2, 1.2); }); }
      // the tail and fins
      this.many(sp * 26, dt, () => from(-.88, rr(-.17, .17), rr(-1.6, 1.6), rr(.5, 3), rr(-.5, 1), .45, rr(.2, .5), rr(.004, .013), .8, DROP, 1, 0)); this.many(sp * 1.6, dt, () => from(-.9, rr(-.15, .15), rr(-.8, .8), rr(.3, 1.5), 0, .42, rr(.25, .45), rr(.12, .24), .6, SHEET, 1, .7));
      if (s.free) { const q = clamp(sp / 18, 0, 1.4); this.many(70 * q * q, dt, () => from(-1, rr(-.25, .25), rr(-1.5, 1.5), rr(1, 3.4) * q, rr(-1, 0), .5, rr(.5, 1.2), rr(.18, .4), .5, SHEET, 1.6, 1.3)); this.many(26 * q * q, dt, () => from(-1.4, rr(-.3, .3), rr(-.8, .8), rr(.8, 2.4) * q, 0, .45, rr(.9, 1.9), rr(.35, .7), .34, MIST, 2, 1.5)); } // the long plume behind a fast board
      if (s.cov > .3) this.many(9 * s.cov, dt, () => { const z = P[2] - rr(3, 8), q = w.pos(rr(.52, .86), z); this.add(q[0] + rr(0, 1.5), q[1] + rr(-.5, .5), z, rr(-1, 1), rr(-1, 2), U[2] + rr(3, 9), rr(.5, 1), rr(.4, 1), .22, MIST, 1.2, 1); });
    }
    if (s.mode === 'paddle') this.many(110 * s.paddling, dt, () => from(rr(-1.2, .5), (R() < .5 ? 1 : -1) * .4, rr(-1, 1), rr(.8, 2.6), rr(-1, 1), 1, .6, rr(.005, .018), .8, DROP, .8, 0));
    if (s.burst) { const l = Math.min(2, s.burst); for (let i = 0; i < 900 * l; i++) { const a = R() * 6.283, e = R(); from(rr(-.8, .8), rr(-.4, .4), Math.cos(a) * rr(1, 5.5), rr(1, 10) * e, Math.sin(a) * rr(1, 5.5), .5, rr(.5, 1.5), .005 + .025 * R() * R(), .9, DROP, rr(.3, 1.8), 0); } for (let i = 0; i < 46 * l; i++) { const a = R() * 6.283, m = R() < .3; from(rr(-.6, .6), 0, Math.cos(a) * rr(1, 4), rr(1, 6.5), Math.sin(a) * rr(1, 4), .5, rr(.5, 1.1), rr(.3, .8), m ? .35 : .75, m ? MIST : SHEET, 1.1, 1.2); } }
    if (s.spit) for (let i = 0; i < 1100; i++) { const m = i < 70, z = P[2] - rr(2, 9), q = w.pos(rr(.55, .85), z); this.add(q[0] + rr(0, 2) * k, q[1] + rr(0, 1), z, rr(0, 4), rr(-1, 4), U[2] + rr(8, 22), rr(.6, 1.5), m ? rr(.6, 1.4) : rr(.005, .02), m ? .4 : .8, m ? (R() < .6 ? MIST : SHEET) : DROP, m ? 1.4 : .8, m ? 1.4 : 0); }
    this.wake(dt, w, s, on || s.mode === 'out' || (s.mode === 'paddle' && sp > 4));
  }
  /** The wake is written down in coordinates that travel with the water, so it is carried up the face by itself. The newest point always sits at the tail. */
  wake(dt, w, s, on) {
    const T = this.trail, x = s.P[0] - s.h[0] * .8, y = s.P[1] - s.h[1] * .8, z = s.P[2] - s.h[2] * .8, gap = () => { if (T.length && T[T.length - 1]) T.push(null); }; let tip = null; this.tick += dt;
    if (on) { const u = this.wu = w.near(x, y, z, this.wu ?? s.u ?? .7, this.wu === undefined ? 60 : 16), q = tab(u, w.phase(z)), sx = (w.h(z) + w.H) * .5; if (w.along) tip = [w.along(u, z, x) + w.c * w.t, z, w.t, .5 + .8 * clamp(s.spray * 1.2)]; else if (Math.hypot(q[0] * sx - x, q[1] * w.h(z) - y) < .9) tip = [q[2] * sx + w.c * w.t, z, w.t, .25 + .7 * clamp(s.spray * 1.2)]; } else this.wu = undefined;
    const l = T[T.length - 1]; if (!tip) gap(); else if (l && Math.hypot(l[0] - tip[0], l[1] - tip[1]) > 2 + 45 * Math.max(dt, .09)) gap(); // it jumped from one part of the wave to another
    if (tip && (this.tick >= .09 || !T[T.length - 1])) { this.tick = 0; T.push(tip); } while (T.length > WAKE - 1) T.shift(); while (T.length && !T[0]) T.shift();
    const A = this.wakeA; let n = 0; for (const q of T) { if (!q) A[n * 4 + 2] = -1; else { const age = w.t - q[2], e = swell((age - 1.7) / 1.4); A[n * 4] = q[0]; A[n * 4 + 1] = q[1]; A[n * 4 + 2] = Math.max(0, q[2] - e * 2.5); A[n * 4 + 3] = mix(q[3], -.35, e); } n++; } // let go of the far end gently
    if (tip) { A.set(tip, n * 4); n++; } this.wakeN = n;
  }
}
