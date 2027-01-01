// Rules meet bodies: every move on the board is carried there by somebody's hand.
import * as THREE from 'three';
import { Position, from, to, promo, isCap, isEp, isCastle, uci, sq as parse, name } from './engine.js';
import { pieceGeometry, pieceMaterials, GRIP, SQ, HEIGHT } from './pieces.js';
import { at, BOARD_Y } from './world.js';
import { Avatar, euler as E, vec as V, POSES } from './avatar.js';
import { CAST } from './cast.js';
import { sfx } from './sound.js';

const F = s => s & 7, R = s => s >> 4, VALUE = [0, 1, 3, 3, 5, 9, 0];
const smooth = t => t * t * (3 - 2 * t);
export const SIDES = ['White', 'Black'];

export class Game {
  constructor(scene, world, on) {
    this.scene = scene; this.world = world; this.on = on; this.tweens = []; this.gen = 0; this.pieces = []; this.av = [null, null]; this.control = ['human', 'cpu']; this.mats = pieceMaterials();
    this.worker = new Worker('worker.js'); this.worker.onmessage = e => { if (e.data.id === this.ask?.id) { const a = this.ask; this.ask = null; a.done(e.data.move); } }; this.askId = 0;
    const sh = document.createElement('canvas'); sh.width = sh.height = 64; const g = sh.getContext('2d'), r = g.createRadialGradient(32, 32, 8, 32, 32, 32); r.addColorStop(0, 'rgba(20,6,0,.62)'); r.addColorStop(.55, 'rgba(20,6,0,.34)'); r.addColorStop(1, 'rgba(20,6,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.contact = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }); this.contactGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.pos = new Position(); this.hist = []; this.sans = []; this.base = 0; this.phase = 'idle'; this.cursor = null; this.setup();
  }
  // ---- small timeline
  tween(dur, fn, ease = smooth) { return new Promise(done => { if (dur <= 0) { fn(1); done(); } else this.tweens.push({ t: 0, dur, fn, ease, done }); }); }
  wait(s) { return this.tween(s, () => {}); }

  setup() {
    for (const p of this.pieces) { p.mesh.removeFromParent(); p.blob.removeFromParent(); } this.pieces = [];
    for (let s = 0; s < 120; s++) if (!(s & 0x88) && this.pos.b[s]) this.addPiece(this.pos.b[s] & 7, this.pos.b[s] >> 3, s);
  }
  addPiece(k, side, s) {
    const mesh = new THREE.Mesh(pieceGeometry(k), this.mats[side]); mesh.castShadow = mesh.receiveShadow = true; mesh.position.copy(at(F(s), R(s))); mesh.rotation.y = side ? Math.PI : 0;
    const blob = new THREE.Mesh(this.contactGeo, this.contact); const w = k === 1 ? .047 : .058; blob.scale.set(w, 1, w); blob.renderOrder = 2; this.scene.add(mesh, blob); const p = { k, side, sq: s, mesh, blob, held: null, off: false }; this.pieces.push(p); return p;
  }
  on_(s) { return this.pieces.find(p => p.sq === s && !p.off); }
  cast(ids) {
    ids.forEach((id, i) => { const c = this.av[i]; if (c?.id === id) return; c?.dispose(); const a = this.av[i] = new Avatar(id, i); this.scene.add(a.root); a.update(.001); });
  }

  /** an empty table again, before the next game is set up */
  clear() { this.gen++; this.tweens = []; this.ask = this.held = this.over = this.last = this.targets = this.cursor = null; this.mail = []; this.busy = false; this.phase = 'idle'; this.pos = new Position(); this.hist = []; this.sans = []; this.setup(); this.world.writeSheet(['', ''], []); this.paint(); }
  /** seed decides the computer's luck. moves are already on the board when it starts, and the first `base` of them can't be undone. */
  start({ ids, control, you, level, seed, moves = [], base = 0, names }) {
    this.names = names || ids.map(i => CAST[i].name); this.mail = []; this.level = level; this.seed = seed; this.base = base; this.gen++; this.tweens = []; this.ask = null; this.control = control; this.you = you; this.cast(ids); this.pos = new Position(); this.hist = []; this.sans = []; this.held = null; this.over = null; this.last = null; this.busy = false; this.targets = null; this.cursor = null;
    this.setup(); for (const m of moves) this.lay(m); for (const a of this.av) { a.hands.forEach(h => { h.locked = h.still = false; a.rest(h); }); a.mood('calm'); a.emoting = false; a.tiltGoal = 0; a.leanMore = 0; }
    this.pieces.forEach(p => { const y = p.mesh.position.y, d = .02 * (F(p.sq) + (p.side ? 7 - R(p.sq) : R(p.sq))); p.mesh.position.y = y + .12; p.mesh.scale.setScalar(.001); this.tween(.32 + d, t => { const u = Math.max(0, (t * (.32 + d) - d) / .32); p.mesh.position.y = y + .12 * (1 - u) ** 2; p.mesh.scale.setScalar(Math.max(.001, Math.min(1, u * 1.6))); }, x => x).then(() => { if (p.sq % 3 === 0) sfx.place(1); }); });
    this.phase = 'play'; this.world.sheetFor(you); this.world.writeSheet(this.names, this.sans); this.paint(); this.next();
  }
  human(side = this.pos.turn) { return this.control[side] === 'human'; }
  canAct() { return this.phase === 'play' && !this.busy && this.human(); }

  /** a friend's move, from the other end of the line. Returns whether it is one they can make */
  hear(id, ply) { if (this.phase !== 'play' || ply !== this.hist.length || this.mail.length || this.control[this.pos.turn] !== 'remote') return false; const m = this.pos.legal().find(x => uci(x) === id); if (!m) return false; this.mail.push(m); this.post(); return true; }
  post() { if (this.ask?.remote && this.mail.length) { const a = this.ask; this.ask = null; a.done(this.mail.shift()); } }
  /** somebody has given up */
  quit(winner, why) { if (this.phase !== 'play') return; this.letGo(); this.ask = null; this.finish({ winner, why }); }

  async next() {
    if (this.phase !== 'play') return;
    const gen = this.gen, r = this.pos.result(); this.targets = null; this.paint(); this.on.status();
    if (r) return this.finish(r);
    if (this.human()) { this.legal = this.pos.legal(); this.on.turn(); return; }
    const side = this.pos.turn, a = this.av[side], t0 = this.time, remote = this.control[side] === 'remote'; a.mood(this.pos.inCheck() ? 'worry' : 'think');
    this.wait(.55).then(() => { if (gen === this.gen && this.ask && !a.emoting) { a.chin(); a.tiltGoal = .1; } });
    const id = ++this.askId, move = await new Promise(done => { this.ask = { id, done, remote }; if (remote) this.post(); else this.worker.postMessage({ id, moves: this.hist.map(h => h.m), level: this.level, seed: this.seed }); });
    if (gen !== this.gen) return;
    const least = remote ? 0 : this.hist.length < 2 ? 1.0 : 1.3 + Math.random() * 1.3; if (this.time - t0 < least) await this.wait(least - (this.time - t0)); if (gen !== this.gen) return;
    while (a.emoting) { await this.wait(.1); if (gen !== this.gen) return; }
    a.tiltGoal = 0; a.chinUp = false; a.focus = at(F(from(move)), R(from(move))); a.focusUntil = this.time + .5; await this.wait(.2); if (gen !== this.gen || this.phase !== 'play') return; this.perform(move);
  }

  // ---- choreography. All positions handed to hands are in the avatar's space.
  grab(a, h, target, dur) { // reach over a point and close the fingers on it
    h.locked = h.busy = true; const p0 = h.p.clone(), t = a.local(target), hump = Math.max(.05, .13 - p0.y * .4), q = a.grip(h, t); h.tq.copy(q); h.speed = 1; h.goal = POSES.hover;
    return this.tween(dur, u => { h.p.lerpVectors(p0, t, smooth(Math.min(1, u * 1.18))); h.p.y = p0.y + (t.y - p0.y) * u ** 1.7 + Math.sin(u * Math.PI) * hump; if (u > .72) h.goal = POSES.pinch; }, x => x * x * (3 - 2 * x));
  }
  carry(a, h, target, dur, lift = .07) {
    const p0 = h.p.clone(), t = a.local(target), hump = lift + p0.distanceTo(t) * .1; h.locked = true;
    return this.tween(dur, u => { const m = smooth(Math.max(0, Math.min(1, (u - .12) / .76))); h.p.lerpVectors(p0, t, m); h.p.y = p0.y + (t.y - p0.y) * m + Math.sin(u * Math.PI) ** .8 * hump; h.tq.copy(a.grip(h, h.p)); }, x => x);
  }
  async release(a, h, away = true) { h.goal = POSES.hover; const p0 = h.p.clone(); await this.tween(.13, u => { h.p.y = p0.y + u * .05; h.p.z = p0.z + u * .02; }); h.locked = false; h.v.set(0, 0, 0); if (away) a.rest(h); h.busy = false; }
  hold(p, h) { p.held = h; h.piece = p; sfx.lift(); }
  drop(p, s) { p.held.piece = null; p.held = null; p.mesh.rotation.set(0, p.side ? Math.PI : 0, 0); if (s) { p.mesh.position.copy(s); p.mesh.position.y = s.y; } sfx.place(p.k); }
  gripAt(p, v) { return v.clone().add(V(0, GRIP[p.k] - .004, 0)); }
  slot(side) { const i = this.pieces.filter(p => p.off && p.side !== side).length, s = side ? -1 : 1; return V(-s * (.296 + (i % 3) * .043), 0, s * (.074 - (i / 3 | 0) * .046)); }

  async perform(m, inHand = false) {
    const gen = this.gen, side = this.pos.turn, a = this.av[side], b = this.av[side ^ 1], [rh, lh] = a.hands, f = from(m), t = to(m), piece = this.on_(f), ok = () => gen === this.gen; this.busy = true; this.targets = null; this.focusSq = t;
    const capSq = isEp(m) ? t + (side ? 16 : -16) : t, taken = isCap(m) ? this.on_(capSq) : null, dest = at(F(t), R(t)), rec = { m, piece, taken, from: f, capSq }, slot = taken && this.slot(side), brisk = inHand ? .8 : 1;
    const san = this.pos.san(m); this.pos.make(m); this.hist.push(rec); this.sans.push(san); this.last = [f, t]; piece.sq = t; if (taken) taken.off = true; this.paint(); if (this.human(side)) this.on.played(uci(m));
    a.focus = null; const jobs = [];
    if (!inHand) { jobs.push((async () => { await this.grab(a, rh, this.gripAt(piece, piece.mesh.position), .5); if (ok()) this.hold(piece, rh); })()); }
    if (taken) jobs.push((async () => {
      await this.wait(inHand ? 0 : .12); await this.grab(a, lh, this.gripAt(taken, taken.mesh.position), .42 * brisk); if (!ok()) return; this.hold(taken, lh);
      const done = this.carry(a, lh, this.gripAt(taken, slot), .62, .05).then(() => { if (ok()) { this.drop(taken, slot); this.release(a, lh); } }); rec.clear = done; await this.wait(.16);
    })());
    if (taken) b.mood(VALUE[taken.k] > 2 ? 'shock' : 'worry');
    if (taken && inHand) { const w = a.local(this.gripAt(piece, dest)).add(V(.03, .1, .03)); rh.locked = false; a.set(rh, w, a.grip(rh, w), 'pinch'); }
    await Promise.all(jobs); if (!ok()) return;
    const far = piece.mesh.position.distanceTo(dest); await this.carry(a, rh, this.gripAt(piece, dest), inHand ? .17 + (taken ? .08 : 0) : .5 + far * .7, inHand ? .012 : .05); if (!ok()) return;
    this.drop(piece, dest); this.release(a, rh, !(this.human(side) && this.you === side));
    if (promo(m)) { rec.promo = piece.k; piece.k = promo(m); piece.mesh.geometry = pieceGeometry(piece.k); sfx.check(); this.tween(.4, u => piece.mesh.scale.setScalar(1 + Math.sin(u * Math.PI) * .22)); }
    if (isCastle(m)) { const k = t > f, rk = this.on_((f & 112) + (k ? 7 : 0)), s = (f & 112) + (k ? 5 : 3), h = lh; rec.rook = rk; rec.rookFrom = rk.sq; rk.sq = s; await this.grab(a, h, this.gripAt(rk, rk.mesh.position), .4); if (!ok()) return; this.hold(rk, h); await this.carry(a, h, this.gripAt(rk, at(F(s), R(s))), .45, .11); if (!ok()) return; this.drop(rk, at(F(s), R(s))); this.release(a, h); }
    this.world.writeSheet(this.names, this.sans);
    a.mood(taken && VALUE[taken.k] > 2 ? 'grin' : 'calm'); const chk = this.pos.inCheck(); if (chk) { sfx.check(); b.mood('worry'); a.mood('grin'); }
    this.on.moved(san, side); this.wait(1.5).then(() => { if (ok() && this.phase === 'play') { a.mood('calm'); if (!this.pos.inCheck() && !this.ask) b.mood('calm'); } });
    this.paint(); await this.wait(.12); if (!ok()) return; this.busy = false; this.next();
  }

  async finish(r) {
    this.phase = 'over'; this.over = r; const gen = this.gen; this.paint(); await this.wait(.35); if (gen !== this.gen) return;
    if (r.winner >= 0) {
      const lose = r.winner ^ 1, k = this.pieces.find(p => p.k === 6 && p.side === lose), base = k.mesh.position.clone(), dir = lose ? 1 : -1; sfx.end(this.control[r.winner] === 'human' || !this.control.includes('human'));
      this.tween(.55, u => { const a = Math.PI / 2 * .96 * u; k.mesh.rotation.set(0, lose ? Math.PI : 0, a * dir); k.mesh.position.set(base.x - Math.sin(a) * .0, base.y + Math.sin(a) * .0185, base.z); }, t => { const n = 7.56, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; return Math.min(1, n * (t -= 2.25 / d) * t + .9375); }).then(() => sfx.place(6));
      this.av[lose].mood('sad'); this.av[lose].leanMore = .06; this.av[r.winner].mood('happy'); this.wait(.5).then(() => { if (gen === this.gen && !(this.human(r.winner) && this.you === r.winner)) this.emote(r.winner, 'clap'); });
    } else { sfx.end(false); this.av.forEach(a => a.mood('happy')); }
    this.wait(1.1).then(() => { if (gen === this.gen) this.on.over(r); }); this.on.status();
  }

  moves() { return this.hist.map(h => uci(h.m)); }
  lay(id) { // a move that was played before: the pieces are simply where it left them
    const m = this.pos.legal().find(x => uci(x) === id); if (!m) throw new Error('Not a move: ' + id); const side = this.pos.turn, f = from(m), t = to(m), piece = this.on_(f), capSq = isEp(m) ? t + (side ? 16 : -16) : t, taken = isCap(m) ? this.on_(capSq) : null, rec = { m, piece, taken, from: f, capSq };
    this.sans.push(this.pos.san(m)); this.pos.make(m); this.hist.push(rec); this.last = [f, t]; if (taken) { taken.mesh.position.copy(this.slot(side)); taken.off = true; }
    const put = (p, s) => { p.sq = s; p.mesh.position.copy(at(F(s), R(s))); }; put(piece, t); if (promo(m)) { rec.promo = piece.k; piece.k = promo(m); piece.mesh.geometry = pieceGeometry(piece.k); }
    if (isCastle(m)) { const k = t > f; rec.rook = this.on_((f & 112) + (k ? 7 : 0)); rec.rookFrom = rec.rook.sq; put(rec.rook, (f & 112) + (k ? 5 : 3)); }
  }
  back() { return this.control.includes('cpu') && this.human() ? 2 : 1; } // against the computer, undo goes back to your own last move
  canUndo() { return !this.control.includes('remote') && this.hist.length - this.base >= this.back() && this.control.includes('human') && (!this.busy || !!this.ask); }
  undo() {
    if (!this.canUndo() || this.busy) return; this.letGo(true); let n = this.back();
    this.gen++; this.ask = null; this.tweens = []; this.phase = 'play'; this.over = null;
    for (const a of this.av) { a.hands.forEach(h => { h.locked = h.still = false; h.piece = null; a.rest(h); }); a.emoting = false; a.mood('calm'); a.tiltGoal = 0; a.leanMore = 0; }
    for (const p of this.pieces) { p.held = null; p.mesh.scale.setScalar(1); }
    while (n-- && this.hist.length) { const r = this.hist.pop(); this.sans.pop(); this.pos.undo(); r.piece.sq = r.from; if (r.promo) { r.piece.k = r.promo; r.piece.mesh.geometry = pieceGeometry(r.promo); } if (r.taken) { r.taken.off = false; r.taken.sq = r.capSq; } if (r.rook) r.rook.sq = r.rookFrom; }
    for (const p of this.pieces) if (!p.off) { const a = p.mesh.position.clone(), b = at(F(p.sq), R(p.sq)), z = p.mesh.rotation.z; if (a.distanceTo(b) > .001 || z) this.tween(.3, u => { p.mesh.position.lerpVectors(a, b, u); p.mesh.position.y += Math.sin(u * Math.PI) * .05; p.mesh.rotation.set(0, p.side ? Math.PI : 0, z * (1 - u)); }).then(() => sfx.place(p.k)); }
    const h = this.hist[this.hist.length - 1]; this.last = h ? [h.from, to(h.m)] : null; this.world.writeSheet(this.names, this.sans); this.next();
  }

  // ---- the player's own hand
  pick(s) { // take hold of a piece; returns true if it belongs to the player and can move
    if (!this.canAct() || this.held) return false; const p = this.on_(s); if (!p || p.side !== this.pos.turn) return false;
    const a = this.av[p.side], h = a.hands[0], gen = this.gen; if (a.emoting) return false; this.targets = this.legal.filter(m => from(m) === s); this.held = { p, s, ready: false }; const H = this.held; this.paint();
    H.go = this.grab(a, h, this.gripAt(p, p.mesh.position), .15).then(() => { if (gen !== this.gen || this.held !== H) return; this.hold(p, h); H.ready = true; h.locked = false; h.v.set(0, 0, 0); }); return true;
  }
  movable(s) { return s != null && this.canAct() && this.legal.some(m => from(m) === s); }
  legalTo(s) { return this.held && this.targets?.find(m => to(m) === s); }
  letGo(now) { // put it back where it came from
    const H = this.held; if (!H) return; this.held = null; this.targets = null; const a = this.av[H.p.side], h = a.hands[0], gen = this.gen, v = at(F(H.s), R(H.s)); this.paint();
    if (now) { H.p.held = null; h.piece = null; h.locked = false; h.busy = false; return; }
    this.busy = true; return H.go.then(async () => { if (gen !== this.gen) return; if (!H.p.held) this.hold(H.p, h); await this.carry(a, h, this.gripAt(H.p, v), .18, .01); if (gen !== this.gen) return; this.drop(H.p, v); this.release(a, h, false); this.busy = false; });
  }
  async place(s) {
    let m = this.legalTo(s); if (!m) return false; const gen = this.gen, H = this.held;
    if (promo(m)) { this.choosing = true; const k = await this.on.promote(this.pos.turn); this.choosing = false; if (gen !== this.gen || this.held !== H) return; if (!k) { this.letGo(); return; } m = this.targets.find(x => to(x) === s && promo(x) === k); }
    this.held = null; this.busy = true; await H.go; if (gen !== this.gen) return; if (!H.p.held) this.hold(H.p, this.av[H.p.side].hands[0]); this.perform(m, true); return true;
  }

  // ---- gestures
  async emote(side, kind, reply = true) {
    const a = this.av[side], b = this.av[side ^ 1], [rh, lh] = a.hands, gen = this.gen, ok = () => gen === this.gen && a.emoting; if (!a || a.emoting || rh.busy || (this.held && side === this.pos.turn)) return false; a.emoting = true; a.chinUp = false; a.tiltGoal = 0; a.eyeContact = this.time + 2.4; sfx.voice(a.def.voice);
    const mood = this.phase === 'over' && a.moodName === 'sad' ? 'sad' : 'happy'; a.mood(mood);
    if (reply && this.phase !== 'over' && kind !== 'five') this.wait(.55).then(() => { if (gen === this.gen && this.control[side ^ 1] === 'cpu' && !b.hands[0].busy) this.emote(side ^ 1, kind === 'clap' ? 'thumb' : kind, false); });
    if (kind === 'wave') { rh.still = true; await this.tween(1.7, u => { const s = Math.sin(u * 1.7 * 11) * .32; const q = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), s * .8 - .12).multiply(E(1.42, 0, 0)); a.wrist(rh, V(.255 - s * .03, .33, -.3), q, 'open', 1.5); }, x => x); }
    if (kind === 'thumb') { a.wrist(rh, V(.17, .22, -.38), E(.25, .35, -1.45), 'thumb', 1.1); a.nod = .7; await this.wait(1.5); }
    if (kind === 'clap') { let last = 1; await this.tween(1.9, u => { const c = Math.abs(Math.cos(u * 1.9 * 9.5)), d = .012 + c * .055; if (last > .25 && c <= .25) sfx.clap(); last = c; for (const h of [rh, lh]) a.wrist(h, V(h.side * d, .235, -.31), E(.72, h.side * .1, h.side * -1.5), 'open', 2.2); }, x => x); }
    if (kind === 'five') {
      const up = h => (x, k) => { x.wrist(x.hands[0], V(x === a ? .13 : -.1, .27, k), E(1.38, 0, 0), 'open', 1.25); }; const A = up(), B = up(); a.eyeContact = b.eyeContact = this.time + 2; A(a, -.4);
      const free = !b.hands[0].busy && !b.emoting; if (free) { b.emoting = true; await this.wait(.4); if (gen !== this.gen) return; b.mood('happy'); b.chinUp = false; b.tiltGoal = 0; B(b, -.4); await this.wait(.4); if (gen !== this.gen) return; A(a, -.603); B(b, -.603); await this.wait(.17); if (gen !== this.gen) return; sfx.clap(); sfx.voice(b.def.voice); this.wait(.12).then(() => { A(a, -.5); B(b, -.5); }); await this.wait(.5); if (gen !== this.gen) return; b.emoting = false; b.rest(b.hands[0]); b.mood('calm'); } else await this.wait(1.2);
    }
    if (!ok()) return; a.emoting = false; rh.still = false; a.rest(rh); if (kind === 'clap') a.rest(lh); if (this.phase === 'play') a.mood('calm'); return true;
  }

  // ---- markers on the board
  paint() {
    const inC = this.phase !== 'idle' && this.pos.inCheck() ? this.pos.kings[this.pos.turn] : -1;
    this.world.paintMarks((g, xy) => {
      const cell = (s, c) => { const [x, y] = xy(F(s), R(s)); g.fillStyle = c; g.fillRect(x, y, 128, 128); };
      if (this.last) for (const s of this.last) { const [x, y] = xy(F(s), R(s)); g.fillStyle = 'rgba(255,196,60,.2)'; g.fillRect(x, y, 128, 128); g.strokeStyle = 'rgba(255,200,70,.85)'; g.lineWidth = 6; g.strokeRect(x + 6, y + 6, 116, 116); }
      if (inC >= 0) { const [x, y] = xy(F(inC), R(inC)), r = g.createRadialGradient(x + 64, y + 64, 20, x + 64, y + 64, 74); r.addColorStop(0, 'rgba(255,40,20,.95)'); r.addColorStop(1, 'rgba(255,40,20,.25)'); g.fillStyle = r; g.fillRect(x, y, 128, 128); }
      if (this.held) cell(this.held.s, 'rgba(90,200,190,.35)');
      for (const m of this.held ? this.targets || [] : []) { const s = to(m), [x, y] = xy(F(s), R(s)); if (isCap(m)) { g.strokeStyle = 'rgba(70,214,200,.95)'; g.lineWidth = 11; g.beginPath(); g.arc(x + 64, y + 64, 52, 0, 7); g.stroke(); } else { g.fillStyle = 'rgba(40,190,178,.9)'; g.beginPath(); g.arc(x + 64, y + 64, 19, 0, 7); g.fill(); } }
      if (this.cursor != null && this.canAct()) { const [x, y] = xy(F(this.cursor), R(this.cursor)); g.strokeStyle = this.held && !this.legalTo(this.cursor) ? 'rgba(255,255,255,.4)' : 'rgba(255,255,255,.95)'; g.lineWidth = 7; g.strokeRect(x + 5, y + 5, 118, 118); }
    });
  }
  setCursor(s) { if (s !== this.cursor) { this.cursor = s; this.paint(); } }

  update(dt, point, eye) {
    this.time = (this.time || 0) + dt;
    for (const t of [...this.tweens]) { if (!this.tweens.includes(t)) continue; t.t += dt; const u = Math.min(1, t.t / t.dur); t.fn(t.ease(u)); if (u >= 1) { const i = this.tweens.indexOf(t); if (i >= 0) this.tweens.splice(i, 1); t.done(); } }
    // your right hand follows the pointer while it is your turn
    const side = this.pos.turn, me = this.av[side];
    if (me && this.canAct() && !me.emoting) { const h = me.hands[0];
      if (this.held?.ready && !this.choosing) { const c = point || at(F(this.held.s), R(this.held.s)), p = this.held.p, w = me.local(V(c.x, BOARD_Y + GRIP[p.k] + .035, c.z)); me.set(h, w, me.grip(h, w), 'pinch', 1.9); }
      else if (!this.held && !h.locked) { if (point) { // wait beside the board, level with the pointer, so the board stays clear while you think
        const z = me.local(point).z, w = V(.292, .062, THREE.MathUtils.clamp(z, -.84, -.42)); me.set(h, w, E(-.42, .5, -.1), 'hover', .9); h.near = true; } else if (h.near) { h.near = false; me.rest(h); } }
    } else if (me) me.hands[0].near = false;
    // where everybody looks
    this.av.forEach((a, i) => {
      if (!a) return; const o = this.av[i ^ 1], meet = o.world(V(0, .43, -.05)); if (eye && this.you === (i ^ 1)) meet.copy(eye); let g;
      if (a.eyeContact > this.time) g = meet; else if (a.focus && a.focusUntil > this.time) g = a.focus;
      else if (this.phase === 'idle' || this.phase === 'over') g = (Math.sin(this.time * .7 + i * 2) > -.6) ? meet : V(0, 0, 0);
      else { const busy = [...this.av[0].hands, ...this.av[1].hands].find(h => h.piece); if (busy) g = busy.piece.mesh.position; else if (this.pos.turn !== i && this.human() && point) { a.glance = (a.glance ?? 3) - dt; if (a.glance < -1.3) a.glance = 2.5 + Math.random() * 4; g = a.glance < 0 ? meet : point; } else { a.scan = (a.scan ?? 0) - dt; if (a.scan < 0) { a.scan = .5 + Math.random() * 1.1; a.scanAt = Math.random() < .16 ? meet : at(Math.random() * 7, 1 + Math.random() * 5); } g = a.scanAt; } }
      a.look.lerp(g, 1 - Math.exp(-dt * 14)); a.update(dt);
    });
    for (const p of this.pieces) {
      if (p.held) { const h = p.held, a = this.av.find(x => x.hands.includes(h)), w = a.world(h.p); p.mesh.position.set(w.x, w.y - GRIP[p.k] + .004, w.z); const v = a.seat ? -1 : 1; if (!h.locked) { p.mesh.rotation.z = THREE.MathUtils.clamp(h.v.x * v * -.25, -.3, .3); p.mesh.rotation.x = THREE.MathUtils.clamp(h.v.z * v * .25, -.3, .3); } else { p.mesh.rotation.x *= .8; p.mesh.rotation.z *= .8; } p.mesh.rotation.y = p.side ? Math.PI : 0; }
      const m = p.mesh.position, base = Math.abs(m.x) < .258 && Math.abs(m.z) < .258 ? BOARD_Y : 0; p.blob.position.set(m.x, base + .0008, m.z); p.blob.visible = m.y - base < .012 && Math.abs(p.mesh.rotation.z) < .4;
    }
  }
}
export { F, R, parse, name };
