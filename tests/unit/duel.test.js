import assert from 'node:assert/strict';
import test from 'node:test';
import { Duel, stamp } from '../../games/football/js/duel.js';
import { Match } from '../../games/football/js/sim.js';
import { TEAMS, shapeOf } from '../../games/football/js/teams.js';
import { seeded } from '../../shared/random.js';
import { footballer } from './play.js';

const shape = (teams) => (side, slots) => shapeOf(teams[side], { f: 'custom', custom: slots }).slots;

/** Two computers with their own clocks, screens and scenes, and a line between them that is slow, uneven and loses messages.
 *  Time is made up, so a match takes as long as the sums do. */
function twoComputers({ seed, trip, uneven = 0, lost = 0, half = 60, frames = [60, 60], drift = 1, until = () => false, reload = false }) {
  const luck = seeded(seed), ids = Object.keys(TEAMS), teams = [TEAMS[ids[seed % ids.length]], TEAMS[ids[(seed + 5) % ids.length]]], post = [];
  let time = 0;
  const pc = [0, 1].map((seat) => {
    const c = { seat, acc: 0, next: seat * 130, held: 0, frames: 0, scene: 0, clock: () => time * (seat ? drift : 1) + seat * 5000 };
    c.open = () => {
      c.m = new Match({ home: teams[0], away: teams[1], human: seat, both: true, difficulty: 'pro', halfSeconds: half, seed });
      c.duel = new Duel({ seat, now: c.clock, shape: shape(teams), send: (m) => { if (luck() >= lost) post.push({ at: time + trip / 2 + luck() * uneven, to: 1 - seat, m: JSON.stringify(m) }); } });
      c.act = footballer(seeded(seed * 2 + seat));
    };
    c.open();
    return c;
  });
  let reloaded = false;
  while (time < 400000 && !pc.every((c) => c.m.state === 'fulltime') && !until(pc)) {
    time += 1;
    for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= time) { const [p] = post.splice(i, 1); pc[p.to].duel.hear(JSON.parse(p.m)); }
    for (const c of pc) {
      if (time < c.next) continue;
      const dt = 1000 / frames[c.seat]; c.next += dt; c.frames++;
      const { m, duel } = c, t = c.clock() / 1000; c.acc = Math.min(c.acc + dt / 1000 * (drift && c.seat ? drift : 1) * duel.pace, 5 / 60);
      let held = false, press = null; // a press is delivered once
      const take = () => { const q = press || c.act(m); press = { ...q, hit: {} }; return q; };
      if (!m.onlooking) duel.feed(take);
      while (c.acc >= 1 / 60 && m.state !== 'fulltime') {
        if (m.mark && m.state !== 'dead') { c.scene ||= t + 1 + luck() * 4; if (t > c.scene) { c.scene = 0; m.carryOn(); } } // whoever watches decides how long
        if (!m.onlooking) duel.feed(take);
        if (!duel.step(m)) { held = true; c.acc = 1 / 60; break; }
        m.ev.length = 0; c.acc -= 1 / 60;
        if (m.state === 'fulltime') c.end = stamp(m); // players walk off in their own time from here
      }
      if (held) c.held++;
      if (c.seat === 1 && !c.shaped && duel.f > 900) { c.shaped = true; duel.reshape(shapeOf(teams[1], { f: '352' }).slots); }
      duel.beat(held);
    }
    if (reload && !reloaded && pc[1].duel.f > 2000) { // the friend loads the page again and gets everything back
      reloaded = true; const c = pc[1]; post.length = 0; c.open(); c.scene = 0; c.duel.load(pc[0].duel.save());
      while (!c.duel.rush(c.m, 1e9));
      assert(c.duel.f > 1900, 'caught up');
    }
  }
  return { pc, time };
}

const same = (pc) => { // the one behind catches up with steps both know
  const [a, b] = pc; assert(!a.duel.split && !b.duel.split, 'the two matches split');
  assert.equal(a.m.state, 'fulltime'); assert.equal(b.m.state, 'fulltime'); assert.equal(a.duel.f, b.duel.f); assert(a.duel.f > 7000, `${a.duel.f} steps exchanged`);
  assert(a.end); assert.equal(a.end, b.end); assert.deepEqual(a.m.teams.map((t) => [t.score, t.st]), b.m.teams.map((t) => [t.score, t.st]));
};

for (const [name, line] of Object.entries({
  'next door': { trip: 2 },
  'across the country': { trip: 60, uneven: 12, lost: 0.01 },
  'across an ocean, on bad Wi-Fi': { trip: 180, uneven: 40, lost: 0.05 },
  'on screens of a different speed, with clocks that drift': { trip: 40, uneven: 8, frames: [144, 50], drift: 1.001 },
})) {
  test(`two people get the same match ${name}`, () => {
    const { pc } = twoComputers({ seed: 3, ...line });
    same(pc);
    const [a, b] = pc, rough = pc.map((c) => c.held / c.frames), late = a.duel.delay * 1000 / 60;
    assert(late < line.trip / 2 + 115, `buttons are ${late} ms late`);
    for (const r of rough) assert(r < 0.3, `held up ${Math.round(r * 100)}% of the time, scenes and all`);
    assert.notEqual(a.m.ctrl, b.m.ctrl); assert(a.m.ctrl.team === 0 && b.m.ctrl.team === 1);
  });
}

test('a friend who loads the page again comes back to the same match', () => same(twoComputers({ seed: 8, trip: 50, uneven: 10, reload: true }).pc));

const PLAIN = { x: 0, z: 0, sprint: false, held: {}, hit: {} };
test('each person has their own player, and their own shot meter', () => {
  const m = new Match({ home: TEAMS.rav, away: TEAMS.mar, human: 1, both: true, difficulty: 'pro', halfSeconds: 120, seed: 5 }), taker = m.setup.taker;
  assert.equal(m.pad[0].ctrl, taker); assert.equal(m.ctrl, m.pad[1].ctrl); assert.equal(m.ctrl.team, 1);
  const go = (a, b, n) => { for (let i = 0; i < n; i++) m.step([{ ...PLAIN, ...a }, { ...PLAIN, ...b }]); };
  // the kick-off is theirs to take, and holding a button while the other side waits charges only one meter
  go({ held: { lob: true }, hit: { lob: true } }, {}, 1); go({ held: { lob: true } }, {}, 20);
  assert(m.pad[0].charge > 0.3 && m.pad[1].charge === 0 && m.charge === 0);
  go({}, {}, 40); assert.equal(m.state, 'play');
  const was = m.pad.map((p) => p.ctrl); go({ z: -1, sprint: true }, { z: 1, sprint: true }, 50);
  m.pad.forEach((p, i) => { if (p.ctrl === was[i] && !p.ctrl.act) assert(Math.sign(p.ctrl.vz) === (i ? 1 : -1), `player ${i} runs ${p.ctrl.vz}`); });
  // without anybody at the controls the ball changes hands between two even sides
  const both = twoComputers({ seed: 2, trip: 30, half: 90 }).pc[0].m.teams;
  for (const t of both) assert(t.st.passes > 15, `${t.st.passes} passes`);
});

test('nonsense from the other side is ignored', () => {
  const d = new Duel({ seat: 0, send() {}, now: () => 0 });
  for (const bad of [{}, { from: 5, d: [1, 1, 1] }, { from: 0, d: ['x', 0, 0] }, { from: 0, d: [99999, 0, 0] }, { from: 0, d: [NaN, 0, 0] }, { from: -1, d: null }]) { d.hear(bad); assert.equal(d.got, 0); }
  d.hear({ from: 0, d: [0, 0, 0, 1, 2, 3], ack: 50, s: 1, e: null }); assert.equal(d.got, 2); assert.equal(d.ack, 0);
  d.hear({ from: 0, d: [0, 0, 0, 1, 2, 3, 4, 5, 6], ack: 0, s: 1 }); assert.equal(d.got, 3);
});
