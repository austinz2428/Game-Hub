// Match simulation. No rendering in here: it also runs headless in Node for testing.
import { FORMATIONS, roleOf } from './teams.js'; import { ballAt } from './throws.js'; import { acos, atan2, cos, exp, hypot, log, pow, sin } from '../../../shared/fix.js'; // the same to the last bit everywhere, so that the server can play a match again
export const L = 52.5, W = 34, GW = 3.66, GH = 2.44, R = .11, BOXX = 16.5, BOXZ = 20.16, DT = 1 / 60, NET = 2.1;
const G = 9.81, DRAG = .0105, { abs, min, max, sqrt, PI, sign } = Math;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const angd = (a, b) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const roll = v => .75 + .13 * v; // rolling deceleration

// ground pass: launch speed so that the ball arrives at `end` m/s; returns [speed, time]
function groundPass(d, end) { let v = end, x = 0, t = 0; while (x < d && v < 32) { v += roll(v) * .02 + DRAG * v * v * .02; x += v * .02; t += .02; } return [v, t]; }
// how far a ball rolling at v still goes
function rollOut(v) { let x = 0; while (v > 0) { x += v * .02; v -= (roll(v) + DRAG * v * v) * .02; } return x; }
// distance to the edge of the pitch from (x,z) along the unit vector (dx,dz)
const room = (x, z, dx, dz) => max(0, min(abs(dx) > .01 ? (L - x * sign(dx)) / abs(dx) : 99, abs(dz) > .01 ? (W - z * sign(dz)) / abs(dz) : 99));
// lofted ball: launch speed for range d at elevation a; returns [speed, time]
function loft(d, a) {
  let lo = 4, hi = 42, T = 0;
  for (let k = 0; k < 14; k++) {
    const v = (lo + hi) / 2; let vx = v * cos(a), vy = v * sin(a), x = 0, y = R, t = 0;
    while (y >= R && t < 6) { const s = hypot(vx, vy); vx -= DRAG * s * vx * .02; vy -= (G + DRAG * s * vy) * .02; x += vx * .02; y += vy * .02; t += .02; }
    T = t; if (x < d) lo = v; else hi = v;
  }
  return [(lo + hi) / 2, T];
}
// throw: speed that brings the ball from height h to height y over a distance d when it leaves at elevation a
function toss(d, h, y, a) { let lo = 3, hi = 30; for (let k = 0; k < 14; k++) { const v = (lo + hi) / 2; let vx = v * cos(a), vy = v * sin(a), X = 0, Y = h; while (X < d && Y > -3) { const s = hypot(vx, vy); vx -= DRAG * s * vx * .02; vy -= (G + DRAG * s * vy) * .02; X += vx * .02; Y += vy * .02; } if (X < d || Y < y) lo = v; else hi = v; } return (lo + hi) / 2; }
export const ACT = { // clip, entry offset (s), contact time (s), exit time (s), playback rate
  pass: { clip: 'pass', from: .14, hit: .32, to: .74, rate: 1.5 }, shot: { clip: 'shot', from: .13, hit: .35, to: .95, rate: 1.3 }, fin: { clip: 'long', from: .14, hit: .39, to: .95, rate: 1.25 }, long: { clip: 'long', from: .14, hit: .39, to: .95, rate: 1.35 },
  head: { clip: 'jump', from: .30, hit: .60, to: 1.15, rate: 1.15 }, slide: { clip: 'slide', from: 0, hit: .32, to: 1.35, rate: 1 }, fall: { clip: 'fall', from: 0, hit: 9, to: 3.0, rate: 1.15 },
  throwin: { clip: 'throwin', from: .15, hit: .68, to: 1.4, rate: 1.05 }, bowl: { clip: 'bowl', from: 0, hit: .52, to: 1.1, rate: 1.05 }, roll: { clip: 'roll', from: 0, hit: .5, to: 1.1, rate: 1.05 }, divehigh: { clip: 'divehigh', from: .06, hit: 9, to: 2.2, rate: 1 }, divelow: { clip: 'divelow', from: .06, hit: 9, to: 2.2, rate: 1 },
  scoop: { clip: 'scoop', from: 0, hit: 9, to: .95, rate: 1 }, gkcatch: { clip: 'gkcatch', from: 0, hit: 9, to: .75, rate: 1 }, smother: { clip: 'divelow', from: .10, hit: 9, to: 2.2, rate: 1.25 },
};
const ENDS = [45, 90, 105, 120]; // the minute each half ends: two of normal time, two of extra time
const HEAD = .94, LEAP = .60; // forehead height as a share of body height, best standing-to-running jump (m)
const DIFF = { // AI tuning: speed, think interval, error, tackling, keeper
  amateur: { sp: .87, think: .5, err: 2.0, tk: .5, gk: .66, press: .65, vs: .55 }, pro: { sp: .95, think: .28, err: 1.15, tk: .85, gk: .82, press: .9, vs: .85 }, legend: { sp: 1.0, think: .18, err: .8, tk: 1.1, gk: .95, press: 1.1, vs: 1 },
};
const SKILL = { amateur: [3.3, .44, .42], pro: [2.6, .31, .26], legend: [2.2, .25, .2] }; // a skill move fools the defender when they are this close (m), or this soon from contact (s), and costs them this long (s)
const MATES = { ...DIFF.pro, sp: .985, gk: .97, press: 1 }; // your own team plays the same at every level

/** power above this often sends a shot over the bar */
export const OVER = .92;
/** best power [from, to] by distance: placed close in, struck firmly from further out (measured by tests/power.mjs) */
export const shotZone = d => { const k = max(0, min(2, (d - 8) / 2.5)), a = min(k, 1), b = max(0, k - 1); return [.25 + .3 * a + .17 * b, .5 + .32 * a + .08 * b]; };
/** the same for a finesse shot, which has to be lifted round the keeper whatever the distance */
export const finZone = d => { const k = max(0, min(1, (d - 9) / 6)); return [.54 + .08 * k, .84 + .07 * k]; };
const blank = names => Object.fromEntries(names.split(' ').map(k => [k, undefined])), BLANK = blank('m mt ready load rush react feet assistFrom burst touch gotT fall trap hold dd jost bx bz sx sz mark trapT ballOf ballA ballR pu pd pl blockT fouls skN skT fooled wall solo smT role wide face sk jk aim carry script'); // everything a player gains on the way: with the same fields in the same order from the start, the engine runs the match much faster
export class Match {
  /** o: {home, away, human: 0|1|-1, both: two people play and `human` is the one on this side of the screen, difficulty, halfSeconds, seed, shapes: [slots|null, slots|null], cup: a level match goes to extra time and penalties} */
  constructor(o) {
    Object.assign(this, blank('air near poss lp offs penalty possT wait next wall sendOff land give so brk path pathT lead')); this.o = o; this.seed = o.seed ?? (Math.random() * 1e9 | 0); this.ev = []; this.t = 0; this.half = 1; this.clock = 0; this.rate = 45 * 60 / o.halfSeconds; this.added = 0;
    this.ball = { x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, owner: null, last: null, lastTeam: 0, prevTouch: null, free: 0, inNet: 0, ...blank('kicker thrower coming back touchId') };
    this.teams = [o.home, o.away].map((d, i) => ({
      i, d, dir: i ? -1 : 1, score: 0, human: !!o.both || o.human === i, lineX: 0, ...blank('off poT po lead mate'),
      st: { shots: 0, target: 0, corners: 0, fouls: 0, passes: 0, passOk: 0, poss: 0, yellow: 0, red: 0, offside: 0, saves: 0 },
    }));
    this.pad = [0, 1].map(() => ({ ctrl: null, input: null, charge: 0, chargeKind: null, let: null, helper: null, buf: null, ...blank('swT want wantT wantP') })); // what the person on each side is doing: their player, buttons and shot meter
    this.pl = [];
    for (const T of this.teams) T.pl = T.d.players.map((p, k) => {
      const a = p.att, q = { id: this.pl.length, k, team: T.i, d: p, gk: k === 0, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, tx: 0, tz: 0, want: 0, stam: 1, act: null, cd: 0, tcd: 0, think: this.rnd() * .4, plan: null, run: 0, phase: this.rnd(), look: null, yellow: 0, off: false, sp: 7.35 + a[0] * .0165, stun: 0, slot: (o.shapes?.[T.i] || FORMATIONS[T.d.formation])[k], ...BLANK };
      this.pl.push(q); return q;
    });
    this.ref = { x: 0, z: 8, vx: 0, vz: 0, yaw: 0, tx: 0, tz: 0, sp: 7.4, ref: true, phase: 0, act: null, stam: 1 };
    this.headT = -9; this.goals = []; this.state = 'pre'; this.stT = 0; this.path = []; this.kickoffTeam = 0; this.dif = DIFF[o.difficulty] || DIFF.pro; this.fool = SKILL[o.difficulty] || SKILL.pro; this.land = this.give = this.so = this.brk = null;
    this.passInfo = null; this.shotInfo = null; this.setup = null; this.mark = null; this.n = 0; this.log = o.log || null; this.placeKickoff(0);
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  gauss() { return sqrt(-2 * log(this.rnd() + 1e-9)) * cos(2 * PI * this.rnd()); }
  emit(type, d = {}) { this.ev.push({ type, t: this.t, min: Math.floor(this.clock / 60) + 1, x: this.ball.x, z: this.ball.z, ...d }); }
  on(T) { return T.pl.filter(p => !p.off); }
  opp(p) { return this.teams[1 - p.team]; }
  /** the one p belongs to when somebody is playing them */
  led(p) { return this.pad[p.team].ctrl === p; }
  // what the screen shows: the side `human` plays
  get mine() { return this.pad[max(0, this.o.human)]; }
  get ctrl() { return this.mine.ctrl; }
  get charge() { return this.mine.charge; }
  get chargeKind() { return this.mine.chargeKind; }
  get let() { return this.mine.let; }
  get helper() { return this.mine.helper; }
  dif_(p) { return this.teams[p.team].human ? MATES : this.dif; }

  /** work out who defends, who leads the line and who stands beside them at kick-off, from the formation */
  roles(T) {
    for (const p of T.pl) { p.role = p.gk ? 'gk' : roleOf(p.slot); p.wide = clamp((abs(p.slot[1]) - .4) / .25, 0, 1); }
    const F = this.on(T).filter(p => !p.gk), top = (a, f) => a.reduce((m, p) => !m || f(p) > f(m) ? p : m, null); T.lead = top(F, p => p.slot[0] - abs(p.slot[1]) * .45); const R = F.filter(p => p !== T.lead), C = R.filter(p => abs(p.slot[1]) < .5); T.mate = top(C.length ? C : R, p => p.slot[0]);
  }
  /** change formation during a match: players run to their new places, or stand in them if the kick-off is still to come */
  setShape(i, slots) {
    this.mark?.shapes.push([i, slots]); const T = this.teams[i]; T.pl.forEach((p, k) => { p.slot = slots[k]; p.mark = null; p.run = 0; p.think = 0; }); this.roles(T);
    if (this.state === 'ready' && this.setup?.type === 'kickoff') { const t = this.stT; this.cancelCharge(); this.placeKickoff(this.setup.team); this.stT = t; }
  }

  // ------------------------------------------------ set pieces and flow
  placeKickoff(team) {
    this.kickoffTeam = team; const b = this.ball; this.dead(0, 0);
    for (const T of this.teams) this.roles(T); for (const T of this.teams) for (const p of T.pl) {
      if (p.off) continue; const [fx, fz] = p.slot; let X = p.gk ? -L + 3 : min(-1.2, fx * 30 - 13), Z = fz * 27; p.act = null; p.stun = 0;
      if (T.i === team && p === T.lead) { X = -.55; Z = .1; } else if (T.i === team && p === T.mate) { X = -3.5; Z = -7; }
      else if (T.i === team && !p.gk && X > -5 && abs(Z) < 4) Z = 4;
      else if (T.i !== team && !p.gk && hypot(X, Z) < 9.6) { const h = hypot(X, Z) || 1; X *= 10 / h; Z *= 10 / h; X = min(X, -1); }
      this.put(p, X * T.dir, Z * T.dir, T.dir > 0 ? PI / 2 : -PI / 2);
    }
    this.put(this.ref, -4, 9, PI * .8); const tk = this.teams[team].lead;
    this.spread(4, [tk, this.teams[team].mate, ...this.teams.map(T => T.pl[0])], p => { const s = this.teams[p.team].dir; p.x = min(p.x * s, p.team === team ? -1.2 : -1) * s; if (p.team !== team) { const h = hypot(p.x, p.z); if (h < 9.6) { p.x *= 9.8 / (h || 1); p.z *= 9.8 / (h || 1); if (p.x * s > -1) { p.x = -s; p.z = 9.8 * sign(p.z || 1); } } } });
    this.setup = { type: 'kickoff', team, taker: tk, x: 0, z: 0 }; this.state = 'ready'; this.stT = 0; b.lastTeam = team; this.pickAll();
  }
  /** nobody stands inside anybody else: push apart whoever was put closer than `gap`. `hold` stay where they are, `keep` puts a moved player back inside the rules of the restart */
  spread(gap, hold, keep = () => {}) {
    const A = this.pl.filter(p => !p.off), still = new Set(hold); for (let n = 0; n < 60; n++) {
      let any = false; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const p = A[i], q = A[j], m = p.team === q.team ? gap : min(gap, 1.2), a = still.has(p) ? 0 : 1, c = still.has(q) ? 0 : 1; let dx = q.x - p.x, dz = q.z - p.z, d = hypot(dx, dz); if (d >= m || !a && !c) continue; if (d < .01) { dx = .3; dz = q.k > p.k === q.slot[1] >= p.slot[1] ? 1 : -1; d = hypot(dx, dz); } const k = (m - min(d, m) + .02) / d / (a + c); any = true; p.x -= dx * k * a; p.z -= dz * k * a; q.x += dx * k * c; q.z += dz * k * c; if (a) keep(p); if (c) keep(q); }
      if (!any) break;
    }
    const r = this.ref; for (const p of A) { p.x = p.tx = clamp(p.x, -L + .5, L - .5); if (!still.has(p)) p.z = clamp(p.z, -W + .8, W - .8); p.tz = p.z; const d = hypot(r.x - p.x, r.z - p.z); if (d < 1.8) { r.z += r.z > p.z ? 1.8 : -1.8; r.tz = r.z; } }
  }
  put(p, x, z, yaw) { p.x = p.tx = x; p.z = p.tz = z; p.vx = p.vz = 0; p.yaw = yaw; p.act = null; p.want = 0; p.run = 0; p.plan = null; p.stun = 0; p.face = null; p.sk = null; p.jk = false; p.aim = null; p.carry = false; }
  dead(x, z) { Object.assign(this.ball, { x, y: R, z, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, owner: null, inNet: 0 }); this.passInfo = this.shotInfo = null; this.pathT = 0; }
  stop(type, team, x, z, wait = 1.5, extra = {}) { if (this.state !== 'play') return; this.state = 'dead'; this.stT = 0; this.wait = wait; this.next = { type, team, x, z, ...extra }; this.cancelCharge(); this.passInfo = null; if (this.ball.owner) this.ball.owner = null; }
  /** the shot meter's best stretch from here, or null when the button would not be a shot at goal */
  shotZone(p, kind = 'shot') { const s = this.teams[p.team].dir; return kind === 'lob' || p.x * s < -5 || p.gk && !this.so || ['throwin', 'kickoff'].includes(this.setup?.type) ? null : (kind === 'fin' ? finZone : shotZone)(hypot(L * s - p.x, p.z)); }
  cancelCharge(only) { for (const P of this.pad) if (!only || P === only) { P.charge = 0; P.chargeKind = null; } }
  /** throw-in: the nearest player goes and picks the ball up, walks to the line and throws from there. A press, or a ball too far away, cuts straight to the throw */
  fetch() {
    const n = this.next, b = this.ball, T = this.teams[n.team]; if (!n.tk || n.tk.off) { n.tk = this.on(T).filter(p => !p.gk).sort((a, c) => hypot(a.x - n.x, a.z - n.z) - hypot(c.x - n.x, c.z - n.z))[0]; n.got = null; }
    if (!n.help) { const near = (T, x, z) => this.on(T).filter(p => !p.gk && p !== n.tk).sort((a, c) => hypot(a.x - x, a.z - z) - hypot(c.x - x, c.z - z)), s = T.dir, z = -sign(n.z); // three come to be thrown to, and two opponents go with them
      n.help = near(T, n.x + s * 5, n.z + z * 8).slice(0, 3).sort((a, c) => (c.x - a.x) * s).map((p, i) => ({ p, x: clamp(n.x + [12, 4.5, -7][i] * s, -L + 3, L - 3), z: n.z + z * [9, 6.5, 8.5][i] })); const O = this.teams[1 - n.team], used = []; for (const h of n.help.slice(0, 2)) { const q = near(O, h.x, h.z).find(q => !used.includes(q)); if (q) { used.push(q); n.help.push({ p: q, x: h.x + s * 2.2, z: h.z + z * 1.6 }); } } }
    const p = n.tk, sz = sign(n.z), spot = [n.x, sz * (W + .35)], d = n.got == null ? hypot(b.x - p.x, b.z - p.z) : hypot(spot[0] - p.x, spot[1] - p.z); p.look = null;
    if (this.stT > 7 || this.stT > .9 && n.got == null && d > 26) return this.arrange(); if (p.act && p.act.name !== 'scoop') return;
    if (n.got == null) { p.tx = b.x + b.vx * .25; p.tz = b.z + b.vz * .25; p.want = d > 3 ? .95 : .5; if (d < .75 && b.y < .5 && hypot(b.vx, b.vz) < 3.5) { n.got = 0; p.vx *= .4; p.vz *= .4; p.act = { name: 'scoop', t: .05, a: ACT.scoop, mirror: false, k: {}, yaw: atan2(b.x - p.x, b.z - p.z), done: true }; } return; }
    n.got += DT; p.carry = n.got > .3; p.tx = spot[0]; p.tz = spot[1]; p.want = d > 1.6 ? .55 : .25; if (p.act) return; if (d < .3) { p.vx = p.vz = 0; this.arrange(true); }
  }
  arrange(walked) { // teleport into set-piece shape; the director hides it behind a cut
    const n = this.next, T = this.teams[n.team], O = this.teams[1 - n.team], s = T.dir, near = (T, f) => this.on(T).filter(p => !p.gk && f(p)).sort((a, b) => hypot(a.x - n.x, a.z - n.z) - hypot(b.x - n.x, b.z - n.z));
    if (this.sendOff) { const q = this.sendOff; this.sendOff = null; q.off = true; q.x = 0; q.z = -W - 30; q.act = null; if (this.led(q)) this.pad[q.team].ctrl = null; this.roles(this.teams[q.team]); }
    let taker; this.dead(n.x, n.z); const face = p => atan2(n.x - p.x, n.z - p.z);
    const cut = !walked;
    if (n.type === 'kickoff') return this.placeKickoff(n.team);
    if (n.type === 'throwin') { taker = n.tk && !n.tk.off ? n.tk : near(T, () => 1)[0]; for (const p of this.pl) if (!p.act || p.act.name !== 'fall') p.act = null; const yaw = taker.yaw; this.put(taker, walked ? taker.x : n.x, walked ? taker.z : sign(n.z) * (W + .35), walked ? yaw : n.z > 0 ? PI : 0); taker.aim = n.z > 0 ? PI : 0; if (!walked) for (const h of n.help || []) if (h.p !== taker) { this.put(h.p, h.x, h.z, 0); h.p.yaw = face(h.p); } }
    else {
      const gx = L * s;
      for (const p of this.pl) if (!p.off) { // general shape
        const U = this.teams[p.team], atk = U === T; let X, Z;
        const bx = n.x * U.dir;
        if (p.gk) { X = -L + (n.type === 'goalkick' && atk ? .5 : 1.6); Z = 0; }
        else { X = p.slot[0] * 26 + bx * .55 + (atk ? 4 : -8); Z = p.slot[1] * 25; X = clamp(X, -L + 9, L - 12); }
        this.put(p, X * U.dir, Z * U.dir, 0); p.yaw = face(p);
      }
      if (n.type === 'corner') {
        taker = T.pl[n.z * s > 0 ? 6 : 7]; if (taker.off) taker = this.on(T)[4]; const cs = sign(n.z);
        const A = [[-6, .6], [-9, -2], [-5, -3.4], [-11, 3], [-8.5, 5.5], [-17, -2]], att = [9, 2, 3, 8, 10, 5].map(k => T.pl[k]).filter(p => p !== taker && !p.off);
        att.forEach((p, i) => { const a = A[i]; this.put(p, gx + a[0] * s, a[1] * cs, 0); p.yaw = face(p); });
        const D = this.on(O).filter(p => !p.gk); D.slice(0, 9).forEach((p, i) => { const a = att[i]; if (a) this.put(p, a.x + s * .9, a.z + cs * .5, 0); else this.put(p, gx - s * [0.6, 5.5, 14][(i - att.length) % 3], [3.2, 4.8, 6][(i - att.length) % 3] * cs, 0); p.yaw = face(p); });
      } else if (n.type === 'goalkick') taker = T.pl[0].off ? near(T, () => 1)[0] : T.pl[0];
      else if (this.so) taker = this.lineUp(n.team, face);
      else if (n.type === 'penalty') {
        taker = T.lead; for (const p of this.pl) if (!p.off && p !== taker && !p.gk) { const X = gx - s * (17.6 + this.rnd() * 3.5); this.put(p, X, lerp(-17, 17, (p.k + p.team * .5) / 11), 0); p.yaw = face(p); }
        this.put(O.pl[0], gx - s * .3, 0, s > 0 ? -PI / 2 : PI / 2);
      } else { // free kick
        const d = hypot(gx - n.x, n.z); taker = d < 32 ? [...this.on(T)].filter(p => !p.gk).sort((a, b) => b.d.att[1] + b.d.att[2] - a.d.att[1] - a.d.att[2])[0] : near(T, () => 1)[0];
        if (d < 30) { const w = d < 22 ? 4 : 3, a = atan2(-n.z, gx - n.x), wall = near(O, () => 1).slice(0, w); this.wall = wall; wall.forEach((p, i) => { const o = (i - (w - 1) / 2) * .62; this.put(p, n.x + cos(a) * 9.15 - sin(a) * o, n.z + sin(a) * 9.15 + cos(a) * o, 0); p.yaw = face(p); p.wall = true; }); }
        for (const p of this.on(O)) if (!p.gk && !p.wall) { const h = hypot(p.x - n.x, p.z - n.z); if (h < 9.2) { p.x = n.x + (p.x - n.x) / (h || 1) * 9.6; p.z = n.z + (p.z - n.z) / (h || 1) * 9.6; } } else p.wall = false;
      }
      const ang = n.type === 'corner' ? atan2(gx - s * 9 - n.x, -n.z) : n.type === 'goalkick' ? atan2(s, 0) : atan2(gx - n.x, -n.z), back = n.type === 'penalty' ? 2.2 : 1.1;
      this.put(taker, n.x - sin(ang) * back, n.z - cos(ang) * back, ang); const wall = this.wall || []; this.wall = null;
      if (!this.so) this.spread(1.1, [taker, ...this.teams.map(T => T.pl[0]), ...wall], p => { if (n.type === 'freekick' && p.team !== n.team) { const h = hypot(p.x - n.x, p.z - n.z); if (h < 9.2) { p.x = n.x + (p.x - n.x) / (h || 1) * 9.4; p.z = n.z + (p.z - n.z) / (h || 1) * 9.4; } } });
      this.put(this.ref, clamp(n.x - s * 9, -L, L), clamp(n.z * .5 + 6, -W + 3, W - 3), 0); this.ref.yaw = face(this.ref);
    }
    this.ref.sig = this.ref.face = null; this.ref.go = false; this.offs = null; this.setup = { ...n, taker }; this.state = 'ready'; this.stT = 0; this.ball.lastTeam = n.team; this.pickAll(); this.emit('setpiece', { kind: n.type, team: n.team, cut });
  }

  // ------------------------------------------------ main step
  /** nothing to play just now, only things to look at: the next step takes no notice of anybody's buttons */
  get onlooking() { return this.state === 'fulltime' || !!this.mark && (this.state !== 'dead' || this.stT <= this.wait); }
  /** a sixtieth of a second. input: what the player does, or a pair of them when two people play. `n` counts these, and the restarts between them, which is all it takes to play the match again (see shared/log.js) */
  step(input) {
    if (this.mark) {
      const skip = this.state === 'dead' && input?.hit && this.wait > 1.5 && this.stT > (this.wait > 3 ? 2.2 : .8) && Object.values(input.hit).some(Boolean); // a press moves on to the restart
      if (this.state !== 'dead' || !skip && this.stT <= this.wait) return this.tick(input); this.carryOn(); if (skip) input = { ...input, hit: {} };
    }
    if (this.state === 'fulltime') return this.tick(input); this.n++; this.tick(this.log ? this.log.step(input) : input);
    if (!this.so && (this.state === 'goal' || this.state === 'halftime' || this.state === 'dead' && this.next.type !== 'throwin')) this.whistle();
  }
  /** The whistle has gone. Until play goes on there are only things to look at (a celebration, a card, players walking about), for as long as whoever is watching likes. So the match is put aside here and carryOn() picks it up again: it goes on the same whatever was shown */
  whistle() { const kept = [this, this.ball, this.ref, ...this.pad, ...this.teams, ...this.teams.map(T => T.st), ...this.pl].map(o => [o, { ...o }]); this.mark = { kept, shapes: [] }; }
  /** on to the restart: a kick-off after a goal or a break, or the set piece that was given */
  carryOn(was = this.state) {
    if (!this.mark) this.whistle(); const { kept, shapes } = this.mark; for (const [o, old] of kept) { for (const k in o) if (!(k in old)) o[k] = undefined; Object.assign(o, old); } this.n++;
    const gone = was === 'goal' ? 9 : was === 'dead' ? this.wait : 0; this.t += gone; for (const p of this.pl) { p.stam = min(1, p.stam + gone * .014); p.cd = p.tcd = 0; } // everyone gets their breath back
    for (const [i, slots] of shapes) this.setShape(i, slots); if (was === 'halftime') this.nextHalf(); else if (was === 'goal') this.placeKickoff(this.kickoffTeam); else this.arrange();
  }
  resume() { this.carryOn('goal'); }
  secondHalf() { this.carryOn('halftime'); }
  tick(input) {
    if (Array.isArray(input)) [this.pad[0].input, this.pad[1].input] = input; else for (const P of this.pad) P.input = this.o.human >= 0 && P === this.mine ? input : null; this.t += DT; this.stT += DT; const b = this.ball;
    if (this.state === 'play' && !this.so) {
      this.clock += DT * this.rate; if (b.owner) { this.possT = b.owner.team; } if (this.possT != null) this.teams[this.possT].st.poss += DT;
      const end = ENDS[this.half - 1] * 60 + this.added * 60, calm = abs(b.x) < 30 || this.clock > end + 90;
      if (this.clock >= end && calm && !this.shotInfo) this.endHalf();
    }
    if (this.state === 'dead') {
      const press = this.pad.some(P => P.input && Object.values(P.input.hit).some(Boolean)), used = () => { for (const P of this.pad) if (P.input) P.input = { ...P.input, hit: {} }; }; if (this.so) { if (this.stT > this.wait || press && this.stT > .8) { if (press) used(); this.nextKick(); } }
      else if (this.next.type === 'throwin' && press && this.stT > .5) { used(); this.arrange(); }
    }
    if (this.pathT-- <= 0) this.predict();
    this.think(); for (const T of this.teams) if (T.human) this.human(T); if (this.state === 'dead' && this.next.type === 'throwin' && !this.so) this.fetch(); for (const p of this.pl) if (!p.off) this.move(p); this.moveRef(); this.jostle(); this.separate();
    this.possess(); this.physics(); if (this.state === 'play') this.rules();
  }
  /** a break or the end. `brk` says what comes next: the second 'half', 'extra' time, changing 'ends' half way through it, or 'pens' */
  endHalf() {
    const [a, b] = this.teams, more = this.half % 2 === 1 || this.o.cup && a.score === b.score; this.brk = more ? ['half', 'extra', 'ends', 'pens'][this.half - 1] : null;
    this.state = more ? 'halftime' : 'fulltime'; this.stT = 0; this.emit('whistle', { kind: this.state }); this.emit(this.state); this.cancelCharge();
  }
  nextHalf() { if (this.brk === 'pens') return this.startShootout(); this.clock = ENDS[this.half - 1] * 60; this.half++; this.added = 0; const rest = [.25, .15, .05][this.half - 2]; for (const T of this.teams) T.dir *= -1; for (const p of this.pl) p.stam = min(1, p.stam + rest); this.placeKickoff(this.half % 2 ? 0 : 1); }
  /** team that has won so far: 0, 1, or -1 when level */
  get winner() { const [a, b] = this.teams; return a.score > b.score ? 0 : b.score > a.score ? 1 : this.so?.won ?? -1; }
  get pens() { return this.so ? this.so.kicks.map(k => k.filter(Boolean).length) : null; }

  // ------------------------------------------------ penalty shootout: five each, then one each until someone misses. Every kick is taken at the same end
  startShootout() { this.brk = null; this.give = null; for (const p of this.pl) { p.script = null; p.stun = 0; } this.so = { team: this.rnd() < .5 ? 1 : 0, kicks: [[], []], order: this.teams.map(T => T.pl.slice().sort((a, b) => a.gk - b.gk || b.d.att[1] - a.d.att[1])), kick: null, dive: 0, mid: 0, wait: 2, won: null }; this.setKick(); }
  soGk(i) { const T = this.teams[i]; return T.pl[0].off ? this.on(T).slice(-1)[0] : T.pl[0]; }
  setKick() { const S = this.so; this.teams[S.team].dir = 1; this.teams[1 - S.team].dir = -1; S.kick = null; S.dive = 0; S.wait = 1.9 + this.rnd() * 1.2; this.next = { type: 'penalty', team: S.team, x: L - 11, z: 0 }; this.arrange(); }
  nextKick() { const S = this.so; if (S.won != null) { this.state = 'fulltime'; this.stT = 0; this.emit('whistle', { kind: 'fulltime' }); this.emit('fulltime'); return; } S.team = 1 - S.team; this.setKick(); }
  /** the taker comes forward, both teams wait across the halfway line and the other goalkeeper stands beside the box */
  lineUp(team, face) {
    const S = this.so, list = S.order[team].filter(p => !p.off), taker = list[S.kicks[team].length % list.length], gk = this.soGk(1 - team);
    for (const T of this.teams) { let i = 0; for (const p of this.on(T)) { if (p === taker) continue; if (p === gk) this.put(p, L - .3, 0, -PI / 2); else if (p === T.pl[0]) this.put(p, L - 1, -BOXZ - 2, 0); else this.put(p, .6, (T.i ? 1 : -1) * (1.3 + i++ * .84), 0); if (p !== gk) p.yaw = face(p); } } return taker;
  }
  /** the ball has just been struck: where is it going, and which way does the keeper go? */
  struck(p) {
    const S = this.so, P = this.path, b = this.ball, T = this.teams[1 - p.team]; let z = 0, y = 0, x0 = b.x, y0 = b.y, z0 = b.z; for (let i = 0; i < P.length; i += 3) { if (P[i] >= L) { const k = (L - x0) / (P[i] - x0 || 1); y = lerp(y0, P[i + 1], k); z = lerp(z0, P[i + 2], k); break; } x0 = P[i]; y0 = P[i + 1]; z0 = P[i + 2]; z = z0; y = y0; }
    const side = abs(z) < 1 ? 0 : sign(z), stay = min(.45, .07 + (this.teams[p.team].human ? S.mid * .14 : .02)), right = T.human ? .5 : { amateur: .4, pro: .5, legend: .58 }[this.o.difficulty] ?? .5; // stays put more often against someone who keeps shooting down the middle
    S.kick = { p, t: this.t, z, y, v: hypot(b.vx, b.vz), on: abs(z) < GW - .1 && y < GH - .1, at: this.t + .1, guess: this.rnd() < stay ? 0 : side ? (this.rnd() < right ? side : -side) : this.rnd() < .5 ? 1 : -1 }; if (!side && this.teams[p.team].human) S.mid++;
  }
  /** goalkeeper in a shootout: commits to one side as the ball is struck. The right guess stops most kicks, less often in the corners */
  guard(p) {
    const S = this.so, k = S.kick; p.look = this.ball; p.ready = true; p.want = .3; p.tx = L - .3; p.tz = 0; if (!k || p.act || k.went || this.state !== 'play' || this.t < k.at) return; k.went = true;
    const T = this.teams[p.team], g = T.human && this.pad[T.i].input && !this.auto ? S.dive : k.guess, a = abs(k.z), right = g === (a < 1 ? 0 : sign(k.z)), pr = !k.on ? 0 : right ? g ? clamp(.95 - ss(1.4, 3.4, a) * .38 - ss(.6, 2.2, k.y) * .2 - max(0, k.v - 21) * .02, .15, .9) : .94 : g && a < 1 ? .15 : 0; k.save = this.rnd() < pr;
    if (!g) { if (k.save) p.act = { name: k.y > 1 ? 'gkcatch' : 'scoop', t: 0, a: k.y > 1 ? ACT.gkcatch : ACT.scoop, mirror: false, k: { dive: 1, dz: k.z, y: k.y, z0: p.z, sc: 0 }, yaw: -PI / 2, done: true, save: true }; return; }
    const dz = k.save && right ? k.z : g * 2.3, n = k.y > .95 && right ? 'divehigh' : 'divelow', left = max(.22, (L - this.ball.x) / max(8, k.v)); p.act = { name: n, t: ACT[n].from, a: { ...ACT[n], rate: clamp(.5 / left, .95, 1.7) }, mirror: dz < 0, k: { dive: 1, dz, y: k.y, z0: p.z, x0: p.x, sc: clamp((abs(dz) - .95) / 1.45, .1, 1.12) * (right && !k.save ? .82 : 1) }, yaw: -PI / 2, done: true, save: true };
  }
  /** hands on the ball */
  soTouch() {
    const S = this.so, k = S.kick, b = this.ball, p = this.soGk(1 - S.team); if (!k?.save || k.saved || L - b.x > .75) return; k.saved = true; this.shotInfo = null; b.last = p; b.lastTeam = p.team; b.sy = 0; this.emit('save', { p, v: k.v });
    if (abs(k.z) < 1.7 && k.v < 25) { b.owner = p; p.feet = false; b.vx = b.vy = b.vz = 0; this.emit('catch', { p }); } else { b.vx = -(2 + this.rnd() * 5); b.vz = (sign(k.z) || 1) * (4 + this.rnd() * 5); b.vy = 1.5 + this.rnd() * 3; this.pathT = 0; this.emit('parry', { p }); }
  }
  /** scored or not, and is it over? */
  soRules() {
    const S = this.so, k = S.kick, b = this.ball; if (!k) return; const age = this.t - k.t; let good = null; if (!k.saved && b.x > L + R && abs(b.z) < GW && b.y < GH) { b.inNet = 1; good = true; } else if (k.saved || b.x > L + R || abs(b.z) > W || age > 2.6 || age > .8 && b.vx < 0) good = false;
    if (good === null) return; S.kicks[S.team].push(good); const n = S.kicks.map(q => q.length), g = this.pens, m = max(5, ...n), won = g[0] > g[1] + m - n[1] ? 0 : g[1] > g[0] + m - n[0] ? 1 : null; S.won = won; this.shotInfo = null; this.state = 'dead'; this.stT = 0; this.wait = won != null ? 2 : 2.7; this.emit('sokick', { p: k.p, team: S.team, good, saved: !!k.saved, gk: this.soGk(1 - S.team), won });
  }

  predict() { // sampled future of the ball every .05s for 4s
    const b = this.ball; let { x, y, z, vx, vy, vz, back } = b, P = [], hi = y, land = null; const h = .025;
    let sy = b.sy; const fade = abs(sy) > 13 ? .9925 : 1; // the strong bend of a finesse shot wears off on the way
    for (let i = 0; i < 160; i++) {
      sy *= fade; if (y <= R + .01 && abs(vy) < .6) { const v = hypot(vx, vz), k = v > 0 ? max(0, v - (roll(v) + DRAG * v * v) * h) / v : 0; vx *= k; vz *= k; y = R; vy = 0; }
      else { const v = hypot(vx, vy, vz); vx += (-DRAG * v * vx + (sy * vz) * .0045) * h; vz += (-DRAG * v * vz - (sy * vx) * .0045) * h; vy -= (G + DRAG * v * vy) * h; }
      const y0 = y; x += vx * h; y += vy * h; z += vz * h; hi = max(hi, y); if (y < R) { if (!land && hi > 1.1) { const q = (y0 - R) / (y0 - y || 1) - 1; land = { x: x + vx * h * q, z: z + vz * h * q, at: this.t + (i + 1 + q) * h }; } hi = R; y = R; vy = -vy * (back ? .5 : .58); const g = back ? .55 : .86; vx *= g; vz *= g; back = false; if (vy < .7) vy = 0; }
      if (i & 1) P.push(x, y, z);
    }
    this.path = P; this.land = b.owner ? null : land; this.pathT = 5; const old = this.air; this.air = null; let k = 1; while (k + 3 < P.length && P[k + 3] > P[k]) k += 3; // k: top of the flight
    if (P[k] > 2.7 || old && b.vy < 0 && b.y > 1.3) for (let i = k; i < P.length; i += 3) if (P[i] <= 2.25) {
      const X = P[i - 1], Z = P[i + 1], d = [30, 30]; for (const p of this.pl) if (!p.off && !p.gk) d[p.team] = min(d[p.team], hypot(p.x - X, p.z - Z)); const reach = (i / 3 | 0) * .05 * 6 + 1.5, box = L - abs(X) < 16 && abs(Z) < 15;
      this.air = { x: X, z: Z, i: k - 1, contested: P[k] <= 2.7 ? old.contested : box || (d[0] < reach && d[1] < reach && abs(d[0] - d[1]) < 1.6) }; break;
    }
  }
  /** how high p takes a ball meant for them: on the chest when someone is close, otherwise as often on the thigh or let down to the foot */
  cap(p) { const i = this.passInfo; return i?.to !== p || i.ahead != null || this.open(p.x, p.z, p.team) < 3 ? 1.45 : [.5, 1.0, 1.45][(p.id + Math.floor(i.t * 7)) % 3]; }
  // earliest time player can meet the ball: [t, x, z, y]
  meet(p, hmax = 1.1) {
    const air = !p.gk && this.air?.contested ? this.air : null, top = p.d.h * HEAD + LEAP * .8;
    const P = this.path, sp = this.top(p) * .94, r = .55, pi = this.passInfo, on = pi && pi.to === p && pi.ahead != null && this.t - pi.t < 3, run = this.teams[p.team].dir, ahead = on ? pi.ahead : -99; let best = null;
    for (let i = 0; i < P.length; i += 3) {
      if (P[i + 1] > (air && i >= air.i ? top : hmax) || abs(P[i]) > L + 1 || abs(P[i + 2]) > W + 1 || P[i] * run < ahead) continue; const t = (i / 3 + 1) * .05, d = hypot(P[i] - p.x - p.vx * .2, P[i + 2] - p.z - p.vz * .2) - r;
      if (d <= sp * max(0, t - .1)) return [t, P[i], P[i + 2], P[i + 1]]; const sc = d / sp + .1; if (!best || sc < best[0]) best = [max(sc, t), P[i], P[i + 2], P[i + 1]];
    }
    return best || [9, clamp(this.ball.x, -L, L), clamp(this.ball.z, -W, W), 0];
  }
  /** run on to a through ball: flat out and on through it when it is a race, otherwise paced to arrive with the ball */
  chaseThrough(p) {
    const pi = this.passInfo, b = this.ball; if (!pi?.spot || pi.to !== p || b.owner || this.t - pi.t > 4 || !p.m) return false; const [t, mx, mz] = p.m, dx = mx - p.x, dz = mz - p.z, d = hypot(dx, dz) || 1, need = d / max(.1, t) / this.top(p), v = hypot(b.vx, b.vz) || 1, race = need > .82 || b.x * this.teams[p.team].dir > p.x * this.teams[p.team].dir + .5;
    p.want = race ? 1 : clamp(need + .06, .35, 1); const on = race ? 2.5 : 1; p.tx = mx + b.vx / v * on; p.tz = mz + b.vz / v * on; p.look = race ? null : b; return true;
  }
  top(p) { const f = this.dif_(p).sp * (this.passInfo?.ahead != null && this.passInfo.to === p ? 1.06 : 1); return p.sp * f * (.82 + .18 * p.stam); }

  // ------------------------------------------------ team brain
  offLine(T) { // offside line for attackers of team T in T's frame
    const s = T.dir, xs = this.on(this.teams[1 - T.i]).map(p => p.x * s).sort((a, b) => b - a); return max(xs[1] ?? 0, this.ball.x * s, 0);
  }
  think() {
    const b = this.ball, own = b.owner; this.near = [null, null];
    for (const T of this.teams) {
      let best = 99; for (const p of this.on(T)) { const q = p.act && p.act.name !== 'pass' || b.thrower === p && b.last === p ? 9 : 0; p.m = (this.t * 60 + p.id | 0) % 3 && p.m ? p.m : this.meet(p, p.gk ? 2.3 : min(1.15, this.cap(p))); const t = p.m[0] + q + (p.gk ? .5 : 0); p.mt = t; if (t < best && !(p.gk && this.gkStay(p))) { best = t; this.near[T.i] = p; } }
      T.off = this.offLine(T);
    }
    const poss = own ? own.team : this.passInfo && this.passInfo.team === b.lastTeam ? b.lastTeam : (this.near[0] && this.near[1] ? (this.near[0].mt < this.near[1].mt ? 0 : 1) : b.lastTeam);
    this.poss = poss;
    for (const T of this.teams) this.shape(T, poss === T.i);
    const G = this.give; if (G && (this.t > G.until || this.state !== 'play' || G.p.off || b.owner && (b.owner === G.p || b.owner.team !== G.p.team))) this.give = null;
    if (this.so) { const g = this.soGk(1 - this.so.team); for (const p of this.pl) if (!p.off) { if (p === g) this.guard(p); else this.idle(p); } } else for (const p of this.pl) if (!p.off) { if (p.gk) this.keeper(p); else if (this.state === 'play') { if (this.led(p)) continue; if (own === p) this.carrier(p); else this.offBall(p); } else this.idle(p); }
    if (this.state === 'ready') this.takeSet();
  }
  inBox(p, x, z) { return (x + L * this.teams[p.team].dir) * this.teams[p.team].dir < BOXX && abs(z) < BOXZ; }
  gkStay(p) { const T = this.teams[p.team], X = p.m[1] * T.dir; return X > -L + BOXX - 1 || abs(p.m[2]) > BOXZ - 1; }
  shape(T, att) {
    const b = this.ball, s = T.dir, bx = b.x * s, bz = b.z * s, O = this.teams[1 - T.i];
    const deepest = min(...this.on(O).filter(p => !p.gk).map(p => p.x * s));
    let line = att ? clamp(bx - 22, -34, 2) : clamp(bx - 13, -38, -2); if (!att) line = max(-L + 7, min(line, deepest + 3)); T.lineX = lerp(T.lineX || line, line, .04);
    const marks = new Set();
    for (const p of T.pl) {
      if (p.gk || p.off) continue; const [fx, fz] = p.slot; let X, Z; const def = p.role === 'def', step = def ? fx - lerp(-.66, -.53, p.wide) : 0;
      if (att) {
        X = def ? T.lineX + step * 25 + p.wide * (14 + (bx > 0 ? 7 : 0) * (sign(fz) === sign(bz) ? 1 : .3)) : bx * .68 + fx * 25 + 9;
        Z = fz * 27 + bz * .12; X = min(X, T.off - .7, L - 6);
      } else {
        X = def ? T.lineX + step * 14 : max(T.lineX + 5, bx * .62 + fx * 18 - 6); Z = fz * 19 + bz * .42; if (p.role === 'fwd') X = max(X, min(bx + 4, 2));
      }
      p.bx = clamp(X, -L + 2, L - 3); p.bz = clamp(Z, -W + 1.5, W - 1.5);
      if (!att && this.state === 'play' && p.role !== 'fwd') { // zonal marking: pick up the most dangerous man nearby
        let q = null, bd = def ? 11 : 8; for (const o of this.on(O)) { if (o.gk || o === b.owner || marks.has(o.id)) continue; const d = hypot(o.x * s - p.bx, o.z * s - p.bz) + (o.x * s - p.bx) * .25; if (d < bd) { bd = d; q = o; } }
        if (q) { marks.add(q.id); const X2 = q.x * s, Z2 = q.z * s, gx = -L - X2, gz = -Z2 * .8, h = hypot(gx, gz) || 1, k = X2 < -22 ? 1.5 : 3.4; p.mark = q; p.bx = lerp(p.bx, X2 + gx / h * k + (q.vx * s) * .25, X2 < -22 ? .78 : .55); p.bz = lerp(p.bz, Z2 + gz / h * k + (q.vz * s) * .25, X2 < -22 ? .78 : .55); } else p.mark = null;
      }
    }
  }
  open(x, z, team) { let m = 30; for (const o of this.on(this.teams[1 - team])) m = min(m, hypot(o.x + o.vx * .3 - x, o.z + o.vz * .3 - z)); return m; }
  // 0..1 chance that a ground pass from (x,z) to (tx,tz) gets through
  lane(x, z, tx, tz, team, sp = 15) {
    const dx = tx - x, dz = tz - z, d = hypot(dx, dz) || 1, ux = dx / d, uz = dz / d; let q = 1;
    for (const o of this.on(this.teams[1 - team])) { const ox = o.x - x, oz = o.z - z, a = clamp(ox * ux + oz * uz, 0, d); if (a < .8) continue; const c = hypot(ox - ux * a, oz - uz * a), reach = .75 + max(0, a / sp - .2) * 5.6; q *= ss(reach * .35, reach, c) * .97 + .03; }
    return q;
  }
  offBall(p) {
    const T = this.teams[p.team], s = T.dir, b = this.ball, att = this.poss === T.i, own = b.owner, D = this.dif_(p), { ctrl, helper } = this.pad[T.i]; p.look = null; if (p.act || p.stun > 0) { p.want = 0; return; }
    const pi = this.passInfo; if (this.give?.p === p && pi?.to !== p) return this.runOn(p);
    // go for a loose ball
    if (!own) {
      if (this.chaseThrough(p)) return;
      const slow = pi && pi.team !== T.i && this.t - pi.t < .34 / D.press; const chase = !slow && this.near[T.i] === p || (pi && pi.to === p && pi.team === T.i); if (chase && !(T.human && ctrl && this.near[T.i] === p && !(pi && pi.to === p) && ctrl.mt < p.mt + .6)) { p.tx = p.m[1]; p.tz = p.m[2]; p.want = 1; if (p.m[0] < .35 && hypot(p.tx - p.x, p.tz - p.z) < .6) p.want = .5; this.tryHead(p); return; }
      this.tryHead(p);
    }
    if (!att && own) { // press
      const press = this.near[T.i] === p || this.pressOrder(T, own)[0] === p, second = this.pressOrder(T, own)[1] === p, gx = -L * s - own.x, gz = -own.z, h = hypot(gx, gz) || 1;
      if (press || (second && T.human)) {
        const called = helper === p, k = called ? .15 : T.human && ctrl ? 3.2 : (own.x * s < 8 || D.press > 1 ? .75 : 2.2), d = hypot(p.x - own.x, p.z - own.z), ahead = this.led(own) || called ? clamp(d * .085 * D.press, .25, .9) : .25; p.tx = own.x + own.vx * ahead + gx / h * k; p.tz = own.z + own.vz * ahead + gz / h * k; p.want = d > 3.2 || called ? 1 : .72; p.look = own; this.tryTackle(p, own); if (!own.gk && !p.act && d > 1.2 && d < 2.3 && hypot(own.vx, own.vz) > 4 && this.rnd() < .003 * D.tk) this.slide(p, atan2(b.x + b.vx * .22 - p.x, b.z + b.vz * .22 - p.z)); return;
      }
      if (second) { const solo = this.led(own) ? ss(1, 3, this.t - (own.gotT ?? this.t)) * min(1, D.press) : 0, k = lerp(6, 2.4, solo); p.tx = own.x + own.vx * .3 * solo + gx / h * k; p.tz = own.z + own.vz * .3 * solo + gz / h * k; p.want = solo > .5 ? 1 : .85; p.look = own; if (solo) this.tryTackle(p, own); return; }
    }
    if (att && own && own !== p) { // support: look for the best pocket near the base position
      if ((p.think -= DT) <= 0) {
        p.think = .35 + this.rnd() * .3; let bs = -9; const bx = p.bx * s, bz = p.bz * s;
        for (let i = 0; i < 9; i++) {
          const a = i * .785, r = i ? 6.5 : 0, x = clamp(bx + cos(a) * r, -L + 3, L - 3), z = clamp(bz + sin(a) * r, -W + 1.5, W - 1.5); if (x * s > T.off - .5) continue;
          const d = hypot(x - own.x, z - own.z), sc = min(this.open(x, z, p.team), 9) * .16 + this.lane(own.x, own.z, x, z, p.team) * 1.1 + x * s * .012 - abs(d - 15) * .018 - (d < 6 ? 1 : 0) - r * .03; if (sc > bs) { bs = sc; p.sx = x; p.sz = z; }
        }
        // attacking runs in behind
        if (p.role !== 'def' && p.run <= 0 && own.x * s > -18 && this.rnd() < (p.role === 'fwd' || p.slot[0] > .1 && p.wide > .8 ? .42 : .16)) p.run = 1.4 + this.rnd() * 1.3;
      }
      p.run -= DT; if (p.run > 0) { p.tx = min((p.x * s) + 9, L - 5) * s; const goalPull = own.x * s > 22 ? .55 : .18; p.tz = lerp(p.z, p.role === 'fwd' && p.wide < .5 ? 3 * sign(p.z || 1) : p.z, goalPull); if (p.tx * s > T.off - .4) p.tx = (T.off - .4) * s; p.want = 1; }
      else { p.tx = p.sx ?? p.bx * s; p.tz = p.sz ?? p.bz * s; const d = hypot(p.tx - p.x, p.tz - p.z); p.want = d > 14 ? .95 : d > 5 ? .66 : .42; }
      p.look = own; return;
    }
    p.run = 0; p.tx = p.bx * s; p.tz = p.bz * s; const d = hypot(p.tx - p.x, p.tz - p.z), danger = !att && b.x * s < -5; p.want = d > (danger ? 5 : 13) ? 1 : d > 3.5 ? .7 : .4; p.look = b;
  }
  /** after a one-two: flat out past the nearest defender, on the side away from the pass, and level with the last one until the return is played */
  runOn(p) {
    const T = this.teams[p.team], s = T.dir, G = this.give; let o = null, od = 7; for (const q of this.on(this.opp(p))) { const f = (q.x - p.x) * s, d = hypot(q.x - p.x, q.z - p.z); if (!q.gk && f > .4 && d < od && abs(q.z - p.z) < 2.6) { od = d; o = q; } }
    p.tx = min(p.x * s + 9, max(T.off - .45, p.x * s - 1), L - 5) * s; p.tz = clamp(o ? o.z + G.side * 2.4 : lerp(p.z, p.z * .8, .3), -W + 2, W - 2); p.want = 1; p.look = null;
  }
  pressOrder(T, own) { if (T.poT === this.t) return T.po; T.poT = this.t; const s = T.dir; return T.po = this.on(T).filter(p => !p.gk && !this.led(p) && !p.act).sort((a, b) => { const f = q => hypot(q.x - own.x, q.z - own.z) + (q.x * s > own.x * s + 1 ? 4 : 0); return f(a) - f(b); }); }
  idle(p) { // stoppage behaviour
    const T = this.teams[p.team], s = T.dir; if (p.act) return; p.want = .3;
    const h = this.state === 'ready' && this.setup.type === 'throwin' && p !== this.setup.taker ? this.setup.help : this.state === 'dead' && this.next.type === 'throwin' && p !== this.next.tk ? this.next.help : null, to = h?.find(q => q.p === p); if (to) { p.tx = to.x; p.tz = to.z; p.want = hypot(to.x - p.x, to.z - p.z) > 5 ? .8 : .45; p.look = this.ball; return; }
    if (this.state === 'ready') { const S = this.setup; p.look = this.ball; if (p === S.taker) { p.want = 0; return; } if (S.type === 'throwin') { const t = p.team === S.team; const d = hypot(p.bx * s - S.x, p.bz * s - S.z); p.tx = p.bx * s; p.tz = p.bz * s; if (t && d < 22) { p.tx = lerp(p.tx, S.x, .45); p.tz = lerp(p.tz, S.z * .72, .5); } p.want = .6; } else { p.tx = p.x; p.tz = p.z; p.want = 0; } }
    else if (this.state === 'dead') { if (this.next.type === 'throwin' || this.next.type === 'goalkick') { p.tx = p.bx * s; p.tz = p.bz * s; p.want = .45; } else { p.tx = p.x + p.vx; p.tz = p.z + p.vz; p.want = .12; } p.look = p.face || this.ball; }
    else if (this.state === 'goal' || this.state === 'halftime' || this.state === 'fulltime') { if (p.script) { p.tx = p.script.x; p.tz = p.script.z; p.want = p.script.w; p.look = p.script.look || null; } else { p.want = 0; p.tx = p.x; p.tz = p.z; } }
    else { p.tx = p.x; p.tz = p.z; p.want = 0; p.look = this.ball; }
  }

  // ------------------------------------------------ on the ball
  goalInfo(p) { const s = this.teams[p.team].dir, dx = L * s - p.x, d = hypot(dx, p.z), a = abs(atan2(p.z + GW, abs(dx)) - atan2(p.z - GW, abs(dx))); return { d, a, dx }; }
  shotValue(p) { const g = this.goalInfo(p); if (g.d > 34) return 0; const T = this.teams[p.team], s = T.dir; let block = 0; for (const o of this.on(this.opp(p))) { if (o.gk) continue; const ax = o.x - p.x, az = o.z - p.z, ux = g.dx / g.d, uz = -p.z / g.d, a = ax * ux + az * uz; if (a > .3 && a < g.d) { const c = abs(ax * uz - az * ux); if (c < .9 + a * .03) block += a < 4 ? .45 : .25; } } return ss(.10, .62, g.a) * ss(36, 10, g.d) * max(.12, 1 - block) * (1 + (p.d.att[1] - 70) * .008); }
  passOptions(p) {
    const T = this.teams[p.team], s = T.dir, out = [];
    for (const q of this.on(T)) {
      if (q === p || (q.gk && p.x * s > -20)) continue; const d = hypot(q.x - p.x, q.z - p.z); if (d < 4.5 || d > 48) continue; const off = q.x * s > T.off + .2 && q.x * s > 0;
      const [v, t] = groundPass(min(d, 36), 8.2), x = clamp(q.x + q.vx * t * .8, -L + 1, L - 1), z = clamp(q.z + q.vz * t * .8, -W + 1, W - 1), lane = this.lane(p.x, p.z, x, z, p.team, v * .85), op = this.open(x, z, p.team), prog = (x - p.x) * s;
      const box = x * s > L - 18 && abs(z) < 16 ? .28 : 0, press = ss(2, 7, op);
      if (!off && d < 34) out.push({ kind: 'ground', q, x, z, sc: lane * (.42 + .4 * press + clamp(prog, -14, 26) * .0135 + box) - (prog < -6 ? .10 : 0) - (q.gk ? .2 : 0), lane });
      if (d > 20 && !off) out.push({ kind: 'loft', q, x, z, sc: (.24 + .35 * ss(3, 10, op) + clamp(prog, -5, 30) * .009 + box) * .92, lane: 1 });
      // through ball: space behind the line
      if (q.role !== 'def' && !off && x * s > -10) { const lead = 9 + this.top(q) * .5, X = clamp(q.x + lead * s, -L + 5, L - 5), Z = lerp(q.z, q.z * .75, .4), dd = hypot(X - p.x, Z - p.z), l2 = this.lane(p.x, p.z, X, Z, p.team, 17), gk = hypot(L * s - X, Z) < 9 ? .3 : 0; let beat = 9; for (const o of this.on(this.opp(p))) beat = min(beat, hypot(o.x - X, o.z - Z) / 8.2); const mt = lead / this.top(q); if (dd < 40) out.push({ kind: 'through', q, x: X, z: Z, sc: l2 * (.38 + ss(-.4, .5, beat - mt) * .75) + (q.run > 0 ? .14 : 0) - gk, lane: l2 }); }
    }
    return out.sort((a, b) => b.sc - a.sc);
  }
  carrier(p) {
    const T = this.teams[p.team], s = T.dir, D = this.dif_(p); if (p.act) { p.want = .3; return; } const press = this.open(p.x, p.z, p.team); p.hold = (p.hold || 0) + DT;
    if ((p.think -= DT) <= 0) {
      p.think = D.think * (.7 + this.rnd() * .6) * (press < 2.5 ? .6 : 1);
      const sv = this.shotValue(p), g = this.goalInfo(p), X = p.x * s, opts = p.hold > .18 ? this.passOptions(p) : [];
      if (p.hold > .15 && sv > .09 + this.rnd() * .17 - (g.d < 13 ? .08 : 0) - (press < 2 ? .03 : 0)) return this.aiShoot(p, sv);
      if (X < -L + 20 && press < 2.6 && (!opts[0] || opts[0].sc < .42)) return this.kick(p, 'long', { x: p.x + s * 45, z: clamp(p.z * 1.6, -26, 26), loft: .62, clear: true });
      // crosses from wide areas
      if (X > L - 20 && abs(p.z) > 14) { const c = this.on(T).filter(q => q !== p && q.x * s > L - 17 && abs(q.z) < 11 && q.x * s < T.off + .5); if (c.length && this.rnd() < .4) { const q = c[this.rnd() * c.length | 0]; return this.kick(p, 'long', { x: clamp(q.x + s * 1.2, -L + 4, L - 4), z: q.z * .85, loft: .5, to: q }); } }
      const best = opts[0], space = this.dribbleDir(p), need = .90 - (press < 2 ? .34 : press < 3.5 ? .16 : 0) - min(p.hold, 4) * .10 + space[1] * .11 + (X > L - 24 ? .06 : 0);
      if (best && best.sc + this.gauss() * .05 * D.err > need) return this.aiPass(p, best);
      p.dd = space[0];
    }
    const a = p.dd ?? (s > 0 ? 0 : PI); p.tx = p.x + cos(a) * 6; p.tz = p.z + sin(a) * 6; p.want = press > 5 ? .97 : press > 2.5 ? .8 : .68; p.look = null; const c = this.pad[1 - p.team].ctrl; if (c?.jk) { const d = hypot(c.x - p.x, c.z - p.z); if (d < 3.4 && (c.x - p.x) * -s < .5) p.want = d < 2.6 ? .42 : .55; }
  }
  dribbleDir(p) { // angle in xz-plane, quality
    const s = this.teams[p.team].dir, O = this.on(this.opp(p)); let best = 0, bs = -99; const g0 = atan2(-p.z * ss(5, 40, p.x * s), L * s - p.x);
    for (let i = 0; i < 16; i++) { const a = i * PI / 8, cx = cos(a), cz = sin(a); let free = 9; for (const o of O) { const ox = o.x + o.vx * .35 - p.x, oz = o.z + o.vz * .35 - p.z, f = ox * cx + oz * cz; if (f < 0 || f > 9) continue; const c = abs(ox * cz - oz * cx); if (c < 2.1) free = min(free, f - .6); } const ex = p.x + cx * 5, ez = p.z + cz * 5; let sc = free * .12 + cos(a - g0) * .75 - (abs(ex) > L - 1.5 || abs(ez) > W - 1.5 ? 1.6 : 0) + cos(angd(p.yaw, PI / 2 - a)) * .18; if (sc > bs) { bs = sc; best = a; } }
    return [best, clamp(bs, 0, 1.6)];
  }
  aiShoot(p, sv) { const g = this.goalInfo(p), gk = this.opp(p).pl[0], side = gk.z > p.z * .15 ? -1 : 1, far = this.rnd() < .75; this.kick(p, 'shot', { x: L * sign(g.dx), z: (far ? side : -side) * (2.0 + this.rnd() * 1.25), y: this.rnd() < .55 ? .35 + this.rnd() * .4 : 1 + this.rnd() * 1.0, pow: clamp(.5 + g.d * .017 + this.rnd() * .15, .5, .96) }); }
  aiPass(p, o) { if (o.kind === 'loft') this.kick(p, 'long', { x: o.x, z: o.z, loft: .56, to: o.q }); else this.kick(p, 'pass', { x: o.x, z: o.z, to: o.q, through: o.kind === 'through' }); }

  /** start a kick; the ball leaves at the clip's contact frame */
  kick(p, kind, k) {
    if (p.act) return; const b = this.ball; if (p.gk && b.owner === p && !p.feet && kind === 'pass') { const D = hypot(k.x - p.x, k.z - p.z); kind = D < 13 ? 'roll' : D < 34 ? 'bowl' : 'long'; if (kind === 'long') k.loft ||= .5; else k.loft = 0; }
    const a = ACT[kind], d = atan2(k.x - p.x, k.z - p.z), dy = angd(p.yaw, d);
    const lx = (b.x - p.x) * cos(p.yaw) - (b.z - p.z) * sin(p.yaw); // >0: ball on the left
    p.act = { name: kind, t: a.from, a, mirror: lx > .06 || (abs(lx) <= .06 && dy > .5), k, yaw: d, done: false }; if (k.header) { p.act.a = ACT.head; p.act.t = ACT.head.from; } if (k.fin) { p.act.a = ACT.fin; p.act.t = ACT.fin.from; }
  }
  release(p) { // ball contact
    const b = this.ball, k = p.act.k, kind = p.act.name, T = this.teams[p.team], D = this.dif_(p), at = p.d.att; if (this.state !== 'ready' && b.owner !== p && !k.header && hypot(b.x - p.x, b.z - p.z) > 1.7) return;
    const setp = this.state === 'ready'; if (k.header) { if (this.state !== 'play' || !this.headBall(p)) return; if (this.offside(p)) return; } b.owner = null; b.free = .28; b.kicker = p; b.thrower = kind === 'throwin' ? p : null; b.coming = kind === 'throwin' ? this.t + 1 : 0; b.last = p; b.lastTeam = p.team; const dx = k.x - b.x, dz = k.z - b.z, d = hypot(dx, dz) || 1, press = this.open(p.x, p.z, p.team), pr = setp ? 0 : ss(3, .8, press), turn = abs(angd(p.yaw, atan2(dx, dz)));
    b.sy = 0; b.back = false;
    if (k.header && this.passInfo) this.settle(p);
    if (kind === 'shot') {
      if (k.header) { T.st.shots++; this.shotInfo = { p, t: this.t, from: hypot(L * T.dir - b.x, b.z), on: false }; this.passInfo = null; this.emit('kick', { p, v: hypot(b.vx, b.vy, b.vz) * .6, kind: 'shot', header: true }); } else {
      if (k.fin) this.curlShot(p, k, pr, turn); else { const v = lerp(17, 32, k.pow) * (.93 + at[1] * .0009), dst = hypot(d, 0), t = dst / v * (1 + DRAG * dst * .5); let sig = (.021 + pr * .022 + turn * .012 + (k.pow > .88 ? .022 : 0)) * (1.55 - at[1] * .0085) * D.err * (this.led(p) ? lerp(.75, 1.15, ss(17, 28, d)) : 1);
      const ty = k.y + (k.pow > .86 ? (k.pow - .86) * 9 : 0), e = this.gauss() * sig, e2 = this.gauss() * sig * .6, c = cos(e), sn = sin(e), ux = dx / d, uz = dz / d, vh = v;
      b.vx = (ux * c - uz * sn) * vh; b.vz = (ux * sn + uz * c) * vh; b.vy = (ty - b.y) / t + .5 * G * t * .97 + e2 * v; b.vy = max(b.vy, .2);
      const curl = clamp((k.curl ?? (this.gauss() * .5)), -1.4, 1.4); b.sy = curl * 9; const cx = -uz, cz = ux, off = curl * 9 * .0045 * v * t * .5; b.vx += cx * off * -1 * 0; } // curl adds shape, aim keeps its line
      const v = hypot(b.vx, b.vz); if (!this.so) T.st.shots++; this.shotInfo = { p, t: this.t, from: d, on: false, pen: setp && this.setup.type === 'penalty', fin: !!k.fin, ...(k.fin && { tz: k.tz, read: this.rnd() }) }; this.passInfo = null; this.emit('kick', { p, v, kind: 'shot', fin: !!k.fin }); } // read: how late the keeper sees through the curl, 0..1
    } else {
      let x = k.x, z = k.z, v, t; const er = (.018 + pr * .03 + turn * .014) * (1.6 - at[2] * .0088) * D.err; const e = this.gauss() * er, L2 = 1 + this.gauss() * er * 1.2;
      if (k.header) v = hypot(b.vx, b.vz); else if (kind === 'throwin' || kind === 'bowl') { const D = d * L2, a = k.loft || (kind === 'bowl' ? clamp((D - 5) * .017, .03, .5) : clamp(.12 + (D - 4) * .024, .12, .55)); v = min(toss(D, b.y, k.y ?? (D < 9 ? .4 : 1.05), a), kind === 'bowl' ? 24 : 15.5 + p.d.att[3] * .02); b.vx = (dx * cos(e) - dz * sin(e)) / d * v * cos(a); b.vz = (dx * sin(e) + dz * cos(e)) / d * v * cos(a); b.vy = v * sin(a); } else if (k.loft) { const a = k.loft || .5; [v, t] = loft(d * L2, a); b.vx = (dx * cos(e) - dz * sin(e)) / d * v * cos(a); b.vz = (dx * sin(e) + dz * cos(e)) / d * v * cos(a); b.vy = v * sin(a); }
      else { [v, t] = groundPass(min(d, 45), k.end ?? (k.through ? 4 : 8.2)); v = min(v * L2, kind === 'roll' ? 15 : 25); b.vx = (dx * cos(e) - dz * sin(e)) / d * v; b.vz = (dx * sin(e) + dz * cos(e)) / d * v; b.vy = kind === 'roll' ? -.6 : .3 + v * .02; }
      this.settle(p); if (!k.clear) { T.st.passes++; this.lp = { team: p.team, from: p }; } else this.lp = null;
      this.passInfo = { team: p.team, from: p, to: k.to || null, t: this.t, clear: k.clear, ahead: k.ahead, spot: k.spot }; b.back = !!(k.loft && (k.through || k.soft)); this.shotInfo = null; this.emit('kick', { p, v: k.header ? v * .5 : v, kind, header: k.header });
      if (k.give) this.give = { p, to: k.to, side: -sign(k.to.z - p.z) || 1, until: this.t + 3.6 };
      if (T.human && k.to && !k.to.gk) this.setCtrl(k.to);
    }
    this.flag(p, setp ? this.setup.type : null); if (setp) { this.state = 'play'; this.setup = null; b.free = .5; }
    this.pathT = 0; p.hold = 0; p.cd = .5; this.predict(); if (this.so) this.struck(p);
  }
  /** finesse shot: side-footed, slower and more exact, and it starts outside the target and bends back in. The launch is solved so that the bend ends where it was aimed */
  curlShot(p, k, pr, turn) {
    const b = this.ball, at = p.d.att, v = lerp(18, 26.5, k.pow) * (.93 + at[1] * .0009), s = sign(k.x), dx = k.x - b.x; let a = atan2(k.z - b.z, dx * s), d = hypot(dx, k.z - b.z), t = d / v * 1.06, vy = (k.y - b.y) / t + .5 * G * t; b.sy = k.curl;
    for (let i = 0; i < 6; i++) { let x = b.x, y = b.y, z = b.z, vx = cos(a) * v * s, vz = sin(a) * v, w = vy, c = b.sy, n = 0; while ((k.x - x) * s > 0 && n++ < 240) { const q = hypot(vx, w, vz); vx += (-DRAG * q * vx + c * vz * .0045) * DT; vz += (-DRAG * q * vz - c * vx * .0045) * DT; w -= (G + DRAG * q * w) * DT; x += vx * DT; y += w * DT; z += vz * DT; c *= .995; } a += (k.z - z) / d; vy += (k.y - y) / (n * DT); }
    const sig = (.0135 + pr * .034 + turn * .012) * (1.55 - at[1] * .0085) * this.dif_(p).err * (1 + ss(20, 30, d) * 5), e = this.gauss() * sig; a += e; k.tz = k.z + e * d; vy = max(.2, vy + this.gauss() * sig * .7 * v); b.vx = cos(a) * v * s; b.vz = sin(a) * v; b.vy = vy;
  }
  /** a header needs the forehead at the ball: pick the take-off so that the top of the jump meets the flight */
  tryHead(p) {
    if (p.act || p.gk || p.stun > 0) return false; const b = this.ball, P = this.path; if (b.owner || b.vy > 2.5 || b.y < 1 && b.vy <= 0 || b.kicker === p && b.free > -.3) return false; const lead = (ACT.head.hit - ACT.head.from) / ACT.head.rate, f = (lead + (5 - this.pathT) * DT) / .05 - 1, i = Math.floor(f) * 3, w = f - Math.floor(f); if (P.length <= i + 5) return false;
    const x = lerp(P[i], P[i + 3], w), y = lerp(P[i + 1], P[i + 4], w), z = lerp(P[i + 2], P[i + 5], w), stand = p.d.h * HEAD, jump = y - .06 - stand; if (jump < -.32 || jump > LEAP || hypot(x - p.x - p.vx * lead * .8, z - p.z - p.vz * lead * .8) > .8) return false;
    const hu = this.led(p), P2 = this.pad[p.team], s = this.teams[p.team].dir, near = this.open(p.x, p.z, p.team), kind = hu ? (['shot', 'fin'].includes(P2.chargeKind) || ['shot', 'fin'].includes(P2.want) ? 'shot' : P2.chargeKind === 'lob' || P2.want === 'lob' ? 'clear' : P2.want ? 'pass' : null) : null;
    if (!kind && this.passInfo?.ahead != null && this.passInfo.to === p) return false;
    const goalmouth = p.x * s > L - 13 && abs(p.z) < 11 || p.x * s < -L + 18 && near < 4, fight = this.open(x, z, p.team) < 1.5; if (!kind && !goalmouth && (!fight || !this.leaps(p) || y < stand - .12 || this.t - this.headT < 2.2)) return false; // time to let it drop and control it
    if (jump > (fight ? LEAP : goalmouth && !kind ? .35 : .14) && hypot(P[i + 6] - p.x, P[i + 8] - p.z) < 1.6) return false; // nobody to beat to it: wait for it with both feet on the ground
    const k = this.headPlan(p, kind, x, y, z); k.jump = clamp(jump, 0, LEAP); k.at = [x, z]; this.kick(p, k.shot ? 'shot' : 'pass', k); if (!p.act) return false; if (k.jump < .16) p.act.upper = true; const ax = (x - p.x) / lead - p.vx * .8, az = (z - p.z) / lead - p.vz * .8, am = max(1, hypot(ax, az) / 2.4); p.vx += ax / am; p.vz += az / am; // last step into the jump
    this.cancelCharge(); for (const P of this.pad) P.want = null; return true;
  }
  /** with an opponent as near to a high ball in open play, some go up for it and some hold their ground and take it on the way down; settled once for each ball */
  leaps(p) { const i = this.passInfo, h = sin(p.id * 12.9898 + (i?.t ?? 0) * 78.233) * 43758.5453; return h - Math.floor(h) < (i?.to === p ? .3 : .45); }
  headPlan(p, kind, x = p.x, y = 2, z = p.z) { // what the header is for: {x, z, y, spd}
    const s = this.teams[p.team].dir, d = hypot(L * s - x, z), I = this.led(p) ? this.pad[p.team].input : null, mag = I ? hypot(I.x, I.z) : 0; kind ||= d < 14 && abs(z) < 12 ? 'shot' : x * s < -18 ? 'clear' : 'pass';
    if (kind === 'shot') { const gk = this.opp(p).pl[0]; return { header: true, shot: true, x: L * s, z: mag > .25 ? clamp(I.z * 3.2, -3, 3) : (gk.z > 0 ? -1 : 1) * (1.4 + this.rnd() * 1.5), y: .3 + this.rnd() * .9, pow: .3 }; } // down and away from the keeper
    if (kind === 'clear') return { header: true, clear: true, x: x + (mag > .25 ? I.x : s) * 20, z: z + (mag > .25 ? I.z * 20 : sign(z || 1) * 7), y: 0, up: .62 };
    let q = mag > .25 ? this.aimPass(p, I.x / mag, I.z / mag) : null; if (!q || hypot(q.x - x, q.z - z) > 20) q = this.passOptions(p).filter(o => o.kind === 'ground' && hypot(o.x - x, o.z - z) < 16)[0]?.q || (mag > .25 ? null : q); if (q && hypot(q.x - x, q.z - z) < 20) return { header: true, x: q.x + q.vx * .6, z: q.z + q.vz * .6, y: .2, to: q };
    return { header: true, clear: true, x: x + (mag > .25 ? I.x : s) * 6, z: z + (mag > .25 ? I.z * 6 : 0), y: 0 };
  }
  /** contact between forehead and ball. Returns false if the jump missed or was beaten in the air */
  headBall(p) {
    const b = this.ball, k = p.act.k, up = p.d.h * HEAD + k.jump, dh = b.y - .06 - up, off = hypot(b.x - p.x, b.z - p.z); if (b.owner || b.free > 0 && b.kicker !== p || off > .85 || abs(dh) > .34) return false;
    // aerial duel: height, timing and body position decide who gets there
    let rough = 0; const reach = q => q.d.h * HEAD + (q.act?.k.header ? q.act.k.jump * (1 - min(1, abs(q.act.t - ACT.head.hit) / .4) * .7) : 0) - hypot(b.x - q.x, b.z - q.z) * .35 + (q.d.att[3] + q.d.att[1]) * .0008 + this.gauss() * .06, mine = reach(p);
    for (const q of this.on(this.opp(p))) { if (q.gk || hypot(q.x - p.x, q.z - p.z) > 1.15) continue; rough++; if (q.act?.k.header && !q.act.done && reach(q) > mine + .02) { if (this.rnd() < .05) this.foul(p, q, { v: 2, air: true }); return false; } }
    const vi = [b.vx, b.vy, b.vz], tx = k.x - b.x, tz = k.z - b.z, d = hypot(tx, tz) || 1, power = (k.shot ? 6.6 : k.clear ? 6.2 : 3.4) + k.jump * 1.6 - rough * .7; // neck and body speed at contact (m/s)
    let u, n, out, sp = k.shot ? 14 : 11; const len = a => hypot(a[0], a[1], a[2]) || 1, unit = a => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
    const aim = () => { const t = d / max(4, sp), el = k.up ?? atan2(k.y - b.y + .5 * G * t * t, d); u = [tx / d * cos(el), sin(el), tz / d * cos(el)]; }; aim(); n = unit([u[0] * sp - vi[0], u[1] * sp - vi[1], u[2] * sp - vi[2]]);
    const hit = () => { const vn = vi[0] * n[0] + vi[1] * n[1] + vi[2] * n[2], h = power + max(0, p.vx * n[0] + p.vz * n[2]), j = (k.shot || k.clear ? 1.5 : 1.12) * max(0, h - vn); return [vi[0] + n[0] * j, vi[1] + n[1] * j, vi[2] + n[2] * j]; }; // elastic impulse along the contact normal, ball keeps the rest of its speed
    for (let i = 0; i < 10; i++) { out = hit(); sp = len(out); aim(); const w = unit(out); n = unit([n[0] + (u[0] - w[0]) * .55, n[1] + (u[1] - w[1]) * .55, n[2] + (u[2] - w[2]) * .55]); }
    const er = (.035 + rough * .03 + abs(dh) * .22 + off * .04) * (1.5 - (k.shot ? p.d.att[1] : p.d.att[3]) * .007) * this.dif_(p).err; n = unit([n[0] + this.gauss() * er, n[1] + this.gauss() * er + dh * .25, n[2] + this.gauss() * er]); out = hit(); [b.vx, b.vy, b.vz] = out; if (b.y + b.vy * .05 < R) b.vy = 0; this.headT = this.t; return true;
  }
  tryTackle(p, o, force) {
    if (p.tcd > 0 || p.act || !o || this.ball.owner !== o || o.act?.name === 'throwin') return; const b = this.ball, d = hypot(b.x - p.x, b.z - p.z); if (d > 1.05) return; if (o.gk && !o.feet || o.sk?.o === p) return;
    const D = this.dif_(p), exposed = hypot(b.x - o.x, b.z - o.z), side = cos(angd(o.yaw, atan2(p.x - o.x, p.z - o.z))); // 1 = tackler in front
    let pr = (.30 + (p.d.att[3] - o.d.att[4]) * .0065 + (exposed - .6) * .32 + side * .12) * (force ? 1.05 : D.tk) * (this.led(o) ? D.vs : 1) + max(0, exposed - .9) * .45; if (this.led(o)) pr += lerp(-.07, .2, ss(5.3, 7.4, hypot(o.vx, o.vz))) * D.vs; if (o.sk) pr += o.sk.late ? .3 : o.sk.o ? -.08 : .14; if (p.jk && side > .2) pr += .15; if (this.pad[p.team].helper === p) pr += .2; p.tcd = .55 + this.rnd() * .35;
    if (this.rnd() < pr) { b.owner = null; b.free = .1; b.kicker = o; o.cd = .55; o.stun = .28; b.last = p; b.lastTeam = p.team; const a = atan2(b.x - p.x, b.z - p.z) + this.gauss() * .5; if (this.rnd() < .62) { this.gain(p); } else { b.vx = sin(a) * 5; b.vz = cos(a) * 5; } this.passInfo = this.offs = null; this.emit('tackle', { p }); this.pathT = 0; }
    else if (this.rnd() < (side < -.2 ? this.led(o) ? .07 : .17 : this.led(o) ? .015 : .03)) this.foul(p, o, { v: hypot(p.vx - o.vx, p.vz - o.vz), behind: -side });
  }
  slide(p, a) { if (p.act || p.stun > 0) return; p.act = { name: 'slide', t: 0, a: ACT.slide, mirror: this.rnd() < .5, k: {}, yaw: a, done: false }; const v = max(5.5, hypot(p.vx, p.vz)); p.vx = sin(a) * v; p.vz = cos(a) * v; this.emit('slide', { p }); }
  /** the referee judges the contact. c: {v: closing speed, behind: 0..1, ball: played the ball first, slide, air, keeper} */
  foul(p, o, c = {}) {
    if (this.state !== 'play') return; const T = this.teams[p.team], O = this.teams[o.team], b = this.ball, s = O.dir; T.st.fouls++; p.fouls = (p.fouls || 0) + 1; if (!o.act || o.act.name !== 'fall') o.act = { name: 'fall', t: 0, a: ACT.fall, mirror: this.rnd() < .5, k: {}, yaw: o.yaw, done: true };
    const pen = o.x * s > L - BOXX && abs(o.z) < BOXZ, x = pen ? (L - 11) * s : clamp(o.x, -L + 1, L - 1), z = pen ? 0 : clamp(o.z, -W + 1, W - 1);
    // how good was the chance that was stopped?
    const gd = hypot(L * s - o.x, o.z), had = b.owner === o || hypot(b.x - o.x, b.z - o.z) < 2.5 && b.last === o, cover = this.on(T).filter(q => q !== p && !q.gk && q.x * s > o.x * s - .5 && abs(q.z - o.z * .6) < 9).length, clear = had && gd < 34 && !cover && abs(o.z) < 20, promising = had && o.x * s > 8 && cover <= 2 && gd < 42;
    const force = max(0, (c.v || 0) - 3) * .075 + max(0, c.behind || 0) * .32 + (c.slide ? .14 : 0) + (c.ball ? -.25 : .08) + this.gauss() * .05; let card = null, why = '';
    if (force > .98) { card = 'red'; why = 'Serious foul play'; } else if (clear && !(pen && (c.slide || c.keeper || c.ball))) { card = 'red'; why = 'Denied a clear goal chance'; } else if (clear) { card = 'yellow'; why = 'Denied a clear goal chance'; } else if (force > .56) { card = 'yellow'; why = 'Reckless tackle'; } else if (promising && !pen) { card = 'yellow'; why = 'Stopped a promising attack'; } else if (p.fouls >= 4) { card = 'yellow'; why = 'Persistent fouling'; }
    if (card === 'yellow') { T.st.yellow++; if (++p.yellow > 1) { card = 'red'; why = 'Second yellow card'; } } if (card === 'red') { T.st.red++; this.sendOff = p; }
    this.offs = null; this.emit('whistle', { kind: 'foul' }); this.emit('foul', { p, o, card, pen, why }); this.stop(pen ? 'penalty' : 'freekick', o.team, x, z, card ? 3.7 : pen ? 2.8 : 1.7); this.ref.sig = card || pen ? null : { kind: 'freekick', t: -.4 }; b.vx *= .3; b.vz *= .3; const a = card ? p : o; this.ref.tx = clamp(a.x - s * 2.2, -L, L); this.ref.tz = a.z + 1.2; this.ref.go = true;
  }

  // ------------------------------------------------ human control
  setCtrl(p) { if (!p || this.led(p) || p.off) return; this.pad[p.team].ctrl = p; p.look = null; this.emit('ctrl', { p }); }
  pickAll() { for (const T of this.teams) if (T.human) this.pickCtrl(T, true); }
  pickCtrl(T, force) {
    if (this.so) return this.setCtrl(this.so.team === T.i ? this.setup.taker : this.soGk(T.i)); if (this.setup && this.setup.team === T.i && this.state === 'ready') return this.setCtrl(this.setup.taker);
    const b = this.ball, c = this.on(T).filter(p => !p.gk).sort((a, d) => (a.mt ?? hypot(a.x - b.x, a.z - b.z)) - (d.mt ?? hypot(d.x - b.x, d.z - b.z))); if (force || !this.pad[T.i].ctrl) this.setCtrl(c[0]); return c;
  }
  /** best team-mate within `cone` (cosine) of the stick. `dist`: how far a lob is meant to go, `far`: longest kick */
  aimPass(p, dx, dz, { through, cone = .45, dist, far = 50 } = {}) {
    const T = this.teams[p.team]; let best = null, bs = -99; for (const q of this.on(T)) {
      if (q === p) continue; const ex = q.x - p.x, ez = q.z - p.z, d = hypot(ex, ez); if (d < 2.5 || d > far || q.gk && (dist != null || d > 35)) continue; const c = (ex * dx + ez * dz) / d; if (c < cone) continue; // the keeper gets the ball at their feet or not at all
      const sc = c * 2.6 + (this.give?.p === q ? .7 : 0) - (dist == null ? abs(d - 14) * .021 : abs(d - dist) * .045) + min(this.open(q.x, q.z, p.team), 6) * .05 - (q.x * T.dir > T.off + .3 && q.x * T.dir > 0 ? .5 : 0) - (q.gk ? .5 : 0) + (through && q.run > 0 ? .3 : 0) + (dist == null ? this.lane(p.x, p.z, q.x, q.z, p.team) * .8 : 0); if (sc > bs) { bs = sc; best = q; }
    } return best;
  }
  /** find someone in the area you point at: ahead first, then to either side, and anyone at all when you are facing a line. null: play it into the space in front */
  locate(p, dx, dz, o = {}) { return this.aimPass(p, dx, dz, o) || this.aimPass(p, dx, dz, { ...o, cone: -.2 }) || (room(p.x, p.z, dx, dz) < 14 ? this.aimPass(p, dx, dz, { ...o, cone: -1.1 }) : null); }
  /** where to put the ball for q, `t` seconds from now: in their path, but leaning towards the spot you aimed at (up to `most` metres) as long as they get there first */
  leadTo(p, q, dx, dz, t, most, dist) {
    const X = q.x + q.vx * t, Z = q.z + q.vz * t, a = dist ?? hypot(X - p.x, Z - p.z), ox = p.x + dx * a - X, oz = p.z + dz * a - Z, h = hypot(ox, oz) || 1, edge = dist == null ? 1.5 : 3, base = this.lane(p.x, p.z, X, Z, p.team); let r;
    for (const f of [1, .5, 0]) { const m = q.gk ? 0 : min(h * .35, most) * f; r = [clamp(X + ox / h * m, -L + edge, L - edge), clamp(Z + oz / h * m, -W + edge, W - edge)]; if (!f || this.open(r[0], r[1], p.team) > hypot(r[0] - q.x, r[1] - q.z) && (dist != null || this.lane(p.x, p.z, r[0], r[1], p.team) > base - .08)) break; } return r;
  }
  /** pace on arrival: softer when there is little pitch left behind the target */
  pace(p, x, z, end) { const d = hypot(x - p.x, z - p.z) || 1; return clamp(room(x, z, (x - p.x) / d, (z - p.z) / d) * .45, 3, end); }
  /** nobody that way: a ball into space that stops inside the pitch */
  intoSpace(p, dx, dz) { const d = clamp(room(p.x, p.z, dx, dz) - 5, 4, 12); this.kick(p, 'pass', { x: p.x + dx * d, z: p.z + dz * d, end: 2 }); }
  /** kick-off: only opponents stand in front of the ball, so every button plays it to a team-mate, on the side the stick points to */
  doKickoff(p, dx, dz, pw) {
    const T = this.teams[p.team]; dx = min(dx * T.dir, 0) * T.dir; const h = hypot(dx, dz), lob = pw != null, D = 12 + (pw || 0) * 42, mate = T.mate.off || T.mate === p ? this.on(T).find(o => !o.gk && o !== p) : T.mate; let q = mate, bs = -99;
    if (h > .35) for (const o of this.on(T)) { // only someone the other team cannot reach before the ball does
      const ex = o.x - p.x, ez = o.z - p.z, d = hypot(ex, ez), c = (ex * dx + ez * dz) / (d * h || 1); if (o === p || o.gk || d > 45 || c < -.2 || (lob && d > 9 ? this.open(o.x, o.z, p.team) < 9 + d * .12 : this.lane(p.x, p.z, o.x, o.z, p.team) < .7)) continue; const sc = c * 2.6 - abs(d - (lob ? D : 14)) * (lob ? .045 : .021); if (sc > bs) { bs = sc; q = o; }
    }
    const d = hypot(q.x - p.x, q.z - p.z); if (lob && d > 9) this.kick(p, 'long', { x: q.x, z: q.z, loft: clamp(atan2(12, d), .62, 1.05), soft: true, to: q }); else this.kick(p, 'pass', { x: q.x, z: q.z, end: this.pace(p, q.x, q.z, 8.2), to: q });
  }
  human(T) {
    const P = this.pad[T.i]; let I = P.input; if (!I) return; if (this.so) { if (this.so.team !== T.i) this.so.dive = abs(I.z) > .3 ? sign(I.z) : 0; else if (!this.o.both) this.so.dive = 0; if (this.state !== 'ready') { this.cancelCharge(P); return; } I = { ...I, hit: { shoot: I.hit.shoot, finesse: I.hit.finesse } }; } let p = P.ctrl; const b = this.ball, s = T.dir;
    if (this.state !== 'play' && this.state !== 'ready') return; if (this.state === 'ready' && this.setup.team !== T.i) { this.cancelCharge(P); if (p && !p.act) { p.want = 0; p.look = b; } return; }
    if (!p || p.off) { this.pickCtrl(T, true); p = P.ctrl; if (!p) return; }
    const mag = hypot(I.x, I.z), has = b.owner === p || (this.state === 'ready' && this.setup.taker === p), mine = b.owner ? b.owner.team === T.i : false, pi = this.passInfo, coming = pi && pi.to === p && !b.owner;
    P.helper = I.held.help && b.owner && !mine && this.state === 'play' ? this.pressOrder(T, b.owner)[0] || null : null; const foe = b.owner && !mine ? b.owner : null, engaged = foe && (I.held.jockey || hypot(foe.x - p.x, foe.z - p.z) < 4.5);
    // automatic switching: at once when they play the ball away, never while you are up against the man on the ball
    if (b.owner && b.owner.team === T.i && b.owner !== p && !b.owner.gk) { this.setCtrl(p = b.owner); }
    else if (b.owner && b.owner.team === T.i && b.owner.gk && b.owner !== p) { this.setCtrl(p = b.owner); }
    else if (!mine && !coming && !has) { P.swT = (P.swT || 0) + DT; if (p.gk) this.pickCtrl(T, true); else if (P.swT > (b.owner ? .7 : .3) && !p.act && !engaged) { const c = this.pickCtrl(T); if (c && c[0] && c[0] !== p && c[0].mt < p.mt - (mag > .3 ? 1.0 : .45)) { this.setCtrl(c[0]); P.swT = 0; } } p = P.ctrl; }
    const dx = mag > .2 ? I.x / mag : sin(p.yaw), dz = mag > .2 ? I.z / mag : cos(p.yaw), sprint = I.sprint || p.burst > this.t;
    const mine2 = b.owner === p || (this.state === 'ready' && this.setup.taker === p);
    // a press that comes a moment too early is kept and used as soon as it can be
    const ours = mine || !b.owner && b.lastTeam === T.i, free = mine2 && !p.act, B = P.buf && this.t - P.buf.t < .4 ? P.buf.k : null, on = k => I.hit[k] || B === k, keep = k => { P.buf = I.hit[k] ? ours && this.state === 'play' ? { k, t: this.t } : null : P.buf; }, use = () => { P.buf = null; };
    // movement
    p.jk = false; if (this.state === 'ready') { p.want = 0; if (mag > .3) p.aim = this.so ? atan2(1, dz * .3) : this.setup.type === 'throwin' && dz * p.z > 0 ? atan2(dx, -.25 * sign(p.z)) : atan2(dx, dz); else p.aim = this.setup.type === 'throwin' ? (p.z > 0 ? PI : 0) : null; }
    else if (!(p.gk && b.owner === p && !p.feet)) {
      if (mag > .2) { p.tx = p.x + dx * 5; p.tz = p.z + dz * 5; p.want = min(1, mag) * (sprint ? 1 : .7); } else { p.tx = p.x; p.tz = p.z; p.want = 0; }
      if (coming || (!b.owner && mag < .2 && this.near[T.i] === p)) { p.tx = p.m[1] + (mag > .2 ? dx * .6 : 0); p.tz = p.m[2] + (mag > .2 ? dz * .6 : 0); const d = hypot(p.tx - p.x, p.tz - p.z); p.want = d < .4 ? .3 : sprint || pi?.ahead != null || d > p.m[0] * 5 ? 1 : .75; if (mag > .5 && !coming) p.want = 1; }
      if (coming) this.chaseThrough(p);
      if (p.sk && b.owner === p) this.steerSkill(p);
      if (I.held.jockey && foe && !(foe.gk && !foe.feet)) { // stay goal side, face them, and wait; the stick closes the gap, backs off or shades to one side
        const gx = -L * s - foe.x, gz = -foe.z, h = hypot(gx, gz) || 1, ex = foe.x - p.x, ez = foe.z - p.z, e = hypot(ex, ez) || 1, to = mag > .2 ? (dx * ex + dz * ez) / e : 0, gap = to > .5 ? .7 : to < -.5 ? 3.2 : 1.9, sh = mag > .2 ? (dx * -gz + dz * gx) / h * 1.1 : 0; p.jk = true;
        p.tx = foe.x + foe.vx * .3 + gx / h * gap - gz / h * sh; p.tz = foe.z + foe.vz * .3 + gz / h * gap + gx / h * sh; p.want = clamp(hypot(p.tx - p.x, p.tz - p.z) * .6, 0, sprint ? 1 : .88);
      }
      p.look = foe && (p.jk || hypot(foe.x - p.x, foe.z - p.z) < 6 && !sprint) ? foe : null; if (!b.owner) this.tryHead(p);
      if (b.owner && !mine) this.tryTackle(p, b.owner, true);
    }
    // buttons
    if (p.act?.k.header && !p.act.done) { const kd = I.hit.shoot || I.hit.finesse ? 'shot' : I.hit.lob ? 'clear' : I.hit.pass || I.hit.through ? 'pass' : null; if (kd) { const { jump: j, at } = p.act.k, x = b.x + b.vx * .1, z = b.z + b.vz * .1; p.act.k = { ...this.headPlan(p, kd, x, b.y, z), jump: j, at }; p.act.name = p.act.k.shot ? 'shot' : 'pass'; p.act.yaw = atan2(p.act.k.x - p.x, p.act.k.z - p.z); } return; }
    const wish = k => { P.want = k; P.wantT = this.t; }, kindOf = { shoot: 'shot', finesse: 'fin', lob: 'lob' }; if (P.want && this.t - P.wantT > 1.8) P.want = null; const soon = !b.owner && p.m && p.m[0] < (coming ? 1.2 : .9) && (coming || this.near[T.i] === p);
    if (on('pass')) { if (free) { use(); this.doPass(p, dx, dz, false); } else if (soon) { use(); wish('pass'); } else keep('pass'); }
    if (on('skill')) { if (free) { use(); this.skill(p, dx, dz, mag); } else keep('skill'); }
    const busy = mine2 || mine; if (I.hit.slide && !busy && !(I.hit.shoot && soon)) this.slide(p, atan2(dx, dz));
    if (I.hit.switch && !busy && !((I.hit.pass || I.hit.onetwo && coming) && soon)) { const c = this.pickCtrl(T), n = c && c.find(q => q !== p); if (n) this.setCtrl(n); P.swT = -1; }
    if (on('onetwo')) { if (free) { use(); this.doOneTwo(p, dx, dz); } else if (soon && coming) { use(); wish('onetwo'); } else keep('onetwo'); }
    if (on('through')) { if (free) { use(); this.doPass(p, dx, dz, true); } else if (soon) { use(); wish('through'); } else keep('through'); }
    for (const btn of ['shoot', 'finesse', 'lob']) {
      const kd = kindOf[btn]; if (I.hit[btn] || I.held[btn] && B === btn) { if (mine2 || soon && (kd !== 'fin' || ours)) { use(); P.chargeKind = kd; P.charge = .001; } else keep(btn); }
      if (P.chargeKind === kd && P.charge > 0) { P.charge = min(1, P.charge + DT / (kd === 'lob' ? .85 : 1)); if (!I.held[btn]) { const pw = P.charge; P.let = { kd, pw }; if (free) { this.cancelCharge(P); if (kd === 'lob') this.doLob(p, dx, dz, pw); else this.doShot(p, dx, dz, pw, mag, kd === 'fin'); } else { if (this.state === 'play') wish(kd); P.wantP = pw; P.charge = 0; P.chargeKind = null; } } }
    }
    if (P.want && b.owner === p && !p.act) { const w = P.want; P.want = null; if (w === 'pass' || w === 'through') this.doPass(p, dx, dz, w === 'through'); else if (w === 'onetwo') this.doOneTwo(p, dx, dz); else if (w === 'shot' || w === 'fin') this.doShot(p, dx, dz, P.wantP || .5, mag, w === 'fin'); else this.doLob(p, dx, dz, P.wantP || .5); }
    if (b.owner && b.owner.team !== T.i) P.want = null;
  }
  /** skill move: knock it past in the direction of the run, feint to one side, or drag it back. It fools the man in front only when it comes just before contact; too early does nothing, too late invites the tackle */
  skill(p, dx, dz, mag) {
    const b = this.ball; if (this.state !== 'play' || b.owner !== p || p.gk || p.act || p.sk || this.t < (p.skT || 0)) return false;
    const v = hypot(p.vx, p.vz), hx = v > 1 ? p.vx / v : sin(p.yaw), hz = v > 1 ? p.vz / v : cos(p.yaw), c = mag > .2 ? dx * hx + dz * hz : 0; let o = null, od = 6;
    for (const q of this.on(this.opp(p))) { if (q.gk || q.stun > 0 || q.act) continue; const ex = q.x - p.x, ez = q.z - p.z, d = hypot(ex, ez); if (d < od && (d < 1.5 || (ex * hx + ez * hz) / d > .25)) { od = d; o = q; } }
    const near = o ? max(0, -((o.vx - p.vx) * (o.x - p.x) + (o.vz - p.vz) * (o.z - p.z)) / od) : 0, late = !!o && od < .8, again = this.t - (p.skT ?? -9) < 3.5 ? (p.skN || 0) + 1 : 0, good = !!o && !late && od < (max(this.fool[0], .8 + near * this.fool[1]) + (p.d.att[4] - 75) * .012) * pow(.72, again); p.skN = again; // they learn: one move straight after another has to be timed better
    let kind = c > .82 ? 'knock' : c < -.35 ? 'drag' : 'feint', side = sign(dx * hz - dz * hx) || 1; if (kind === 'knock' && room(p.x, p.z, dx, dz) < 6) kind = 'feint';
    if (kind === 'feint') { if (mag <= .2 || c > .82) side = this.open(p.x + hz * 3, p.z - hx * 3, p.team) > this.open(p.x - hz * 3, p.z + hx * 3, p.team) ? 1 : -1; const a = clamp(acos(clamp(c, -1, 1)), .7, 1.5) * side; dx = hx * cos(a) + hz * sin(a); dz = hz * cos(a) - hx * sin(a); }
    p.sk = { kind, t: 0, dur: kind === 'feint' ? .42 : kind === 'drag' ? .5 : .3, dx, dz, hx, hz, side, late, o: good ? o : null }; p.skT = this.t + p.sk.dur + 1.1; p.stam = max(.05, p.stam - .012); this.emit('skill', { p, kind, good });
    if (good) { o.tcd = max(o.tcd, .85); o.stun = this.fool[2] + (kind === 'knock' ? .12 : 0); o.fooled = this.t + .5; if (kind === 'feint') { const w = 5 * this.fool[2] + .4; o.vx -= hz * side * w; o.vz += hx * side * w; } } // sold the wrong way
    if (kind === 'knock') { // past them and run
      const w = o ? sign((o.x - p.x) * hz - (o.z - p.z) * hx) * -.16 : 0, ux = dx * cos(w) + dz * sin(w), uz = dz * cos(w) - dx * sin(w), [k] = groundPass(min(v > 4.5 ? 7 : 5, room(p.x, p.z, ux, uz) - 2), 4.2);
      b.owner = null; b.vx = ux * k; b.vz = uz * k; b.vy = .2; b.sy = 0; b.back = false; b.kicker = b.last = p; b.lastTeam = p.team; b.free = .25; p.cd = .25; this.shotInfo = null; this.passInfo = { team: p.team, from: p, to: p, t: this.t, own: true }; this.flag(p, null); p.burst = this.t + 1.4; this.pathT = 0; this.emit('kick', { p, v: k * .7, kind: 'knock' }); this.predict(); p.m = this.meet(p, 1.15);
    }
    return true;
  }
  /** where the feet go during a feint (a dip one way, then out the other) and a drag-back (stop, then away) */
  steerSkill(p) {
    const k = p.sk; let x = k.dx, z = k.dz, w = 1; if (k.kind === 'feint' && k.t < .13) { x = k.hx - k.hz * k.side * .5; z = k.hz + k.hx * k.side * .5; } else if (k.kind === 'drag' && k.t < .16) w = 0; p.tx = p.x + x * 5; p.tz = p.z + z * 5; p.want = w; p.look = null;
  }
  /** pick a runner and a spot behind the defence that they reach first, and weight the ball to arrive as they do */
  throughPlan(p, dx, dz, only) {
    const T = this.teams[p.team], s = T.dir, O = this.on(this.opp(p)), line = max(T.off, 0), go4 = [4.5, 6.5, 8.5].map(rollOut); let best = null, bs = .2;
    for (const q of this.on(T)) {
      if (q === p || q.gk || q.act || only && q !== only) continue; const ex = q.x - p.x, ez = q.z - p.z, d = hypot(ex, ez), c = only ? .8 : (ex * dx + ez * dz) / (d || 1) + (this.give?.p === q ? .25 : 0); if (d < 3 || d > 42 || c < .5 || q.x * s > T.off + .1 && q.x * s > 0) continue;
      const vq = this.top(q) * 1.04, go = .45 - clamp(q.vx * s, 0, 7) * .05;
      for (let lead = 8; lead <= 24; lead += 2) for (const side of [0, -.35, .35, -.7, .7]) {
        const X = q.x * s + lead, Z = clamp(q.z * (1 - lead * .012) + dz * lead * .22 + side * lead, -W + 3, W - 3); if (X > L - 5) continue; const x = X * s, tr = hypot(x - q.x, Z - q.z) / vq + go, dd = hypot(x - p.x, Z - p.z);
        let td = 9, tk = 9; for (const o of O) { const t = hypot(o.x + o.vx * .3 - x, o.z + o.vz * .3 - Z) / (this.top(o) * .98) + (o.gk ? .35 : .45); if (o.gk) tk = t; else td = min(td, t); }
        const place = min(X - line, 9) * .035 + ss(-6, 3, X - line) * .5 + c * 1.5;
        for (const o of [{ end: 4.5 }, { end: 6.5 }, { end: 8.5 }, { loft: .6 }, { loft: .78 }]) {
          let v, t, open = 1; if (o.loft) { [v, t] = loft(max(6, dd - 3.5), o.loft); if (dd < 13 || dd > 40) continue; t += .45; open = .1; } else { [v, t] = groundPass(dd, o.end); if (v > 25) continue; open = this.lane(p.x, p.z, x, Z, p.team, v * .85); }
          const at = max(t, tr), sc = place + open * 1.1 + clamp(min(td, tk + .1) - at, -.8, .8) * 1.1 - abs(t - tr) * .7 - lead * .014 - max(0, (o.loft ? 9 : go4[(o.end - 4.5) / 2]) - room(x, Z, (x - p.x) / dd, (Z - p.z) / dd)) * .05; if (sc > bs + 1) { bs = sc - 1; best = { x: o.loft ? x - (x - p.x) / dd * 3.5 : x, z: o.loft ? Z - (Z - p.z) / dd * 3.5 : Z, to: q, through: true, ...o, ahead: q.x * s + min(6, lead * .5), spot: [x, Z] }; }
        }
      }
    }
    return best;
  }
  doPass(p, dx, dz, through) {
    const T = this.teams[p.team], s = T.dir, S = this.state === 'ready' ? this.setup.type : null; if (S === 'kickoff') return this.doKickoff(p, dx, dz);
    if (through && S !== 'throwin') { const t = this.throughPlan(p, dx, dz); if (t) { t.to.run = 2.5; return this.kick(p, t.loft ? 'long' : 'pass', t); } }
    if (S === 'throwin') { const q = this.aimPass(p, dx, dz, { through, far: 24 }) || this.on(T).filter(o => o !== p && !o.gk).sort((a, b) => hypot(a.x - p.x, a.z - p.z) - hypot(b.x - p.x, b.z - p.z))[0]; return this.throwTo(p, q); }
    const q = this.locate(p, dx, dz, { through }); if (!q) return this.intoSpace(p, dx, dz); if (!S && this.give?.p === q) return this.doOneTwo(p, dx, dz); const d = hypot(q.x - p.x, q.z - p.z);
    if (through && q.x * s < L - 14) { q.run = 2.5; const x = clamp(q.x + (7 + d * .22) * s, -L + 5, L - 5), z = clamp(q.z, -W + 2, W - 2); return this.kick(p, 'pass', { x, z, end: this.pace(p, x, z, 4), to: q, through: true }); }
    const [, t] = groundPass(min(d, 40), 8.2), [x, z] = this.leadTo(p, q, dx, dz, t * .85, 1.8); this.kick(p, d > 38 ? 'long' : 'pass', { x, z, end: this.pace(p, x, z, 8.2), to: q, loft: d > 38 ? .5 : 0, soft: true });
  }
  /** a throw-in for q to run on to: low to the feet when near, to the chest further away */
  throwTo(p, q) { const t = .45 + hypot(q.x - p.x, q.z - p.z) / 11; this.kick(p, 'throwin', { x: clamp(q.x + q.vx * t * .8, -L + 1.5, L - 1.5), z: clamp(q.z + q.vz * t * .8, -W + 2, W - 2), to: q }); }
  /** one-two: a firm pass to someone near while the passer runs on. The next press plays the return into their path */
  doOneTwo(p, dx, dz) {
    const T = this.teams[p.team], s = T.dir, G = this.give; if (this.state !== 'play') return this.doPass(p, dx, dz, false);
    if (G && G.p !== p) { const r = G.p, t = this.throughPlan(p, s, 0, r); if (t) return this.kick(p, t.loft ? 'long' : 'pass', t); const d = hypot(r.x - p.x, r.z - p.z), [, k] = groundPass(min(d, 36), 6), x = clamp(r.x + r.vx * k + s, -L + 2, L - 2), z = clamp(r.z + r.vz * k, -W + 1.5, W - 1.5); return this.kick(p, 'pass', { x, z, end: this.pace(p, x, z, 6), to: r }); }
    const q = this.locate(p, dx, dz, { far: 28 }); if (!q || q.gk) return this.doPass(p, dx, dz, false); const [, t] = groundPass(hypot(q.x - p.x, q.z - p.z), 9), [x, z] = this.leadTo(p, q, dx, dz, t * .85, 1); this.kick(p, 'pass', { x, z, end: this.pace(p, x, z, 9), to: q, give: true });
  }
  // with no side held the shot goes for the bigger gap beside the keeper, a finesse shot for the far corner, and in a shootout straight down the middle
  doShot(p, dx, dz, pw, mag, fin) { const s = this.teams[p.team].dir; if (this.state === 'ready' && (this.setup.type === 'throwin' || this.setup.type === 'kickoff')) return this.doPass(p, dx, dz, false); const g = this.goalInfo(p); if (p.x * s < -5 || p.gk && !this.so) return this.doLob(p, dx, dz, max(pw, .7)); const gk = this.opp(p).pl[0], open = this.so ? 0 : fin && abs(p.z) > 2.5 ? -sign(p.z) : gk.z > p.z * .15 ? -1 : 1, held = mag > .25 && abs(dz) >= .25; if (fin && (held || open)) { const side = held ? sign(dz) : open; return this.kick(p, 'shot', { fin: true, x: L * s, z: side * 3.15, y: .4 + pw * 1.5 + max(0, pw - .88) * 9, pow: pw, curl: side * s * 34 }); } const aimz = held ? clamp(sign(dz) * max(2, abs(dz) * 3.4), -3.1, 3.1) : open * 2.5; this.kick(p, 'shot', { x: L * s, z: aimz, y: .25 + pw * 1.75, pow: .38 + pw * .6, curl: mag > .25 ? sign(dz) * s * .5 : 0 }); }
  doLob(p, dx, dz, pw) {
    const T = this.teams[p.team], s = T.dir, S = this.state === 'ready' ? this.setup.type : null; if (S === 'kickoff') return this.doKickoff(p, dx, dz, pw);
    if (S === 'throwin') { const d = 8 + pw * 18, q = this.locate(p, dx, dz, { dist: d, far: 28 }); if (!q) return this.doPass(p, dx, dz, false); const [x, z] = this.leadTo(p, q, dx, dz, .8, 3, d); return this.kick(p, 'throwin', { x, z, loft: .55, to: q }); }
    if (p.x * s > L - 24 && abs(p.z) > 13) { const c = this.on(T).filter(q => q !== p && q.x * s > L - 19 && abs(q.z) < 13).sort((a, b) => abs(a.x * s - (L - 8)) - abs(b.x * s - (L - 8))), q = c[0]; const tz = q ? q.z * .9 : -sign(p.z) * 2 * (pw * 2 - .6); return this.kick(p, 'long', { x: q ? clamp(q.x + s, -L + 4, L - 4) : (L - 8) * s, z: tz, loft: .64 + pw * .14, to: q }); }
    const d = 12 + pw * 42, q = this.locate(p, dx, dz, { dist: d }); if (!q) return this.intoSpace(p, dx, dz);
    const [x, z] = this.leadTo(p, q, dx, dz, 1.1, 5, d), D = hypot(x - p.x, z - p.z) || 1, left = room(x, z, (x - p.x) / D, (z - p.z) / D); this.kick(p, 'long', { x, z, loft: clamp(atan2(12, D), left < 16 ? .82 : .62, 1.05), soft: left < 16, to: q }); // short lobs go up steeper, about 3 m high; near a line it drops steeply and holds up
  }
  takeSet() { // AI restarts
    const S = this.setup, p = S.taker, T = this.teams[S.team]; p.look = this.ball; if (p.act) return; const hum = T.human && this.pad[T.i].input && !this.auto; const wait = { kickoff: 1.2, throwin: .8, corner: 1.8, goalkick: 1.4, freekick: 1.7, penalty: 2.2 }[S.type]; if (hum ? this.stT < 25 : this.stT < (this.so ? this.so.wait : wait)) return; const s = T.dir;
    if (S.type === 'kickoff') { let q = T.mate; if (q.off || q === p) q = this.on(T).find(o => !o.gk && o !== p); return this.kick(p, 'pass', { x: q.x, z: q.z, to: q }); }
    if (S.type === 'throwin') { const free = q => min(this.open(q.x, q.z, T.i), 7) - max(0, hypot(q.x - p.x, q.z - p.z) - 7) * .4, c = this.on(T).filter(q => q !== p && !q.gk && hypot(q.x - p.x, q.z - p.z) < 22).sort((a, b) => free(b) - free(a)), q = c[0] || this.on(T).filter(q => q !== p && !q.gk).sort((a, b) => hypot(a.x - p.x, a.z - p.z) - hypot(b.x - p.x, b.z - p.z))[0]; return this.throwTo(p, q); }
    if (S.type === 'corner') { const c = this.on(T).filter(q => q !== p && q.x * s > L - 14 && abs(q.z) < 9), q = c[this.rnd() * c.length | 0]; return this.kick(p, 'long', { x: q ? q.x + s * 1 : (L - 7) * s, z: q ? q.z * .8 : 0, loft: .5, to: q }); }
    if (S.type === 'goalkick') { const here = q => q.off || q === p ? this.on(T).filter(o => o !== p && !o.gk).sort((a, b) => hypot(a.x - q.x, a.z - q.z) - hypot(b.x - q.x, b.z - q.z))[0] : q; if (this.rnd() < .5) { const q = here(T.pl[this.rnd() < .5 ? 2 : 3]); if (this.open(q.x, q.z, T.i) > 9) return this.kick(p, 'pass', { x: q.x, z: q.z, to: q }); } const q = here(T.pl[5 + (this.rnd() * 6 | 0)]); return this.kick(p, 'long', { x: q.x, z: q.z, loft: .62, to: q }); }
    if (this.so) return this.kick(p, 'shot', { x: L, z: this.rnd() < .1 ? this.gauss() * .4 : (this.rnd() < .5 ? -1 : 1) * (2.1 + this.rnd() * .95), y: .25 + this.rnd() * 1.4, pow: .54 + this.rnd() * .18 });
    if (S.type === 'penalty') return this.kick(p, 'shot', { x: L * s, z: (this.rnd() < .5 ? -1 : 1) * (2.2 + this.rnd() * .9), y: .3 + this.rnd() * 1.2, pow: .62 });
    const d = hypot(L * s - S.x, S.z); if (d < 29) return this.kick(p, 'shot', { x: L * s, z: (this.rnd() < .5 ? -1 : 1) * (2 + this.rnd()), y: 1.2 + this.rnd() * .9, pow: .5 + d * .008, curl: this.gauss() }); const o = this.passOptions(p)[0]; if (o) this.aiPass(p, o); else this.kick(p, 'long', { x: S.x + 30 * s, z: 0, loft: .6 });
  }

  // ------------------------------------------------ goalkeeper
  keeper(p) {
    const T = this.teams[p.team], s = T.dir, b = this.ball, gx = -L * s, own = b.owner, D = this.dif_(p); p.look = b; p.ready = false; if (p.act) return;
    if (this.state !== 'play') { if (this.state === 'ready' && this.setup.taker === p) { p.want = 0; return; } if (this.state === 'goal' && p.script) { this.idle(p); return; } const X = gx + s * (this.setup?.type === 'penalty' && this.setup.team !== p.team ? .3 : 2); p.tx = X; p.tz = 0; p.want = .3; p.ready = this.setup?.team !== p.team; return; }
    if (own === p && p.feet) { p.hold = (p.hold || 0) + DT; if (!this.led(p) && p.hold > .35 || p.hold > 4) this.kick(p, 'long', { x: p.x + s * 34, z: p.z * .6 + (this.rnd() - .5) * 24, loft: .6, clear: true }); p.want = .4; p.tx = p.x + s * 4; p.tz = p.z; return; }
    if (own === p) { p.hold = (p.hold || 0) + DT; p.want = 0; p.tx = p.x; p.tz = p.z; p.look = null; const hum = T.human && this.pad[T.i].input && !this.auto; if (p.hold > (hum ? 6 : 1.5 + this.rnd())) { const c = this.passOptions(p).filter(o => o.kind === 'ground' && o.lane > .8 && this.open(o.x, o.z, p.team) > 8)[0]; if (c && this.rnd() < .7) this.aiPass(p, c); else { const q = T.pl[5 + (this.rnd() * 6 | 0)]; this.kick(p, 'long', { x: q.x + s * 5, z: q.z, loft: .62, to: q }); } } return; }
    const bx = (b.x - gx) * s, d = hypot(b.x - gx, b.z);
    // sent off the line with the rush button, or alone against an attacker
    p.rush = !!(T.human && this.pad[T.i].input?.held.rush && own?.team !== p.team && bx < 48 && !(this.passInfo && this.passInfo.team === p.team));
    // shot coming in?
    if (!own && b.lastTeam !== p.team || (!own && this.shotInfo)) {
      const P = this.path, fin = this.shotInfo?.fin, px = p.x; let hit = null; for (let i = 3; i < P.length; i += 3) { if ((P[i] - px) * s <= .15 && (P[i - 3] - px) * s > .15) { hit = [(i / 3) * .05, P[i + 1], P[i + 2]]; break; } }
      const v = hypot(b.vx, b.vz), toGoal = -b.vx * s > 5; let onT = false; if (toGoal) { const tt = bx / max(.1, -b.vx * s), zc = b.z + b.vz * tt; onT = fin ? abs(this.shotInfo.tz) < GW + .3 : abs(zc) < GW + 1.1; }
      if (hit && onT && v > 8) {
        p.react = (p.react || 0) + DT; const dz = hit[2] - p.z, y = hit[1], need = abs(dz), tl = hit[0], rt = (fin ? (.05 + this.shotInfo.read * (.09 + .38 * (ss(10, 21, this.shotInfo.from) - ss(22, 31, this.shotInfo.from) * .8))) : this.shotInfo && this.shotInfo.from < 12.5 ? .11 : .17) / D.gk; p.ready = true; // close shots are read off the run-up
        if (y < (fin ? 2.5 : 3) && p.react > rt && tl < .85) {
          const T1 = need < .75 ? .12 : .20 + (fin ? min(need, 2.3) : need) * .125; // time needed to get there
          if (tl <= T1 + .10 || tl < .16) {
            const facing = s > 0 ? PI / 2 : -PI / 2, left = dz * -s > 0; // keeper faces up the pitch; +local x is left
            if (need < .75) p.act = { name: y > 1.0 ? 'gkcatch' : 'scoop', t: 0, a: y > 1 ? ACT.gkcatch : ACT.scoop, mirror: false, k: { dive: 1, dz, y, z0: p.z, need, T1, sc: 0 }, yaw: facing, done: true, save: true };
            else { const n = y > .95 ? 'divehigh' : 'divelow', reach = clamp((need - .95) / 1.45, .1, 1.12); p.act = { name: n, t: ACT[n].from, a: { ...ACT[n], rate: clamp(.5 / max(.22, tl), .95, 1.7) }, mirror: !left, k: { dive: 1, dz, y, z0: p.z, x0: p.x, need, T1, sc: reach }, yaw: facing, done: true, save: true }; }
            p.react = 0; p.want = 0; return;
          }
        }
        if (fin && p.react < rt) { p.tx = p.x; p.tz = p.z; p.want = .1; return; } if (fin) { p.tx = gx + s * .6; p.tz = clamp(this.shotInfo.tz, -GW, GW) * .8; p.want = 1; return; } // gets back to the line once the bend has been seen
        p.tx = px; p.tz = clamp(hit[2], -GW, GW); p.want = need > .3 ? .55 : .1; return;
      }
      p.react = 0;
      // sweep up / claim
      const claim = p.m[0] < (this.near[1 - p.team]?.mt ?? 9) - .12 && !this.gkStay(p) && v < 24; if (claim) { p.tx = p.m[1]; p.tz = p.m[2]; p.want = 1; return; }
    } else p.react = 0;
    if (p.rush || p.solo > this.t) { if (own) { const lead = min(.45, hypot(own.x - p.x, own.z - p.z) * .05); p.tx = own.x + own.vx * lead - s * .5; p.tz = own.z + own.vz * lead; } else { p.tx = p.m[1]; p.tz = p.m[2]; } if (p.rush) p.tx = s * min(p.tx * s, -L + 32); p.want = 1; p.ready = d < 14 && hypot(b.x - p.x, b.z - p.z) < 3; if (own) this.smother(p, own); return; }
    let out = clamp(bx * .16, 1.0, bx > 45 ? 13 : 6); if (own && own.team !== p.team && bx < 24) { // one on one
      let cover = 0; for (const q of this.on(T)) if (!q.gk && (q.x - gx) * s < bx - .5 && abs(q.z - own.z * .6) < 5) cover++; if (!cover && bx < 20) { out = clamp(bx * .52, 1.5, 9); if (bx < 15 && hypot(b.x - p.x, b.z - p.z) < 5.5 && this.rnd() < .06 * D.gk) p.solo = this.t + 1; } this.smother(p, own);
    }
    const a = atan2(b.z, bx); p.tx = gx + s * out; p.tz = clamp(sin(a) * (out + 1.2), -GW + .3, GW - .3); const dd = hypot(p.tx - p.x, p.tz - p.z); p.want = dd > 6 ? .9 : dd > 1.2 ? .55 : .3; p.ready = bx < 32 && own?.team !== p.team;
  }
  /** dive at an attacker's feet */
  smother(p, o) { const b = this.ball, d = hypot(b.x - p.x, b.z - p.z); if (p.act || d > 2.1 || p.smT > this.t || !this.inBox(p, b.x, b.z) || b.y > .8 || o.act && o.act.t > o.act.a.hit) return; const ux = (b.x + o.vx * .12 - p.x) / d, uz = (b.z + o.vz * .12 - p.z) / d; p.smT = this.t + 1.8; p.vx = ux * 5.4; p.vz = uz * 5.4; const la = atan2(-uz, ux), ra = atan2(uz, -ux), mirror = abs(angd(p.yaw, ra)) < abs(angd(p.yaw, la)); p.act = { name: 'smother', t: ACT.smother.from, a: ACT.smother, mirror, k: { ux, uz }, yaw: mirror ? ra : la, done: true, save: true }; this.emit('slide', { p, keeper: true }); }
  smotherHit(p) { // hands and chest lead; the attacker keeps it only with the ball close and quick feet
    const b = this.ball, A = p.act, o = b.owner; if (A.k.used || A.t > .95 || o === p) return; const hx = p.x + A.k.ux * .75, hz = p.z + A.k.uz * .75, d = hypot(b.x - hx, b.z - hz); if (d > .8 || b.y > 1) { if (o && o.team !== p.team && hypot(o.x - hx, o.z - hz) < .42) { A.k.used = true; if (this.rnd() < .75) this.foul(p, o, { v: 3.5, keeper: true }); } return; }
    A.k.used = true; const v = hypot(b.vx, b.vz), pr = o ? .52 + (hypot(b.x - o.x, b.z - o.z) - .6) * .5 + (p.d.att[3] - o.d.att[4]) * .008 : clamp(.95 - v * .018, .4, .9);
    if (this.rnd() < pr * this.dif_(p).gk) { if (this.shotInfo) { const q = this.shotInfo; if (!q.on) { this.teams[q.p.team].st.target++; q.on = true; } this.teams[p.team].st.saves++; } this.emit('save', { p, v }); b.last = p; b.lastTeam = p.team; this.passInfo = this.shotInfo = this.offs = null; if (o) { o.stun = .35; o.cd = .6; } if (v < 13 || o) { b.owner = p; p.feet = false; p.hold = -1; this.emit('catch', { p }); } else { b.vx *= -.25; b.vz = b.vz * .3 + this.gauss() * 3; b.vy = 1.5; b.free = .2; b.kicker = p; this.pathT = 0; this.emit('parry', { p }); } }
    else if (o && hypot(o.x - hx, o.z - hz) < .75 && this.rnd() < .5) this.foul(p, o, { v: 3.5, keeper: true });
  }
  tryKeeperTouch(p) { // called while the ball is loose
    const b = this.ball, T = this.teams[p.team], s = T.dir; const inBox = (b.x + L * s) * s < BOXX && abs(b.z) < BOXZ; if (!inBox || b.inNet || b.kicker === p && b.free > 0) return false;
    if (b.last && b.last.team === p.team && b.last !== p && this.passInfo && !this.passInfo.clear && b.y < .6) return false; // back pass: use feet
    const v = hypot(b.vx, b.vy, b.vz), D = this.dif_(p); let ok = false, stretch = 0; const A = p.act;
    if (A && A.k.dive && !A.k.used) {
      const near = (b.x - p.x) * s; if (near < .55 && near > -.6) { const el = A.t - A.a.from, dz = b.z - A.k.z0, need = abs(dz), same = need < .8 || sign(dz) === sign(A.k.dz), can = A.k.sc ? .55 + min(1, (el * A.a.rate + .06) / .5) * 2.35 + (this.shotInfo?.from < 12.5 ? .18 : 0) : .95; stretch = need / 2.9; const top = A.k.sc ? 2.55 - need * .12 : 2.5; ok = same && need < can && b.y < top; A.k.used = near < -.2; if (ok) { const pen = this.penalty ? .55 : 1; ok = this.rnd() < clamp((1.10 - stretch * .42 - max(0, v - 21) * .021) * D.gk * (1 + ss(16, 28, this.shotInfo?.from ?? 0) * .3) * (.62 + p.d.att[3] * .0045) * pen, .05, .985); A.k.used = true; } }
    } else if (!A) { const d = hypot(b.x - p.x, b.z - p.z); ok = d < 1.0 && b.y < 2.35 && v < 17; if (ok) { p.act = { name: b.y > 1 ? 'gkcatch' : 'scoop', t: .12, a: b.y > 1 ? ACT.gkcatch : ACT.scoop, mirror: false, k: {}, yaw: p.yaw, done: true }; } }
    if (!A && !ok && (p.rush || p.solo > this.t) && v >= 17 && b.y < 1.9 && hypot(b.x - p.x, b.z - p.z) < .95 && !(p.blockT > this.t)) { p.blockT = this.t + .4; ok = this.rnd() < .6 * D.gk; } // makes the body big
    if (!ok) return false; const shot = this.shotInfo; if (shot) { this.teams[shot.p.team].st.target += shot.on ? 0 : 1; shot.on = true; T.st.saves++; this.emit('save', { p, v }); }
    b.last = p; b.lastTeam = p.team; p.feet = false; this.passInfo = null; this.shotInfo = null; if (v < 15 + this.rnd() * 9 && stretch < .72) { b.owner = p; b.vx = b.vy = b.vz = 0; p.hold = A ? -1.1 : -.2; this.emit('catch', { p }); }
    else { const side = sign(b.z - p.z) || 1; b.vx = s * (1.5 + this.rnd() * 6) * (stretch > .8 ? .1 : 1) - (stretch > .8 ? s * 2.5 : 0); b.vz = side * (4 + this.rnd() * 6); b.vy = 1.5 + this.rnd() * 3; b.free = .22; b.kicker = p; b.sy = 0; this.emit('parry', { p }); this.pathT = 0; }
    return true;
  }

  // ------------------------------------------------ bodies
  move(p) {
    const b = this.ball, A = p.act, me2 = this.led(p), I = this.pad[p.team].input; p.cd -= DT; p.tcd -= DT; p.stun -= DT; if (p.sk && ((p.sk.t += DT) > p.sk.dur || p.sk.kind !== 'knock' && b.owner !== p)) { if (p.sk.o && b.owner === p) p.burst = max(p.burst || 0, this.t + .5); p.sk = null; }
    if (A) {
      const was = A.t; A.t += DT * A.a.rate; const dive = A.k.dive && A.k.sc;
      if (A.name === 'slide') { const f = A.t < .75 ? 1.6 : 9; const v = hypot(p.vx, p.vz), k = v > 0 ? max(0, v - f * DT * (1 + v * .25)) / v : 0; p.vx *= k; p.vz *= k; if (A.t > .1 && A.t < .8 && !A.done && this.state === 'play') this.slideHit(p); }
      else if (A.name === 'fall') { const k = 1 - 3.2 * DT; p.vx *= k; p.vz *= k; }
      else if (A.name === 'smother') { const k = 1 - 2.6 * DT; p.vx *= k; p.vz *= k; if (this.state === 'play') this.smotherHit(p); }
      else if (dive) { // lateral travel follows the clip's root motion
        const f = clamp((A.t) / .86, 0, 1), e = f < 1 ? ss(0, 1, f) * .5 + f * .5 : 1, side = sign(A.k.dz); p.z = A.k.z0 + side * 2.2 * A.k.sc * e; p.vx = p.vz = 0;
      }
      else if (A.k.header && !A.done) { const T = max(DT * 2, (A.a.hit - A.t) / A.a.rate), yx = A.k.at[0] - sin(p.yaw) * .13 - p.x, yz = A.k.at[1] - cos(p.yaw) * .13 - p.z, ex = yx / T - p.vx, ez = yz / T - p.vz, m = min(1, 10 * DT / (hypot(ex, ez) || 1)); p.vx += ex * m; p.vz += ez * m; } // drifts on to the ball
      else { const k = A.name === 'shot' || A.name === 'long' ? 1 - 2.4 * DT : 1 - 1.8 * DT; p.vx *= k; p.vz *= k; if (A.name === 'gkcatch' || A.name === 'scoop') { if (A.k.dz) p.z = lerp(p.z, A.k.z0 + A.k.dz, min(1, DT * 9)); p.vx *= .9; p.vz *= .9; } }
      if (this.state === 'ready' && this.setup.taker === p && A.name !== 'throwin') { const q = clamp((A.t - A.a.from) / (A.a.hit - A.a.from), 0, 1), gx = b.x - sin(A.yaw) * .48, gz = b.z - cos(A.yaw) * .48; p.x = lerp(p.x, gx, q * .35); p.z = lerp(p.z, gz, q * .35); }
      if (A.name !== 'fall' && A.name !== 'slide') p.yaw += clamp(angd(p.yaw, A.yaw), -11 * DT, 11 * DT);
      if (!A.done && was < A.a.hit && A.t >= A.a.hit && A.name !== 'slide') { A.done = true; this.release(p); }
      if (A.done && this.give?.p === p && A.k.give && A.t > A.a.hit + .06) { p.act = null; return; }
      if (A.done && me2 && I && !A.k.header && ['pass', 'shot', 'long'].includes(A.name) && A.t > A.a.hit + .1 && hypot(I.x, I.z) > .3) { p.act = null; return; } // run on straight after the kick
      if (A.t >= A.a.to && p.act === A) { p.act = null; const up = A.name === 'fall' ? .85 : A.name === 'slide' ? .35 : 0; if (up) { p.x += sin(p.yaw) * up; p.z += cos(p.yaw) * up; } if (A.name === 'slide') p.stun = .1; if (A.name.startsWith('dive')) p.act = null; }
      p.x += p.vx * DT; p.z += p.vz * DT; return;
    }
    const mine = me2 && I, has = b.owner === p, load = has ? me2 ? (p.sk ? 1 : p.burst > this.t ? .98 : .9) - (p.jost || 0) * .24 : .93 : 1; p.load = mine ? lerp(p.load ?? load, load, .09) : load; const top = this.top(p) * p.load, me = !mine ? 1 : !has ? 1.35 : p.sk ? 2 : lerp(1.35, .95, ss(4.5, 7.2, hypot(p.vx, p.vz))) * (this.t - (p.gotT ?? -9) < .35 ? 1.3 : 1), dx = p.tx - p.x, dz = p.tz - p.z, d = hypot(dx, dz); let sp = p.stun > 0 ? mine ? p.want * top * .45 : 0 : p.want * top; if (p.jk || !me2 || !I || hypot(I.x, I.z) < .2) sp = min(sp, sqrt(2 * 6.5 * max(0, d - .08))); if (d < .08) sp = 0;
    if (p.want > .9 && hypot(p.vx, p.vz) > 6) p.stam = max(.05, p.stam - DT * .021); else p.stam = min(1, p.stam + DT * (p.want < .5 ? .014 : .005));
    const wx = d > .01 ? dx / d * sp : 0, wz = d > .01 ? dz / d * sp : 0, ex = wx - p.vx, ez = wz - p.vz, e = hypot(ex, ez), v = hypot(p.vx, p.vz), acc = ((sp > v ? lerp(10.5, 4.2, clamp(v / top, 0, 1)) : 11) * (b.owner === p ? .92 : 1) + (hypot(wx, wz) > .5 && v > 1 ? 4.5 * (1 - (wx * p.vx + wz * p.vz) / (hypot(wx, wz) * v)) : 0)) * me, k = e > 0 ? min(1, acc * DT / e) : 0; p.vx += ex * k; p.vz += ez * k; p.x += p.vx * DT; p.z += p.vz * DT;
    p.x = clamp(p.x, -L - 3, L + 3); { const m = this.state === 'dead' && this.next?.tk === p ? 5 : 3; p.z = clamp(p.z, -W - m, W + m); }
    const v2 = hypot(p.vx, p.vz); let ya = p.yaw; if (p.look && v2 < (p.jk ? 5.2 : 3.6)) ya = atan2(p.look.x - p.x, p.look.z - p.z); else if (v2 > .5) ya = atan2(p.vx, p.vz); if (this.state === 'ready' && p === this.setup.taker && p.aim != null) ya = p.aim; const rt = (v2 > 5 ? 7 : 10) * me; p.yaw += clamp(angd(p.yaw, ya), -rt * DT, rt * DT);
  }
  slideHit(p) {
    const b = this.ball, fx = p.x + sin(p.yaw) * .9, fz = p.z + cos(p.yaw) * .9, o = b.owner; let ballHit = hypot(b.x - fx, b.z - fz) < .95 && b.y < .7;
    if (ballHit && !(o && o.gk && o === b.owner && b.y > .3)) { p.act.done = true; b.last = p; b.lastTeam = p.team; b.owner = null; b.free = .2; b.kicker = p; const v = 6 + this.rnd() * 4; b.vx = sin(p.yaw) * v + this.gauss(); b.vz = cos(p.yaw) * v + this.gauss(); b.vy = .8; this.passInfo = this.offs = null; this.pathT = 0; this.emit('tackle', { p, slide: true }); if (o && o.team !== p.team) { o.stun = .6; o.cd = .8; const bh = max(0, cos(angd(o.yaw, p.yaw))), cv = hypot(p.vx - o.vx, p.vz - o.vz); if (this.rnd() < bh * .55 + max(0, cv - 6) * .06) this.foul(p, o, { v: cv, behind: bh, ball: true, slide: true }); else if (this.rnd() < .5) o.act = { name: 'fall', t: 0, a: ACT.fall, mirror: this.rnd() < .5, k: {}, yaw: o.yaw, done: true }; } return; }
    for (const q of this.on(this.opp(p))) if ((!q.act || !['fall', 'slide'].includes(q.act.name) && !q.act.k.dive) && hypot(q.x - fx, q.z - fz) < .55) { p.act.done = true; this.foul(p, q, { v: hypot(p.vx - q.vx, p.vz - q.vz), behind: max(0, cos(angd(q.yaw, p.yaw))), slide: true }); return; }
  }
  moveRef() { const r = this.ref, b = this.ball, a = this.state === 'play'; const s = this.poss ? this.teams[1].dir : this.teams[0].dir; const gx = clamp(b.x - s * 11, -L + 8, L - 8), gz = clamp(b.z * .55 + (b.z > 0 ? -9 : 9), -W + 6, W - 6); if (a && hypot(gx - r.x, gz - r.z) > 4) { r.tx = gx; r.tz = gz; } else if (!a && !(r.go && this.state === 'dead')) { r.tx = r.x; r.tz = r.z; r.go = false; } if (r.sig) r.sig.t += DT; const d = hypot(r.tx - r.x, r.tz - r.z), sp = min(r.go ? 6.4 : d > 12 ? 6.6 : d > 5 ? 4.4 : 1.8, sqrt(9 * max(0, d - .1))), ex = (d > .1 ? (r.tx - r.x) / d * sp : 0) - r.vx, ez = (d > .1 ? (r.tz - r.z) / d * sp : 0) - r.vz, e = hypot(ex, ez), k = e > 0 ? min(1, 6 * DT / e) : 0; r.vx += ex * k; r.vz += ez * k; r.x += r.vx * DT; r.z += r.vz * DT; const v = hypot(r.vx, r.vz), f = r.face && !a ? r.face : b, y = v > 2.4 ? atan2(r.vx, r.vz) : atan2(f.x - r.x, f.z - r.z); r.yaw += clamp(angd(r.yaw, y), -6 * DT, 6 * DT); if (r.act) { r.act.t += DT * r.act.a.rate; if (r.act.t > r.act.a.to) r.act = null; } }
  /** shoulder to shoulder: how much the nearest opponent is in the way of the player you control, 0..1 */
  jostle() { for (const { ctrl: p } of this.pad) { if (!p) continue; let j = 0; if (this.ball.owner === p && this.state === 'play') for (const o of this.on(this.opp(p))) { const dx = o.x - p.x, dz = o.z - p.z, d = hypot(dx, dz), v = hypot(p.vx, p.vz); if (d < 1.15 && v > 1 && !(o.stun > 0)) j = max(j, ss(1.15, .7, d) * clamp(.45 + (dx * p.vx + dz * p.vz) / (d * v || 1) * .8, 0, 1)); } p.jost = lerp(p.jost || 0, j, j > (p.jost || 0) ? .3 : .06); } }
  separate() {
    const A = this.pl, n = A.length; for (let i = 0; i < n; i++) { const p = A[i]; if (p.off) continue; for (let j = i + 1; j < n; j++) { const q = A[j]; if (q.off) continue; const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz, m = this.state === 'goal' || this.state === 'fulltime' ? .54 : p.team === q.team ? .8 : .62; if (d2 < m * m && d2 > 1e-6) { const d = sqrt(d2), k = (m - d) * .28 / d, a = p.act && (p.act.name === 'slide' || p.act.k.dive) || this.state === 'ready' && this.setup?.taker === p ? 0 : 1, c = q.act && (q.act.name === 'slide' || q.act.k.dive) || this.state === 'ready' && this.setup?.taker === q ? 0 : 1; p.x -= dx * k * a; p.z -= dz * k * a; q.x += dx * k * c; q.z += dz * k * c; } } const r = this.ref, dx = r.x - p.x, dz = r.z - p.z, d = hypot(dx, dz); if (d < 1 && d > .01) { r.x += dx / d * .03; r.z += dz / d * .03; } }
  }

  // ------------------------------------------------ ball possession
  gain(p) {
    const b = this.ball; if (this.offside(p)) return; p.feet = p.gk && !this.inBox(p, b.x, b.z);
    this.settle(p);
    if (p.team === b.lastTeam && b.last && b.last !== p) p.assistFrom = b.last; else if (p.team !== b.lastTeam) p.assistFrom = null;
    p.burst = this.passInfo?.to === p ? this.passInfo.spot ? this.t + 1.3 : this.passInfo.own ? this.t + .5 : 0 : 0; b.owner = p; b.touchId = (b.touchId || 0) + 1; b.prevTouch = b.last; b.last = p; b.lastTeam = p.team; this.passInfo = null; this.shotInfo = null; p.touch = 0; p.gotT = this.t; p.fall = 0; p.trap = b.y > .32 ? { t: this.t, h: b.y > 1.02 ? 'chest' : b.y > .62 ? 'thigh' : 'foot' } : null; p.hold = 0; p.think = .12 + this.rnd() * .15; p.dd = null; b.sy = 0; this.emit('touch', { p });
  }
  /** note who is beyond both the ball and the second-last opponent, in the opponents' half, as this ball is played */
  flag(p, set) {
    const T = this.teams[p.team], s = T.dir; this.offs = null; if (set && set !== 'freekick' && set !== 'penalty') return; // no offside from kick-offs, throw-ins, corners or goal kicks
    const line = max(this.on(this.opp(p)).map(q => q.x * s).sort((a, b) => b - a)[1] ?? 0, this.ball.x * s, 0), m = new Map(); for (const q of this.on(T)) if (q !== p && q.x * s > line + .05) m.set(q.id, { by: q.x * s - line, line: line * s }); if (m.size) this.offs = { team: T.i, m };
  }
  /** called when p plays the ball: whistle if p was offside when it was last played by a team-mate */
  offside(p) {
    const o = this.offs; if (!o || this.state !== 'play') return false; const f = o.team === p.team && o.m.get(p.id); this.offs = null; if (!f) return false;
    this.teams[p.team].st.offside++; this.emit('whistle', { kind: 'offside' }); this.emit('offside', { p, by: f.by, line: f.line }); this.passInfo = this.shotInfo = null; this.stop('freekick', 1 - p.team, clamp(p.x, -L + 2, L - 2), p.z, 1.6); this.ref.sig = { kind: 'indirect', t: 0 }; return true;
  }
  settle(p) { const l = this.lp; if (l && p !== l.from) { if (l.team === p.team) this.teams[p.team].st.passOk++; this.lp = null; } }
  possess() {
    const b = this.ball, o = b.owner; b.free -= DT;
    if (this.state === 'dead' && this.next.got != null) { const p = this.next.tk, t = this.next.got, low = !p.carry, f = low ? .45 : .36; if (t > .12) { const k = low ? .3 : .22; b.x = lerp(b.x, p.x + sin(p.yaw) * f, k); b.z = lerp(b.z, p.z + cos(p.yaw) * f, k); b.y = lerp(b.y, low ? .5 : 1.16 * p.d.h / 1.8, .16); } b.vx = b.vy = b.vz = 0; return; }
    if (this.state === 'ready') { const S = this.setup, t = S.taker; if (S.type === 'throwin') this.inHands(t, 'throwin', t.act ? t.act.t : ACT.throwin.from, min(1, .12 + this.stT * 1.2)); else { b.x = S.x; b.z = S.z; b.y = R; if (S.type === 'kickoff') { S.ang ??= t.yaw; if (!t.act) S.ang += clamp(angd(S.ang, t.yaw), -9 * DT, 9 * DT); b.x = t.x + sin(S.ang) * .55; b.z = t.z + cos(S.ang) * .55; } } b.vx = b.vy = b.vz = 0; return; }
    if (this.state !== 'play' && !(this.so && o)) return; if (this.so && !o) return this.soTouch();
    if (o) {
      if (o.gk && !o.feet) { b.vx = o.vx; b.vz = o.vz; b.vy = 0; const A = o.act; if (A && A.name === 'smother') { b.x = lerp(b.x, o.x + A.k.ux * .7, .3); b.z = lerp(b.z, o.z + A.k.uz * .7, .3); b.y = lerp(b.y, .22, .3); } else if (A && A.name.startsWith('dive')) { const f = clamp(A.t / .86, 0, 1), sd = A.mirror ? -1 : 1, s = this.teams[o.team].dir; b.x = lerp(b.x, o.x + s * .25, .2); b.z = lerp(b.z, o.z + sign(A.k.dz) * .75 * (A.t > 1.5 ? .2 : 1), .25); b.y = lerp(b.y, A.t > 1.5 ? 1.0 : A.t > .7 ? .25 : b.y, .15); } else if (A && (A.name === 'bowl' || A.name === 'roll')) this.inHands(o, A.name, A.t, A.t < .12 ? .35 : 1); else if (A && (A.name === 'long' || A.name === 'pass')) { b.y = lerp(b.y, .3, .25); b.x = lerp(b.x, o.x + sin(o.yaw) * .55, .4); b.z = lerp(b.z, o.z + cos(o.yaw) * .55, .4); } else { b.x = lerp(b.x, o.x + sin(o.yaw) * .36, .3); b.z = lerp(b.z, o.z + cos(o.yaw) * .36, .3); b.y = lerp(b.y, 1.12, .2); } return; }
      // dribble: the ball is pushed ahead once per stride
      const v = hypot(o.vx, o.vz), sk = o.sk, cut = sk && sk.t > (sk.kind === 'drag' ? .06 : .1), head = cut ? atan2(sk.dx, sk.dz) : v > .6 && !o.act ? atan2(o.vx, o.vz) : o.yaw, ph = (this.t * (1.1 + v * .16)) % 1; if (o.ballA == null || o.ballOf !== b.touchId) { o.ballOf = b.touchId; o.ballA = atan2(b.x - o.x, b.z - o.z); o.ballR = clamp(hypot(b.x - o.x, b.z - o.z), .3, 1); }
      const da = angd(o.ballA, head), turn = (12.5 - v * .55) * (.8 + o.d.att[4] * .0025) * (cut ? 1.7 : 1) * (v > 5.7 && !sk && o.pu > .12 && o.pu < .72 ? .3 : 1); o.ballA += clamp(da * 13, -turn, turn) * DT; // the foot drags the ball round; the faster the run, the wider it swings
      const run = sk || o.act ? 0 : ss(5.7, 6.9, v) * ss(.3, .8, this.t - (o.gotT ?? -9)); if (run <= 0) o.pu = 1; else if ((o.pu = (o.pu ?? 1) + DT / (o.pd || .7)) >= 1) { // at a sprint the ball is knocked on and run after, a touch every few strides. Better dribblers keep it closer
        const loose = (1.02 - (o.d.att[4] - 70) * .011) * (.8 + this.rnd() * .45) * (o.burst > this.t ? .7 : 1); o.pu = 0; o.pd = .52 + loose * .22; o.pl = min(loose, max(.1, room(o.x, o.z, sin(head), cos(head)) - 1.2)); this.emit('dribble', { p: o, v }); }
      const push = run * (o.pl || 0) * 3.2 * o.pu * (1 - o.pu) * (1.25 - .5 * o.pu); const want = run > 0 ? lerp(.6 + .3 * sin(ph * PI), .62 + push, run) + min(.3, abs(da) * v * .03) + (o.touch || 0) : sk ? .46 : v < 1 ? .44 : .48 + (v * (this.led(o) ? lerp(.06, .092, ss(5.3, 7.4, v)) : .075)) * sin(ph * PI) + min(.35, abs(da) * v * .035) + (o.touch || 0); o.touch = (o.touch || 0) * .955; o.ballR += (want - o.ballR) * (o.act ? .3 : this.t - (o.gotT ?? -9) < .3 ? .12 : .22); const side = v < 1 ? .1 : sin(this.t * 7) * .07, sa = sin(o.ballA), ca = cos(o.ballA), nx = o.x + sa * o.ballR + ca * side, nz = o.z + ca * o.ballR - sa * side; b.vx = (nx - b.x) / DT; b.vz = (nz - b.z) / DT; b.vy = 0; { const fresh = this.t - (o.gotT ?? -9) < .5, k = fresh ? .45 : 1, cx = o.vx * DT, cz = o.vz * DT, ex = (nx - b.x) * k - cx, ez = (nz - b.z) * k - cz, m = fresh ? min(1, 7 * DT / (hypot(ex, ez) || 1)) : 1; b.x += cx + ex * m; b.z += cz + ez * m; } if (b.y > R) { o.fall = (o.fall || 0) - G * DT; b.y = max(R, b.y + (o.trap && this.t - o.trap.t < .1 ? 0 : o.fall * DT)); } else o.fall = 0; return; // drops from the chest or thigh to the feet
    }
    // keepers first, then the closest outfield player
    for (const T of this.teams) { const g = T.pl[0]; if (!g.off && this.tryKeeperTouch(g)) return; }
    let best = null, bd = 9; const v = hypot(b.vx, b.vz);
    for (const p of this.pl) {
      if (p.off || p.act && p.act.name !== 'gkcatch' || b.thrower === p && b.last === p || p.stun > 0 || p.fooled > this.t && this.passInfo?.own || p.cd > 0 && b.kicker === p || b.kicker === p && b.free > 0 || p === this.passInfo?.to && b.x * this.teams[p.team].dir < this.passInfo.ahead && this.t - this.passInfo.t < 3) continue; if (b.y > (p.team === b.lastTeam ? this.cap(p) : 1.25)) continue; const d = hypot(b.x - p.x, b.z - p.z), fresh = this.passInfo && this.passInfo.team !== p.team ? clamp((this.t - this.passInfo.t) / .45, .3, 1) : this.shotInfo && this.shotInfo.p.team !== p.team ? .62 : 1, r = ((p === this.passInfo?.to ? .95 : .78) + (p.gk ? .1 : 0)) * fresh; if (d < r && d < bd) { bd = d; best = p; }
    }
    if (!best) return; const p = best, rel = hypot(b.vx - p.vx, b.vz - p.vz), shot = this.shotInfo && this.shotInfo.p.team !== p.team;
    if (p.team === b.lastTeam && !this.shotInfo && (b.kicker !== p || this.passInfo?.own)) { // a team-mate's ball is always taken; pace, height and pressure only make the first touch heavier
      this.gain(p); if (b.owner === p) p.touch = clamp((rel - 9) * .03 + (b.y > .6 ? .1 : 0) + ss(2.5, 1, this.open(p.x, p.z, p.team)) * .12 - (p.d.att[4] - 75) * .006, 0, .45) * (.6 + this.rnd() * .6); return;
    }
    if (rel > 17 || shot && rel > 11) { // deflection or block
      if (b.free > -.02 && b.kicker?.team === p.team || p.blockT > this.t) return; p.blockT = this.t + .4; if (this.rnd() < (shot ? .62 : .5)) { const k = .25 + this.rnd() * .25, a = this.gauss() * .9, c = cos(a), n = sin(a), vx = b.vx, vz = b.vz; b.vx = -(vx * c - vz * n) * k; b.vz = -(vx * n + vz * c) * k; b.vy = 1 + this.rnd() * 4; b.last = p; b.lastTeam = p.team; b.free = .1; b.kicker = p; b.sy = 0; if (shot) this.shotInfo = null; this.passInfo = null; this.pathT = 0; this.emit('block', { p }); } return;
    }
    const ctl = .94 - max(0, rel - 9) * .045 - (p.team !== b.lastTeam ? .12 : 0) - (b.y > .6 ? .08 : 0) + (p.d.att[4] - 75) * .003; if (p.trapT > this.t) return; if (this.rnd() < ctl) this.gain(p); else { p.trapT = this.t + .3; b.vx = b.vx * .25 + p.vx * .6 + this.gauss(); b.vz = b.vz * .25 + p.vz * .6 + this.gauss(); b.vy = min(2, abs(b.vy) * .3); b.last = p; b.lastTeam = p.team; this.passInfo = null; this.pathT = 0; this.emit('touch', { p }); }
  }
  /** put the ball where the throwing hands are */
  inHands(p, kind, t, k = 1) { const b = this.ball, h = p.d.h / 1.8, [l, y, f] = ballAt(kind, t), s = sin(p.yaw), c = cos(p.yaw); b.x = lerp(b.x, p.x + (c * l + s * f) * h, k); b.y = lerp(b.y, y * h, k); b.z = lerp(b.z, p.z + (c * f - s * l) * h, k); }

  // ------------------------------------------------ physics
  physics() {
    const b = this.ball; if (b.owner || this.state === 'ready' || this.state === 'dead' && this.next.got != null) return; if (this.state === 'dead' && this.next.type === 'throwin' && b.y < .6 && abs(b.z) > W + .4) { const k = 1 - 7 * DT; b.vx *= k; b.vz *= k; } const px = b.x, pz = b.z; const v = hypot(b.vx, b.vy, b.vz);
    if (b.y <= R + .005 && abs(b.vy) < .5) { const h = hypot(b.vx, b.vz), k = h > 0 ? max(0, h - (roll(h) + DRAG * h * h + (b.inNet ? 9 : 0)) * DT) / h : 0; b.vx *= k; b.vz *= k; b.vy = 0; b.y = R; }
    else { b.vx += (-DRAG * v * b.vx + b.sy * b.vz * .0045) * DT; b.vz += (-DRAG * v * b.vz - b.sy * b.vx * .0045) * DT; b.vy -= (G + DRAG * v * b.vy) * DT; }
    b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT; b.sy *= .995;
    if (b.y < R) { b.y = R; if (b.vy < -1.2) { this.emit('bounce', { v: -b.vy }); const g = b.back ? .55 : .88; b.vy *= b.back ? -.5 : -.58; b.vx *= g; b.vz *= g; b.sy *= .5; b.back = false; } else b.vy = 0; }
    // goal frame
    const ax = abs(b.x), sd = sign(b.x), pr = .06 + R; if (ax > L - .4 && ax < L + .4 && !b.inNet) {
      for (const zp of [-GW - .06, GW + .06]) { const dx = b.x - L * sd, dz = b.z - zp, d = hypot(dx, dz); if (d < pr && b.y < GH + .1) { const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz; if (vn < 0) { b.vx -= 1.62 * vn * nx; b.vz -= 1.62 * vn * nz; b.x = L * sd + nx * pr; b.z = zp + nz * pr; this.emit('post', { v: -vn }); this.pathT = 0; } } }
      if (abs(b.z) < GW + .1) { const dx = b.x - L * sd, dy = b.y - GH - .06, d = hypot(dx, dy); if (d < pr) { const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.62 * vn * nx; b.vy -= 1.62 * vn * ny; b.x = L * sd + nx * pr; b.y = GH + .06 + ny * pr; this.emit('post', { v: -vn }); this.pathT = 0; } } }
    }
    // net
    const depth = y => NET - max(0, y / GH) * .9; if (b.inNet) { const s = b.inNet, d = (b.x - L * s) * s, D = depth(b.y) - R; if (d > D) { const vn = b.vx * s; if (vn > 1.5) this.emit('net', { v: vn, y: b.y, side: s, face: 'back' }); b.x = (L + D * s * s) * s; b.vx = -abs(b.vx) * .12 * s; b.vz *= .5; b.vy *= .5; } if (d < R) { b.x = (L + R) * s; b.vx = abs(b.vx) * .2 * s; } if (abs(b.z) > GW - R) { if (abs(b.vz) > 1.5) this.emit('net', { v: abs(b.vz), y: b.y, side: s, face: 'side' }); b.z = sign(b.z) * (GW - R); b.vz *= -.15; } if (b.y > GH - R) { b.y = GH - R; b.vy = -abs(b.vy) * .2; } }
    else if (ax > L + .3 && !(abs(px) <= L + R && abs(b.z) < GW) && ax < L + NET + .2 && abs(b.z) < GW + .2 && b.y < GH) { // hits the outside of the net
      if (abs(pz) >= GW) { b.z = sign(pz) * (GW + .2); b.vz *= -.15; b.vx *= .5; } else if (b.y < GH) { b.y = GH + .02; b.vy = abs(b.vy) * .2; b.vx *= .5; b.vz *= .5; } this.emit('net', { v: 4, y: b.y, side: sd, face: 'side' });
    }
    if (ax > L + 5.6) { b.x = sd * (L + 5.6); b.vx *= -.35; b.vz *= .7; } if (abs(b.z) > W + 5.3 && b.y < 1.1) { b.z = sign(b.z) * (W + 5.3); b.vz *= -.35; b.vx *= .7; }
  }
  /** goals, corners, goal kicks and throw-ins. A throw-in itself is in play once it comes over the line */
  rules() {
    if (this.so) return this.soRules(); const b = this.ball, s = sign(b.x), T0 = this.teams[b.lastTeam]; if (abs(b.x) > L + R && !b.inNet) {
      if (abs(b.z) < GW && b.y < GH) { b.inNet = s; const T = this.teams.find(t => t.dir === s); T.score++; if (this.shotInfo && !this.shotInfo.on) { this.teams[this.shotInfo.p.team].st.target++; } const og = b.last.team !== T.i; let sc = b.last; const si = this.shotInfo; if (og && si && si.p.team === T.i) sc = si.p; const own = sc.team !== T.i; if (!si && !own) { T.st.shots++; T.st.target++; } const g = { team: T.i, p: sc, own, min: Math.floor(this.clock / 60) + 1, assist: !own && sc.assistFrom !== sc ? sc.assistFrom : null }; this.goals.push(g); this.state = 'goal'; this.stT = 0; this.cancelCharge(); this.passInfo = this.shotInfo = null; this.emit('goal', g); this.emit('whistle', { kind: 'goal' }); this.kickoffTeam = 1 - T.i; return; }
      if (this.shotInfo && abs(b.z) < 9 && b.y < 6) this.emit('miss', { p: this.shotInfo.p, close: abs(abs(b.z) - GW) < 1.6 || b.y - GH < 1.2 }); const def = this.teams.find(t => t.dir === -s); this.shotInfo = null; if (b.lastTeam === def.i) { const A = this.teams[1 - def.i]; A.st.corners++; this.stop('corner', A.i, (L - .3) * s, (W - .3) * (sign(b.z) || 1), 1.6); } else this.stop('goalkick', def.i, (L - 5.5) * s, 5 * (sign(b.z) || 1), 1.7); this.emit('out');
    } else if (abs(b.z) < W) b.coming = 0; else if (abs(b.z) > W + R && !(b.coming > this.t)) {  this.shotInfo = null; this.stop('throwin', 1 - b.lastTeam, clamp(b.x, -L + 1, L - 1), (W + .1) * sign(b.z), .75); this.emit('out'); }
    if (this.shotInfo && (this.t - this.shotInfo.t > 2.5)) this.shotInfo = null; this.penalty = this.shotInfo && this.shotInfo.pen;
  }
}
