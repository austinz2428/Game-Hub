// Plays whole runs without a browser, the way each game's page does, and returns the log it would send.
import '../../games/pool/js/physics.js';
import '../../games/pool/js/rules.js';
import '../../games/pool/js/brain.js';
import { Position, think, uci } from '../../games/chess/src/engine.js';
import { Pilot } from '../../games/waves/js/pilot.js';
import { LEVELS } from '../../shared/boards.js';
import { L } from '../../games/football/js/sim.js';
import { TEAMS, shapeOf } from '../../games/football/js/teams.js';
import { MatchLog, RideLog } from '../../shared/log.js';
import { luck, seeded } from '../../shared/random.js';
import { matchScore, newMatch, newRide, rideScore } from '../../shared/replay.js';

const { Physics, Rules, Brain } = globalThis;

export function playPool(setup, player = 'vera', strict = false) {
  const game = Rules.byId(setup.game), shots = [];
  Rules.deal(seeded(setup.seed));
  const balls = game.rack();
  let s = Rules.start(game, 0, strict, true);
  for (;;) {
    const plan = Brain.plan(s, Physics.cloneBalls(balls), player, () => false);
    let r;
    do r = plan.next(); while (!r.done);
    const aim = r.value;
    if (s.hand && aim.pos && Physics.isFree(balls, aim.pos.x, aim.pos.y)) Object.assign(balls[0], Rules.clampHand(s.hand, aim.pos.x, aim.pos.y));
    const shot = { angle: aim.angle, speed: Math.min(Physics.VMAX, aim.speed), side: aim.side || 0, lift: aim.lift || 0, call: aim.call ?? null, x: balls[0].x, y: balls[0].y };
    shots.push(shot);
    const before = Physics.cloneBalls(balls), rec = Physics.recorder();
    rec.call = shot.call;
    Physics.strike(balls[0], shot.angle, shot.speed, shot.side, shot.lift);
    while (Physics.step(balls, rec.emit));
    const v = Rules.judge(s, before, rec);
    if (v.winner !== null || shots.length > 150) {
      Rules.deal(null);
      return { log: { strict, shots }, won: v.winner === 0, score: game.id === 'snooker' ? s.pts[0] + v.gain[0] : shots.length };
    }
    Rules.restore(balls, v);
    s = Rules.advance(s, v, balls);
  }
}

export function playChess(setup, side = setup.side ?? 0, best = { nodes: 60000 }) {
  const p = new Position(), moves = [];
  const play = (m) => { moves.push(uci(m)); p.make(m); };
  for (const name of setup.opening || []) play(p.legal().find((m) => uci(m) === name));
  while (!p.result() && moves.length < 300) play(think(p, ...(p.turn === side ? [best] : [LEVELS[setup.level], luck(setup.seed, moves.length)])).move);
  return { log: { side, moves }, won: p.result()?.winner === side, score: moves.filter((_, i) => i >= (setup.opening?.length || 0) && i % 2 === side).length };
}

export function rideWave(setup, style = 'mixed', dt = 1 / 60) {
  const { surf } = newRide(setup), log = new RideLog(), pilot = new Pilot(style);
  for (let t = 0; !surf.over && t < 90; t += dt) surf.step(...log.step(dt, pilot.input(surf, dt)));
  return { log: { ride: String(log) }, rode: surf.rideT > 0, score: rideScore(surf) };
}

/** What a simple player does at this moment of a football match: runs at goal, passes when crowded, shoots when close. */
export function footballer(random) {
  const NONE = { shoot: false, finesse: false, lob: false, rush: false, jockey: false, help: false };
  let hold = 0, press = null;
  return (m) => {
    const side = m.o.human, me = m.ctrl, s = m.teams[side].dir, own = m.ball.owner, I = { x: 0, z: 0, sprint: false, held: { ...NONE }, hit: {} };
    const push = (k, steps, z) => { I.hit[k] = true; I.held[k] = steps > 0; hold = steps; press = { k, z }; };
    if (!me) return I;
    if (hold > 0) { hold--; I.held[press.k] = true; I.x = s * 0.7; I.z = press.z * 0.7; return I; }
    if (own === me || (m.state === 'ready' && m.setup.taker === me)) {
      const goal = Math.hypot(L * s - me.x, me.z), near = m.open(me.x, me.z, side), wide = me.x * s > 14;
      I.x = wide ? (L * s - me.x) / goal : s; I.z = wide ? -me.z / goal : 0; I.sprint = near > 4;
      if (m.state === 'ready' && m.stT < 0.6) return I;
      if ((goal < 21 && Math.abs(me.z) < 16 && m.state === 'play') || m.setup?.type === 'penalty') push(random() < 0.3 ? 'finesse' : 'shoot', 14 + Math.floor(random() * 14), random() < 0.5 ? -1 : 1);
      else if (near < 3 || m.state === 'ready' || random() < 0.006) {
        const to = random() < 0.75 && m.state === 'play' && m.passOptions(me)[0], a = (random() - 0.5) * 2.2, r = random();
        if (to) { const d = Math.hypot(to.x - me.x, to.z - me.z); I.x = (to.x - me.x) / d; I.z = (to.z - me.z) / d; } else { I.x = Math.cos(a) * s; I.z = Math.sin(a); }
        if (r < 0.6) push('pass', 0); else if (r < 0.75) push('through', 0); else if (r < 0.85) push('skill', 0); else push('lob', 12 + Math.floor(random() * 20), I.z);
      }
    } else if (own && own.team !== side) {
      const dx = own.x - s * 0.6 - me.x, dz = own.z - me.z, d = Math.hypot(dx, dz) || 1;
      I.x = dx / d; I.z = dz / d; I.sprint = d > 3; I.held.help = d > 8; I.held.jockey = d < 4 && random() < 0.8;
      if (d < 2 && random() < 0.006) push('slide', 0);
      if (d > 14 && random() < 0.05) push('switch', 0);
    }
    return I;
  };
}

const IDLE = { x: 0, z: 0, sprint: false, held: {}, hit: {} };

/** Plays a match. between(m) is called for every step of what is shown after a whistle, and says when to go on. */
export function playFootball(setup, { home = 'rav', away = 'mar', side = 0, between = () => true, luck: own = 1, formations = [] } = {}) {
  const log = new MatchLog(), random = seeded(own), club = TEAMS[[setup.home ?? home, setup.away ?? away][setup.side ?? side]], changes = [];
  const shape = shapeOf(club, formations[0]).slots, m = newMatch(setup, { home, away, side, shape }, log), act = footballer(random);
  for (let i = 0, next = 1; m.state !== 'fulltime' && i < 400000; i++) {
    if (next < formations.length && i > next * 4000) {
      changes.push({ at: m.n, shape: shapeOf(club, formations[next++]).slots });
      m.setShape(m.o.human, changes[changes.length - 1].shape);
    }
    if (m.mark && between(m, random)) m.carryOn();
    m.step(m.mark ? IDLE : act(m));
    m.ev.length = 0;
  }
  return { match: m, log: { home, away, side, shape, changes, play: String(log) }, score: matchScore(m) };
}
