// Broadcast direction: cameras, cuts, celebrations and goal replays.
import * as THREE from 'three-r188';
import { L, W, GW, clamp, lerp } from './sim.js'; import { A } from './people.js';
const V = THREE.Vector3, FPS = 30, KEEP = FPS * 11, NBQ = 88, SZ = 8 + 3 + NBQ + 1;
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const va = (clip, o = {}) => ({ name: 'show', t: o.from || 0, a: { clip, from: o.from || 0, hit: 99, to: o.to ?? 99, rate: o.rate || 1 }, upper: o.upper, osc: o.osc, T: 0, clipIn: .22, out: .3 });
const still = p => Math.hypot(p.vx, p.vz) < .7; // gestures made on the spot wait until the player has stopped
const CHEER = { osc: [.62, .92], rate: 2.3 };
const calm = p => { p.vact = p.script = null; p.shout = 0; p.mood = 0; p.cheer = p.join = p.moan = 0; };

export { calm };
export class Director {
  /** o: {gfx, stage, match, persons (22), ref, hud, audio, opts} */
  constructor(o) {
    Object.assign(this, o); this.f = new V(0, 0, 0); this.pos = new V(0, 22, 56); this.look = new V(); this.shot = 'tv'; this.shT = 0; this.rec = Array.from({ length: KEEP }, () => new Float32Array(23 * SZ + 4)); this.recN = 0; this.recT = 0; this.marks = []; this.seq = null; this.heading = [0, -1]; this.all = [...this.persons, this.ref]; this.wob = Math.random() * 9; this.shake = 0; this.tvSnap();
  }
  get cam() { return this.gfx.cam; }
  bp() { return this.stage.bp; }
  go(shot, data = {}) { this.shot = shot; this.shT = this.bh = 0; this.sd = data; this.fresh = true; if (shot === 'tv') this.tvSnap(); }
  tvSnap() { const b = this.match.ball; this.f.set(clamp(b.x, -44, 44), 0, b.z); this.fv = 0; }

  // ------------------------------------------------ events from the simulation
  event(e) {
    const m = this.match;
    if (e.type === 'kick' && e.kind === 'shot') this.lastShot = { t: e.t, p: e.p };
    if (e.type === 'net') this.marks.push({ i: this.recN, e: { ...e } });
    if (e.type === 'goal') this.goal(e);
    if (e.type === 'miss' && e.close) { m.wait = 3.1; this.later = { at: .75, f: () => { const p = e.p; p.mood = -1; p.vact = va('upset', { from: .2, to: 3.3 }); setTimeout(() => { p.mood = 0; }, 3500); this.go('face', { p, d: 4.6, h: 1.55, fov: 24, dof: 6 }); } }; }
    if (e.type === 'foul' && (e.card || e.pen)) this.later = { at: .9, f: () => this.booking(e) };
    if (e.type === 'setpiece' || e.type === 'kickoffset') { this.later = null; for (const p of m.pl) if (p.mood || p.vact) calm(p); const S = m.setup; if (e.type === 'setpiece' && !e.cut) { if (this.shot !== 'tv') this.go('tv'); return; } this.dip(() => { const s = m.teams[S.team].dir, d = Math.hypot(L * s - S.x, S.z); if (S.type === 'penalty' || (S.type === 'freekick' && d < 30 && m.teams[S.team].human)) this.go('behind', { s, x: S.x, z: S.z }); else this.go('tv'); }, true); }
    if (e.type === 'sokick') this.reaction(e);
    if (e.type === 'halftime' || e.type === 'fulltime') { const T = m.teams, w = m.winner; for (const p of m.pl) if (!p.off) this.whistled(p, e.type === 'fulltime', w); const star = e.type === 'fulltime' && w >= 0 ? T[w].pl.find(p => p.k === 9 && !p.off) || T[w].pl[5] : T[0].pl.find(p => p.k === 5 && !p.off) || T[0].pl[2]; if (e.type === 'fulltime' && w >= 0) { star.script = null; star.vact = va('armsup', { ...CHEER }); m.on(T[w]).filter(p => p !== star && !p.gk).sort((a, c) => Math.hypot(a.x - star.x, a.z - star.z) - Math.hypot(c.x - star.x, c.z - star.z)).slice(0, 4).forEach((p, i) => { const a = star.yaw + [1.3, -1.2, 2.3, -2.2][i], r = i < 2 ? .7 : 1.6; p.vact = null; p.star = star; p.script = { x: star.x + Math.sin(a) * r, z: star.z + Math.cos(a) * r, w: .75, look: star }; p.greet = i < 2 ? 'hug' : 'clap'; }); } this.later = { at: 1.2, f: () => this.go('orbit', { p: star }) }; }
  }
  /** whoever the last whistle belongs to: the winners' striker */
  star() { const T = this.match.teams[Math.max(0, this.match.winner)]; return T.pl.find(p => p.k === 9 && !p.off) || T.pl[5]; }
  /** after a kick in a shootout: the taker, or the goalkeeper who stopped it */
  reaction(e) {
    const m = this.match, p = e.saved ? e.gk : e.p; for (const q of m.pl) if (!q.off && q !== e.p && q !== e.gk && (q.team === e.team) === e.good && q.id % 3) q.vact = va(q.id % 2 ? 'clap' : 'armsup', { upper: true, ...(q.id % 2 ? { from: .4, to: 3.1 } : CHEER) });
    if (e.good) { p.mood = 1; p.shout = .8; p.vact = va(['roar', 'armsup'][p.id % 2], { upper: true, ...(p.id % 2 ? CHEER : { to: .95, rate: .6 }) }); } else { e.p.mood = -1; e.p.vact = va('upset', { from: .2, to: 3.3 }); if (e.saved) { p.mood = 1; p.shout = .9; } }
    this.later = { at: e.good ? .75 : .6, f: () => this.go('face', { p, d: e.saved ? 5.2 : 4.4, h: 1.55, fov: 26, dof: 6 }) };
  }
  /** how one player takes the half-time or full-time whistle */
  whistled(p, full, w) {
    const n = p.id, k = n % 5, won = full && p.team === w, lost = full && w >= 0 && !won; calm(p); p.look = null; p.mood = won ? 1 : lost ? -1 : 0; p.shout = won && k < 3 ? .7 : 0; p.script = { x: p.x, z: p.z, w: 0 };
    if (won) p.vact = [va('roar', { to: 2.8, from: n * .07 }), va('happy', { from: 2 + n * .13 % 1, to: 4.9 }), va('armsup', { ...CHEER, rate: 1.8 + n % 3 * .4 }), va('clap', { from: .4, to: 3.1 }), null][k]; else if (lost) p.vact = [va('kneesup', { to: 4.4, rate: .8 }), va('upset', { to: 3.3, rate: .9 }), null, null, va('sad', { to: 5.4 })][k];
    if (!won && !p.vact) p.script = { x: p.x * .8, z: -W, w: .15 }; // heads for the tunnel
  }
  /** the referee's decision: beside the offender with a card, pointing at the spot, or pointing the way of the free kick */
  booking(e) {
    const m = this.match, r = m.ref, p = e.card ? e.p : e.o, n = m.next; if (m.state !== 'dead') return; const s = m.teams[e.o.team].dir, spot = e.pen && !e.card; let best = null;
    // stand the referee, and the camera, where nobody is in the way
    const ax = spot ? n.x - s * 4.2 : p.x, az = spot ? 0 : p.z; for (let i = 0; i < 12; i++) for (const side of [-1, 1]) { const a = i / 6 * Math.PI, d = spot ? .01 : e.card ? 1.75 : 2.3, rx = ax + Math.sin(a) * d, rz = az + Math.cos(a) * d, fx = spot ? Math.sin(a) : (p.x - rx) / d, fz = spot ? Math.cos(a) : (p.z - rz) / d; if (Math.abs(rx) > L || Math.abs(rz) > W) continue; const k = spot ? 0 : d * .42, dist = e.card ? 4.1 : 5, c = .62 * side, cx = rx + fx * k + (fx * Math.cos(c) - fz * Math.sin(c)) * dist, cz = rz + fz * k + (fz * Math.cos(c) + fx * Math.sin(c)) * dist; let q = -Math.abs(cz) / 200; if (spot) q += (fx * s) * .4; for (const o of m.pl) { if (o.off || o === p && !spot) continue; const dr = Math.hypot(o.x - rx, o.z - rz), vx = rx - cx, vz = rz - cz, t = clamp(((o.x - cx) * vx + (o.z - cz) * vz) / (vx * vx + vz * vz), 0, 1); q -= Math.max(0, 1.3 - dr) * 3 + Math.max(0, 1.1 - Math.hypot(o.x - cx - vx * t, o.z - cz - vz * t)) * 4; } if (Math.abs(cx) > L + 4 || Math.abs(cz) > W + 4) q -= 6; if (!best || q > best.q) best = { q, rx, rz, fx, fz, cx, cz, k }; }
    const b = best; if (!b) return; r.x = r.tx = b.rx; r.z = r.tz = b.rz; r.vx = r.vz = 0; r.go = true; r.yaw = Math.atan2(b.fx, b.fz); r.face = { x: b.rx + b.fx * 5, z: b.rz + b.fz * 5 }; r.sig = { kind: e.card || (e.pen ? 'penalty' : 'freekick'), t: e.card ? -.45 : -.2 };
    if (e.card) { p.act = null; p.vx = p.vz = 0; p.yaw = Math.atan2(-b.fx, -b.fz); p.face = r; p.mood = -.7; p.shout = .35; p.vact = va('protest', { from: .15, to: 2.55, rate: .95 }); } this.go('two', { x: b.rx + b.fx * b.k, z: b.rz + b.fz * b.k, cx: b.cx, cz: b.cz, card: !!e.card, e, n: 0 });
  }
  dip(f, now) { this.dp = { t: now ? .1 : 0, f }; }

  // ------------------------------------------------ goals
  goal(e) {
    const m = this.match, T = m.teams[e.team], s = T.dir, b = m.ball; let hero = e.p; if (e.own) hero = m.on(T).filter(p => !p.gk).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0];
    this.later = null; this.shot === 'tv' || this.go('tv'); const side = Math.sign(hero.z || (Math.random() - .5)) || 1, mates = m.on(T).filter(p => p !== hero && !p.gk).sort((a, c) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(c.x - hero.x, c.z - hero.z)), losers = m.on(m.teams[1 - e.team]);
    for (const p of m.pl) calm(p); const style = hero.act?.k?.header ? 'armsup' : ['kneeslide', 'plane', 'armsup', 'roar'][Math.random() * 4 | 0];
    this.seq = { t: 0, e, hero, s, side, mates, losers, style, step: 0, at: this.recN, kick: this.lastShot && this.lastShot.p === e.p && e.t - this.lastShot.t < 4 ? (e.t - this.lastShot.t) * FPS : 24, fly: hero.x * s > 34 ? 1 : 0 };
    hero.script = { x: s * (L - 5), z: side * (W - 7), w: .86 }; if (Math.hypot(hero.x - hero.script.x, hero.z - hero.script.z) < 9) hero.script.z = side * (W - 26);
    losers.forEach((p, i) => { p.mood = -1; p.script = i % 3 ? { x: p.x - s * (5 + Math.random() * 5), z: p.z * .7, w: .15 } : { x: p.x, z: p.z, w: 0 }; if (i % 6 === 3) p.vact = va('kneesup', { to: 4.4, rate: .9 }); }); this.seq.sad = losers.filter(p => !p.gk).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0]; this.seq.sad.vact = null; this.seq.sad.script.w = 0; this.stage.goalBoards(T.d, e.own ? null : e.p.d);
  }
  goalStep(dt) {
    const q = this.seq; if (!q) return; const was = q.t; q.t += dt; const cross = t => was < t && q.t >= t, h = q.hero, m = this.match;
    if (q.step === 0) {
      if (cross(.35)) { h.shout = 1; h.mood = 1; if (q.style === 'plane') h.vact = va('plane', { upper: true, to: A.clips.plane.dur }); else if (q.style === 'roar') h.vact = va('roar', { upper: true, to: .95, rate: .62 }); else if (q.style === 'armsup') h.vact = va('armsup', { upper: true, ...CHEER }); }
      if (cross(1.25)) { // unseen behind the cut, bring the nearest team-mates within reach so that they arrive during the shot
        const v = Math.hypot(h.vx, h.vz) || 1, bx = -h.vx / v, bz = -h.vz / v; q.mates.slice(0, 6).forEach((p, i) => { const d = Math.hypot(p.x - h.x, p.z - h.z), far = 8 + i * 1.7; if (d > far) { const a = (i % 2 ? 1 : -1) * (.25 + i * .16), c = Math.cos(a), n = Math.sin(a); p.x = clamp(h.x + (bx * c - bz * n) * far, -L + 1, L - 1); p.z = clamp(h.z + (bz * c + bx * n) * far, -W + 1, W - 1); p.act = null; p.vx = h.vx; p.vz = h.vz; p.yaw = h.yaw; } });
        this.go('hero', { p: h, s: q.s, side: q.side });
      }
      if (cross(1.7)) this.hud.goal(q.e); if (cross(2.2) && q.style === 'roar') h.vact = va('armsup', { upper: true, ...CHEER });
      if (q.style === 'kneeslide' && q.t > 2.1 && !q.slid && Math.hypot(h.vx, h.vz) > 4) { const v = Math.hypot(h.vx, h.vz); q.slid = q.t; h.vact = va('kneeslide', { to: A.clips.kneeslide.dur }); h.vact.clipIn = .16; h.script = { x: h.x + h.vx / v * 3.4, z: h.z + h.vz / v * 3.4, w: .7 }; }
      if (!q.slid && cross(2.9)) h.script.w = .5; // slows to let them catch up, then stops and turns to them
      if (!q.slid && !q.stop && q.t > 3.3 && (q.t > 4.6 || Math.hypot(q.mates[0].x - h.x, q.mates[0].z - h.z) < 3)) { q.stop = q.t; h.script = { x: h.x + h.vx * .35, z: h.z + h.vz * .35, w: .3, look: q.mates[0] }; if (h.vact) h.vact.a.to = Math.min(h.vact.a.to, h.vact.t + .2); }
      if (q.slid && !q.stop && q.t > q.slid + 3) { q.stop = q.t; h.script = { x: h.x, z: h.z, w: 0, look: q.mates[0] }; }
      // the first man in hugs the scorer, the next two throw an arm round them, the rest gather and applaud
      const back = Math.atan2(-(this.sd?.dx ?? 0), -(this.sd?.dz ?? 1)); q.mates.forEach((p, i) => {
        const near = i < 3 && !(q.slid && q.t < q.slid + 2.7), a = back + [1.25, -.75, .25, -1.5, 1.95, -.2][i % 6] + (i > 5 ? .4 : 0), r = near ? [.56, .74, .8][i] : 1.55 + (i % 3) * .3 + (i > 5 ? 1.4 : 0), d = Math.hypot(p.x - h.x, p.z - h.z);
        p.script = { x: clamp(h.x + Math.sin(a) * r, -L - 2, L + 2), z: clamp(h.z + Math.cos(a) * r, -W - 2, W + 2), w: i < 6 ? d < 2.4 ? .55 : .98 : .5, look: h }; p.mood = 1; p.shout = i < 7 && q.t > .7 + i * .1 ? i % 3 ? .6 : .25 : 0;
        if (i >= 7) return; if (d > r + 2.4 && !p.vact && !p.cheer && q.t > .8 + i * .25) { p.cheer = 1; p.vact = i % 2 ? va('armsup', { upper: true, ...CHEER, to: 9 }) : va('roar', { upper: true, to: .95, rate: .7 }); }
        if (d < r + 1.1 && !p.join && (near || i > 2 && still(p))) { p.join = 1; p.vact = near ? va('hug', { from: i * .35, to: 3.6, upper: true, rate: .85 }) : [va('clap', { upper: true, from: .4, to: 3.1 }), va('roar', { from: .05, to: 2.8 }), va('clap', { upper: true, from: .9, to: 3.1, rate: 1.1 }), va('happy', { from: 2.4 + i * .1, to: 4.9 })][i % 4]; p.next = 2.2 + i * .37; if (near) p.vact.mirror = i === 1; if (i === 0 && (q.stop || !q.slid)) { q.stop ||= q.t; h.script = { x: h.x, z: h.z, w: 0, look: p }; h.vact = va('hug', { from: .2, to: 3.6, upper: true, rate: .8 }); h.vact.mirror = true; } }
      });
      q.mates.forEach((p, i) => { if (p.join && !p.vact && still(p) && (p.next -= dt) < 1.4) { p.next = 2 + i % 3 * .5; p.vact = i % 2 ? va('clap', { upper: true, from: .4 + i * .1, to: 3.1, rate: .9 + i * .05 }) : va('happy', { from: 2.2 + i * .1, to: 4.9 }); } });
      q.losers.forEach((p, i) => { if (!p.vact && q.t > 1 + i * .2 && !p.act && i % 4 === 1 && !p.moan) { p.moan = 1; p.vact = va('fling', { from: .3, to: 1.55 }); } });
      if (cross(6.75)) q.sad.vact = va('upset', { from: .15, to: 3.3 }); if (cross(6.9)) this.go('face', { p: q.sad, d: 3.9, h: 1.55, fov: 25, dof: 7, slow: 1 });
      if (q.t > 9.1) { if (this.opts.replays && this.recN > 40) { q.step = 1; this.hud.wipe(q.e.team, () => this.startReplay()); } else { q.step = 3; this.finish(); } }
    }
  }
  startReplay() { const q = this.seq; if (!q) return; const end = Math.min(this.recN - 1, q.at + 34), start = Math.max(0, this.recN - KEEP + 2, q.at - Math.max(52, Math.round(q.kick) + 34)); q.step = 2; this.hud.goalOff(); this.stage.ledGoal = 9; this.rp = { i: start, start, end, kick: q.at - q.kick, at: q.at, n: 0, angles: [['side', 'behindgoal', 'low'], ['low', 'behindgoal', 'side']][Math.random() * 2 | 0].slice(0, 2), mk: 0, back: this.all.map(p => p.shout) }; this.go('replay'); this.hud.replay(true); }
  finish() { const q = this.seq; if (!q || q.fin) return; q.fin = 1; this.hud.wipe(q.e.team, () => { const m = this.match; this.rp = null; this.seq = null; this.stage.ledGoal = 0; m.resume(); for (const p of m.pl) calm(p); this.hud.replay(false); this.hud.goalOff(); this.recN = 0; this.marks.length = 0; this.go('tv'); }); }
  get canSkip() { const q = this.seq; return !!q && !q.fin && (q.step === 2 || q.t > 2.4); }
  /** a press during the celebration or replay moves on */
  skip() { const q = this.seq; if (!q || q.fin) return false; if (q.step === 0 && q.t > 2.4) { q.t = Math.max(q.t, 7.9); return true; } if (q.step === 2) { this.finish(); return true; } return false; }

  // ------------------------------------------------ recording
  record(dt) {
    if (this.rp || (this.seq && this.recN > this.seq.at + 40)) return; this.recT += dt; if (this.recT < 1 / FPS) return; this.recT = Math.min(this.recT - 1 / FPS, 1 / FPS); const F = this.rec[this.recN % KEEP];
    this.all.forEach((p, i) => { const o = i * SZ, g = p.g; F[o] = g.position.x; F[o + 1] = g.position.y; F[o + 2] = g.position.z; F[o + 3] = g.rotation.y; F[o + 4] = p.ground; F[o + 5] = g.visible ? 1 : 0; F[o + 6] = p.shout; F[o + 7] = p.mood; F[o + 11 + NBQ] = p.fist; F.set(p.pose.r, o + 8); F.set(p.pose.q, o + 11); }); const e = 23 * SZ, b = this.bp(); F[e] = b.x; F[e + 1] = b.y; F[e + 2] = b.z; this.recN++;
  }
  frameBall(i, v) { const F = this.rec[((i % KEEP) + KEEP) % KEEP], e = 23 * SZ; return v.set(F[e], F[e + 1], F[e + 2]); }
  play(dt) {
    const R = this.rp, i = R.i, n = Math.floor(i), k = i - n, F = this.rec[n % KEEP], G = this.rec[Math.min(n + 1, R.end) % KEEP];
    this.all.forEach((p, j) => { const o = j * SZ, P = p.pose; p.g.visible = F[o + 5] > .5; if (!p.g.visible) return; const jump = Math.hypot(F[o] - G[o], F[o + 2] - G[o + 2]) > 1.5 ? 0 : k; let dy = G[o + 3] - F[o + 3]; dy -= Math.round(dy / 6.28318) * 6.28318; for (let c = 0; c < 3; c++) P.r[c] = lerp(F[o + 8 + c], G[o + 8 + c], jump); for (let q = 0; q < NBQ; q += 4) { let d = 0; for (let c = 0; c < 4; c++) d += F[o + 11 + q + c] * G[o + 11 + q + c]; const sg = d < 0 ? -jump : jump; let l = 0; for (let c = 0; c < 4; c++) { const v = F[o + 11 + q + c] * (1 - jump) + G[o + 11 + q + c] * sg; P.q[q + c] = v; l += v * v; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) P.q[q + c] *= l; } p.shout = F[o + 6]; p.mood = F[o + 7]; p.fist = F[o + 11 + NBQ]; p.detail(this.pos.distanceTo(p.g.position) < 20); p.place(lerp(F[o], G[o], jump), lerp(F[o + 1], G[o + 1], jump), lerp(F[o + 2], G[o + 2], jump), F[o + 3] + dy * jump); p.solve(P, F[o + 4]); });
    const e = 23 * SZ, far = Math.hypot(F[e] - G[e], F[e + 2] - G[e + 2]) > 2.5 ? 0 : k; this.stage.setBall(lerp(F[e], G[e], far), lerp(F[e + 1], G[e + 1], far), lerp(F[e + 2], G[e + 2], far));
    while (R.mk < this.marks.length && this.marks[R.mk].i <= i) { const m = this.marks[R.mk++]; if (m.i > R.start && i - m.i < 3) this.stage.netHit(m.e); }
    const near = Math.min(Math.abs(i - R.kick), Math.abs(i - R.at)), sp = lerp(.32, .85, ease((near - 5) / 18)); if (!R.wait) R.i += dt * FPS * sp;
    if (R.i >= R.end - 1.02 && !R.wait) { R.i = R.end - 1.02; R.wait = 1; if (++R.n < R.angles.length) this.dip(() => { R.i = R.start; R.mk = 0; R.wait = 0; this.shT = 0; this.fresh = true; }); else this.finish(); }
  }

  // ------------------------------------------------ per frame
  update(dt) {
    this.shT += dt; this.wob += dt; const m = this.match, g = this.gfx; if (this.later && (this.later.at -= dt) <= 0) { const f = this.later.f; this.later = null; f(); }
    if (this.dp) { const d = this.dp, was = d.t; d.t += dt; if (was < .1 + 1e-6 && d.t >= .1 && d.f) { const f = d.f; d.f = null; f(); } g.fade = d.t < .1 ? d.t / .1 : Math.max(0, 1 - (d.t - .1) / .16); if (d.t > .26) this.dp = null; } else g.fade = 0;
    this.goalStep(dt); for (const p of m.pl) if (p.greet && Math.hypot(p.x - p.script.x, p.z - p.script.z) < .7) { p.vact = va(p.greet, { upper: true, from: .4, to: 3.1, rate: .85 }); if (p.greet === 'hug' && !p.star.hugged) { p.star.hugged = 1; p.star.vact = va('hug', { upper: true, from: .3, to: 3.6, rate: .8 }); p.star.script = { x: p.star.x, z: p.star.z, w: 0, look: p }; } p.greet = null; } if (this.rp && this.shot === 'replay') this.play(dt); this.frame(dt);
  }
  set(px, py, pz, lx, ly, lz, fov, dof = 0, k = 1) {
    const c = this.cam; if (this.fresh) k = 1; this.fresh = false; this.pos.x = lerp(this.pos.x, px, k); this.pos.y = lerp(this.pos.y, py, k); this.pos.z = lerp(this.pos.z, pz, k); this.look.x = lerp(this.look.x, lx, k); this.look.y = lerp(this.look.y, ly, k); this.look.z = lerp(this.look.z, lz, k);
    c.position.copy(this.pos); c.fov = c.aspect < 1.45 ? 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.9, 1.45 / c.aspect)) * 180 / Math.PI : fov; c.lookAt(this.look); c.updateProjectionMatrix(); const d = this.pos.distanceTo(this.look); this.gfx.dofDist = d; this.gfx.dof = dof; this.close = d < 24; this.gfx.shadowR = d < 13 ? 10 : d < 24 ? 19 : 46;
    const F = this.gfx.focus; if (this.close) F.set(this.look.x, 0, this.look.z); else F.set(this.look.x, 0, this.look.z - 3); let fx = this.look.x - this.pos.x, fz = this.look.z - this.pos.z; const h = Math.hypot(fx, fz) || 1; this.heading = this.shot === 'behind' ? [fx / h, fz / h] : [0, -1];
  }
  frame(dt) {
    this.off = this.cam.aspect > 1.2 ? 1.5 : 0; const b = this.bp(), S = this.sd, t = this.shT, w = this.wob, hx = Math.sin(w * 1.3) * .03 + Math.sin(w * 2.9) * .012, hy = Math.sin(w * 1.7 + 1) * .022, k5 = 1 - Math.exp(-dt * 5);
    if (this.shot === 'tv') {
      const B = this.match.ball, tall = this.cam.aspect < 1.2, H = { near: [17.5, 48, 26], standard: [21, 53.5, 26], far: [25, 60, 27] }[this.opts.camera] || [21, 53.5, 26]; const tx = clamp(b.x + clamp(B.vx * .32, -5, 5), -45, 45), tz = clamp(b.z, -W, W), kk = 1 - Math.exp(-dt * (this.fresh ? 999 : 3.1)); this.f.x = lerp(this.f.x, tx, kk); this.f.z = lerp(this.f.z, tz, kk);
      const zoom = ease((Math.abs(this.f.x) - 24) / 22); this.set(this.f.x * (tall ? 1 : .80), H[0], H[1] + this.f.z * .16, this.f.x, .4, this.f.z * (tall ? .9 : this.f.z > 0 ? .84 : .62) - 1.2, H[2] - zoom * 2.6, 0);
    } else if (this.shot === 'behind') { const g = L * S.s, a = Math.atan2(-S.z, g - S.x), kx = Math.cos(a), kz = Math.sin(a); this.set(S.x - kx * 9.5, 3.1, S.z - kz * 9.5 + (Math.abs(S.z) < 1 ? .9 : 0), lerp(S.x, g, .62), 1.0, lerp(S.z, 0, .62), 34, 0); if (this.match.state === 'play' && !this.bh) this.bh = t; if (this.bh && t > this.bh + 1.5 && !this.match.so) { this.bh = 0; this.go('tv'); } }
    else if (this.shot === 'hero') { // steadicam running backwards ahead of the scorer
      const p = S.p, v = Math.hypot(p.vx, p.vz); if (v > 1) { S.dx = lerp(S.dx ?? p.vx / v, p.vx / v, .06); S.dz = lerp(S.dz ?? p.vz / v, p.vz / v, .06); } S.dx ??= Math.sin(p.yaw); S.dz ??= Math.cos(p.yaw); const d = lerp(7.4, 4.3, ease(t / 3.6)), an = .42 * S.side * S.s, cx = Math.cos(an), sx = Math.sin(an), ux = S.dx * cx - S.dz * sx, uz = S.dx * sx + S.dz * cx; const low = this.seq?.slid ? .75 : 0; let px = p.rx + ux * d, pz = p.rz + uz * d; px = clamp(px, -L - 4.6, L + 4.6); pz = clamp(pz, -W - 4.4, W + 4.4); this.set(px + hx, 1.35 - low * .4 + hy, pz, p.rx, 1.22 - low * .35, p.rz, 33, 7, k5 * 1.6 > 1 ? 1 : k5 * 1.6);
    } else if (this.shot === 'face') { const p = S.p; S.a ??= p.yaw + (Math.random() < .5 ? .5 : -.5); const a = S.a + t * .05, d = S.d - t * .12, y = (S.p.act?.name === 'fall' || S.p.act?.k?.dive && S.p.act.k.sc ? .55 : S.h) * (p.d?.h || 1.8) / 1.8; this.set(p.rx + Math.sin(a) * d + hx, y + hy, p.rz + Math.cos(a) * d, p.rx, y - .12, p.rz, S.fov, S.dof, k5); }
    else if (this.shot === 'two') { const k = 1 - ease(t / 3.4) * .1, r = this.match.ref; this.set(S.x + (S.cx - S.x) * k + hx, 1.62 + hy, S.z + (S.cz - S.z) * k, S.x, S.card ? 1.42 : 1.12, S.z, S.card ? 30 : 33, 6, k5); if (S.card && !S.n && t > .6) { S.n = 1; this.hud.card(S.e); S.e.p.shout = 0; } if (S.card && !S.r && t > 1.15) { S.r = 1; S.e.p.vact = S.e.card === 'red' ? va('upset', { from: .25, to: 3.3 }) : va('fling', { from: .35, to: 1.6, upper: true }); } if (S.card && S.n === 1 && t > 1.9 && this.match.state === 'dead') { S.n = 2; r.sig = { kind: S.e.pen ? 'penalty' : 'freekick', t: 0 }; if (S.e.pen) r.face = { x: this.match.next.x, z: this.match.next.z }; } }
    else if (this.shot === 'orbit') { const p = S.p, a = (S.a ??= p.yaw + .3) + t * .09; this.set(p.rx + Math.sin(a) * 6.4, 1.5 + ease(t / 14) * 1.8, p.rz + Math.cos(a) * 6.4, p.rx - Math.cos(a) * this.off, 1.25, p.rz + Math.sin(a) * this.off, 34, 5, k5); }
    else if (this.shot === 'intro') { const a = ease(t / S.dur); this.set(lerp(-34, 0, a), lerp(5.5, 21, a), lerp(44, 53.5, a), lerp(20, 0, a), lerp(9, .4, a), lerp(-40, -1.2, a), lerp(46, 26, a), 0); }
    else if (this.shot === 'replay') {
      const R = this.rp, q = this.seq; if (!R || !q) return; const s = q.s, an = R.angles[Math.min(R.n, R.angles.length - 1)], kb = this.frameBall(Math.max(R.start, Math.round(R.kick)), this.tmp ||= new V()); const kx = kb.x, kz = kb.z, kk = 1 - Math.exp(-dt * 7), by = clamp(b.y, .4, 2.6);
      if (an === 'behindgoal') this.set(s * (L + 7.6), 5.4, (kz > 0 ? -1 : 1) * 3, lerp(b.x, s * L, .15), by * .6 + .2, b.z * .85, 34, 1.5, kk);
      else if (an === 'low') this.set(kx - s * 7.5, 1.05, kz + (kz > 0 ? -4.4 : 4.4), lerp(b.x, s * L, .15), by * .75 + .45, b.z, 36, 3.5, kk);
      else this.set(lerp(kx, s * L, .55), 3.2, (kz > 0 ? 1 : -1) * Math.min(W + 4.4, Math.abs(kz) + 17), b.x, by * .6 + 1.0, b.z, 23, 2.5, kk);
    }
  }
}
