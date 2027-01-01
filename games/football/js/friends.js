// The match you play with a friend: the link, the lobby where you both pick a team, and everything you tell each other
// that isn't a step of play (see duel.js for those). Whoever made the link is at home and keeps the lobby; what they
// send is what counts.
import { called, capital, cleanName, clearLink, hopeless, invited, isCode, linkFor, memory, open, random, saying } from '../../../site/friend.js';
import { Duel, sent } from './duel.js'; import { TEAMS, shapeOf } from './teams.js';
const IDS = Object.keys(TEAMS), isTeam = id => typeof id === 'string' && Object.hasOwn(TEAMS, id), HALVES = [120, 240, 360, 600], PIECE = 12000; // the longest message the line takes at once, with room to spare
const store = memory('matchday-friend');

export class Friends {
  /** club, name, half, replays: what you'd like. cb: {lobby() paint it, start(setup, saved), line() the connection changed, left(over) your friend has gone, pause(), skip(), half()} */
  constructor({ seat, code, old = {}, club, name, half, replays, shape }, cb) {
    Object.assign(this, { seat, code, cb, shape, replays, club, name: old.name ?? name, friend: old.friend || '', id: old.id || random(12), up: false, state: seat ? 'Finding your friend' : 'Setting up your link', dead: false, setup: null, duel: null, paused: [false, false], skips: [0, 0], halves: [0, 0], parts: [], room: { home: seat ? null : club, away: seat ? club : null, half, ready: [false, false] } }); this.keep();
    this.line = open('matchday', code, seat, this.id, { up: () => this.hello(), down: () => this.drop(), status: k => this.told(k), message: m => { try { this.hear(m); } catch (e) { console.warn('Ignored a message:', e); } } }, { fast: true });
  }
  keep() { store.set({ seat: this.seat, code: this.code, id: this.id, name: this.name, friend: this.friend }); }
  get link() { return linkFor(this.code); }
  get them() { return called(this.friend); } get Them() { return capital(this.them); }
  get far() { return 1 - this.seat; }
  get on() { return !!this.setup && !this.setup.done; } // a match is being played

  // ---------------------------------------------------------------- the line
  hello() { this.line.send({ t: 'hello', name: cleanName(this.name), club: this.club, build: BUILD, match: this.on ? this.setup.seed : null, replays: !!this.replays(), ...(this.on && { paused: this.paused[this.seat], skip: this.skips[this.seat], half: this.halves[this.seat] }) }); }
  drop() { this.up = false; this.paused[this.far] = false; this.state = this.friend ? `Reconnecting to ${this.them}` : this.seat ? 'Finding your friend' : 'Waiting for your friend to join'; this.room.ready = [false, false]; this.cb.line(); }
  told(kind) { this.state = saying(kind, this.friend && this.them); this.dead = hopeless(kind); if (this.line) this.cb.line(); }
  leave() { this.line.send({ t: 'bye' }); this.stop(); }
  stop() { this.line.stop(); forget(); this.gone = true; }

  hear(m) {
    const { seat, far, room } = this; if (this.gone) return; if (m.t === 'i') { if (this.setup && m.m === this.setup.seed) this.duel.hear(m); return; }
    if (m.t === 'hello') {
      if (m.build !== BUILD) { this.state = 'One of you has an older version of the game. Both reload the page to play'; this.dead = true; this.line.stop(); this.cb.line(); return; }
      const back = this.friend; this.friend = cleanName(m.name); this.up = true; this.farReplays = m.replays; this.keep(); if (!seat) { if (!back || !room.away) room.away = this.free(m.club, room.home); this.tell(); }
      if (this.on && m.match === this.setup.seed) { this.paused[far] = !!m.paused; this.skips[far] = m.skip; this.halves[far] = m.half; } else if (this.on && (!seat || m.match === null)) this.resend(); this.cb.line(); return;
    }
    if (m.t === 'bye') { if (!this.on && !seat) { this.up = false; this.friend = ''; room.away = null; room.ready = [false, false]; this.state = 'Waiting for your friend to join'; this.keep(); this.cb.left(false); } else { this.stop(); this.cb.left(true); } return; }
    if (!this.up) return;
    if (m.t === 'name') { this.friend = cleanName(m.name); this.keep(); this.cb.lobby(); }
    else if (m.t === 'room' && seat && isTeam(m.home) && isTeam(m.away) && HALVES.includes(m.half)) { this.room = { home: m.home, away: m.away, half: m.half, ready: [!!m.ready?.[0], !!m.ready?.[1]] }; this.club = m.away; this.cb.lobby(); }
    else if (m.t === 'pick' && !seat && isTeam(m.id)) { room.away = this.free(m.id, room.home); room.ready[1] = false; this.tell(); this.cb.lobby(); }
    else if (m.t === 'ready' && !seat) { room.ready[1] = m.away === room.away && m.half === room.half; this.farShape = m.shape; this.tell(); this.cb.lobby(); this.tryStart(); }
    else if (m.t === 'start' && seat) this.begin(m.setup);
    else if (m.t === 'part' && Number.isInteger(m.k) && typeof m.text === 'string') { if (m.k === 0) this.parts = []; this.parts[m.k] = m.text; if (this.parts.length === m.of && !this.parts.includes(undefined)) { const { setup, steps, paused, halves } = JSON.parse(this.parts.join('')); this.parts = []; this.begin(setup, steps); this.paused[far] = paused; this.halves = halves; this.cb.pause(); } }
    else if (m.t === 'pause') { this.paused[far] = !!m.on; this.cb.pause(); }
    else if (m.t === 'skip' && Number.isInteger(m.at)) { this.skips[far] = m.at; this.cb.skip(); }
    else if (m.t === 'half' && Number.isInteger(m.half)) { this.halves[far] = m.half; this.cb.half(); }
  }

  // ---------------------------------------------------------------- the lobby
  /** a team for the visitors: the one they asked for, unless it's the home team */
  free(id, taken) { return isTeam(id) && id !== taken ? id : IDS[(IDS.indexOf(taken) + 1) % IDS.length]; }
  /** the team one along from yours, past your friend's */
  next(d) { const r = this.room, other = this.friend ? this.seat ? r.home : r.away : null; let i = IDS.indexOf(this.club); do i = (i + d + IDS.length) % IDS.length; while (IDS[i] === other); return IDS[i]; }
  tell() { const { home, away, half, ready } = this.room; this.line.send({ t: 'room', home, away, half, ready }); }
  pick(id) { const r = this.room; if (!isTeam(id) || id === (this.seat ? r.home : r.away)) return; this.club = id; r.ready[this.seat] = false; if (this.seat) { r.away = id; this.line.send({ t: 'pick', id }); } else { r.home = id; this.tell(); } this.keep(); this.cb.lobby(); }
  rename(name) { this.name = name; this.keep(); this.line.send({ t: 'name', name: cleanName(name) }); }
  minutes(half) { if (this.seat || this.room.half === half) return; this.room.half = half; this.room.ready = [false, false]; this.tell(); this.cb.lobby(); }
  ready() {
    const r = this.room; if (!this.up || !r.home || !r.away) return; r.ready[this.seat] = true; this.cb.lobby(); if (this.seat) this.line.send({ t: 'ready', away: r.away, half: r.half, shape: this.shape(this.club) }); else { this.tell(); this.tryStart(); }
  }
  tryStart() {
    const r = this.room; if (this.seat || !this.up || !r.ready[0] || !r.ready[1]) return; const fit = (id, s) => Array.isArray(s) && s.length === 11 ? sent(shapeOf(TEAMS[id], { f: 'custom', custom: s }).slots) : null;
    const setup = { home: r.home, away: r.away, half: r.half, seed: crypto.getRandomValues(new Uint32Array(1))[0], shapes: [fit(r.home, this.shape(r.home)), fit(r.away, this.farShape)], replays: !!this.replays() && !!this.farReplays }; this.line.send({ t: 'start', setup }); this.begin(setup);
  }
  begin(setup, steps) {
    if (!isTeam(setup?.home) || !isTeam(setup.away) || !HALVES.includes(setup.half)) return; this.setup = setup; this.room = { home: setup.home, away: setup.away, half: setup.half, ready: [false, false] }; this.paused = [false, false]; this.skips = [0, 0]; this.halves = [0, 0];
    const teams = [TEAMS[setup.home], TEAMS[setup.away]]; this.duel = new Duel({ seat: this.seat, send: m => this.line.blast({ ...m, m: setup.seed }), shape: (i, s) => shapeOf(teams[i], { f: 'custom', custom: s }).slots }); if (steps) this.duel.load(steps); this.cb.start(setup, !!steps);
  }
  /** a friend who reloaded the page gets the whole match so far */
  resend() { const text = JSON.stringify({ setup: this.setup, steps: this.duel.save(), paused: this.paused[this.seat], halves: this.halves }), of = Math.ceil(text.length / PIECE); for (let k = 0; k < of; k++) this.line.send({ t: 'part', k, of, text: text.slice(k * PIECE, (k + 1) * PIECE) }); }
  /** who plays where, with somebody to stand in while the other seat is empty */
  get fixture() { const r = this.setup || this.room; return { home: r.home || this.free(null, r.away), away: r.away || this.free(null, r.home) }; }
  /** back to the lobby, for another match with the same teams or others */
  over() { if (this.duel) this.line.send({ ...this.duel.packet(), m: this.setup.seed }); this.setup = this.duel = null; this.paused = [false, false]; } // the last steps, in case your friend is a moment behind

  // ---------------------------------------------------------------- during a match
  pause(on) { this.paused[this.seat] = on; this.line.send({ t: 'pause', on }); this.cb.pause(); }
  /** both have to want to skip a celebration. at: which one, counted in steps */
  skip(at) { if (this.skips[this.seat] === at) return; this.skips[this.seat] = at; this.line.send({ t: 'skip', at }); this.cb.skip(); }
  /** have you both said yes to this one? */
  both(what, which) { return this[what][0] === which && this[what][1] === which; }
  /** both have to be ready for the next half */
  half(half) { this.halves[this.seat] = half; this.line.send({ t: 'half', half }); this.cb.half(); }
}

/** the page no longer belongs to a table, so a reload opens the ordinary menu */
export function forget() { store.set(null); clearLink(); }
/** Somebody who came by a link, or who was at a match when the page was reloaded: {seat, code, old}, or null. bad: the link is cut short */
export function arriving() {
  const code = invited(), old = store.get(); if (old && isCode(old.code) && (!code || code === old.code)) return { seat: old.seat ? 1 : 0, code: old.code, old }; if (!code) return null; if (isCode(code)) return { seat: 1, code }; clearLink(); return { bad: true };
}
export { clearLink, copyLink, invited, newCode, saying } from '../../../site/friend.js';
