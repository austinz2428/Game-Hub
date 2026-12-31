// Plays whole runs without a browser, the way each game's page does, and returns the log it would send.
import '../../games/pool/js/physics.js';
import '../../games/pool/js/rules.js';
import '../../games/pool/js/brain.js';
import { Position, think, uci } from '../../games/chess/src/engine.js';
import { Pilot } from '../../games/waves/js/pilot.js';
import { LEVELS } from '../../shared/boards.js';
import { RideLog } from '../../shared/log.js';
import { luck, seeded } from '../../shared/random.js';
import { newRide, rideScore } from '../../shared/replay.js';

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
