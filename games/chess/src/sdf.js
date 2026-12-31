// Sculpts smooth organic shapes: blend primitives in a distance field, then mesh it with surface nets.
import * as THREE from 'three';
const { sqrt, max, min, abs } = Math;
const hypot = (x, y, z) => sqrt(x * x + y * y + z * z); // Math.hypot is many times slower

const col = c => new THREE.Color(c);
const prim = (f, c, r, o = {}) => ({ f, cx: c[0], cy: c[1], cz: c[2], r, k: o.k ?? .012, op: o.op || 'add', color: o.color ? col(o.color) : null, soft: o.soft ?? .004 });

export function ball(c, r, o) { const [x0, y0, z0] = c; return prim((x, y, z) => hypot(x - x0, y - y0, z - z0) - r, c, r, o); }
export function egg(c, r, o = {}) {
  const [x0, y0, z0] = c, [a, b, d] = r;
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))).transpose().elements;
  return prim((x, y, z) => {
    x -= x0; y -= y0; z -= z0;
    const X = m[0] * x + m[4] * y + m[8] * z, Y = m[1] * x + m[5] * y + m[9] * z, Z = m[2] * x + m[6] * y + m[10] * z;
    const k0 = sqrt(X * X / (a * a) + Y * Y / (b * b) + Z * Z / (d * d)), k1 = sqrt(X * X / (a * a * a * a) + Y * Y / (b * b * b * b) + Z * Z / (d * d * d * d));
    return k1 < 1e-9 ? -min(a, b, d) : k0 * (k0 - 1) / k1;
  }, c, max(a, b, d), o);
}
export function box(c, h, r, o = {}) {
  const [x0, y0, z0] = c, [a, b, d] = h;
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))).transpose().elements;
  return prim((x, y, z) => {
    x -= x0; y -= y0; z -= z0;
    const X = abs(m[0] * x + m[4] * y + m[8] * z) - a + r, Y = abs(m[1] * x + m[5] * y + m[9] * z) - b + r, Z = abs(m[2] * x + m[6] * y + m[10] * z) - d + r;
    return hypot(max(X, 0), max(Y, 0), max(Z, 0)) + min(max(X, Y, Z), 0) - r;
  }, c, hypot(a, b, d), o);
}
export function cone(a, b, r1, r2, o) {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz;
  const c = [ax + bx / 2, ay + by / 2, az + bz / 2];
  return prim((x, y, z) => {
    x -= ax; y -= ay; z -= az;
    const t = max(0, min(1, (x * bx + y * by + z * bz) / l2));
    return hypot(x - bx * t, y - by * t, z - bz * t) - (r1 + (r2 - r1) * t);
  }, c, sqrt(l2) / 2 + max(r1, r2), o);
}
// A lock of hair or a tail: points along a curve with a radius at each.
export function lock(pts, radii, o = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = o.n || 6, segs = [];
  const rad = t => { const u = t * (radii.length - 1), i = min(radii.length - 2, u | 0); return radii[i] + (radii[i + 1] - radii[i]) * (u - i); };
  const ps = curve.getPoints(n), fl = o.flat || 1;
  for (let i = 0; i < n; i++) segs.push(cone(ps[i].toArray(), ps[i + 1].toArray(), rad(i / n), rad((i + 1) / n)));
  const bb = new THREE.Sphere().setFromPoints(ps);
  return prim((x, y, z) => { let d = 1e9; for (const s of segs) { const v = s.f(x, y, z); if (v < d) d = v; } return d * fl; }, bb.center.toArray(), bb.radius + max(...radii), o);
}
export const mirror = p => ({ ...p, cx: -p.cx, f: (x, y, z) => p.f(-x, y, z) });
export const both = p => [p, mirror(p)];

function field(prims) {
  return (x, y, z) => {
    let d = 1;
    for (const p of prims) {
      if (p.op === 'paint') continue;
      const far = hypot(x - p.cx, y - p.cy, z - p.cz) - p.r;
      if (p.op === 'cut') { if (far > p.k + .03) continue; const e = -p.f(x, y, z), h = max(p.k - abs(d - e), 0) / p.k; d = max(d, e) + h * h * p.k / 4; continue; }
      if (far > d + p.k) continue;
      const e = p.f(x, y, z), h = max(p.k - abs(d - e), 0) / p.k; d = min(d, e) - h * h * p.k / 4;
    }
    return d;
  };
}

export function sculpt(prims, step, base = '#ffffff') {
  prims = prims.flat(9);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) if (p.op === 'add') [p.cx, p.cy, p.cz].forEach((c, i) => { lo[i] = min(lo[i], c - p.r - step * 3); hi[i] = max(hi[i], c + p.r + step * 3); });
  const n = lo.map((l, i) => (Math.ceil((hi[i] - l) / step / 8) + 0) * 8 + 1), [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), whole = field(prims);
  // Skip whole 8x8x8 blocks that are far from any surface.
  // Each remaining block only looks at the primitives that can reach it.
  const R = step * 8 * .87 * 1.7, bx = (nx - 1) / 8, by = (ny - 1) / 8, near = [], block = (i, j, k) => min(bx - 1, i >> 3) + bx * (min(by - 1, j >> 3) + by * min((nz - 1) / 8 - 1, k >> 3));
  for (let K = 0; K < nz; K += 8) for (let J = 0; J < ny; J += 8) for (let I = 0; I < nx; I += 8) {
    const X = lo[0] + (I + 4) * step, Y = lo[1] + (J + 4) * step, Z = lo[2] + (K + 4) * step, c = whole(X, Y, Z), skip = abs(c) > R; let f;
    if (!skip) { const list = prims.filter(p => hypot(X - p.cx, Y - p.cy, Z - p.cz) - p.r < R + .032 + p.k); f = field(list); near[block(I, J, K)] = { list, f }; }
    for (let k = K; k < min(K + 8, nz); k++) for (let j = J; j < min(J + 8, ny); j++) for (let i = I; i < min(I + 8, nx); i++)
      v[at(i, j, k)] = skip ? c : f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  }
  const id = new Int32Array(v.length).fill(-1), pos = [], idx = [], owner = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], g = new Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let c = 0; c < 8; c++) { g[c] = v[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; if (g[c] < 0) m |= 1 << c; }
    if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, q = 0;
    for (const [a, b] of E) if ((g[a] < 0) !== (g[b] < 0)) { const t = g[a] / (g[a] - g[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; q++; }
    owner.push(near[block(i, j, k)]); id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / q) * step, lo[1] + (j + y / q) * step, lo[2] + (k + z / q) * step);
  }
  const quad = (a, b, c, d, flip) => flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const nor = new Float32Array(pos.length), cl = new Float32Array(pos.length), e = step * .6, bc = col(base), C = new THREE.Color();
  for (let i = 0; i < pos.length; i += 3) {
    const { f, list } = owner[i / 3] || { f: whole, list: prims }; let x = pos[i], y = pos[i + 1], z = pos[i + 2], a, b, c, l;
    for (let r = 0; r < 2; r++) {
      a = f(x + e, y, z) - f(x - e, y, z); b = f(x, y + e, z) - f(x, y - e, z); c = f(x, y, z + e) - f(x, y, z - e); l = hypot(a, b, c) || 1;
      if (!r) { const d = max(-step, min(step, f(x, y, z))) * .8; x -= a / l * d; y -= b / l * d; z -= c / l * d; }
    }
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; nor[i] = a / l; nor[i + 1] = b / l; nor[i + 2] = c / l;
    C.copy(bc); let d = 1e9;
    for (const p of list) {
      if (p.op === 'cut') continue;
      if (hypot(x - p.cx, y - p.cy, z - p.cz) - p.r > .03) continue;
      const q = p.f(x, y, z), t = p.op === 'paint' ? max(0, min(1, .5 - q / p.soft)) : max(0, min(1, .5 + (d - q) / p.soft / 2));
      if (p.op === 'paint') C.lerp(p.color, t); else { C.lerp(p.color || bc, t); d = min(d, q); }
    }
    cl[i] = C.r; cl[i + 1] = C.g; cl[i + 2] = C.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(cl, 3)); geo.setIndex(idx);
  return geo;
}
