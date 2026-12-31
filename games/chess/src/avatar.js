// A seated avatar built from a rigged model: lean, gaze, face, two arms that reach, hands with working fingers.
// Everything is in the avatar's own space: +x is its right, -z is forward, y = 0 is the table top.
//
// Bones are not a scene hierarchy. Each one holds a "delta": the transform that carries the model's rest
// pose to where that part should be now. That makes it easy to stretch an arm or resize a hand.
import * as THREE from 'three';
import { readPack, texture } from './pack.js';
import { Face } from './face.js';
import { CAST } from './cast.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4(), ONE = V(1, 1, 1), clamp = THREE.MathUtils.clamp;
const E = (pitch, yaw, roll) => Q().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
export const SEAT_Z = .62;

// ---- hand poses: curl per joint for index, middle, ring; spread; thumb: swing under the palm, across, bend, bend
const pose = (c, spread, th) => [...c.flat(), spread, ...th];
export const POSES = {
  rest: pose([[.12, .22, .16], [.14, .24, .18], [.16, .26, .2]], .05, [.05, .0, .1, .1]),
  hover: pose([[.4, .45, .25], [.5, .5, .3], [.75, .75, .45]], .03, [.45, .15, .1, .1]),
  pinch: pose([[.72, .66, .34], [.78, .68, .36], [1.05, .95, .5]], 0, [.9, .3, .2, .2]),
  open: pose([[-.06, .03, .02], [-.06, .03, .02], [-.06, .04, .02]], .16, [-.1, -.35, 0, 0]),
  fist: pose([[1.35, 1.45, .8], [1.35, 1.5, .8], [1.35, 1.5, .8]], 0, [.9, .4, .5, .4]),
  thumb: pose([[1.35, 1.45, .8], [1.35, 1.5, .8], [1.35, 1.5, .8]], 0, [-.35, -.75, -.1, -.1]),
  chin: pose([[.35, .7, .45], [1.1, 1.2, .7], [1.2, 1.3, .7]], 0, [.1, .1, .1, .1]),
};

const models = {};
export async function loadModels() {
  await Promise.all(Object.values(CAST).map(async d => {
    const pack = await readPack(d.pack), mats = {};
    await Promise.all(Object.entries(d.materials).map(async ([k, { map, normalMap, ao, alpha, clamp: cl, mirror, ...o }]) => {
      const m = mats[k] = new THREE.MeshPhysicalMaterial({ ...o, vertexColors: !!ao, side: THREE.DoubleSide }); if (ao) m.color.setScalar(ao);
      if (map) { m.map = await texture(map); if (mirror) m.map.wrapS = m.map.wrapT = THREE.MirroredRepeatWrapping; if (cl) m.map.wrapS = m.map.wrapT = THREE.ClampToEdgeWrapping; } if (normalMap) m.normalMap = await texture(normalMap, false);
      if (alpha) { m.transparent = true; m.depthWrite = false; m.alphaTest = .02; m.polygonOffset = true; m.polygonOffsetFactor = -2; }
    }));
    const idx = Object.fromEntries(pack.bones.map((b, i) => [b.name, i])); models[d.id] = { pack, mats, idx, rest: pack.bones.map(b => V(...b.p)), grips: {} };
  }));
}

class Hand {
  constructor(side) { this.side = side; this.cur = [...POSES.rest]; this.goal = POSES.rest; this.p = V(side * .3, .05, -.4); this.q = E(-.1, 0, 0); this.v = V(0, 0, 0); this.tp = this.p.clone(); this.tq = this.q.clone(); this.locked = false; this.speed = 1; this.wrist = V(0, 0, 0); this.anchor = V(0, 0, 0); }
}
const about = (p, q, out = M()) => out.makeRotationFromQuaternion(q).multiply(M().makeTranslation(-p.x, -p.y, -p.z)).premultiply(M().makeTranslation(p.x, p.y, p.z));
const basis = (x, n) => { const z = x.clone().cross(n).normalize(), y = z.clone().cross(x); return Q().setFromRotationMatrix(M().makeBasis(x, y, z)); };

export class Avatar {
  constructor(id, seat) {
    const d = this.def = CAST[id], k = this.k = models[id]; this.id = id; this.seat = seat;
    this.root = new THREE.Group(); this.root.position.z = seat ? -SEAT_Z : SEAT_Z; this.root.rotation.y = seat ? Math.PI : 0; this.root.updateMatrixWorld(true);
    this.T = k.rest.map(() => M()); this.bones = k.rest.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }); this.skeleton = new THREE.Skeleton(this.bones, k.rest.map(() => M()));
    this.meshes = k.pack.meshes.map(m => { const x = new THREE.SkinnedMesh(m.geo, k.mats[m.mat]); x.name = m.name; x.bind(this.skeleton, M()); x.frustumCulled = false; x.receiveShadow = true; x.castShadow = !k.mats[m.mat].transparent; if (m.mat === 'iris' || m.mat === 'hair') x.renderOrder = 2; this.root.add(x); return x; });
    this.face = new Face(this.meshes, d.eyes); this.inner = this.meshes.filter(m => !m.name.endsWith(':arms')); this.shell = new THREE.Group(); this.root.add(this.shell); this.shell.add(...this.inner);
    this.neck = new THREE.Object3D(); this.root.add(this.neck); this.hands = [new Hand(1), new Hand(-1)];
    this.lean = 0; this.yaw = this.pitch = 0; this.tilt = this.tiltGoal = 0; this.nod = 0; this.t = Math.random() * 20; this.look = V(0, 0, 0); this.moodName = 'calm';
    for (const h of this.hands) { h.anchor.copy(this.measureGrip(h)); this.rest(h, true); }
  }
  dispose() { this.root.removeFromParent(); this.skeleton.dispose(); }
  local(v) { return this.seat ? V(-v.x, v.y, -v.z - SEAT_Z) : V(v.x, v.y, v.z - SEAT_Z); }
  world(v) { return this.seat ? V(-v.x, v.y, -v.z - SEAT_Z) : V(v.x, v.y, v.z + SEAT_Z); }
  set(h, p, q, ps, speed = 1) { h.tp.copy(p); if (q) h.tq.copy(q); if (ps) h.goal = POSES[ps]; h.speed = speed; }
  wrist(h, w, q, ps, speed) { this.set(h, h.anchor.clone().applyQuaternion(q).add(w), q, ps, speed); }
  rest(h, now) { const s = h.side; this.wrist(h, V(s * .345, this.def.wristUp, -.345), E(-.1, s * .16, s * -.04), 'rest'); h.busy = false; if (now) { h.p.copy(h.tp); h.q.copy(h.tq); h.cur = [...h.goal]; } }
  // Reaching orientation: hand turns toward where it is going and tips down onto the board.
  grip(h, p) { const s = h.side, reach = Math.min(1, Math.max(0, (-p.z - .3) / .5)); return E(-.62 + reach * .16, clamp(-(p.x - s * .16) * 1.1, -.55, .55), s * -.12); }
  chin() { const h = this.hands[0]; this.wrist(h, V(...this.def.chin), E(1.05, .5, -.35), 'chin', .7); h.busy = false; this.chinUp = true; }
  mood(m) { if (m !== this.moodName) { this.moodName = m; this.face.mood(m); } }
  visibleHead(v) { this.neck.visible = this.shell.visible = v; }
  headTop() { return this.neck.localToWorld(V(0, this.def.top, 0)); }
  b(n) { return this.k.idx[n]; }

  // Hand and finger deltas for a wrist position and orientation. In the rest pose the arms point sideways, palms down.
  poseHand(h, W, q) {
    const s = h.side, S = s > 0 ? 'R' : 'L', c = h.cur, R = this.k.rest, T = this.T, w = R[this.b(S + 'Hand')], hs = this.def.hand;
    const H = T[this.b(S + 'Hand')].compose(W, h.turn = q.clone().multiply(Q().setFromAxisAngle(V(0, 1, 0), s * Math.PI / 2)), V(hs, hs, hs)).multiply(M().makeTranslation(-w.x, -w.y, -w.z)), e = new THREE.Euler(), r = Q();
    for (let f = 0; f < 3; f++) { let up = H; for (let j = 0; j < 3; j++) { const i = this.b(`${S}F${f}${j + 1}`); r.setFromEuler(e.set(0, j ? 0 : s * (1 - f) * c[9], -s * c[f * 3 + j], 'YXZ')); up = T[i].copy(up).multiply(about(R[i], r)); } }
    let up = H; const th = [[-c[10], -s * c[11], 0], [0, -s * c[12] * .7, -s * c[12] * .6], [0, -s * c[13] * .7, -s * c[13] * .6]]; for (let j = 0; j < 3; j++) { const i = this.b(`${S}T${j + 1}`); r.setFromEuler(e.set(...th[j], 'YXZ')); up = T[i].copy(up).multiply(about(R[i], r)); }
  }
  // Fingertip positions relative to the wrist, in hand space (fingers -z, palm -y).
  tips(h) {
    const S = h.side > 0 ? 'R' : 'L', R = this.k.rest; this.poseHand(h, V(0, 0, 0), Q()); const end = (a, b, k) => { const i = this.b(S + b); return R[i].clone().add(R[i].clone().sub(R[this.b(S + a)]).multiplyScalar(k)).applyMatrix4(this.T[i]); };
    return [end('F02', 'F03', .75), end('F12', 'F13', .75), end('T2', 'T3', .75)];
  }
  // Solve the thumb once per character so that it really meets the fingers, then grip at that point.
  measureGrip(h) {
    const key = h.side; let g = this.k.grips[key]; if (!g && this.def.grip) g = this.k.grips[key] = { anchor: V(...this.def.grip), thumb: POSES.pinch.slice(10) }; // hands without separate fingers hold at a set point
    if (!g) {
      const p = [...POSES.pinch], score = () => { h.cur = p; const [a, b, t] = this.tips(h), m = a.clone().add(b).multiplyScalar(.5); return Math.abs(m.distanceTo(t) - .026) + Math.max(0, m.y - t.y) * .5 + (Math.abs(p[10] - .9) + Math.abs(p[11] - .3) + Math.abs(p[12] - .3) + Math.abs(p[13] - .3)) * .002; };
      let best = score(), step = .3; for (let n = 0; n < 60 && step > .01; n++) { let moved = false; for (const [i, lo, hi] of [[10, -.2, 1.9], [11, -1, 1.5], [12, -.2, 1.2], [13, -.2, 1.2]]) for (const d of [step, -step]) { const old = p[i]; p[i] = clamp(old + d, lo, hi); const v = score(); if (v < best - 1e-6) { best = v; moved = true; } else p[i] = old; } if (!moved) step /= 2; }
      h.cur = p; const [a, b, t] = this.tips(h); g = this.k.grips[key] = { anchor: a.add(b).multiplyScalar(.5).lerp(t, .5), thumb: p.slice(10) };
    }
    h.cur = [...POSES.rest]; h.grip = g; return g.anchor;
  }

  solveArm(h, base) {
    const s = h.side, S = s > 0 ? 'R' : 'L', R = this.k.rest, T = this.T, [l1, l2] = this.def.arm, iu = this.b(S + 'Upper'), il = this.b(S + 'Lower'), iw = this.b(S + 'Hand');
    const own = !this.shell.visible, A = own ? V(s * .3, .1, -.02 + (this.back || 0)) : R[iu].clone().applyMatrix4(base), W = h.wrist, d = W.clone().sub(A), len = d.length(), k = Math.max(1, len / ((l1 + l2) * .985)), a = l1 * k, b = l2 * k; d.divideScalar(len);
    const x = (a * a - b * b + len * len) / (2 * len), y = Math.sqrt(Math.max(0, a * a - x * x)), pole = V(s * .75, -.75, .35); pole.addScaledVector(d, -pole.dot(d)).normalize(); const El = A.clone().addScaledVector(d, x).addScaledVector(pole, y); if (El.z < -.1 && El.y < .06) El.y = .06;
    const u = El.clone().sub(A), f = W.clone().sub(El), lu = u.length(), lf = f.length(); u.divideScalar(lu); f.divideScalar(lf);
    let n = u.clone().cross(f); if (n.lengthSq() < 1e-4) n = V(0, 1, 0).multiplyScalar(s); n.normalize(); if (n.y * s < 0 && Math.abs(n.y) > .6) n.negate();
    const r0 = basis(V(s, 0, 0), V(0, s, 0)).invert(), Du = basis(u, n).multiply(r0), Df = basis(f, n).multiply(r0);
    // share the wrist's twist along the forearm
    const rel = Df.clone().invert().multiply(h.turn), tw = Q().set(rel.x, 0, 0, rel.w).normalize(); if (tw.w < 0) tw.set(-tw.x, 0, 0, -tw.w); const half = Q().slerp(tw, .35), most = Q().slerp(tw, .75), Dl = Df.clone().multiply(half);
    const fat = own ? this.def.own : this.def.fat || 1, bone = (i, at, from, q, sx) => T[i].compose(at, q, V(sx, fat, fat)).multiply(M().makeTranslation(-from.x, -from.y, -from.z));
    bone(iu, A, R[iu], Du, lu / R[iu].distanceTo(R[il])); const sf = lf / R[il].distanceTo(R[iw]); bone(il, El, R[il], Dl, sf); bone(this.b(S + 'Wrist'), W, R[iw], Df.clone().multiply(most), sf);
    // cuffs ride the arm without stretching
    for (const [c, i, q, from, to] of [['CuffA', iu, Du, iu, il], ['CuffB', il, Dl, il, iw]]) { const r = R[this.b(S + c)]; T[this.b(S + c)].compose(r.clone().applyMatrix4(T[i]), q, V(fat, fat, fat)).multiply(M().makeTranslation(-r.x, -r.y, -r.z)); }
  }

  update(dt) {
    this.t += dt; const damp = r => 1 - Math.exp(-dt * r), R = this.k.rest, T = this.T; let need = 0;
    for (const h of this.hands) {
      if (!h.locked) { const w = 15 * h.speed, a = V(0, 0, 0), n = Math.max(1, Math.ceil(dt / .012)), e = dt / n; for (let i = 0; i < n; i++) { a.copy(h.tp).sub(h.p).multiplyScalar(w * w).addScaledVector(h.v, -2 * w); h.v.addScaledVector(a, e); h.p.addScaledVector(h.v, e); } } else h.v.set(0, 0, 0); // critically damped spring
      h.q.slerp(h.tq, damp(13 * h.speed)); const k = damp(17), g = h.goal === POSES.pinch; for (let i = 0; i < h.cur.length; i++) h.cur[i] += ((g && i > 9 ? h.grip.thumb[i - 10] : h.goal[i]) - h.cur[i]) * k;
      h.wrist.copy(h.anchor).applyQuaternion(h.q).negate().add(h.p); if (!h.locked && !h.still) h.wrist.y += Math.sin(this.t * 1.6 + h.side) * .0016;
      const sh = R[this.b(h.side > 0 ? 'RUpper' : 'LUpper')]; need = Math.max(need, h.wrist.distanceTo(sh) - .42);
    }
    const breathe = Math.sin(this.t * 1.6) * .006; this.lean += (clamp(need * 1.9, 0, .62) + .04 + (this.leanMore || 0) - this.lean) * damp(9);
    const base = about(V(0, -.32, 0), E(-this.lean - breathe, 0, 0), T[0]), neck = R[this.b('Neck')], hd = R[this.b('Head')];
    // gaze: the head takes most of the turn, the eyes the rest
    const eye = V(0, this.def.eye, hd.z - .05).applyMatrix4(base), g = this.local(this.look).sub(eye), yaw = Math.atan2(-g.x, -g.z), pit = Math.atan2(g.y, Math.hypot(g.x, g.z));
    this.yaw += (clamp(yaw * .72, -1, 1) - this.yaw) * damp(6.5); this.pitch += (clamp(pit * .5, -.5, .35) - this.pitch) * damp(6.5); this.tilt += (this.tiltGoal - this.tilt) * damp(5);
    this.nod = Math.max(0, this.nod - dt); const nod = Math.sin(this.nod * 13) * .13 * Math.min(1, this.nod * 2), hq = E(this.pitch + this.lean * .92 + nod + (this.def.chinLift || 0), this.yaw, this.tilt + Math.sin(this.t * .7) * .012);
    T[this.b('Neck')].copy(base).multiply(about(neck, Q().slerp(hq, .4))); const H = T[this.b('Head')].copy(base).multiply(about(neck, Q().slerp(hq, .4))).multiply(about(hd, Q().slerp(hq, .4).invert().multiply(hq)));
    T[this.b('Jaw')].copy(H).multiply(about(R[this.b('Jaw')], E(-this.face.m.jaw, 0, 0)));
    H.clone().multiply(M().makeTranslation(hd.x, hd.y, hd.z)).decompose(this.neck.position, this.neck.quaternion, this.neck.scale); this.neck.updateMatrixWorld(true);
    this.face.update(dt, clamp((yaw - this.yaw) * 1.7, -1, 1), clamp((pit - this.pitch) * 1.7, -1, 1));
    for (const h of this.hands) { this.poseHand(h, h.wrist, h.q); this.solveArm(h, base); }
    this.root.updateMatrixWorld(true); this.bones.forEach((b, i) => b.matrixWorld.multiplyMatrices(this.root.matrixWorld, T[i]));
  }
}
export { E as euler, V as vec };
