// The open ocean for Freestyle: one giant after another, each breaking in several places, with rideable water in between.
// It uses the same cross-sections as wave.js. All waves travel together, so in this frame they stand in a row, D metres apart, and the water streams through.
import { clamp, mix, smooth, V } from './gl.js'; import { Wave, W, TIP, tab } from './wave.js';
export const EXT = 60, BACK = 3, FRONT = 2, SLIM = .80, TALL = 1.6; // SLIM: narrower, so steeper, than the waves of a heat. TALL: and higher
const REACH = 7 * SLIM; // EXT: metres per unit of u past the ends of the table. BACK, FRONT: waves kept behind and in front
const hash = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
/** the long lumps of the open sea and the bigger wind waves. Must match chop() in shaders.js; the finest ripples there are only drawn */
export function chop(X, z, t) {
  const x = X + .9 * Math.sin(z * .061), y = z + .9 * Math.sin(X * .061 + 1.7), s = (a, b, k, h, w) => h * Math.sin((x * a + y * b) * k + w);
  return s(.96, .28, .27, .10, -t * 1.63) + s(.72, -.69, .41, .07, -t * 2 + 1) + s(.98, -.2, .73, .045, -t * 2.68 + 2) + s(.55, .83, .105, .30, -t * 1.02) + s(.9, -.43, .17, .16, -t * 1.3 + 2);
}
export class Roller extends Wave {
  constructor(o, tr) { super(o); this.tr = tr; this.c = tr.c; this.z0 = this.zb; this.A = 1; }
  step(dt, near) {
    const s = this.seed, z = this.z0, n = Math.sin(z * .05 + s) * .6 + Math.sin(z * .113 + s * 2.7) * .4; this.vp = this.peel * (1 + n * .2); this.set(clamp(this.hollow + .4 * Math.sin(z * .046 + s * 1.7))); this.z0 += this.vp * dt; this.t = this.tr.t;
    const L = this.tr.LP; this.zb = this.z0 + L * Math.round((near + 25 - this.z0) / L); // the breaking peak nearest to you
  }
  phase(z, zb = this.zb) {
    const L = this.tr.LP; let s = z - zb; s -= L * Math.floor((s + L * .62) / L); if (s > 0) { const e = Math.exp(-Math.pow(s / this.Ls, 1.25)); return 2 * e + (1 - e) * smooth(.375, .22, s / L) * (.95 + .3 * Math.sin(z * .023 + this.seed)); } // a long steep wall, waiting to break
    return mix(super.phase(zb + s, zb), 8, smooth(L * .34, L * .58, -s)); // spent foam sinks back into a clean swell, which breaks again further on
  }
  /** which of its breaking peaks a place belongs to, as a distance from zb */
  LPs(z) { const L = this.tr.LP, s = z - this.zb; return L * Math.floor((s + L * .62) / L); }
  rag(z) { return .28 * Math.sin(z * .9 + this.seed) + .17 * Math.sin(z * 2.3); }
  h(z) { return this.H * this.A * (.86 + .14 * Math.sin(z * .017 + this.seed * 1.7 + .8 * Math.sin(z * .006))); }
  wide(h) { return (h + this.H) * .5 * SLIM; }
  bump(x, z) { return chop(x + this.x0 + this.c * this.t, z, this.t) * mix(.3, 1.15, smooth(2 * this.H, 5 * this.H, Math.abs(x - .5 * this.H))); }
  pos(u, z, zb = this.zb) {
    const h = this.h(z), sx = this.wide(h); let x, y = 0; if (u < 0) x = -7 * sx + u * EXT; else if (u > 1) x = 7 * sx + (u - 1) * EXT; else { const t = tab(u, this.phase(z, zb)); x = t[0] * sx; y = t[1] * h; } return [x + this.x0, y + this.bump(x, z), z];
  }
  near(x, y, z, u0, span = 14) { x -= this.x0; const e = 7 * this.wide(this.h(z)); if (x > e) return 1 + (x - e) / EXT; if (x < -e) return (x + e) / EXT; return super.near(x, y - this.bump(x, z), z, clamp(u0, .002, .998), span); }
  /** metres along the surface, as the shader counts them, for the wake */
  along(u, z, x) { const sx = this.wide(this.h(z)), l = u > 1 ? 7 * sx + (u - 1) * EXT : tab(u, this.phase(z))[2] * sx; return this.x0 + mix(x - this.x0, l, smooth(0, .3, u)); }
  flow(y) { return Math.sqrt(Math.max(.2, 1 - .7 * clamp(y / (this.H * Math.max(.2, this.A))))) * this.c; }
  uniforms() { const T = this.tr, i = this.i - T.i; return { uW1: [this.H, this.zb, this.Lf, this.Lb], uW2: [this.Ls, this.A, this.c, this.t], uSeed: this.seed, uTr: [this.x0, T.LP, T.D, i === -BACK ? 1 : i === FRONT ? 2 : 0] }; }
}
export class Ocean {
  constructor(spot, seed = Math.random() * 1000) { this.spot = spot; this.seed = seed; const H = this.H = spot.H * TALL; this.c = 4.73 * Math.sqrt(H); this.D = 2 * REACH * 1.05 * H; this.LP = 190 + 19 * H; this.t = 0; this.i = 0; this.all = new Map(); this.P = [0, 0, 0]; this.keep(); }
  make(i) { const S = this.spot, r = hash(i + this.seed), q = hash(i * 1.7 + this.seed + 5); return Object.assign(new Roller({ H: this.H * mix(.76, 1.02, r), peel: S.peel * mix(.85, 1.15, q), hollow: S.hollow, seed: 1 + q * 50, zb: hash(i * 2.3 + this.seed) * this.LP }, this), { i, x0: i * this.D }); }
  keep() { const { all } = this; for (const k of all.keys()) if (k < this.i - BACK || k > this.i + FRONT) all.delete(k); for (let k = this.i - BACK; k <= this.i + FRONT; k++) if (!all.has(k)) { const w = this.make(k); all.set(k, w); w.step(0, this.P[2]); } this.fade(); }
  fade() { for (const w of this.all.values()) { const d = (w.x0 - this.P[0]) / this.D; w.A = d < 0 ? 1 - smooth(2.1, 2.5, -d) * .995 : 1 - smooth(1.2, 1.5, d) * .995; } } // new waves rise out of the haze, old ones sink away
  step(dt, P) { this.P = P; this.t += dt; const i = Math.round(P[0] / this.D); if (Math.abs(P[0] / this.D - this.i) > .52 && i !== this.i) { this.i = i; this.keep(); } for (const w of this.all.values()) w.step(dt, P[2]); this.fade(); }
  /** the wave whose stretch of water this is */
  at(x) { return this.all.get(clamp(Math.round(x / this.D), this.i - BACK, this.i + FRONT)); }
  get list() { return [...this.all.values()].sort((a, b) => a.i - b.i); }
  /** how far a point is above the water (below 0 = in it), with the way out */
  water(p) {
    const w = this.at(p[0]), x = p[0] - w.x0, e = REACH * w.H; let u = w.near(p[0], p[1], p[2], .5, 96); if (Math.abs(x) >= e) u = w.near(p[0], p[1], p[2], .5, 1); const f = w.frame(u, p[2]), d = V.sub(p, f.P); return { d: Math.abs(u - TIP) < .012 ? V.len(d) : V.dot(d, f.N), N: f.N, P: f.P, u, w, ph: w.phase(p[2]) };
  }
  clear(p, m) { for (let i = 0; i < 5; i++) { const q = this.water(p), k = m + smooth(4.4, 5.2, q.ph) * (1 - smooth(6, 7, q.ph)) * q.w.H * .14 * smooth(.2, .3, q.u) * smooth(.95, .86, q.u); if (q.d >= k) break; p = V.add(p, V.norm([q.N[0], Math.max(q.N[1], .15), q.N[2] * .4]), Math.min(1.6, k - q.d)); } return p; }
}
