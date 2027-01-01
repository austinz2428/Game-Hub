import assert from 'node:assert/strict';
import test from 'node:test';
import { TEAMS } from '../../games/football/js/teams.js';
import { SIDES, format, resultScore, setupFor } from '../../shared/boards.js';
import { replay } from '../../shared/replay.js';
import { playFootball } from './play.js';

// What the pictures between a whistle and the restart do to a match: players run about, get moved, the referee too,
// luck is used up, and it lasts as long as it lasts. None of it may reach the match.
const scenes = (m, random) => {
  for (const p of m.pl) if (random() < 0.1) { p.x += random() * 6 - 3; p.vx = random() * 5; p.act = null; p.stam *= 0.9; p.script = { x: random() * 30, z: random() * 20, w: 0.9 }; }
  m.ref.x = random() * 40; m.ref.go = true; m.wait = 1e9; m.rnd();
  return m.stT > 0.5 + random() * 40;
};

for (const board of ['football.amateur', 'football.pro', 'football.legend', 'daily.2026-12-31.football', 'daily.2027-01-01.football']) {
  test(`${board}: a real match ends as the player saw it, whatever was shown in between`, () => {
    for (const seed of [1, 2]) {
      const setup = setupFor(board, seed), run = playFootball({ ...setup, half: 90 }, { home: 'bra', away: 'eis', side: seed % 2, luck: seed, between: seed % 2 ? scenes : undefined, formations: [{ f: '442' }, { f: '352' }, { f: 'custom', custom: TEAMS.rav.players.map((_, i) => [i / 12 - 0.4, -0]) }] });
      assert.equal(replay('football', { ...setup, half: 90 }, JSON.parse(JSON.stringify(run.log))).score, run.score);
    }
  });
}

test('cup matches and any length count for wins and goals, to the last penalty', () => {
  let pens = 0, extra = 0;
  for (let seed = 1; seed < 9; seed++) {
    const setup = setupFor('football.wins', seed), { match: m, log } = playFootball(setup, { side: seed % 2, luck: seed, between: scenes, options: { difficulty: 'legend', half: 120, cup: true } });
    const { score, also } = replay('football', setup, JSON.parse(JSON.stringify(log)));
    assert.deepEqual([score, also], [undefined, { wins: m.winner === seed % 2 ? 1 : 0, goals: m.teams[seed % 2].score }]);
    if (m.half > 2) extra++;
    if (m.pens) pens++;
  }
  assert(extra > 0 && pens > 0, `${extra} with extra time, ${pens} with penalties`);
  const setup = setupFor('football.wins', 1), { log } = playFootball(setup, { options: { difficulty: 'pro', half: 120 } });
  for (const bad of [{ half: 30 }, { half: '120' }, { difficulty: 'baby' }]) assert.throws(() => replay('football', setup, { ...log, ...bad }), { message: 'match' });
});

test('scenes make no difference at all', () => {
  const setup = { ...setupFor('football.pro', 7), half: 60 }, state = (m) => JSON.stringify([m.seed, m.t, m.pl.map((p) => [p.x, p.z, p.yaw, p.stam, p.yellow, p.off]), m.ball.x, m.ball.y, m.teams.map((t) => t.st)]);
  const cut = playFootball(setup), whole = playFootball(setup, { between: (m) => m.stT > (m.state === 'dead' ? 1 : 6) });
  assert.equal(state(whole.match), state(cut.match));
  assert.equal(whole.log.play, cut.log.play);
});

test('made-up matches are refused', () => {
  const setup = { ...setupFor('football.pro', 3), half: 30 }, { log } = playFootball(setup), daily = setupFor('daily.2027-03-04.football');
  const refuses = (change, why, s = setup) => assert.throws(() => replay('football', s, { ...log, ...change }), why ? { message: why } : /./);
  refuses({ play: '' }, 'unfinished');
  refuses({ play: log.play.slice(0, 4000) });
  refuses({ play: btoa('hello') });
  refuses({ play: btoa(atob(log.play).repeat(2)) }, 'play after the end');
  refuses({ play: btoa('\x01\x00\xff\x7f\xff\x7f\x00\x00') }, 'stick');
  refuses({ play: 5 }, 'length');
  refuses({ away: log.home }, 'teams');
  refuses({ home: 'constructor' }, 'teams');
  refuses({ side: 2 }, 'side');
  refuses({ shape: [[0, 0]] }, 'formation');
  refuses({ changes: [{ at: 1e9, shape: log.shape }] }, 'unfinished');
  refuses({}, undefined, daily); // a match between other teams
});

test('results sort by the size of the win, then by goals', () => {
  const board = { result: true }, order = [[1, 4], [0, 1], [2, 3], [0, 0], [3, 3], [1, 0], [4, 3], [2, 0], [5, 0], [6, 1]];
  assert.deepEqual([...order].sort((a, b) => resultScore(...a) - resultScore(...b)), order);
  for (const [a, b] of [...order, [0, 12], [21, 3]]) assert.equal(format(board, resultScore(a, b)), `${a}–${b}`);
});

test('the hub calls the teams what the game does', () => {
  assert.deepEqual(Object.values(TEAMS).filter((t) => t.nation).map((t) => [t.id, t.name]), Object.entries(SIDES).map(([id, name]) => [id, name.replace('the ', '')]));
});
