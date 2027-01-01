import assert from 'node:assert/strict';
import test from 'node:test';
import { Position, uci } from '../../games/chess/src/engine.js';
import { LEVELS, setupFor } from '../../shared/boards.js';
import { replay, settle } from '../../shared/replay.js';
import { playChess } from './play.js';

const refuses = (setup, log, why) => assert.throws(() => replay('chess', setup, log), { message: why });

for (const [board, side] of [['chess.easy', 0], ['chess.easy', 1], ['chess.medium', 0], ['daily.2026-12-31.chess'], ['daily.2027-01-01.chess']]) {
  test(`${board}${side ? ' as Black' : ''}: a real win scores what the player saw`, () => {
    for (let seed = 1; ; seed++) {
      const setup = setupFor(board, seed), run = playChess(setup, side);
      if (!run.won) { assert(seed < 6); continue; }
      assert.equal(replay('chess', setup, run.log).score, run.score);
      return;
    }
  });
}

test('a real win over the hard computer is accepted, and one with a planted blunder is not', () => {
  // The computer has already lost its queen here, so a weaker player can win
  const setup = { level: 'hard', seed: 11, side: 0, opening: 'e2e4 e7e5 g1f3 d8g5 f3g5 g8f6 d2d4 e5d4 d1d4 b8c6'.split(' ') };
  const run = playChess(setup, 0, { nodes: 150000 });
  assert(run.won);
  assert.equal(replay('chess', setup, run.log).score, run.score);
  const { score, doubts } = replay('chess', setup, run.log, true); // the server settles the doubts one at a time
  assert.equal(score, run.score);
  assert(doubts.length > 1 && doubts.every((moves) => settle('chess', setup, null, moves)));
  refuses(setup, { side: 0, moves: [...setup.opening, 'd4c3', 'a7a6', 'c1f4', 'a6a5', 'f4c7', 'a5a4', 'g5f7'] }, 'unfinished');
});

test('a lost game brings the pieces taken, and no win', () => {
  for (let seed = 1; ; seed++) {
    const setup = setupFor('chess.medium', seed), run = playChess(setup, 0, LEVELS.easy);
    if (run.won || !run.over) continue;
    const p = new Position();
    let taken = 0;
    for (const [i, name] of run.log.moves.entries()) { const all = p.b.filter(Boolean).length; p.make(p.legal().find((m) => uci(m) === name)); if (i % 2 === 0 && p.b.filter(Boolean).length < all) taken++; }
    const { score, also } = replay('chess', setup, run.log);
    assert.deepEqual([score, also], [undefined, { wins: 0, captures: taken }]);
    return;
  }
});

test('made-up games are refused', () => {
  const setup = setupFor('chess.easy', 5);
  const scholars = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'];
  refuses(setup, { side: 0, moves: scholars }, 'a move the computer would not make');
  refuses(setup, { side: 0, moves: scholars.slice(0, -1) }, 'unfinished');
  refuses(setup, { side: 1, moves: scholars }, 'a move the computer would not make');
  refuses(setup, { side: 0, moves: ['e2e5'] }, 'an illegal move');
  refuses(setup, { side: 0, moves: [...scholars, 'e8e7'] }, 'moves after the end');
  refuses(setup, { side: 2, moves: scholars }, 'side');
  const hard = setupFor('chess.hard', 5);
  refuses(hard, { side: 0, moves: scholars }, 'a move the computer would not make');
  assert(!replay('chess', hard, { side: 0, moves: scholars }, true).doubts.every((moves) => settle('chess', hard, null, moves)));
  refuses(setupFor('daily.2026-12-31.chess'), { side: 0, moves: scholars }, 'opening');
});
