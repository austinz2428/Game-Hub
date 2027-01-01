// Plays a run again from its log and says what it scored. A score is never taken from the browser: this works it out
// from the shots, moves or steering, with the same rules and physics the player had.
import '../games/pool/js/physics.js';
import '../games/pool/js/rules.js';
import '../games/pool/js/brain.js';
import { Position, think, uci } from '../games/chess/src/engine.js';
import { Wave } from '../games/waves/js/wave.js';
import { Surf } from '../games/waves/js/sim.js';
import { SPOTS } from '../games/waves/js/spots.js';
import { DT, Match } from '../games/football/js/sim.js';
import { TEAMS, shapeOf } from '../games/football/js/teams.js';
import { LEVELS, resultScore } from './boards.js';
import { plays, steps } from './log.js';
import { luck, seeded } from './random.js';

const { Physics, Rules, Brain } = globalThis;

/** A run that can't have happened. */
export class Impossible extends Error {}
const need = (ok, why) => { if (!ok) throw new Impossible(why); };
const within = (n, a, b) => typeof n === 'number' && n >= a && n <= b;
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

export const NOT_THEIRS = 'a move the computer would not make';

/* ---------- Pool: { strict, shots: [{ angle, speed, side, lift, call, x, y } or { late, x, y }] } ----------
   Against the computer also rival and who breaks: breaker. On the plain board also which game. */

const SHOT_CLOCK = 40, THINKING = 3; // seconds: what a turn that ran out took, and the least the computer takes for a shot
const GROUP = 8; // how many of the computer's shots are worked out again in one go: each takes up to a second

/** With only, the numbers of some shots by the computer, it checks those and nothing else. */
function pool(setup, log, later, only) {
  need(Array.isArray(log.shots) && log.shots.length > 0 && log.shots.length <= 600, 'number of shots');
  const game = Rules.GAMES.find((g) => g.id === (setup.game ?? log.game)), alone = Boolean(setup.game) || log.rival == null, breaker = alone ? 0 : log.breaker;
  need(game && (alone ? game.players === 2 : game.players > 1), 'game');
  need(alone || Brain.PLAYERS.some((p) => p.id === log.rival), 'opponent');
  need(Number.isInteger(breaker) && breaker >= 0 && breaker < game.players, 'break');
  const slowest = Physics.speedFor(0.02), bots = alone ? [] : Brain.seats(log.rival).map((p) => p.id), theirs = [];
  Rules.deal(seeded(setup.seed));
  try {
    let balls = game.rack(), s = Rules.start(game, breaker, log.strict === true, alone), time = 0, run = 0, best = 0;
    for (const [i, shot] of log.shots.entries()) {
      const bot = bots[s.turn - 1];
      let v;
      if (shot.late) {
        need(!alone && !bot, 'out of time');
        if (s.hand) putCue(s, balls, shot);
        time += SHOT_CLOCK;
        v = Rules.timeout(s, balls);
      } else {
        need(within(shot.angle, -1e4, 1e4) && within(shot.speed, slowest, Physics.VMAX), 'aim');
        need(within(shot.side, -1, 1) && within(shot.lift, -1, 1) && shot.side ** 2 + shot.lift ** 2 <= 1.0001, 'spin');
        if (bot) {
          theirs.push(i);
          if (only ? only.includes(i) : !later) need(sameShot(s, planned(s, balls, bot, setup.seed, i), shot, balls[0]), NOT_THEIRS);
          if (s.hand) { need(within(shot.x, 0, Physics.W) && within(shot.y, 0, Physics.H), 'cue ball'); Object.assign(balls[0], { x: shot.x, y: shot.y }); }
          time += THINKING;
        } else if (s.hand) putCue(s, balls, shot);
        const before = Physics.cloneBalls(balls), rec = Physics.recorder();
        rec.call = shot.call;
        Physics.strike(balls[0], shot.angle, shot.speed, shot.side, shot.lift);
        let n = 0;
        while (n < 60000 && Physics.step(balls, rec.emit)) n++;
        time += n * Physics.DT + 0.4;
        v = Rules.judge(s, before, rec);
        if (!bot) {
          run = v.foul ? 0 : run + rec.pots.filter((b) => b > 0).length;
          best = Math.max(best, run);
          if (!v.keep) run = 0;
        }
      }
      if (v.winner !== null) {
        need(i === log.shots.length - 1, 'shots after the end');
        const won = v.winner === 0, doubts = [];
        if (later) for (let k = 0; k < theirs.length; k += GROUP) doubts.push(theirs.slice(k, k + GROUP));
        return {
          score: won && setup.game ? (game.id === 'snooker' ? s.pts[0] + v.gain[0] : i + 1) : undefined, time,
          also: { wins: won && !alone ? 1 : 0, run: best }, doubts,
        };
      }
      Rules.restore(balls, v);
      s = Rules.advance(s, v, balls);
    }
  } finally {
    Rules.deal(null);
  }
  throw new Impossible('unfinished');
}

/** The cue ball where the player put it by hand. */
function putCue(s, balls, shot) {
  need(within(shot.x, 0, Physics.W) && within(shot.y, 0, Physics.H), 'cue ball');
  const at = Rules.clampHand(s.hand, shot.x, shot.y);
  const left = shot.x === balls[0].x && shot.y === balls[0].y; // where the rules put it, which can be past the line
  need(left || (Math.abs(at.x - shot.x) < 1e-6 && Math.abs(at.y - shot.y) < 1e-6 && Physics.isFree(balls, shot.x, shot.y)), 'cue ball');
  Object.assign(balls[0], { x: shot.x, y: shot.y });
}

// The shot a computer player makes here. Its luck comes from the run and the number of the shot.
function planned(s, balls, bot, seed, i) {
  const plan = Brain.plan(s, Physics.cloneBalls(balls), bot, { random: luck(seed, i) });
  let r;
  do r = plan.next(); while (!r.done);
  return r.value;
}
function sameShot(s, plan, shot, cue) {
  const at = plan.pos || cue, speed = Physics.speedFor(Math.min(1, Physics.powerFor(plan.speed)));
  return near(shot.angle, plan.angle) && near(shot.speed, speed) && near(shot.side, plan.side || 0) && near(shot.lift, plan.lift || 0)
    && near(shot.x, at.x) && near(shot.y, at.y) && (shot.call ?? null) === (Rules.calls(s) ? plan.call ?? null : null);
}

/* ---------- Chess: { side, moves: ['e2e4', ...] } ---------- */

const CHECKS = 7; // how many of the hard computer's moves to work out again: each takes about a second

function chess(setup, log, later) {
  const side = setup.side ?? log.side, opening = setup.opening || [], { moves } = log;
  need(side === 0 || side === 1, 'side');
  need(Array.isArray(moves) && moves.length > opening.length && moves.length <= 600, 'number of moves');
  need(opening.every((m, i) => moves[i] === m), 'opening');
  const p = new Position(), level = LEVELS[setup.level], theirs = [];
  let mine = 0, captures = 0;
  for (const [ply, name] of moves.entries()) {
    need(!p.result(), 'moves after the end');
    const m = p.legal().find((x) => uci(x) === name);
    need(m, 'an illegal move');
    const own = p.turn === side;
    if (ply >= opening.length) { if (own) mine++; else theirs.push({ ply, m }); }
    p.make(m);
    if (own && ply >= opening.length && p.stack[p.stack.length - 1].cap) captures++;
  }
  const end = p.result();
  need(end, 'unfinished');
  const won = end.winner === side;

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
  const plies = suspects.map((t) => t.ply), done = { score: won ? mine : undefined, time: (moves.length - opening.length) * 0.3, also: { wins: won ? 1 : 0, captures } };
  if (later && setup.level === 'hard') return { ...done, doubts: plies.map((ply) => moves.slice(0, ply + 1)) };
  const wanted = new Set(plies), q = new Position();
  for (const [ply, name] of moves.entries()) {
    const m = q.legal().find((x) => uci(x) === name);
    if (wanted.has(ply)) need(think(q, level, luck(setup.seed, ply)).move === m, NOT_THEIRS);
    q.make(m);
  }
  return done;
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
  const score = rideScore(surf);
  return { score, time, also: { total: score, longest: Math.floor(surf.rideT * 10) } };
}

/* ---------- Football: { home, away, side, shape, changes: [{ at, shape }], play: packed steps } ----------
   On the plain board also difficulty, half in seconds, and cup, where a level match goes to extra time and penalties. */

const HALVES = [120, 240, 360, 600]; // the lengths the menu offers

// A shape is where each of the eleven stands, as the formation board saves it. at counts steps and restarts.
const placed = (team, shape) => {
  need(Array.isArray(shape) && shape.length === 11, 'formation');
  const { f, slots } = shapeOf(team, { f: 'custom', custom: shape });
  need(f === 'custom', 'formation');
  return slots;
};

/** A match as the hub counts it. log can be a MatchLog, which writes down what the player does. */
export function newMatch(setup, { home, away, side, shape, ...own }, log) {
  const teams = [setup.home ?? home, setup.away ?? away].map((id) => Object.hasOwn(TEAMS, id) && TEAMS[id]), human = setup.side ?? side;
  need(teams[0] && teams[1] && teams[0] !== teams[1], 'teams');
  need(human === 0 || human === 1, 'side');
  const { difficulty, half, cup } = setup.difficulty ? setup : own;
  need(['amateur', 'pro', 'legend'].includes(difficulty) && (setup.difficulty || HALVES.includes(half)), 'match');
  return new Match({ home: teams[0], away: teams[1], human, difficulty, halfSeconds: half, cup: cup === true, seed: setup.seed, shapes: teams.map((t, i) => (i === human ? placed(t, shape) : null)), log });
}
export const matchScore = (m) => {
  const { human } = m.o;
  return resultScore(m.teams[human].score, m.teams[1 - human].score);
};

function football(setup, log) {
  const { play, changes } = log;
  need(typeof play === 'string' && play.length < 1800000, 'length');
  need(Array.isArray(changes) && changes.length <= 500, 'formation');
  const m = newMatch(setup, log), { human } = m.o;
  let next = 0, n = 0;
  const change = () => { for (; changes[next]?.at === m.n; next++) m.setShape(human, placed(m.teams[human].d, changes[next].shape)); };
  const goOn = () => { while (m.mark) { m.carryOn(); change(); } }; // straight to the restart
  change();
  for (const input of plays(play)) {
    goOn();
    need(m.state !== 'fulltime', 'play after the end');
    need(++n <= 160000, 'length');
    need(input.x ** 2 + input.z ** 2 <= 1.0002, 'stick');
    m.step(input);
    m.ev.length = 0;
    change();
  }
  need(m.state === 'fulltime' && next === changes.length, 'unfinished');
  return { score: setup.difficulty ? matchScore(m) : undefined, time: n * DT, also: { wins: m.winner === human ? 1 : 0, goals: m.teams[human].score } };
}

const PLAY = { pool, chess, waves, football };

/**
 * What a run brought: { score, time, also, doubts }. score is for the board it started on, and undefined if that board gets
 * nothing. also has what goes on the game's other boards, by the last part of their name. time is the least it can have
 * taken, in seconds. Throws Impossible.
 * With later, the computer's moves that take long to work out again aren't checked. They come back as doubts, and settle()
 * has to accept each of them.
 */
export function replay(game, setup, log, later = false) {
  need(log && typeof log === 'object', 'log');
  try {
    return PLAY[game](setup, log, later);
  } catch (e) {
    throw e instanceof Impossible ? e : new Impossible(e.message);
  }
}

/** Whether the computer would have played what one of the doubts says it did. */
export function settle(game, setup, log, doubt) {
  if (game === 'pool') {
    try { return Boolean(pool(setup, log, false, doubt)); } catch (e) { if (e.message === NOT_THEIRS) return false; throw e; }
  }
  const p = new Position(), last = doubt.length - 1; // chess: the game so far, up to the move in doubt
  for (const name of doubt.slice(0, last)) p.make(p.legal().find((x) => uci(x) === name));
  return uci(think(p, LEVELS[setup.level], luck(setup.seed, last)).move) === doubt[last];
}
