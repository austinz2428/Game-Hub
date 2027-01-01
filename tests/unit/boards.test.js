import assert from 'node:assert/strict';
import test from 'node:test';
import { Position, uci } from '../../games/chess/src/engine.js';
import { GAMES, boardOf, dailyId, dailyText, dayEnds, format, ordinal, setupFor, starts, today } from '../../shared/boards.js';

const days = Array.from({ length: 400 }, (_, i) => today(Date.parse('2026-12-31') + i * 86400000));

test('every day has a playable challenge for each game', () => {
  const openings = new Set();
  for (const day of days) {
    const s = setupFor(dailyId('chess', day)), p = new Position();
    for (const m of s.opening) assert(p.make(p.legal().find((x) => uci(x) === m)), `${s.name}: ${m}`);
    assert.equal(p.turn, 0);
    openings.add(s.name);
    for (const game of ['pool', 'chess', 'waves']) assert(!/undefined|NaN/.test(dailyText(game, day)));
  }
  assert.equal(openings.size, 14);
});

test('a challenge is the same for everyone and differs by day', () => {
  assert.deepEqual(setupFor('daily.2027-03-04.waves', 1), setupFor('daily.2027-03-04.waves', 2));
  assert.notDeepEqual(setupFor('daily.2027-03-04.waves'), setupFor('daily.2027-03-07.waves'));
});

test('board names', () => {
  assert.equal(boardOf('pool.nine').game, 'pool');
  for (const bad of ['pool', 'pool.darts', 'daily.2026-13-40.pool', 'daily.2026-02-30.pool', 'daily.2026-12-31.go', '__proto__', 'constructor']) assert.equal(boardOf(bad), null, bad);
  assert.equal(today(dayEnds('2026-12-31')), '2027-01-01');
});

test('every run can start on a board, and only where it should', () => {
  for (const [game, { boards }] of Object.entries(GAMES)) for (const b of boards) {
    assert(b.id.startsWith(`${game}.`));
    if (starts(b)) assert.equal(setupFor(b.id, 5).seed !== undefined, true, b.id);
  }
  assert.deepEqual(Object.values(GAMES).flatMap((g) => g.boards).filter((b) => !starts(b)).map((b) => b.id), ['pool.run', 'chess.wins', 'chess.captures', 'waves.total', 'waves.longest', 'football.goals']);
});

test('scores read well', () => {
  assert.equal(format(boardOf('pool.nine'), 1), '1 shot');
  assert.equal(format(boardOf('pool.snooker'), 67), '67 points');
  assert.equal(format(boardOf('waves.reef'), 850), '8.50');
  assert.equal(format(boardOf('pool.wins'), 1), '1 win');
  assert.equal(format(boardOf('waves.longest'), 143), '14.3 s');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 102].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd']);
});
