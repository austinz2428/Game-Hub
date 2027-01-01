// Two people in one match, each on their own computer. Both computers play the whole match, and because the simulation
// gives the same answer everywhere, all they have to tell each other is what each person did: where the stick was and
// which buttons were down, for every step. A step is played once both halves of it are there.
//
// What you do counts a few steps later than you do it, so that it has reached your friend by the time it's needed. The
// one who made the link measures the line and picks that delay for both, so it's the same for both.
import { MatchLog, isStep, played, small, unfold } from '../../../shared/log.js';
import { DT } from './sim.js';

const STEP = DT * 1000, LEAST = 2, MOST = 18, CHECK = 120; // ms in a step, the delay in steps, and how often the two matches are compared
const DEAF = 12; // steps after a scene in which buttons do nothing: they were pressed before the whistle
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A number that is only the same when two matches are. */
export function stamp(m) {
  let h = m.seed | 0; const add = (v) => { h = Math.imul(h ^ (v * 1e6 | 0), 16777619); };
  for (const p of m.pl) { add(p.x); add(p.z); add(p.stam); } add(m.ball.x); add(m.ball.y); add(m.ball.z); add(m.clock); return h;
}
/** A formation as it looks after a trip over the line. */
export const sent = (slots) => JSON.parse(JSON.stringify(slots));

export class Duel {
  /** seat: 0 or 1, the team you play. send(m): gives a message its chance to arrive. shape(side, slots): makes a formation that came in fit to use */
  constructor({ seat, send, shape = (_, s) => s, now = () => performance.now() }) {
    Object.assign(this, { seat, send, shape, now }); this.steps = [[], []]; this.shapes = []; // everything both did since kick-off, which brings a friend back who reloaded the page
    this.f = 0; this.since = 0; this.ack = 0; this.delay = 4; this.more = 0; this.lead = 0; this.trips = []; this.sentAt = -1e9; this.heardAt = -1e9; this.theirs = null; this.stuck = 0; this.late = 0; this.was = 0; this.split = false; this.stamps = new Map(); this.next = now(); this.calm = now(); this.fresh = false;
  }
  made(i) { return this.steps[i].length / 3; }
  get got() { return this.made(1 - this.seat); }

  /** keep what you do flowing, up to the delay ahead of the match. take(): the buttons now, each press once */
  feed(take) { while (this.made(this.seat) < this.f + this.delay) { this.steps[this.seat].push(...small(take())); this.fresh = true; } }
  /** your new formation, from the next step you send on */
  reshape(slots) { const at = this.made(this.seat); this.shapes = this.shapes.filter(s => s[0] !== this.seat || s[1] !== at); this.shapes.push([this.seat, at, sent(slots)]); }
  get ready() { return Math.min(this.made(0), this.made(1)) > this.f; }

  /** one step of the match m. false: your friend's half of it hasn't come yet */
  step(m) {
    if (m.onlooking) { this.since = 0; m.step(null); return true; }
    if (!this.ready) return false; const i = this.f * 3;
    for (const [side, at, slots] of this.shapes) if (at === this.f) m.setShape(side, this.shape(side, slots));
    const pair = this.steps.map(s => { const q = played(s[i], s[i + 1], s[i + 2]); return this.since < DEAF ? { ...q, hit: {} } : q; });
    this.f++; this.since++; m.step(pair); if (this.f % CHECK === 0) this.compare(this.f, stamp(m)); return true;
  }
  /** mine or theirs, whichever comes second finds out whether the two matches are still one */
  compare(f, h, far) { const k = f + (far ? 'far' : 'near'), other = this.stamps.get(f + (far ? 'near' : 'far')); this.stamps.set(k, h); if (!far) this.last = [f, h]; if (other !== undefined && other !== h) this.split = true; if (this.stamps.size > 24) this.stamps.delete(this.stamps.keys().next().value); }

  /** once for every picture. held: the match stood still for want of your friend's steps */
  beat(held) {
    const t = this.now(); if (held && this.f > 30 && this.since > 30) this.late++; this.stuck = held ? this.stuck || t : 0; if (this.seat === 0) this.tune(t);
    if (!this.fresh && t - this.sentAt < 50) return; this.fresh = false; this.sentAt = t; this.send(this.packet(t));
  }
  /** everything your friend hasn't said they have yet, and how the line is doing */
  packet(t = this.now()) {
    const from = this.ack, mine = this.steps[this.seat], to = Math.min(mine.length / 3, from + 240);
    return { t: 'i', from, d: mine.slice(from * 3, to * 3), sh: this.shapes.filter(s => s[0] === this.seat && s[1] >= from && s[1] < to).map(s => s.slice(1)), ack: this.got, adv: this.got - this.f, s: Math.round(t * 10) / 10, e: this.theirs === null ? null : Math.round((this.theirs + t - this.heardAt) * 10) / 10, late: this.late, c: this.last, ...(this.seat === 0 && { dl: this.delay }) };
  }
  hear(m) {
    const t = this.now(), far = 1 - this.seat, list = this.steps[far]; if (!Number.isInteger(m.from) || !Array.isArray(m.d) || m.from > this.got) return;
    for (let i = (this.got - m.from) * 3; i + 2 < m.d.length; i += 3) { const at = m.from + i / 3, [a, b, k] = [m.d[i], m.d[i + 1], m.d[i + 2]]; if (!isStep(a, b, k)) return; for (const s of m.sh || []) if (s[0] === at && Array.isArray(s[1])) this.shapes.push([far, at, s[1]]); list.push(a, b, k); }
    if (Number.isInteger(m.ack)) this.ack = clamp(m.ack, this.ack, this.made(this.seat)); this.theirs = Number.isFinite(m.s) ? m.s : null; this.heardAt = t;
    if (Number.isFinite(m.e)) { this.trips.push(t - m.e); if (this.trips.length > 90) this.trips.shift(); }
    if (Number.isFinite(m.adv) && !this.stuck) this.lead += ((m.adv - (this.got - this.f)) / 2 - this.lead) * .06; if (Number.isInteger(m.late)) this.farLate = m.late; if (this.seat === 1 && Number.isInteger(m.dl)) this.delay = clamp(m.dl, LEAST, MOST); if (Array.isArray(m.c)) this.compare(m.c[0], m.c[1], true);
  }
  /** how fast to play: whoever is ahead goes a little slower, so that neither has to stop for the other */
  get pace() { return 1 - clamp(this.lead * .01, -.02, .02); }
  /** pick the delay: the usual time a message takes, and some room, which grows when steps come too late */
  tune(t) {
    if (t < this.next || this.trips.length < 12) return; this.next = t + 1000; const late = this.late + (this.farLate || 0), missed = late - this.was; this.was = late;
    if (missed > 1) { this.more = Math.min(6, this.more + 1); this.calm = t; } else if (t - this.calm > 20000 && this.more) { this.more--; this.calm = t; }
    const trip = [...this.trips].sort((a, b) => a - b)[this.trips.length * .9 | 0], want = clamp(Math.ceil(trip / 2 / STEP + 1.6) + this.more, LEAST, MOST); if (want > this.delay || want < this.delay - 1) this.delay = want;
  }
  /** seconds the match has stood still for now */
  get waiting() { return this.stuck ? (this.now() - this.stuck) / 1000 : 0; }

  // ---------------------------------------------------------------- a friend who reloaded the page
  /** everything so far, packed */
  save() { return JSON.stringify({ steps: this.steps.map(s => { const l = new MatchLog(); for (let i = 0; i < s.length; i += 3) l.add(s[i], s[i + 1], s[i + 2]); return String(l); }), shapes: this.shapes }); }
  load(text) { const { steps, shapes } = JSON.parse(text); this.steps = steps.map(unfold); this.shapes = shapes; this.ack = this.made(this.seat); }
  /** play on towards now without showing it, for about ms. Returns whether it got there */
  rush(m, ms) { const end = this.now() + ms; while (this.now() < end) { if (m.mark) { if (!this.ready) return true; m.carryOn(); this.since = 0; } if (m.state === 'fulltime' || !this.step(m)) return true; m.ev.length = 0; } return false; }
}
