import assert from 'node:assert/strict';
import test from 'node:test';
import { setupFor } from '../../shared/boards.js';
import { replay, settle } from '../../shared/replay.js';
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

const plain = setupFor('pool.wins', 0), against = (seed, game, rival, more = {}, strict = false) => { const setup = { ...plain, seed }; return { setup, ...playPool(setup, more.player || 'vera', strict, { game, rival, ...more }) }; };

for (const [game, rival, more, strict] of [['eight', 'rocco'], ['eight', 'dot', { breaker: 1, late: [0, 3, 6] }, true], ['nine', 'june', { breaker: 1 }], ['ten', 'dot', { late: [2, 5] }, true], ['snooker', 'rocco'], ['straight', 'walt'], ['onepocket', 'dot'], ['cutthroat', 'vera', { breaker: 2, late: [4, 5] }]]) {
  test(`${game} against ${rival}: what it brings is what the player saw`, () => {
    let won = 0, lost = 0;
    for (let seed = 1; seed < 4; seed++) {
      const { setup, log, run, ...end } = against(seed, game, rival, more, strict);
      if (!end.over) continue;
      const sent = JSON.parse(JSON.stringify(log)), { score, also, doubts, time } = replay('pool', setup, sent, true);
      assert.deepEqual([score, also], [undefined, { wins: end.won ? 1 : 0, run }]);
      assert(time > sent.shots.filter((s) => s.late).length * 40);
      assert(doubts.every((d) => settle('pool', setup, sent, d)));
      if (end.won) won++; else lost++;
    }
    assert(won + lost > 0);
  });
}

test('a computer that misses on purpose is noticed', () => {
  const { setup, log } = against(3, 'nine', 'vera', { breaker: 1 });
  for (const change of [{ angle: log.shots[0].angle + 0.01 }, { speed: log.shots[0].speed * 0.9 }, { x: log.shots[0].x + 1 }]) {
    const made = { ...log, shots: [{ ...log.shots[0], ...change }, ...log.shots.slice(1)] };
    assert.throws(() => replay('pool', setup, made));
    assert.equal(settle('pool', setup, made, [0]), false);
  }
  const quick = { ...log, shots: [{ late: true, x: 250, y: 250 }, ...log.shots] };
  refuses(setup, quick, 'out of time');
  refuses(setup, { ...log, rival: 'nobody' }, 'opponent');
  refuses(setup, { ...log, breaker: 4 }, 'break');
  refuses(setup, { ...log, game: 'practice' }, 'game');
  refuses(setup, { ...log, game: 'darts' }, 'game');
});

test('a rack lost alone still brings its best run', () => {
  for (let seed = 1; ; seed++) {
    const setup = setupFor('pool.eight', seed), run = playPool(setup, 'dot');
    if (run.won || !run.over) continue;
    const { score, also } = replay('pool', setup, run.log);
    assert.deepEqual([score, also], [undefined, { wins: 0, run: run.run }]);
    return;
  }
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
