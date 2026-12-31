// Plays a run again from its log and says what it scored. A score is never taken from the browser: this works it out
// from the shots, moves or steering, with the same rules and physics the player had.
import '../games/pool/js/physics.js';
import '../games/pool/js/rules.js';
import { Position, think, uci } from '../games/chess/src/engine.js';
import { Wave } from '../games/waves/js/wave.js';
import { Surf } from '../games/waves/js/sim.js';
import { SPOTS } from '../games/waves/js/spots.js';
import { DT, Match } from '../games/football/js/sim.js';
import { TEAMS, shapeOf } from '../games/football/js/teams.js';
import { LEVELS, resultScore } from './boards.js';
import { plays, steps } from './log.js';
import { luck, seeded } from './random.js';

const { Physics, Rules } = globalThis;

/** A run that can't have happened. */
export class Impossible extends Error {}
const need = (ok, why) => { if (!ok) throw new Impossible(why); };
const within = (n, a, b) => typeof n === 'number' && n >= a && n <= b;

/* ---------- Pool: { strict, shots: [{ angle, speed, side, lift, call, x, y }] } ---------- */

function pool(setup, log) {
  need(Array.isArray(log.shots) && log.shots.length > 0 && log.shots.length <= 400, 'number of shots');
  const game = Rules.byId(setup.game), slowest = Physics.speedFor(0.02);
  Rules.deal(seeded(setup.seed));
  try {
    let balls = game.rack(), s = Rules.start(game, 0, log.strict === true, true), time = 0;
    for (const [i, shot] of log.shots.entries()) {
      need(within(shot.angle, -1e4, 1e4) && within(shot.speed, slowest, Physics.VMAX), 'aim');
      need(within(shot.side, -1, 1) && within(shot.lift, -1, 1) && shot.side ** 2 + shot.lift ** 2 <= 1.0001, 'spin');
      if (s.hand) {
        need(within(shot.x, 0, Physics.W) && within(shot.y, 0, Physics.H), 'cue ball');
        const at = Rules.clampHand(s.hand, shot.x, shot.y);
        const left = shot.x === balls[0].x && shot.y === balls[0].y; // where the rules put it, which can be past the line
        need(left || (Math.abs(at.x - shot.x) < 1e-6 && Math.abs(at.y - shot.y) < 1e-6 && Physics.isFree(balls, shot.x, shot.y)), 'cue ball');
        Object.assign(balls[0], { x: shot.x, y: shot.y });
      }
      const before = Physics.cloneBalls(balls), rec = Physics.recorder();
      rec.call = shot.call;
      Physics.strike(balls[0], shot.angle, shot.speed, shot.side, shot.lift);
      let n = 0;
      while (n < 60000 && Physics.step(balls, rec.emit)) n++;
      time += n * Physics.DT + 0.4;
      const v = Rules.judge(s, before, rec);
      if (v.winner !== null) {
        need(i === log.shots.length - 1, 'shots after the end');
        need(v.winner === 0, 'the rack was lost');
        return { score: game.id === 'snooker' ? s.pts[0] + v.gain[0] : i + 1, time };
      }
      Rules.restore(balls, v);
      s = Rules.advance(s, v, balls);
    }
  } finally {
    Rules.deal(null);
  }
  throw new Impossible('unfinished');
}

/* ---------- Chess: { side, moves: ['e2e4', ...] } ---------- */

export const NOT_THEIRS = 'a move the computer would not make';
const CHECKS = 7; // how many of the hard computer's moves to work out again: each takes about a second

function chess(setup, log, later) {
  const side = setup.side ?? log.side, opening = setup.opening || [], { moves } = log;
  need(side === 0 || side === 1, 'side');
  need(Array.isArray(moves) && moves.length > opening.length && moves.length <= 600, 'number of moves');
  need(opening.every((m, i) => moves[i] === m), 'opening');
  const p = new Position(), level = LEVELS[setup.level], theirs = [];
  let mine = 0;
  for (const [ply, name] of moves.entries()) {
    need(!p.result(), 'moves after the end');
    const m = p.legal().find((x) => uci(x) === name);
    need(m, 'an illegal move');
    if (ply >= opening.length) { if (p.turn === side) mine++; else theirs.push({ ply, m }); }
    p.make(m);
  }
  const end = p.result();
  need(end && end.winner === side, 'not a win');

  // Was that really the computer? Easy and medium are quick enough to check every move. For hard, look closest at
  // the moves that seem worst, since those are the ones a made-up game would need.
  let suspects = theirs;
  if (setup.level === 'hard') {
    const q = new Position();
    let next = 0;
    for (const [ply, name] of moves.entries()) {
      const t = theirs[next];
      if (t?.ply === ply) {
        const { scored } = think(q, { depth: 2, slack: 1 }, () => 0.5);
        t.doubt = scored[0].v - scored.find((x) => x.m === t.m).v;
        next++;
      }
      q.make(q.legal().find((x) => uci(x) === name));
    }
    suspects = theirs.sort((a, b) => b.doubt - a.doubt).slice(0, CHECKS);
  }
  const plies = suspects.map((t) => t.ply), done = { score: mine, time: (moves.length - opening.length) * 0.3 };
  if (later && setup.level === 'hard') return { ...done, doubts: plies.map((ply) => moves.slice(0, ply + 1)) };
  const wanted = new Set(plies), q = new Position();
  for (const [ply, name] of moves.entries()) {
    const m = q.legal().find((x) => uci(x) === name);
    if (wanted.has(ply)) need(think(q, level, luck(setup.seed, ply)).move === m, NOT_THEIRS);
    q.make(m);
  }
  return done;
}

/** Whether the computer would have made the last of these moves. For the doubts that chess() leaves for later. */
export function wouldPlay(setup, moves) {
  const p = new Position(), last = moves.length - 1;
  for (const name of moves.slice(0, last)) p.make(p.legal().find((x) => uci(x) === name));
  return uci(think(p, LEVELS[setup.level], luck(setup.seed, last)).move) === moves[last];
}

/* ---------- Waves: { ride: packed steps } ---------- */

export function newRide(setup) {
  const spot = SPOTS.find((s) => s.id === setup.spot);
  const wave = new Wave({ ...spot, seed: setup.seed, H: setup.H });
  return { wave, surf: new Surf(wave, spot.dir) };
}
export const rideScore = (surf) => Math.round(surf.score() * 100);

function waves(setup, log) {
  need(typeof log.ride === 'string' && log.ride.length < 800000, 'length');
  const { surf } = newRide(setup);
  let time = 0;
  for (const [dt, input] of steps(log.ride)) {
    need(dt > 0 && dt <= 0.051 && Math.abs(input.steer) <= 1, 'steering');
    time += dt;
    need(time < 400, 'length');
    surf.step(dt, input);
  }
  need(surf.over && surf.rideT > 0, 'unfinished');
  return { score: rideScore(surf), time };
}

/* ---------- Football: { home, away, side, shape, changes: [{ at, shape }], play: packed steps } ---------- */

// A shape is where each of the eleven stands, as the formation board saves it. at counts steps and restarts.
const placed = (team, shape) => {
  need(Array.isArray(shape) && shape.length === 11, 'formation');
  const { f, slots } = shapeOf(team, { f: 'custom', custom: shape });
  need(f === 'custom', 'formation');
  return slots;
};

/** A match as the hub counts it. log can be a MatchLog, which writes down what the player does. */
export function newMatch(setup, { home, away, side, shape }, log) {
  const teams = [setup.home ?? home, setup.away ?? away].map((id) => Object.hasOwn(TEAMS, id) && TEAMS[id]), human = setup.side ?? side;
  need(teams[0] && teams[1] && teams[0] !== teams[1], 'teams');
  need(human === 0 || human === 1, 'side');
  return new Match({ home: teams[0], away: teams[1], human, difficulty: setup.difficulty, halfSeconds: setup.half, seed: setup.seed, shapes: teams.map((t, i) => (i === human ? placed(t, shape) : null)), log });
}
export const matchScore = (m) => {
  const { human } = m.o;
  return resultScore(m.teams[human].score, m.teams[1 - human].score);
};

function football(setup, log) {
  const { play, changes } = log;
  need(typeof play === 'string' && play.length < 800000, 'length');
  need(Array.isArray(changes) && changes.length <= 500, 'formation');
  const m = newMatch(setup, log), { human } = m.o;
  let next = 0, n = 0;
  const change = () => { for (; changes[next]?.at === m.n; next++) m.setShape(human, placed(m.teams[human].d, changes[next].shape)); };
  const goOn = () => { while (m.mark) { m.carryOn(); change(); } }; // straight to the restart
  change();
  for (const input of plays(play)) {
    goOn();
    need(m.state !== 'fulltime', 'play after the end');
    need(++n <= 100000, 'length');
    need(input.x ** 2 + input.z ** 2 <= 1.0002, 'stick');
    m.step(input);
    m.ev.length = 0;
    change();
  }
  need(m.state === 'fulltime' && next === changes.length, 'unfinished');
  return { score: matchScore(m), time: n * DT };
}

const PLAY = { pool, chess, waves, football };

/**
 * { score, time }: what the run scored and the least time, in seconds, it can have taken. Throws Impossible.
 * With later, a win over the hard chess computer also has doubts: games so far, each of which wouldPlay() has to accept.
 */
export function replay(game, setup, log, later = false) {
  need(log && typeof log === 'object', 'log');
  try {
    return PLAY[game](setup, log, later);
  } catch (e) {
    throw e instanceof Impossible ? e : new Impossible(e.message);
  }
}
