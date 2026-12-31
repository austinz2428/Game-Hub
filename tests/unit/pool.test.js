import assert from 'node:assert/strict';
import test from 'node:test';
import { setupFor } from '../../shared/boards.js';
import { replay } from '../../shared/replay.js';
import { playPool } from './play.js';

const win = (board, strict) => {
  for (let seed = 1; ; seed++) {
    const setup = setupFor(board, seed), run = playPool(setup, 'vera', strict);
    if (run.won) return { setup, ...run };
  }
};
const refuses = (setup, log, why) => assert.throws(() => replay('pool', setup, log), { message: why });

for (const board of ['pool.eight', 'pool.nine', 'pool.ten', 'pool.snooker', 'daily.2026-12-31.pool']) {
  test(`${board}: a real run scores what the player saw`, () => {
    const { setup, log, score } = win(board);
    assert.equal(replay('pool', setup, JSON.parse(JSON.stringify(log))).score, score);
  });
}

test('strict rules replay the same way', () => {
  const { setup, log, score } = win('pool.eight', true);
  assert.equal(replay('pool', setup, log).score, score);
});

test('made-up runs are refused', () => {
  const { setup, log } = win('pool.nine');
  const change = (n, more) => ({ ...log, shots: log.shots.map((s, i) => (i === n ? { ...s, ...more } : s)) });
  refuses(setup, { shots: [] }, 'number of shots');
  refuses(setup, { ...log, shots: log.shots.slice(0, -1) }, 'unfinished');
  refuses(setup, change(0, { speed: 9000 }), 'aim');
  refuses(setup, change(0, { side: 1, lift: 1 }), 'spin');
  refuses(setup, change(0, { x: 700, y: 250 }), 'cue ball');
  refuses(setup, change(0, { speed: 'fast' }), 'aim');
  assert.throws(() => replay('pool', { ...setup, seed: setup.seed + 1 }, log)); // the same shots on another rack
  assert.throws(() => replay('pool', setup, null));
});
