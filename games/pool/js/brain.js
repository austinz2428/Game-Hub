// The computer opponent: finds shots, tries them in the physics, plays the best one. No DOM access.
(function () {
  const P = globalThis.Physics;
  const { W, H, R } = P;

  // ---- Computer player ----

  // noise: aim error in degrees. tries: how many pots it weighs up. position: how much it cares
  // about the next shot. pace: speeds it tries, as multiples of what the pot needs. caution: how
  // much better than a safe shot a pot has to look. face: the ball that stands for it.
  const PLAYERS = [
    { id: 'dot', name: 'Dot', face: 1, about: 'Easy. Misses plenty and never plans ahead.', noise: 0.9, tries: 4, position: 0, pace: [1.4], caution: 0 },
    { id: 'rocco', name: 'Rocco', face: 3, about: 'Medium. Hits everything hard and hopes.', noise: 0.4, tries: 8, position: 0, pace: [2.6, 4], caution: 0 },
    { id: 'june', name: 'June', face: 2, about: 'Medium. Steady, with an eye on the next ball.', noise: 0.32, tries: 8, position: 0.5, pace: [1, 1.7, 2.6], caution: 0 },
    { id: 'walt', name: 'Walt', face: 7, about: 'Tricky. Turns down risky pots and hides the cue ball.', noise: 0.2, tries: 10, position: 1, pace: [1, 1.7], caution: 70 },
    { id: 'vera', name: 'Vera', face: 8, about: 'Hard. Rarely misses and always leaves the next shot.', noise: 0.06, tries: 14, position: 1, pace: [1, 1.7, 2.6], caution: 20 },
  ];
  const player = (id) => PLAYERS.find((p) => p.id === id) || PLAYERS[2];
  // The rival you picked, and whoever sits beside them in a three-player game.
  const seats = (id) => { const i = PLAYERS.findIndex((p) => p.id === id); return [PLAYERS[i], PLAYERS[i ? i - 1 : 1]]; };

  function clear(balls, ax, ay, bx, by, skip) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    for (const b of balls) {
      if (!b.on || skip.includes(b.n)) continue;
      let t = ((b.x - ax) * dx + (b.y - ay) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(b.x - ax - dx * t, b.y - ay - dy * t) < 2 * R - 0.5) return false;
    }
    return true;
  }

  // Object ball to pocket lines that are open, before thinking about the cue ball.
  function lines(balls, state) {
    const out = [], list = state.game.targets(state, balls);
    const open = state.game.pockets ? state.game.pockets(state) : [0, 1, 2, 3, 4, 5];
    for (const b of list) {
      for (const k of open) {
        const p = P.POCKET_AIM[k];
        const dist = Math.hypot(p.x - b.x, p.y - b.y) || 1;
        const ux = (p.x - b.x) / dist, uy = (p.y - b.y) / dist;
        if (k % 3 === 1 && Math.abs(uy) < 0.5) continue;
        if (!clear(balls, b.x, b.y, p.x, p.y, [0, b.n])) continue;
        out.push({ k, n: b.n, bx: b.x, by: b.y, ux, uy, dist, gx: b.x - ux * 2 * R, gy: b.y - uy * 2 * R });
      }
    }
    return out;
  }

  function pots(balls, state, cue = balls[0]) {
    const out = [];
    for (const l of lines(balls, state)) {
      const dx = l.gx - cue.x, dy = l.gy - cue.y, d = Math.hypot(dx, dy) || 1;
      const cos = (dx * l.ux + dy * l.uy) / d;
      if (cos < 0.22) continue;
      if (l.gx < R - 1 || l.gy < R - 1 || l.gx > W - R + 1 || l.gy > H - R + 1) continue;
      if (!clear(balls, cue.x, cue.y, l.gx, l.gy, [0, l.n])) continue;
      const ease = cos / (1 + l.dist / 350) / (1 + d / 700);
      out.push({ line: l, angle: Math.atan2(dy, dx), ease, d, dist: l.dist, cos });
    }
    return out.sort((a, b) => b.ease - a.ease);
  }

  // Allow for throw: see where the object ball really goes, then move the aim to cancel the error.
  function compensate(balls, line, shot) {
    const from = shot.pos || balls[0], want = Math.atan2(line.uy, line.ux);
    let aim = want;
    for (let i = 0; i < 2; i++) {
      const c = P.contact(balls, shot);
      if (!c || c.n !== line.n) return shot;
      let off = Math.atan2(c.oy, c.ox) - want;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      aim -= off;
      shot = { ...shot, angle: Math.atan2(line.by - Math.sin(aim) * 2 * R - from.y, line.bx - Math.cos(aim) * 2 * R - from.x) };
    }
    return shot;
  }

  function score(state, before, shot, level, random) {
    const { balls, rec } = P.simulate(before, shot);
    // Under called pockets, a lucky find is played by calling the pocket it goes in.
    if (shot.call === undefined && rec.pots.length) shot.call = rec.potAt[rec.pots[0]];
    rec.call = shot.call;
    const v = Rules.judge(state, before, rec);
    if (v.winner !== null) return v.winner === state.turn ? 1000 : -1000;
    const gained = v.gain.reduce((t, g, p) => t + (p === state.turn ? g : -g), 0);
    if (v.foul) return -200 + Math.min(0, gained) * 5;
    Rules.restore(balls, v, random);
    const next = Rules.advance(state, v, balls);
    const best = pots(balls, next)[0];
    const ease = best ? best.ease : 0;
    return (v.keep ? 100 + ease * 80 * level.position : -20 - ease * 60 * level.position) + gained * 6;
  }

  // Places to try the cue ball when the rules keep it behind the line or in the D.
  function handSpots(hand) {
    const list = [];
    for (const x of hand === 'D' ? [205, 170, 140] : [235, 150, 70]) {
      for (let y = 175; y <= 325; y += 25) list.push(hand === 'line' ? { x, y: 250 + (y - 250) * 2.6 } : Rules.clampHand(hand, x, y));
    }
    return list;
  }

  // Generator: yields between simulations so the page stays smooth, returns the shot to play.
  // Once hurry() is true it settles for the best shot found so far. The same random numbers give the same shot, which is
  // how the server knows that a shot really was the computer's.
  function* plan(state, balls, id, { hurry = () => false, random = Math.random } = {}) {
    const level = player(id), hand = state.hand;
    const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const wobble = (shot, k = 1) => ({
      ...shot,
      angle: shot.angle + gauss() * level.noise * k * Math.PI / 180,
      speed: shot.speed * (1 + gauss() * level.noise * 0.05),
    });

    if (state.isBreak && state.game.smash) {
      const pos = { x: 235, y: 250 + (random() - 0.5) * 120 };
      const apex = balls.filter((b) => b.n).reduce((a, b) => (a.x < b.x ? a : b));
      return wobble({ pos, angle: Math.atan2(apex.y - pos.y, apex.x - pos.x), speed: P.VMAX * 0.97, side: 0, lift: 0 }, 0.5);
    }

    const list = state.game.targets(state, balls);
    let options = [];
    if (hand === 'any') {
      for (const l of lines(balls, state)) {
        for (const turn of [0, 0.3, -0.3]) {
          for (const back of [110, 200]) {
            const a = Math.atan2(l.uy, l.ux) + turn;
            const pos = { x: l.gx - Math.cos(a) * back, y: l.gy - Math.sin(a) * back };
            if (!P.isFree(balls, pos.x, pos.y) || !clear(balls, pos.x, pos.y, l.gx, l.gy, [0, l.n])) continue;
            options.push({ line: l, pos, angle: a, d: back, dist: l.dist, cos: Math.cos(turn), ease: Math.cos(turn) / (1 + l.dist / 350) });
          }
        }
      }
      options.sort((a, b) => b.ease - a.ease);
    } else if (hand) {
      for (const pos of handSpots(hand)) {
        if (P.isFree(balls, pos.x, pos.y)) for (const o of pots(balls, state, pos)) options.push({ ...o, pos });
      }
      options.sort((a, b) => b.ease - a.ease);
    } else options = pots(balls, state);

    const ranked = [];
    const lifts = level.position ? [0, 0.6, -0.6] : [0];
    for (const o of options.slice(0, level.tries)) {
      if (ranked.length && hurry()) break;
      // Enough pace to reach the pocket, then a firmer version for position.
      const need = Math.sqrt(2 * P.ROLL * (o.dist + 60)) / Math.max(0.3, o.cos) * 1.35 + o.d * 0.3;
      for (const speed of level.pace.map((k) => need * k)) {
        for (const lift of lifts) {
          const shot = compensate(balls, o.line, { call: o.line.k, pos: o.pos, angle: o.angle, speed: Math.min(speed, P.VMAX * 0.9), side: 0, lift });
          ranked.push({ shot, s: score(state, balls, shot, level, random) });
          yield;
        }
      }
    }
    ranked.sort((a, b) => b.s - a.s);

    // Prefer shots that still work with this player's aim error.
    let best = null;
    for (const r of ranked.slice(0, 5)) {
      let sum = r.s;
      for (let i = 0; i < 4; i++) { sum += score(state, balls, wobble(r.shot), level, random); yield; }
      if (!best || sum / 5 > best.s) best = { shot: r.shot, s: sum / 5 };
    }

    if (best) best.s -= level.caution;
    if (!best || best.s < -40 + level.caution / 2) {
      // Nothing worth potting: look for any legal contact, straight or off a cushion.
      const pos = hand ? { x: balls[0].x, y: balls[0].y } : null;
      const from = pos || balls[0];
      const angles = [];
      const near = list.slice().sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y)).slice(0, 7);
      for (const b of near) {
        const a = Math.atan2(b.y - from.y, b.x - from.x), w = Math.asin(Math.min(1, 2 * R / Math.hypot(b.y - from.y, b.x - from.x)));
        for (const k of [-0.8, -0.4, 0, 0.4, 0.8]) angles.push(a + w * k);
      }
      for (let i = 0; i < 60; i++) angles.push(i / 60 * Math.PI * 2 + random() * 0.1);
      for (const angle of angles) {
        if (best && hurry()) break;
        for (const speed of [750, 1500]) {
          const shot = { pos, angle, speed, side: 0, lift: 0 };
          const s = score(state, balls, shot, level, random);
          if (!best || s > best.s) best = { shot, s };
          yield;
        }
        if (best.s > 60) break; // a pot turned up
      }
    }
    return wobble(best.shot);
  }

  globalThis.Brain = { plan, player, seats, PLAYERS };
})();
