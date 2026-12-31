// Where the pictures are taken from. No graphics in here, so whole rides can be measured from Node (tests/cam_ride.mjs).
import { clamp, mix, smooth, V } from './gl.js'; import { TIP, W, tab } from './wave.js';
const o4 = [0, 0, 0, 0], wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
/** nearest water in the slice through p: signed distance (below 0 = in the water), the point and its normal */
export function water(p, w) {
  const ph = w.phase(p[2]), h = w.h(p[2]), sx = (h + w.H) * .5; let b = 0, bd = 1e9; const D = u => { tab(u, ph, o4); return (o4[0] * sx - p[0]) ** 2 + (o4[1] * h - p[1]) ** 2; };
  for (let i = 1; i < W - 1; i += 2) { const d = D(i / (W - 1)); if (d < bd) { bd = d; b = i / (W - 1); } } for (let s = 1 / (W - 1), i = 0; i < 7; i++, s /= 2) { const l = D(Math.max(.002, b - s)), r = D(Math.min(.998, b + s)); if (l < bd) { bd = l; b = Math.max(.002, b - s); } else if (r < bd) { bd = r; b = Math.min(.998, b + s); } }
  const f = w.frame(clamp(b, .006, .994), p[2]); return { d: V.dot(V.sub(p, f.P), f.N), N: f.N, P: f.P, u: b, ph };
}
/** keeps a point clear of the face, the lip and the foam */
export function clear(p, w, m = .7) {
  for (let i = 0; i < 4; i++) { const q = water(p, w), k = m + smooth(4.5, 5.3, q.ph) * w.H * .16; if (q.d >= k) break; const n = V.norm([q.N[0], q.N[1], q.N[2] * .3]); p = V.add(p, n, Math.min(1.2, k - q.d)); } return p;
}
/** critically damped: arrives without a jerk, whatever the target does */
function glide(x, v, to, T, dt) { const w = 2 / T, e = Math.exp(-w * dt), out = [0, 0, 0]; for (let i = 0; i < 3; i++) { const d = x[i] - to[i], j = (v[i] + w * d) * dt; v[i] = (v[i] - w * j) * e; out[i] = to[i] + (d + j) * e; } return out; }
export class Camera {
  constructor() { this.p = [30, 5, 30]; this.t = [0, 2, 0]; this.fov = 1.1; this.v = [0, 0, 0]; this.a = [0, 0, 0]; this.av = [0, 0, 0]; this.tube = 0; this.menuT = 0; }
  /** turn towards a direction, but never let the surfer leave the middle of the picture */
  aim(dt, body, yaw, pitch, asp, cut, T, box, at = [0, 0]) { // box: how far from the middle the surfer may be; at: where he belongs, in half pictures
    const d = V.sub(body, this.p), by = Math.atan2(d[0], d[2]), bp = Math.atan2(d[1], Math.hypot(d[0], d[2])), ty = Math.tan(this.fov / 2), hx = Math.atan(ty * asp), hy = this.fov / 2, X = q => Math.atan(ty * asp * q), Y = q => Math.atan(ty * q);
    const cy = by + X(at[0]), cp = bp - Y(at[1]); let y = cy + clamp(wrap(yaw - cy), -X(box[0]), X(box[0])), q = cp + clamp(pitch - cp, -Y(box[1]), Y(box[1]));
    if (cut) { this.a = [y, q, 0]; this.av = [0, 0, 0]; } else { y = this.a[0] + wrap(y - this.a[0]); this.a = glide(this.a, this.av, [y, q, 0], T, dt); const half = .92 / Math.max(1, V.len(d)) / ty, ex = X(Math.max(.05, .94 - half * .8 / asp)), ey = Y(Math.max(.05, .94 - half)), nx = X(box[0] + .16), ny = Y(box[1] + .16);
      this.a[0] = by + clamp(X(at[0]) + clamp(wrap(this.a[0] - cy), -nx, nx), -ex, ex); this.a[1] = bp + clamp(clamp(this.a[1] - cp, -ny, ny) - Y(at[1]), -ey, ey); }
    const c = Math.cos(this.a[1]); this.t = V.add(this.p, [Math.sin(this.a[0]) * c, Math.sin(this.a[1]), Math.cos(this.a[0]) * c], 6);
  }
  zoom(f, dt, cut) { this.fov = cut ? f : mix(this.fov, f, 1 - Math.exp(-dt * 3)); }
  chase(dt, s, w, cut, far, asp = 1.78) {
    const H = w.H, k = Math.pow(H / 7, .2) * (far ? 1.75 : 1), P = s.P, sg = P[2] - w.zb, prone = s.mode === 'wait' || s.mode === 'paddle', hi = clamp(P[1] / H);
    // into the tube behind him, as long as he is in under the lip
    const goes = s.mode === 'ride' && sg < w.Lf * (this.tube > .5 ? .45 : s.V[2] < (w.vp || 0) && hi < .38 ? .4 : .1) && sg > -w.Lf - w.Lb && hi < .55 && P[0] < 1.12 * H && s.V[2] > 1 && this.p[2] < P[2] + 1.6; const c0 = this.p, tp = w.pos(TIP, c0[2]), cph = w.phase(c0[2]), shut = cph > 2.2 && tp[1] < c0[1] + .9; if (cut) this.tube = 0; this.tube = clamp(this.tube + (goes ? 2.2 : -1.3) * dt);
    if (shut && !cut) this.tube = c0[0] < tp[0] && cph < 4.7 ? 1 : 0; const tb = smooth(0, 1, this.tube);
    // outside: behind and on the beach side, held ahead of where the lip comes down
    let back = 4.3 * k, side = 2.3 * k, z = P[2] - back; const lim = w.zb - w.Lf * .30, m0 = lim - z - clamp((s.V[2] - (w.vp || 0)) * .4, -2.2, 0), m = Math.max(0, m0), pin = smooth(-2, .5, m0) * (1 - tb); z += m; side += Math.min(m, 7) * .6;
    const deep = smooth(2.5, 7, z - P[2]); // he is far back in the tube: stand in front of the opening and look in
    const top = smooth(.50, .70, hi) * smooth(.42 * H, .02 * H, P[0]); // over the crest he can only be seen from above
    let p = [mix(P[0] + side, .86 * H, deep), mix(mix(P[1], Math.max(0, P[1] * .55), .8), P[1] + .6, top) + (1.25 + .05 * H) * (far ? 1.7 : 1), z];
    p[1] = mix(p[1], Math.max(.9, P[1] + 1.1), deep);
    if (tb > 0) { const end = w.zb - w.Lf * .92 - w.Lb * .6, zi = Math.max(P[2] - 3.7 * Math.pow(k, .6), end), zz = mix(z, zi, smooth(.35, 1, tb)), h = w.h(zz), dz = P[2] - zz, room = 2.8 * smooth(3.4, 1.4, dz), x0 = mix(P[0], .60 * h, .65); if (dz > 3 || !this.sd) this.sd = P[0] < .8 * h ? 1 : -1; const x = this.sd > 0 ? Math.max(x0, P[0] + room) : Math.min(x0, P[0] - room); p = V.mix(p, [x, Math.max(.13 * h, P[1] + .75), zz], tb); p[2] = zz; }
    let yaw = Math.atan2(clamp(s.V[0] * .03, -.25, .25) - .30 * (1 - tb), 1), pitch = mix(.05, .02, tb);
    if (prone) { const q = smooth(1.0 * H, 2.6 * H, P[0]) * .75 + .25; p = V.mix(p, [P[0] + 4.4 * k, P[1] + 1.5, P[2] - 2.6 * k], q); yaw = mix(yaw, -1.3, q); pitch = .06; }
    if (s.mode === 'wipe') { p = [P[0] + 6.2 * k, Math.max(P[1], .1 * H) + 1.6, Math.max(P[2] - 1.5, lim)]; yaw = -1.3; if (this.p[2] < lim) p = this.p; }
    if (s.mode === 'out' && P[0] < .3 * H && (P[1] > .3 * H || P[0] < 0)) { p = [P[0] + 1.6 * k, Math.max(P[1] + 1.9 * k, .82 * w.h(P[2] - 4.8 * k) + 1.3), P[2] - 4.8 * k]; yaw = .12; pitch = -.05; }
    { const d = V.sub(p, P), l = Math.hypot(d[0], d[2]), r = 4 * Math.sqrt(k) + clamp(((w.vp || 0) - s.V[2] - 1) * .4, 0, 3.5); if (l < r && tb < .5) p[0] = P[0] + Math.sqrt(r * r - d[2] * d[2]); } // room for the whole of him
    p = clear(p, w, 1.25); const vf = [s.V[0], s.V[1] * .6, mix(s.V[2], Math.max(s.V[2], w.vp || 0), s.mode === 'ride' || s.mode === 'out' ? pin : 0)], f = this.f = cut ? vf : V.mix(this.f, vf, 1 - Math.exp(-dt * 9)); // carried along with him, but his knocks are not passed on
    if (cut) { this.p = p; this.v = [0, 0, 0]; } else { const b = glide(V.add(this.p, f, dt), this.v, p, s.mode === 'ride' ? mix(.48, .42, tb) : .8, dt), q = clear(V.mix(b, clear(b, w, .55), 1 - Math.exp(-dt * 11)), w, .22), n = V.sub(q, b), l = V.len(n); if (l > 1e-5) { const u = V.mul(n, 1 / l), i = V.dot(this.v, u); if (i < 0) this.v = V.add(this.v, u, -i); } this.p = q; }
    this.zoom((asp < 1 ? 1.22 : 1) * (1.0 + .22 * tb + clamp((s.speed - 13) * .010, 0, .12)) * clamp(8.5 / V.len(V.sub(P, this.p)), .5, 1), dt, cut); const body = V.add(P, V.mix([0, 1, 0], s.N, .4), prone ? .3 : .8), sm = Math.min(1, asp / 1.5);
    this.aim(dt, body, yaw, pitch, asp, cut, prone ? .5 : .32, s.mode === 'wipe' ? [.1, .1] : [mix(.32, .22, tb) * sm, .30], prone ? [0, -.32] : s.mode === 'air' ? [0, 0] : [0, -.16]);
  }
  /** Freestyle: well back and low, looking the way you travel, so you stay small under the waves. If a wave is in between, it swings round to the open side */
  roam(dt, s, sea, cut, close, asp = 1.78) {
    const P = s.P, H = sea.H, gx = s.V[0] + sea.c, gz = s.V[2], sp = Math.hypot(gx, gz), x = P[0] - sea.at(P[0]).x0, face = smooth(2.2 * H, .7 * H, x) * smooth(-.5 * H, .1 * H, x), to = sp > 2 ? Math.atan2(gx * mix(1, .5, face), gz) : this.yw ?? 0; if (cut || this.yw === undefined) { this.yw = to; this.yv = 0; this.lift = 0; this.want = 0; this.wantUp = 0; this.wait = 0; this.blind = 0; }
    this.cv = cut ? s.cov : mix(this.cv ?? 0, s.cov, 1 - Math.exp(-dt * 2.5)); const cv = this.cv, tb = smooth(.2, .6, cv), dist = this.dist = mix(cut ? 99 : this.dist, mix((close ? 7 : 12.5) * (asp < 1 ? 1.15 : 1), this.near || 4, tb), cut ? 1 : 1 - Math.exp(-dt * 5)), high = P[1] + mix(close ? 1.8 : 2.4, 0, tb), body = V.add(P, V.mix([0, 1, 0], s.N, .4), .8), place = (a, up = 0) => [P[0] - Math.sin(a) * dist, high + up, P[2] - Math.cos(a) * dist];
    const open = q => { const n = Math.ceil(V.len(V.sub(q, body)) / .35); for (let i = 1; i < n; i++) if (sea.water(V.mix(body, q, i / n)).d < .02) return false; return true; }; // steps short enough not to jump through the lip
    const seen = (q, end) => { let m = 9; for (const k of [.22, .45, .7, 1]) { const g = sea.water(V.mix(body, q, k)); m = Math.min(m, g.d - (k === 1 ? end : .15 + .5 * k)); if (m < -1) break; } return m; }; // above 0: nothing in the way
    if (cv >= .3) { // in the tube: close behind, or in front looking back, wherever there is room
      if ((this.wait -= dt) <= 0) { this.wait = .08; let best = 1e9; for (const o of [0, .25, -.25, .5, -.5, .8, -.8, Math.PI, Math.PI - .4, Math.PI + .4]) for (const r of [5, 3.8, 2.8]) for (const up of [.9, .3]) { const a = to + o, cost = Math.abs(o) * .5 + (5 - r) * .3 + .3 * Math.abs(o - this.want), q = [P[0] - Math.sin(a) * r, P[1] + up, P[2] - Math.cos(a) * r]; if (cost < best && [.35, .7, 1].every(k => sea.water(V.mix(body, q, k)).d > .4) && open(q)) { best = cost; this.want = o; this.near = r; this.wantUp = up; } } if (best > 1e8) this.near = 2.8; } } else if ((this.wait -= dt) <= 0 || cut) { this.wait = .06; let best = 1e9, pick = [0, 0]; for (let i = 0; i <= 9 && i * .3 < best; i++) for (const g of i ? [1, -1] : [1]) for (const up of [0, 2.2]) { const o = g * i * .3, cost = i * .3 + up * .22 + .35 * Math.abs(o - this.want); if (cost < best && seen(place(to + o, up), 1.1) > 0) { best = cost; pick = [o, up]; } } if (best > 1e8) pick = [this.want, 3.5]; this.want = pick[0]; this.wantUp = pick[1]; }
    { const w = cut ? 1e3 : 2.9, e = wrap(to + this.want - this.yw); if (cut) this.yw += e; else { this.yv += (e * w * w - 2 * w * this.yv) * dt; this.yv = clamp(this.yv, -2.1, 2.1); this.yw += this.yv * dt; } this.lift = cut ? this.wantUp : mix(this.lift, this.wantUp, 1 - Math.exp(-dt * 3)); }
    let p = place(this.yw, this.lift); if (P[1] > .5 * H) p[1] -= .12 * (P[1] - .5 * H) * (1 - cv); if (sea.water(p).d < .6) for (let k = .9; k > .3; k -= .1) { const q = V.mix(body, p, k); q[1] += .5; if (sea.water(q).d > .8) { p = q; break; } }
    const vf = this.f = cut ? s.V : V.mix(this.f, s.V, 1 - Math.exp(-dt * 7)); if (cut) { this.p = sea.clear(p, .6); this.v = [0, 0, 0]; } else { const b = glide(V.add(this.p, vf, dt), this.v, p, .5, dt); let m = [0, 0, 0]; if (sea.water(b).d < .4) { let q = null; for (let k = .92; k > .3 && !q; k -= .08) { const c = V.mix(body, b, k); if (sea.water(c).d > .5) q = c; } m = V.sub(q || sea.clear(b, .5), b); const l = V.len(m), n = V.mul(m, 1 / Math.max(l, 1e-5)), i = V.dot(this.v, n); if (i < 0) this.v = V.add(this.v, n, -i); m = V.mul(n, Math.min(l, 22 * dt)); } this.p = V.add(b, m); }
    if (!cut) { this.look = (this.look || 0) - dt; if (this.look <= 0) { this.look = .05; let shut = 0; if (s.cov > .2) shut = open(this.p) ? 0 : 1; else for (let k = .15; k < .95 && !shut; k += .1) if (sea.water(V.mix(body, this.p, k)).d < -.04) shut = 1; this.blind = shut ? this.blind + Math.max(dt, .05) : Math.max(0, this.blind - .1); } if (this.blind > (s.cov > .3 ? .14 : .33)) return this.roam(1e-3, s, sea, true, close, asp); } // a wave has come between: cut to where he can be seen
    { const e = V.sub(this.p, body), l = Math.hypot(e[0], e[2]), m = mix(3.4, 2, tb); if (l < m) { const a = this.yw; this.p[0] = body[0] + (l > .4 ? e[0] / l : -Math.sin(a)) * m; this.p[2] = body[2] + (l > .4 ? e[2] / l : -Math.cos(a)) * m; } } // never on top of him
    this.zoom((asp < 1 ? 1.2 : 1) * (.98 + clamp((s.speed - 14) * .012, 0, .16) + .14 * cv), dt, cut); const q = V.sub(body, this.p); this.aim(dt, body, Math.atan2(q[0], q[2]), clamp(Math.atan2(q[1], Math.hypot(q[0], q[2])) * .5, -.3, .3), asp, cut, .3, [.16 * Math.min(1, asp / 1.5), .26], [0, -.2]);
  }
  /** back up after a wipeout: low in the water behind the wave, watching it go */
  behind(dt, s, w, cut, asp, gone) {
    const H = w.H, P = s.P, z = cut ? P[2] : this.bz; this.bz = z; const p = [-1.9 * H - gone, .55 + .12 * Math.sin(w.t * 2.1), z - 2]; this.p = clear(p, w, .55 + .1 * Math.sin(w.t * 1.7)); this.fov = asp < 1 ? 1.25 : 1; const t = [0, .55 * H, w.zb - w.Lf * .5], d = V.sub(t, this.p); this.aim(dt, t, Math.atan2(d[0], d[2]), 0, asp, cut, .5, [.1, .1], [0, .05]);
  }
  /** the photographer in the channel, on a long lens. side: where in the picture the surfer belongs, -1 left to 1 right */
  photo(dt, s, w, cut, shot, asp, side, lift = 0) {
    const H = w.H, P = s.P, r = 1.25 * H + 7, a = [[.72, .10, 1.0], [1.12, .13, .22], [.50, .05, 1.25]][shot % 3]; let p = [Math.max(P[0] * .5 + .45 * H, 0) + r * a[0], .9 + a[1] * H + Math.max(0, P[1]) * .3, P[2] + r * a[2]]; p = clear(p, w, 1.3);
    if (cut) { this.p = p; this.v = [0, 0, 0]; } else this.p = clear(glide(V.add(this.p, [0, 0, s.V[2]], dt), this.v, p, 1.2, dt), w, .6); const body = V.add(P, V.mix([0, 1, 0], s.N, .4), .75), l = V.len(V.sub(body, this.p));
    const f = 2 * Math.atan((asp < 1 ? 6.6 : 5.0 + .12 * H) / 2 / l); this.zoom(f, dt * .8, cut); const d = V.sub(body, this.p); this.aim(dt, body, Math.atan2(d[0], d[2]), 0, asp, cut, .18, [0, .05], [side, .02 + lift]);
  }
  /** slowly round an empty wave. side: which half of the picture (before mirroring) the lip belongs in */
  drift(dt, w, asp, side, lift = 0) {
    this.menuT += dt; const H = w.H, t = this.menuT, a = Math.sin(t * .09), wide = asp > 1.1; this.p = clear([H * (2.75 + .3 * Math.sin(t * .061)), H * (.17 + .05 * Math.sin(t * .05)) + .7, w.zb + H * (1.35 + .55 * a)], w, 1.2); this.fov = wide ? .92 : 1.12;
    const lip = [H * .55, H * .45, w.zb - H * .55], d = V.sub(lip, this.p); this.a = [Math.atan2(d[0], d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2])), 0]; this.aim(dt, lip, this.a[0], this.a[1], asp, true, 1, [0, 0], [side, lift]);
  }
}
