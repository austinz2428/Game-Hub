import assert from 'node:assert/strict';
import test from 'node:test';
import { setupFor } from '../../shared/boards.js';
import { replay } from '../../shared/replay.js';
import { rideWave } from './play.js';

for (const board of ['waves.kaimana', 'waves.reef', 'waves.outer', 'daily.2026-12-31.waves']) {
  test(`${board}: a real ride scores what the player saw, at any frame rate`, () => {
    for (const [seed, dt] of [[1, 1 / 60], [2, 1 / 144], [3, 1 / 31], [4, 1 / 240]]) {
      const setup = setupFor(board, seed), run = rideWave(setup, seed % 2 ? 'mixed' : 'tube', dt);
      assert(run.rode);
      const { score, also } = replay('waves', setup, run.log);
      assert.equal(score, run.score);
      assert.equal(also.total, run.score);
      assert(also.longest > 0 && also.longest < 900);
    }
  });
}

test('made-up rides are refused', () => {
  const setup = setupFor('waves.reef', 9), { log } = rideWave(setup);
  const refuses = (ride, why) => assert.throws(() => replay('waves', setup, { ride }), typeof why === 'string' ? { message: why } : why);
  refuses('', 'unfinished');
  refuses(btoa('hello'), 'Cut short');
  refuses('not base 64!', /./);
  refuses(log.ride.slice(0, 1200), /./); // the pieces no longer line up
  refuses(log.ride.slice(0, 1000) + log.ride.slice(1012), /./);
  assert.throws(() => replay('waves', setup, { ride: 5 }), { message: 'length' });
});
