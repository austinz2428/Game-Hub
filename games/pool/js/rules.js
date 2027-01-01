// The games. Each one says how to rack, which balls may be hit first, and what a finished
// shot means. No DOM access: the computer player judges its simulated shots with this too.
(function () {
  const P = globalThis.Physics;
  const { W, H, R } = P;

  // ---- Racks ----

  // Every rack comes from this. deal() starts it from a seed, so the server can set up the same rack.
  let random = Math.random;

  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const GAP = 2 * R + 0.25;
  // Ball centres for rows of the given sizes, first row on the foot spot.
  function spots(rows, x0 = 750) {
    const out = [];
    rows.forEach((n, row) => { for (let c = 0; c < n; c++) out.push([x0 + row * GAP * Math.sqrt(3) / 2, 250 + (c - (n - 1) / 2) * GAP]); });
    return out;
  }
  const TRIANGLE = [1, 2, 3, 4, 5];
  const jitter = (luck = random) => (luck() - 0.5) * 0.12;
  function build(order, rows, cue = [250, 250], x0) {
    const at = spots(rows, x0);
    return [P.makeBall(0, ...cue), ...order.map((n, i) => P.makeBall(n, at[i][0] + jitter(), at[i][1] + jitter()))].sort((a, b) => a.n - b.n);
  }
  // Shuffle a rack but pin some balls to fixed places: { place: ball }.
  function pinned(numbers, fixed) {
    const rest = shuffle(numbers.filter((n) => !Object.values(fixed).includes(n)));
    return numbers.map((_, i) => fixed[i] ?? rest.pop());
  }

  // ---- Shared judging ----

  const up = (balls) => balls.filter((b) => b.on && b.n);
  const lowest = (balls) => { const l = up(balls); return l.length ? [l.reduce((a, b) => (a.n < b.n ? a : b))] : []; };
  const nextTurn = (s) => (s.turn + 1) % s.players;

  // The faults common to every pool game, or null for a legal shot.
  function fault(s, before, rec, breakRails) {
    if (rec.scratch) return 'scratch';
    if (rec.first === null) return 'miss';
    if (!s.game.targets(s, before).some((b) => b.n === rec.first)) return 'wrong';
    if (rec.pots.length) return null;
    if (s.isBreak) return rec.railBalls.size < breakRails ? 'break' : null;
    return rec.railAfter ? null : 'norail';
  }
  // Defaults for a verdict. hand: where the next player may place the cue ball.
  const verdict = (s, foul, more) => ({
    foul, keep: false, next: nextTurn(s), winner: null, why: '', gain: s.pts.map(() => 0),
    respot: [], rerack: false, assign: null, note: '', hand: foul ? 'any' : null, ...more,
  });

  // Strict rules: outside the break, some games only count a ball in the pocket that was called.
  const calls = (s) => !!(s.strict && s.game.calls && !s.isBreak);
  const counted = (s, rec) => (calls(s) ? rec.pots.filter((n) => rec.potAt[n] === rec.call) : rec.pots);
  const UNCALLED = 'Not the called pocket';

  const groupOf = (n) => (n === 8 || n === 0 ? null : n < 8 ? 'solids' : 'stripes');
  const other = (g) => (g === 'solids' ? 'stripes' : 'solids');
  const THIRDS = [[1, 5], [6, 10], [11, 15]];
  const inThird = (n, p) => n >= THIRDS[p][0] && n <= THIRDS[p][1];

  // Nine ball and ten ball: lowest ball first, the last number wins.
  function rotation(id, name, money, rows, blurb) {
    return {
      id, name, hero: money, blurb, players: 2, smash: true, count: money, moneyWinsEarly: money === 9,
      calls: money === 10, foulOut: true,
      strict: money === 10 ? 'Call your pocket. Three fouls in a row lose the rack.' : 'Three fouls in a row lose the rack.',
      rack: () => build(pinned(range(1, money), { 0: 1, 4: money }), rows),
      targets: (s, balls) => lowest(balls),
      judge(s, before, rec) {
        const v = verdict(s, fault(s, before, rec, 4));
        const left = up(before).length - rec.pots.length, good = counted(s, rec);
        if (rec.pots.includes(money)) {
          if (!v.foul && good.includes(money) && (this.moneyWinsEarly || left === 0)) return { ...v, winner: s.turn, why: `The ${money} ball went down clean.` };
          v.respot.push(money);
          v.note = `${money} ball back on its spot`;
        }
        v.keep = !v.foul && good.length > 0;
        if (!v.foul && !v.keep && rec.pots.length) v.note = UNCALLED;
        return v;
      },
      card: (s, balls) => ({ label: s.isBreak ? '' : `on the ${lowest(balls)[0]?.n ?? money}`, slots: range(1, money) }),
    };
  }

  const COLOUR_NAMES = { 16: 'yellow', 17: 'green', 18: 'brown', 19: 'blue', 20: 'pink', 21: 'black' };
  const COLOUR_SPOTS = { 16: [205, 333], 17: [205, 167], 18: [205, 250], 19: [500, 250], 20: [750, 250], 21: [920, 250] };
  const value = (n) => (n > 15 ? n - 14 : 1);

  const GAMES = [
    {
      id: 'eight', name: '8 ball', hero: 8, players: 2, smash: true,
      blurb: 'Clear your solids or stripes, then pot the 8.', calls: true,
      strict: 'Call your pocket. A pot anywhere else ends your turn, and the 8 in the wrong pocket loses.',
      rack() {
        const order = pinned(range(1, 15), { 4: 8 });
        // The two back corners must be one solid and one stripe.
        if ((order[10] < 8) === (order[14] < 8)) {
          const want = order[10] < 8;
          const k = order.findIndex((n, i) => n !== 8 && i !== 10 && i !== 14 && (n < 8) !== want);
          [order[14], order[k]] = [order[k], order[14]];
        }
        return build(order, TRIANGLE);
      },
      targets(s, balls) {
        const all = up(balls), g = s.groups && s.groups[s.turn];
        if (!g) return all.filter((b) => b.n !== 8);
        const mine = all.filter((b) => groupOf(b.n) === g);
        return mine.length ? mine : all.filter((b) => b.n === 8);
      },
      judge(s, before, rec) {
        const v = verdict(s, fault(s, before, rec, 4));
        const onEight = this.targets(s, before)[0]?.n === 8, good = counted(s, rec);
        if (s.strict && s.isBreak && v.foul) v.hand = 'line';
        if (rec.pots.includes(8)) {
          if (s.isBreak) { v.respot.push(8); v.note = '8 ball back on its spot'; }
          else if (onEight && !v.foul && good.includes(8)) return { ...v, winner: s.turn, why: 'The 8 ball went down clean.' };
          else return { ...v, winner: v.next, why: onEight ? (v.foul ? '{L} fouled while potting the 8 ball.' : '{L} potted the 8 ball in the wrong pocket.') : '{L} potted the 8 ball too early.' };
        }
        if (v.foul) return v;
        const pots = good.filter((n) => n !== 8);
        if (s.isBreak) v.keep = pots.length > 0;
        else if (!s.groups) {
          if (pots.length) {
            const g = groupOf(pots[0]);
            v.assign = s.turn ? [other(g), g] : [g, other(g)]; v.keep = true;
          }
        } else v.keep = pots.some((n) => groupOf(n) === s.groups[s.turn]);
        const mine = (n) => n !== 8 && (!s.groups || groupOf(n) === s.groups[s.turn]);
        if (!v.keep && calls(s) && rec.pots.some(mine)) v.note = UNCALLED;
        return v;
      },
      card(s, balls, p) {
        const g = s.groups && s.groups[p];
        if (!g) return { label: '', slots: Array(7).fill(null) };
        const mine = g === 'solids' ? range(1, 7) : range(9, 15);
        return { label: g, slots: mine.some((n) => balls[n].on) ? mine : [8, ...Array(6).fill(null)] };
      },
    },
    rotation('nine', '9 ball', 9, [1, 2, 3, 2, 1], 'Hit the lowest ball first. Pot the 9 at any time to win.'),
    rotation('ten', '10 ball', 10, [1, 2, 3, 4], 'Hit the lowest ball first. The 10 only counts when it is the last ball left.'),
    {
      id: 'straight', name: 'Straight pool', hero: 14, players: 2, goal: 25,
      blurb: 'Pot any ball for a point. Fouls cost one. First to 25.',
      calls: true, foulCost: 15, strict: 'Call your pocket, or the ball comes back up. A third foul in a row costs 15 more.',
      rack: () => build(shuffle(range(1, 15)), TRIANGLE),
      targets: (s, balls) => up(balls),
      judge(s, before, rec) {
        const v = verdict(s, fault(s, before, rec, 2));
        if (v.foul) { v.gain[s.turn] = -1; v.hand = rec.scratch ? 'line' : null; v.respot = rec.pots.slice(); return v; }
        if (calls(s) && !counted(s, rec).length) { // nothing in the called pocket, so nothing stays down
          v.respot = rec.pots.slice();
          if (rec.pots.length) v.note = UNCALLED;
          return v;
        }
        v.gain[s.turn] = rec.pots.length;
        v.keep = rec.pots.length > 0;
        if (s.pts[s.turn] + rec.pots.length >= this.goal) return { ...v, winner: s.turn, why: `${this.goal} points, clean across.` };
        if (up(before).length - rec.pots.length <= 1) { v.rerack = true; v.note = 'Fresh rack. Break it from the ball left out'; }
        return v;
      },
      card: (s, balls, p) => ({ label: 'of 25', tally: s.pts[p] }),
    },
    {
      id: 'onepocket', name: 'One pocket', hero: 1, players: 2, goal: 8,
      blurb: 'Only the corner pocket marked with your letter or number scores for you. First to 8 balls.',
      foulOut: true, strict: 'Three fouls in a row lose the rack.',
      home: [2, 5],
      rack: () => build(shuffle(range(1, 15)), TRIANGLE),
      targets: (s, balls) => up(balls),
      pockets(s) { return [this.home[s.turn]]; },
      judge(s, before, rec) {
        const v = verdict(s, fault(s, before, rec, 1));
        const mine = rec.pots.filter((n) => rec.potAt[n] === this.home[s.turn]);
        const theirs = rec.pots.filter((n) => !s.solo && rec.potAt[n] === this.home[v.next]);
        v.respot = rec.pots.filter((n) => !theirs.includes(n) && (v.foul || !mine.includes(n)));
        v.gain[v.next] = theirs.length;
        if (v.foul) {
          v.hand = rec.scratch ? 'line' : null;
          if (s.pts[s.turn] > 0) { // pay a ball back to the table
            v.gain[s.turn] = -1;
            const down = before.find((b) => b.n && !b.on);
            if (down) v.respot.push(down.n);
          }
        } else { v.gain[s.turn] = mine.length; v.keep = mine.length > 0; }
        for (const p of [s.turn, v.next]) if (s.pts[p] + v.gain[p] >= this.goal) return { ...v, winner: p, why: `${this.goal} balls in the right pocket.` };
        if (!v.foul && v.respot.length && !v.keep) v.note = 'Wrong pocket. Ball back on the table';
        return v;
      },
      card: (s, balls, p) => ({ label: 'of 8', tally: s.pts[p] }),
    },
    {
      id: 'cutthroat', name: 'Cutthroat', hero: 5, players: 3, smash: true,
      blurb: 'Three players, five balls each. Sink the others’ balls and be the last with any left.',
      strict: 'Each foul brings back one ball for each of the other players.',
      rack: () => build(shuffle(range(1, 15)), TRIANGLE),
      targets: (s, balls) => { const l = up(balls); return s.isBreak ? l : l.filter((b) => !inThird(b.n, s.turn)); },
      judge(s, before, rec) {
        const v = verdict(s, fault(s, before, rec, 4));
        const down = (n) => !before[n].on || rec.pots.includes(n);
        if (s.strict && v.foul) {
          for (const p of [0, 1, 2]) {
            const n = p === s.turn ? undefined : range(...THIRDS[p]).find(down);
            if (n) v.respot.push(n);
          }
        }
        const left = before.filter((b) => b.n && (!down(b.n) || v.respot.includes(b.n)));
        const alive = [0, 1, 2].filter((p) => left.some((b) => inThird(b.n, p)));
        if (alive.length <= 1) return { ...v, winner: alive[0] ?? s.turn, why: 'Last player with a ball on the table.' };
        v.keep = !v.foul && alive.includes(s.turn) && rec.pots.some((n) => s.isBreak || !inThird(n, s.turn));
        while (!alive.includes(v.next)) v.next = (v.next + 1) % 3;
        const out = [0, 1, 2].find((p) => !alive.includes(p) && up(before).some((b) => inThird(b.n, p)));
        if (out !== undefined) v.note = `{${out}} out`;
        return v;
      },
      card: (s, balls, p) => ({ label: THIRDS[p].join('–'), slots: range(...THIRDS[p]) }),
    },
    {
      id: 'snooker', name: 'Snooker', hero: 20, players: 2, table: 'snooker', plain: true, start: 'D',
      blurb: 'Pot a red, then any colour, and repeat. Clear the colours in order. Most points wins.',
      freeBall: true, strict: 'If a foul leaves you snookered, you get a free ball: any ball counts as the one you need.',
      rack() {
        const balls = build(range(1, 15), TRIANGLE, [205, 291], 750 + 2 * R + 1);
        for (const n of range(16, 21)) balls.push(P.makeBall(n, ...COLOUR_SPOTS[n]));
        return balls;
      },
      targets(s, balls) { return s.free ? up(balls) : this.on(s, balls); },
      on(s, balls) {
        const all = up(balls), reds = all.filter((b) => b.n < 16), colours = all.filter((b) => b.n > 15);
        if (s.stage === 'colour') return colours;
        return reds.length ? reds : lowest(balls);
      },
      judge(s, before, rec) {
        const legal = this.on(s, before).map((b) => b.n), onRed = legal[0] < 16, free = s.stage === 'colour';
        // A free ball stands in for the ball on: worth the same, and back on its spot if potted.
        const standIn = s.free && rec.first && !legal.includes(rec.first) ? rec.first : 0;
        if (standIn) legal.push(standIn);
        const worth = (n) => value(n === standIn ? legal[0] : n);
        const allowed = (n) => n === standIn || (onRed ? n < 16 : n === (standIn ? legal[0] : rec.first));
        const bad = rec.pots.filter((n) => !allowed(n));
        const foul = rec.scratch ? 'scratch' : rec.first === null ? 'miss' : !legal.includes(rec.first) ? 'wrong' : bad.length ? 'wrongpot' : null;
        const v = verdict(s, foul, { stage: 'red' });
        const clearing = !free && !onRed;
        v.respot = rec.pots.filter((n) => n > 15 && (n === standIn || !(clearing && !foul)));
        if (foul) {
          const cost = Math.max(4, ...[rec.first, ...rec.pots, clearing ? legal[0] : 0].map((n) => (n ? worth(n) : 0)));
          v.gain[v.next] = cost; v.hand = rec.scratch ? 'D' : null; v.cost = cost;
        } else {
          v.gain[s.turn] = rec.pots.reduce((t, n) => t + worth(n), 0);
          v.keep = rec.pots.length > 0;
          if (onRed && v.keep) v.stage = 'colour';
        }
        // Only the black left: a pot or a foul ends the frame, and a tie plays it again.
        // Alone, a foul just means trying the black again.
        if (s.solo && clearing && legal[0] === 21) {
          if (!foul && v.keep) return { ...v, winner: 0, why: `You scored ${s.pts[0] + v.gain[0]}${s.pts[1] ? ` and gave away ${s.pts[1]} in fouls` : ''}.` };
        } else if (clearing && legal[0] === 21 && (foul || v.keep)) {
          const pts = s.pts.map((p, i) => p + v.gain[i]);
          if (pts[0] === pts[1]) return { ...v, keep: false, respot: [21], hand: 'D', note: 'Scores level. Black goes back on its spot' };
          return { ...v, winner: pts[0] > pts[1] ? 0 : 1, why: `Final score ${Math.max(...pts)} to ${Math.min(...pts)}.` };
        }
        return v;
      },
      card(s, balls, p) {
        if (p !== s.turn) return { label: '', tally: s.pts[p] };
        if (s.free) return { label: 'free ball', tally: s.pts[p] };
        const t = this.targets(s, balls)[0]?.n;
        return { label: s.stage === 'colour' ? 'on a colour' : t < 16 ? 'on a red' : `on the ${COLOUR_NAMES[t] || 'black'}`, tally: s.pts[p] };
      },
    },
    {
      id: 'practice', name: 'Free play', hero: 0, players: 1,
      calls: true, strict: 'Call your pocket, or the ball comes back up.',
      blurb: 'Any ball, any order, no clock. Clear the table in as few shots as you can.',
      rack: () => build(shuffle(range(1, 15)), TRIANGLE),
      targets: (s, balls) => up(balls),
      judge(s, before, rec) {
        const v = verdict(s, rec.scratch ? 'scratch' : null, { keep: true });
        v.gain[0] = 1;
        const good = counted(s, rec);
        v.respot = rec.pots.filter((n) => !good.includes(n));
        if (v.respot.length && !v.foul) v.note = UNCALLED;
        if (up(before).length === good.length) { v.winner = 0; v.why = `Cleared in ${s.pts[0] + 1} shots.`; }
        return v;
      },
      card: (s) => ({ label: s.pts[0] === 1 ? 'shot' : 'shots', tally: s.pts[0] }),
    },
  ];

  // ---- State ----

  const byId = (id) => GAMES.find((g) => g.id === id) || GAMES[0];
  // solo: practising a game alone. Every turn is yours, and seat 1 stays empty: it only collects
  // the points you give away, and winning from it means you lost the rack.
  function start(game, turn = 0, strict = false, solo = false) {
    return { solo: solo && game.players === 2, shots: 0, strict: strict && !!game.strict, fouls: Array(game.players).fill(0), free: false, game, players: game.players, turn, isBreak: true, groups: null, stage: 'red', pts: Array(game.players).fill(0), hand: game.start || 'line' };
  }

  // What a finished shot means, with the strict penalty for a third foul in a row.
  function judge(s, before, rec) {
    const v = thirdFoul(s, s.game.judge(s, before, rec));
    return s.solo ? { ...v, next: 0 } : v;
  }
  function thirdFoul(s, v) {
    if (!s.strict || !v.foul || v.winner !== null || s.fouls[s.turn] < 2) return v;
    if (s.game.foulOut) return { ...v, winner: v.next, why: '{L} fouled three times in a row.' };
    if (s.game.foulCost) return { ...v, gain: v.gain.map((g, p) => (p === s.turn ? g - s.game.foulCost : g)), third: true };
    return v;
  }

  // The state for the next shot. balls are as they lie after restore().
  function advance(s, v, balls) {
    const next = {
      ...s, isBreak: v.foul === 'time' && s.isBreak, groups: v.assign || s.groups, stage: v.stage || s.stage, free: false,
      shots: s.shots + 1,
      pts: s.pts.map((p, i) => p + v.gain[i]), turn: v.keep ? s.turn : v.next, hand: v.hand,
      fouls: s.fouls.map((n, p) => (p !== s.turn ? n : v.foul && (s.game.foulOut || s.game.foulCost) ? (n + 1) % 3 : 0)),
    };
    next.free = !!(s.strict && s.game.freeBall && v.foul && !v.hand && !s.isBreak && snookered(balls, s.game.on(next, balls)));
    return next;
  }
  // Snookered: no ball that is on can be reached on both of its edges.
  function snookered(balls, on) {
    const c = balls[0], block = balls.filter((b) => b.on && b.n && !on.includes(b));
    const open = (x, y) => block.every((b) => {
      const dx = x - c.x, dy = y - c.y, t = Math.max(0, Math.min(1, ((b.x - c.x) * dx + (b.y - c.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(b.x - c.x - dx * t, b.y - c.y - dy * t) >= 2 * R - 0.5;
    });
    return on.length > 0 && !on.some((b) => {
      const d = Math.hypot(b.x - c.x, b.y - c.y) || 1, nx = -(b.y - c.y) / d * 2 * R, ny = (b.x - c.x) / d * 2 * R;
      return open(b.x + nx, b.y + ny) && open(b.x - nx, b.y - ny);
    });
  }

  const cueHome = (hand) => (hand === 'D' ? [205, 291] : [250, 250]);
  // Put balls back as the verdict asks and return a potted cue ball to the table.
  // luck: for trying a shot out, so that it doesn't use up the numbers the rack is dealt from.
  function restore(balls, v, luck) {
    if (v.rerack) {
      const rest = up(balls);
      const free = balls.filter((b) => b.n && !b.on);
      const at = spots(TRIANGLE);
      const inRack = (b) => b.x > 720 && b.x < 890 && Math.abs(b.y - 250) < 95;
      if (!rest.length) rest.push(Object.assign(free.pop(), { x: 750, y: 250, on: true }));
      else if (inRack(rest[0])) Object.assign(rest[0], { x: 750, y: 250 });
      if (balls[0].on && inRack(balls[0])) { balls[0].on = false; v.hand = 'line'; }
      free.forEach((b, i) => Object.assign(b, { x: at[i + 1][0] + jitter(luck), y: at[i + 1][1] + jitter(luck), on: true }));
    }
    for (const n of v.respot.slice().sort((a, b) => b - a)) {
      const b = balls[n];
      let spot = [750, 250];
      if (n > 15) {
        // Own spot, else the highest free one, else as close behind its own as possible.
        const order = [n, 21, 20, 19, 18, 17, 16].map((k) => COLOUR_SPOTS[k]);
        spot = order.find(([x, y]) => P.isFree(balls, x, y, n)) || order[0];
      }
      Object.assign(b, P.freeSpot(balls, spot[0], spot[1], n), { on: true });
    }
    if (!balls[0].on) Object.assign(balls[0], P.freeSpot(balls, ...cueHome(v.hand), 0), { on: true });
  }

  // Nearest place the hand rule allows.
  function clampHand(hand, x, y) {
    const lim = R + 0.5;
    y = Math.max(lim, Math.min(H - lim, y));
    x = Math.max(lim, Math.min(hand === 'line' ? 250 : hand === 'D' ? 205 : W - lim, x));
    if (hand === 'D') {
      const dx = x - 205, dy = y - 250, d = Math.hypot(dx, dy);
      if (d > 83) { x = 205 + dx * 83 / d; y = 250 + dy * 83 / d; }
    }
    return { x, y };
  }

  // Running out of time counts as a miss, except that an unplayed break is still to come.
  function timeout(s, balls) {
    const v = s.game.judge(s, balls, P.recorder());
    if (v.winner !== null) return v;
    return thirdFoul(s, { ...v, foul: 'time', hand: s.isBreak ? s.hand : v.hand });
  }

  globalThis.Rules = { deal: (next) => { random = next || Math.random; }, GAMES, byId, start, judge, calls, advance, restore, clampHand, timeout };
})();
