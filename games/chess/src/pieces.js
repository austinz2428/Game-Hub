// Staunton set. Turned parts are lathed, carved parts (knight, mitre, crowns) are sculpted.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sculpt, cone, egg, ball, box, lock, both } from './sdf.js';

export const SQ = .056;
export const HEIGHT = [0, .049, .062, .071, .055, .083, .095]; // pawn, knight, bishop, rook, queen, king
export const GRIP = [0, .040, .050, .056, .046, .064, .070]; // where fingers take hold

const V2 = (x, y) => new THREE.Vector2(x, y);
class Profile {
  constructor() { this.p = []; }
  to(r, y) { this.p.push(V2(r, y)); return this; }
  curve(cr, cy, r, y, n = 10) { const a = this.p[this.p.length - 1]; for (let i = 1; i <= n; i++) { const t = i / n, s = 1 - t; this.p.push(V2(s * s * a.x + 2 * s * t * cr + t * t * r, s * s * a.y + 2 * s * t * cy + t * t * y)); } return this; }
  bead(r, h, out) { const a = this.p[this.p.length - 1], x = a.x, y = a.y; for (let i = 1; i <= 8; i++) { const t = i / 8; this.p.push(V2(x + (r - x) * t + Math.sin(t * Math.PI) * out, y + h * (1 - Math.cos(t * Math.PI)) / 2)); } return this; }
  arc(R, cy, a0, a1, n = 14) { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; this.p.push(V2(Math.max(0, Math.cos(a) * R), cy + Math.sin(a) * R)); } return this; }
  mesh(seg = 48) {
    // Tight extra points either side of each corner keep edges crisp under smooth shading.
    const q = [];
    this.p.forEach((p, i, l) => {
      const a = l[i - 1], b = l[i + 1];
      if (a && b) { const u = p.clone().sub(a), v = b.clone().sub(p); if (u.length() > .0012 && v.length() > .0012 && Math.abs(u.angle() - v.angle()) > .3) { q.push(p.clone().sub(u.setLength(.0004)), p.clone().add(v.setLength(.0004))); return; } }
      q.push(p);
    });
    const g = new THREE.LatheGeometry(q, seg); g.deleteAttribute('uv'); return g;
  }
}
const foot = (R, neck, y) => new Profile().to(0, 0).to(R * .97, 0).bead(R * .9, R * .34, R * .07).to(R * .82, R * .36).bead(R * .74, R * .2, R * .05).to(R * .68, R * .58).curve(neck * 1.08, R * .75, neck, y, 16);
const collar = (p, r, y, h) => p.to(r * .7, y).bead(r * .7, h, r * .34).to(r * .62, y + h * 1.05);

const plain = g => { g = g.index ? g : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
const join = (...g) => mergeGeometries(g.map(plain));

function pawn() {
  const p = foot(.0165, .0058, .0265); collar(p, .0105, .0268, .0028);
  p.to(.0052, .0305).arc(.0088, .0385, -.95, Math.PI / 2); return p.mesh();
}
function rook() {
  const p = foot(.0195, .0108, .038); collar(p, .0158, .0385, .003);
  p.curve(.0105, .0435, .0148, .0465, 8).to(.0148, .0492).to(.0105, .0492).to(.0105, .0475).to(0, .0475);
  const g = [p.mesh()];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Shape(), a = i * Math.PI / 3, w = .36;
    s.absarc(0, 0, .0148, a - w, a + w, false); s.absarc(0, 0, .0105, a + w, a - w, true);
    const e = new THREE.ExtrudeGeometry(s, { depth: .0055, bevelEnabled: false, curveSegments: 8 }); e.rotateX(-Math.PI / 2); e.translate(0, .0492, 0); e.deleteAttribute('uv');
    const ix = [...Array(e.attributes.position.count).keys()]; e.setIndex(ix); g.push(e);
  }
  return join(...g);
}
function bishop() {
  const p = foot(.0185, .0064, .0415); collar(p, .0122, .0418, .003);
  p.to(.0072, .0455).bead(.0062, .002, .0012).to(0, .0478);
  const head = sculpt([egg([0, .0555, 0], [.0094, .0125, .0094]), cone([0, .062, 0], [0, .0665, 0], .0045, .0022, { k: .006 }),
    box([.0085, .0605, 0], [.0009, .0085, .02], .0003, { op: 'cut', k: .0008, rot: [0, 0, -.62] }), ball([0, .0692, 0], .0026, { k: .001 })], .00052);
  return join(p.mesh(), head);
}
function queen() {
  const p = foot(.0205, .0072, .054); collar(p, .0142, .0545, .0032);
  p.to(.0082, .0585).bead(.0074, .002, .0014).curve(.0085, .066, .0132, .0745, 10).to(.0126, .0752).to(.0098, .0735).curve(.006, .0775, 0, .078, 8);
  const cuts = []; for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; cuts.push(ball([Math.cos(a) * .0126, .0765, Math.sin(a) * .0126], .0031, { op: 'cut', k: .0006 })); }
  const crown = sculpt([cone([0, .0705, 0], [0, .0725, 0], .0104, .0128, { k: .001 }), box([0, .083, 0], [.03, .0075, .03], .0001, { op: 'cut', k: .0006 }), egg([0, .0765, 0], [.0098, .0045, .0098], { k: .001 }), ...cuts, ball([0, .0822, 0], .0029, { k: .0015 })], .00058);
  return join(p.mesh(), crown);
}
function king() {
  const p = foot(.0215, .0078, .06); collar(p, .015, .0605, .0034);
  p.to(.0088, .0648).bead(.008, .0022, .0014).curve(.0088, .073, .0125, .0805, 10).bead(.0118, .0016, .0008).curve(.0085, .0855, .0026, .0862, 8).to(0, .0864);
  const bar = (x, y, w, h) => { const s = new THREE.Shape([V2(-w * .72, 0), V2(-w, h), V2(w, h), V2(w * .72, 0)]); const e = new THREE.ExtrudeGeometry(s, { depth: .0024, bevelEnabled: true, bevelSize: .0005, bevelThickness: .0005, bevelSegments: 2 }); e.translate(x, y, -.0012); e.setIndex([...Array(e.attributes.position.count).keys()]); return e; };
  const side = a => { const e = bar(0, 0, .0021, .0044); e.rotateZ(a); e.translate(0, .0915, 0); return e; };
  const up = bar(0, 0, .0021, .0048); up.translate(0, .0912, 0); const dn = bar(0, 0, .0021, .0055); dn.rotateZ(Math.PI); dn.translate(0, .0918, 0);
  return join(p.mesh(), up, dn, side(Math.PI / 2), side(-Math.PI / 2));
}
function knight() {
  const p = foot(.0195, .0128, .0165); p.to(.0128, .0175).to(0, .0178);
  // Horse in profile, looking down -z.
  const h = [
    egg([0, .021, .001], [.0112, .009, .0128]),
    lock([[0, .02, .003], [0, .032, .0065], [0, .045, .0045], [0, .0535, -.001]], [.0112, .0092, .0076, .0066], { k: .004, n: 8 }),
    cone([0, .0255, -.0055], [0, .035, -.001], .0072, .007, { k: .006 }),
    cone([0, .0525, -.002], [0, .0415, -.0148], .0068, .0043, { k: .005 }),
    cone([0, .047, -.0045], [0, .0415, -.0085], .0066, .0042, { k: .004 }),
    egg([0, .0405, -.0158], [.0042, .0038, .0036], { k: .003 }),
    ...both(cone([.0032, .0565, .0005], [.0042, .0632, .0012], .0025, .0007, { k: .0018 })),
    ...both(egg([.0058, .0512, -.0065], [.0013, .0016, .0021], { k: .0012, rot: [.6, 0, 0] })),
    ...both(ball([.0036, .0412, -.0182], .0011, { op: 'cut', k: .001 })),
    box([0, .0383, -.0172], [.01, .00045, .0042], .0002, { op: 'cut', k: .0008, rot: [-.55, 0, 0] }),
  ];
  for (let i = 0; i < 8; i++) { const t = i / 7, y = .0585 - t * .034, z = .0042 + Math.sin(t * 2.5) * .0098 + (t > .7 ? (t - .7) * .004 : 0); h.push(egg([0, y, z], [.0027, .0034, .0052], { k: .0014, rot: [-.7 + t * .5, 0, 0] })); }
  return join(p.mesh(), sculpt(h, .00062));
}
let geos;
export const pieceGeometry = k => (geos ||= [null, pawn(), knight(), bishop(), rook(), queen(), king()])[k];
export function pieceMaterials() {
  const m = (color, o) => new THREE.MeshPhysicalMaterial({ color, roughness: .36, clearcoat: .75, clearcoatRoughness: .16, side: THREE.DoubleSide, ...o });
  return [m('#ddd3bd', { sheen: 0 }), m('#141416', { roughness: .3 })];
}
