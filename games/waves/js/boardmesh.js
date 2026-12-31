// The board, and the small things that travel with it: bare feet, ankle cuff and leash.
import { gl, mesh, clamp, mix, smooth } from './gl.js';
const LEN = 2.55, WID = .50, THK = .068;
const outline = t => { const a = Math.abs(t); return WID / 2 * (t > 0 ? Math.pow(Math.max(0, 1 - Math.pow(a, 2.2)), .80) : Math.pow(Math.max(0, 1 - Math.pow(a, 2.9)), .70)); };
const rock = t => t > 0 ? .17 * Math.pow(t, 2.6) : .06 * Math.pow(-t, 2.4), thick = t => THK * Math.pow(Math.max(.03, 1 - Math.pow(Math.abs(t), 3)), .6);
/** height of the deck on the centre line, z metres from the middle towards the nose */
export const deckY = z => { const t = clamp(z / LEN * 2, -1, 1); return rock(t) + thick(t) * .52; };
/** set by the surfer each frame: foot matrices, skin tint, back foot (0 left, 1 right), leash control points */
export const gear = { feet: null, shins: null, tint: [.3, .2, .15], back: 1, leash: null };

/** A big-wave gun: drawn-in nose and pin tail, rocker, soft rails and three fins. z is the nose, y up, metres. */
function gun() {
  const NS = 84, NR = 36, P = [], N = [], U = [], I = [], half = LEN / 2;
  const st = i => { const q = -1 + 2 * i / NS; return Math.sign(q) * (1 - Math.pow(1 - Math.abs(q), 1.5)); }; // closer together at the tips
  const at = (t, j) => { const a = j / NR * Math.PI * 2, w = Math.max(.0015, outline(t)), h = Math.min(thick(t), w * .5 + .008), c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), .72) * w, Math.sign(s) * Math.pow(Math.abs(s), 1.15) * h * (s > 0 ? .52 : .48) + rock(t), t * half]; };
  for (let i = 0; i <= NS; i++) for (let j = 0; j <= NR; j++) {
    const t = st(i), e = .004, p = at(t, j), a = at(Math.min(.9995, t + e), j), b = at(Math.max(-.9995, t - e), j), c = at(t, j + .5), d = at(t, j - .5), u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    let n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); if (p[0] * n[0] + (p[1] - rock(t)) * n[1] < 0) n = n.map(q => -q); P.push(...p); N.push(...n); U.push(Math.sin(j / NR * Math.PI * 2) * .5 + .5, 0);
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j; I.push(a, a + 1, a + NR + 1, a + 1, a + NR + 2, a + NR + 1); }
  // fins: raked blades with a rounded section
  for (const [x, z, s, cant] of [[0, -1.02, 1.05, 0], [.120, -.80, .92, .13], [-.120, -.80, .92, -.13]]) { const y0 = rock(z / half) - thick(z / half) * .45 + .006, K = 10, Q = 8; for (const side of [-1, 1]) { const b0 = P.length / 3; for (let k = 0; k <= K; k++) for (let q = 0; q <= Q; q++) { const v = k / K, c = q / Q, ch = .115 * s * Math.pow(1 - v * v * .93, .62), lead = .055 - .115 * Math.pow(v, 1.45), th = .0045 * s * Math.sqrt(1 - v * .8) * Math.sin(Math.PI * Math.pow(c, .65)), dy = -.125 * s * v; P.push(x + side * th - cant * dy, y0 + dy, z + lead * s - ch * c); const nz = .25 - .5 * c, l = Math.hypot(1, nz); N.push(side / l, -cant * side * .1, nz / l); U.push(0, 1); } for (let k = 0; k < K; k++) for (let q = 0; q < Q; q++) { const a = b0 + k * (Q + 1) + q; side > 0 ? I.push(a, a + Q + 1, a + 1, a + 1, a + Q + 1, a + Q + 2) : I.push(a, a + 1, a + Q + 1, a + 1, a + Q + 2, a + Q + 1); } } }
  return mesh({ pos: [new Float32Array(P), 3], nor: [new Float32Array(N), 3], uv: [new Float32Array(U), 2] }, new Uint16Array(I));
}

// ---- a bare left foot, sculpted from soft shapes in the body's rest position and turned into triangles
const TOES = [[.1705, .173, .0150, 1], [.1945, .176, .0100, 0], [.2115, .167, .0094, 0], [.2270, .154, .0090, 0], [.2410, .138, .0088, 0]];
function footField(x, y, z) {
  const un = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); }, ell = (cx, cy, cz, a, b, c) => { const X = (x - cx) / a, Y = (y - cy) / b, Z = (z - cz) / c, q = Math.hypot(X, Y, Z), g = Math.hypot(X / a, Y / b, Z / c) || 1; return q * (q - 1) / g; };
  const cone = (a, b, ra, rb) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - mix(ra, rb, t); };
  const k = smooth(.145, .19, y), rx = mix(.0328, .0250, k), rz = mix(.0485, .036, k), cz = mix(.0145, .0105, smooth(.12, .16, y)); let d = Math.max((Math.hypot((x - .2045) / rx, (z - cz) / rz) - 1) * rx, .07 - y, y - .20);
  d = un(d, ell(.2015, .036, -.020, .031, .036, .036), .03); d = un(d, cone([.199, .078, .026], [.190, .038, .104], .031, .021), .03); d = un(d, ell(.2045, .026, .100, .045, .022, .046), .02); d = un(d, cone([.219, .026, -.005], [.237, .020, .098], .020, .016), .02); d = un(d, ell(.1755, .026, .118, .023, .023, .030), .016);
  d = un(d, ell(.1745, .098, .012, .010, .013, .013), .02); d = un(d, ell(.2345, .086, .004, .009, .013, .012), .02); { const q = ell(.160, .004, .048, .034, .024, .042); d = -un(-d, q, .016); }
  let t = 9; for (const [tx, tz, r, big] of TOES) { const c = Math.min(cone([mix(tx, .205, .12), .024, tz - .052], [tx, .021, tz - .022], r * 1.02, r * .92), cone([tx, .021, tz - .022], [tx - (big ? -.002 : .0005), .0145, tz - r * .9], r * .92, r)); t = t === 9 ? c : un(t, c, .0022); } d = un(d, t, .009); return -un(-d, y - .004, .006);
}
function foot(mirror) {
  const h = .0042, o = [.142, -.002, -.072], n = [30, 48, 64], id = new Int32Array(n[0] * n[1] * n[2]).fill(-1), F = new Float32Array(id.length), ix = (i, j, k) => i + n[0] * (j + n[1] * k), P = [], N = [], U = [], I = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) F[ix(i, j, k)] = footField(o[0] + i * h, o[1] + j * h, o[2] + k * h);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) { // one point per crossed cell
    let c = 0, s = [0, 0, 0]; for (let e = 0; e < 12; e++) { const ax = e >> 2, u = e & 1, v = (e >> 1) & 1, a = [0, 0, 0]; a[(ax + 1) % 3] = u; a[(ax + 2) % 3] = v; const b = [...a]; b[ax] = 1; const fa = F[ix(i + a[0], j + a[1], k + a[2])], fb = F[ix(i + b[0], j + b[1], k + b[2])]; if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); c++; for (let q = 0; q < 3; q++) s[q] += a[q] + (b[q] - a[q]) * t; } if (!c) continue;
    let p = [o[0] + (i + s[0] / c) * h, o[1] + (j + s[1] / c) * h, o[2] + (k + s[2] / c) * h]; const e = .0012, g = q => { const a = [footField(q[0] + e, q[1], q[2]) - footField(q[0] - e, q[1], q[2]), footField(q[0], q[1] + e, q[2]) - footField(q[0], q[1] - e, q[2]), footField(q[0], q[1], q[2] + e) - footField(q[0], q[1], q[2] - e)], l = Math.hypot(...a) || 1; return a.map(x => x / l); }; const G = g(p), f = clamp(footField(...p), -.002, .002); p = p.map((x, q) => x - G[q] * f); const m = g(p);
    let nail = 0; for (const [tx, tz, r] of TOES) if (m[1] > .25 && Math.hypot((p[0] - tx) / (r * .72), (p[2] - tz + r * 1.0) / (r * .95)) < 1) nail = 1; id[ix(i, j, k)] = P.length / 3; P.push(mirror ? -p[0] : p[0], p[1], p[2]); N.push(mirror ? -m[0] : m[0], m[1], m[2]); U.push(nail, 0);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const f0 = F[ix(i, j, k)] < 0, quad = (a, b, c, d, s) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; (s !== !!mirror) ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
    if (f0 !== F[ix(i + 1, j, k)] < 0) quad(id[ix(i, j - 1, k - 1)], id[ix(i, j, k - 1)], id[ix(i, j, k)], id[ix(i, j - 1, k)], f0); if (f0 !== F[ix(i, j + 1, k)] < 0) quad(id[ix(i - 1, j, k - 1)], id[ix(i - 1, j, k)], id[ix(i, j, k)], id[ix(i, j, k - 1)], f0); if (f0 !== F[ix(i, j, k + 1)] < 0) quad(id[ix(i - 1, j - 1, k)], id[ix(i, j - 1, k)], id[ix(i, j, k)], id[ix(i - 1, j, k)], f0); }
  return mesh({ pos: [new Float32Array(P), 3], nor: [new Float32Array(N), 3], uv: [new Float32Array(U), 2] }, new Uint16Array(I));
}
function tube(NA, NB, f, wrapA) { const P = [], N = [], U = [], I = []; for (let i = 0; i <= NA; i++) for (let j = 0; j <= NB; j++) { const [p, n] = f(i / NA, j / NB * Math.PI * 2); P.push(...p); N.push(...n); U.push(i / NA, 0); } for (let i = 0; i < NA; i++) for (let j = 0; j < NB; j++) { const a = i * (NB + 1) + j; I.push(a, a + 1, a + NB + 1, a + 1, a + NB + 2, a + NB + 1); } return mesh({ pos: [new Float32Array(P), 3], nor: [new Float32Array(N), 3], uv: [new Float32Array(U), 2] }, new Uint16Array(I)); }

export function boardMesh() {
  const B = gun(), feet = [foot(false), foot(true)], cuff = [1, -1].map(s => tube(28, 8, (a, b) => { const t = a * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), k = Math.cos(b), y = Math.sin(b); return [[s * (.2045 + c * (.034 + .005 * k)), .158 + .020 * Math.sign(y) * Math.pow(Math.abs(y), .5), .012 + q * (.045 + .005 * k)], [s * c * k, y * .5, q * k]]; }));
  const cord = tube(40, 6, (a, b) => [[Math.cos(b), Math.sin(b), a], [Math.cos(b), Math.sin(b), 0]]), locs = new Map();
  return { draw() {
    B.draw(); if (!gear.feet) return; const p = gl.getParameter(gl.CURRENT_PROGRAM); let L = locs.get(p); if (!L) { L = Object.fromEntries(['uM', 'uM2', 'uKind', 'uTint', 'uL'].map(n => [n, gl.getUniformLocation(p, n)])); locs.set(p, L); }
    gl.uniform1i(L.uKind, 5); gl.uniform3fv(L.uTint, gear.tint); for (let i = 0; i < 2; i++) { gl.uniformMatrix4fv(L.uM, false, gear.feet[i]); gl.uniformMatrix4fv(L.uM2, false, gear.shins[i]); feet[i].draw(); }
    gl.uniform1i(L.uKind, 7); gl.uniformMatrix4fv(L.uM, false, gear.feet[gear.back]); gl.uniformMatrix4fv(L.uM2, false, gear.shins[gear.back]); cuff[gear.back].draw(); if (gear.leash) { gl.uniform1i(L.uKind, 6); gl.uniform3fv(L.uL, gear.leash); cord.draw(); } gl.uniform1i(L.uKind, 4);
  } };
}
