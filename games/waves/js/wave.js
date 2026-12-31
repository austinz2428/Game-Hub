// The wave. Eight cross-sections, from a rolling swell to spent foam, morph into each other along the crest.
// Everything lives in the frame that travels with the wave: +x is the beach, +z the way the wave peels, y is up.
// The water itself streams in from the beach side at the wave's speed, climbs the face and leaves over the back.
// The same table drives the shader (as a texture) and the physics, so the board sits on what you see.
import * as X from '../../../shared/fix.js'; import { clamp, mix, V } from './gl.js';
const sq = x => x * x;
export const G = 9.81, W = 192, SEG = 16, KEYS = 9, ROWS = (KEYS - 1) * SEG + 1, TIP = 7 / 15, CREST = 5 / 15;
// 0-4 back, 5 crest, 6 top of the lip, 7 its edge, 8-9 underside, 10-11 wall, 12 lower face, 13 trough, 14-15 flat
const K = [
  [[-7, 0], [-4.6, .06], [-3.1, .2], [-2, .42], [-1, .68], [0, .8], [.25, .79], [.5, .755], [.75, .705], [1, .64], [1.3, .55], [1.7, .42], [2.3, .24], [3.2, .06], [4.7, -.03], [7, 0]],
  [[-7, 0], [-4.4, .05], [-2.9, .18], [-1.75, .42], [-.8, .68], [-.08, .8], [.1, .795], [.25, .755], [.37, .69], [.48, .605], [.62, .47], [.8, .3], [1.1, .09], [1.75, -.1], [3.3, -.12], [7, 0]],
  [[-7, 0], [-4.3, .04], [-2.8, .17], [-1.65, .41], [-.72, .69], [-.05, .805], [.16, .82], [.36, .775], [.33, .7], [.31, .6], [.33, .43], [.42, .23], [.66, .03], [1.25, -.16], [2.9, -.15], [7, 0]],
  [[-7, 0], [-4.3, .04], [-2.8, .16], [-1.6, .4], [-.68, .68], [.03, .805], [.56, .79], [1.04, .5], [.8, .565], [.42, .65], [.14, .5], [.13, .24], [.38, -.02], [1, -.185], [2.85, -.155], [7, 0]],
  [[-7, 0], [-4.3, .04], [-2.8, .16], [-1.6, .39], [-.66, .66], [.08, .775], [.98, .64], [1.44, -.14], [1.2, .14], [.62, .565], [.08, .5], [.0, .22], [.24, -.04], [.86, -.19], [2.8, -.155], [7, 0]],
  [[-7, 0], [-4.3, .04], [-2.8, .14], [-1.65, .34], [-.75, .55], [.1, .64], [.85, .62], [1.5, .42], [1.68, .3], [1.78, .22], [1.84, .15], [1.9, .08], [1.98, .01], [2.15, -.07], [3.2, -.09], [7, 0]],
  [[-7, 0], [-4.3, .03], [-2.8, .09], [-1.7, .19], [-.8, .29], [.05, .36], [.75, .36], [1.3, .27], [1.48, .2], [1.57, .15], [1.63, .1], [1.69, .06], [1.76, .01], [1.92, -.03], [3, -.04], [7, 0]],
  [[-7, 0], [-4.3, .02], [-2.8, .06], [-1.7, .11], [-.8, .15], [.05, .17], [.7, .165], [1.2, .13], [1.42, .1], [1.6, .075], [1.75, .05], [1.9, .03], [2.1, .01], [2.4, 0], [3.4, -.01], [7, 0]],
];
K.push(K[0]); // the ninth is the first again: in Freestyle spent foam turns back into swell
/** RGBA: x, y, material length along the surface, thickness of the water behind it (all in wave heights) */
export const TAB = (() => {
  const d = new Float32Array(W * ROWS * 4), P = new Float64Array(W * 2);
  for (let r = 0; r < ROWS; r++) {
    const f = r / SEG, k = Math.min(KEYS - 2, Math.floor(f)), t = f - k, c = K[k].map((p, i) => [mix(p[0], K[k + 1][i][0], t), mix(p[1], K[k + 1][i][1], t)]);
    if (f > 2 && f < 4) for (let i = 6; i < 9; i++) c[i][1] += .07 * X.sin((f - 2) / 2 * Math.PI); // the lip falls on a curve, not a straight line
    const h = c.slice(1).map((p, i) => X.hypot(p[0] - c[i][0], p[1] - c[i][1]) || 1e-6), m = c.map((p, i) => [0, 1].map(a => { const l = i ? (p[a] - c[i - 1][a]) / h[i - 1] : 0, q = i < 15 ? (c[i + 1][a] - p[a]) / h[i] : 0; return i === 0 ? q : i === 15 ? l : (l * h[i] + q * h[i - 1]) / (h[i] + h[i - 1]); }));
    for (let i = 0; i < W; i++) { const s = i / (W - 1) * 15, j = Math.min(14, Math.floor(s)), e = s - j, e2 = e * e, e3 = e2 * e; for (let a = 0; a < 2; a++) P[i * 2 + a] = (2 * e3 - 3 * e2 + 1) * c[j][a] + (e3 - 2 * e2 + e) * h[j] * m[j][a] + (3 * e2 - 2 * e3) * c[j + 1][a] + (e3 - e2) * h[j] * m[j + 1][a]; }
    let L = 7; const tip = Math.round(TIP * (W - 1));
    for (let i = W - 1; i >= 0; i--) {
      if (i < W - 1) L -= X.hypot(P[i * 2] - P[i * 2 + 2], P[i * 2 + 1] - P[i * 2 + 3]) / Math.sqrt(Math.max(.3, 1 - .7 * P[i * 2 + 1])); let th = 9; const a = i <= tip ? tip : 0, b = i <= tip ? W : tip;
      for (let q = a; q < b; q++) { const D = sq(P[i * 2] - P[q * 2]) + sq(P[i * 2 + 1] - P[q * 2 + 1]); if (D < th) th = D; } const o = (r * W + i) * 4; d[o] = P[i * 2]; d[o + 1] = P[i * 2 + 1]; d[o + 2] = L; d[o + 3] = Math.sqrt(th);
    }
  } return d;
})();
const tb = [0, 0, 0, 0];
export function tab(u, ph, o = tb) {
  u = clamp(u) * (W - 1); ph = clamp(ph, 0, KEYS - 1) * SEG; const i = Math.min(W - 2, u | 0), r = Math.min(ROWS - 2, ph | 0), a = u - i, b = ph - r, p = (r * W + i) * 4, q = p + W * 4;
  for (let c = 0; c < 4; c++) o[c] = (TAB[p + c] * (1 - a) + TAB[p + 4 + c] * a) * (1 - b) + (TAB[q + c] * (1 - a) + TAB[q + 4 + c] * a) * b; return o;
}
export class Wave {
  constructor(o) { Object.assign(this, { H: 2.4, peel: 6.4, hollow: .6, sections: .5, seed: 1, len: 230, zb: 0, A: 1, t: 0 }, o); this.c = 4.73 * Math.sqrt(this.H); this.set(this.hollow); this.vp = this.peel; }
  set(h) { this.Lf = mix(2.6, 1.9, h) * Math.sqrt(this.H); this.Lb = mix(.2, 4.2, h * h) * this.H; this.Ls = mix(15, 11, h) * X.pow(this.H / 4, .75); }
  step(dt) {
    this.t += dt; const s = this.seed, z = this.zb, n = X.sin(z * .05 + s) * .6 + X.sin(z * .113 + s * 2.7) * .4; this.vp = this.peel * (1 + n * .24 * this.sections); // faster and slower sections
    { const q = X.sin(z * .046 + s * 1.7 + 1) + .35 * X.sin(z * .1 + s * 3.1); this.set(clamp(this.hollow + .55 * Math.max(-1, Math.min(.6, q * 1.6)))); } /* the tube opens up, then pinches shut */ if (z > this.len) { this.A = Math.max(.3, this.A - dt * .13); this.vp *= .75; } this.zb += this.vp * dt;
  }
  rag(z) { return .28 * X.sin(z * .9 + this.seed) + .17 * X.sin(z * 2.3); }
  phase(z, zb = this.zb) {
    let s = z - zb; if (s > 0) return 2 * X.exp(-X.pow(s / this.Ls, 1.25)); s = Math.max(0, -s + this.rag(z) * clamp(-s)); const { Lf, Lb } = this;
    if (s < Lf) return 2 + 2 * X.pow(s / Lf, 1.15); if (s < Lf + Lb) return 4 + .3 * (s - Lf) / Lb; s -= Lf + Lb; if (s < 3.5) return 4.3 + .7 * s / 3.5; s -= 3.5; return s < 12 ? 5 + s / 12 : 6 + (1 - X.exp(-(s - 12) / 30));
  }
  h(z, zb = this.zb) { const s = Math.max(0, z - zb) / 60; return this.H * this.A * (.4 + .6 * X.exp(-s * s)) * (1 + .05 * X.sin(z * .07 + this.seed)); }
  pos(u, z, zb = this.zb) { const t = tab(u, this.phase(z, zb)), h = this.h(z, zb); return [t[0] * (h + this.H) * .5, t[1] * h, z]; }
  wide(h) { return (h + this.H) * .5; }
  /** position, normal (into the air) and the directions along the crest and up the face */
  frame(u, z) {
    const e = 1 / (W - 1), a = this.pos(u - e, z), b = this.pos(u + e, z), P = this.pos(u, z), c = this.pos(u, z - .15), d = this.pos(u, z + .15), T = V.norm(V.sub(b, a)); let N = V.norm(V.cross(V.sub(d, c), T)); if (N[0] * -T[1] + N[1] * T[0] < 0) N = V.mul(N, -1);
    const e1 = V.norm(V.add([0, 0, 1], N, -N[2])); let e2 = V.cross(N, e1); if (V.dot(e2, T) > 0) e2 = V.mul(e2, -1); return { P, N, e1, e2, T };
  }
  near(x, y, z, u0, span = 14) {
    const ph = this.phase(z), h = this.h(z), sx = this.wide(h), o = [0, 0, 0, 0]; const D = u => { tab(u, ph, o); return sq(o[0] * sx - x) + sq(o[1] * h - y); }; let b = u0, bd = D(u0); const e = 1 / (W - 1); for (let i = -span; i <= span; i++) { const u = clamp(u0 + i * e, .002, .998), d = D(u); if (d < bd) { bd = d; b = u; } }
    let s = e / 2; for (let i = 0; i < 6; i++, s /= 2) { const l = D(b - s), r = D(b + s); if (l < bd) { bd = l; b -= s; } else if (r < bd) { bd = r; b += s; } } return b;
  }
  flow(y) { return Math.sqrt(Math.max(.2, 1 - .7 * y / (this.H * this.A))) * this.c; }
  uniforms() { return { uW1: [this.H, this.zb, this.Lf, this.Lb], uW2: [this.Ls, this.A, this.c, this.t], uSeed: this.seed }; }
}
