// Table geometry and ball physics. No DOM access, so the AI and tests can run it headless.
//
// Units: 1000 x 500 is the cloth between cushion noses, y points down.
// Each ball has a velocity (vx, vy), a roll (sx, sy) and a side spin (z). Roll and spin are
// stored as surface speeds: a ball rolls without slipping when s equals v.
(function () {
  const W = 1000, H = 500, R = 15;
  const DT = 1 / 1000;
  // A ball is 57.15 mm across, so one unit is 1.905 mm and gravity is 5150 units/s2.
  const METRE = 0.001905;
  const SLIDE = 980;       // deceleration while the ball skids: friction of 0.19 on worsted cloth
  const ROLL = 62;         // deceleration while it rolls: 0.012, a quick but not slippery table
  const SPIN_DECAY = 520;  // loss of side spin on the cloth
  const BALL_E = 0.95;
  const RAIL_MU = 0.2;
  const LIP = 1500;        // pull on a ball whose centre is over the edge of a pocket
  const VMAX = 4000;       // 7.6 m/s, a hard break

  const POCKETS = [
    { x: -14, y: -14, r: 28, vis: 35 }, { x: 500, y: -26, r: 25, vis: 30 }, { x: 1014, y: -14, r: 28, vis: 35 },
    { x: -14, y: 514, r: 28, vis: 35 }, { x: 500, y: 526, r: 25, vis: 30 }, { x: 1014, y: 514, r: 28, vis: 35 },
  ];
  // Where to send an object ball so it drops cleanly.
  const POCKET_AIM = [
    { x: 4, y: 4 }, { x: 500, y: -6 }, { x: 996, y: 4 },
    { x: 4, y: 496 }, { x: 500, y: 506 }, { x: 996, y: 496 },
  ];

  const topLeft = [[22, -26], [42, 0], [464, 0], [474, -26]];
  const left = [[-26, 22], [0, 42], [0, 458], [-26, 478]];
  const flipX = (p) => p.map(([x, y]) => [W - x, y]);
  const flipY = (p) => p.map(([x, y]) => [x, H - y]);
  const CUSHIONS = [topLeft, flipX(topLeft), flipY(topLeft), flipX(flipY(topLeft)), left, flipX(left)];
  const SEGS = [];
  for (const c of CUSHIONS) {
    for (let i = 0; i < 3; i++) {
      const [ax, ay] = c[i], [bx, by] = c[i + 1];
      SEGS.push({ ax, ay, dx: bx - ax, dy: by - ay, len2: (bx - ax) ** 2 + (by - ay) ** 2 });
    }
  }

  const makeBall = (n, x, y) => ({ n, x, y, vx: 0, vy: 0, sx: 0, sy: 0, z: 0, on: true, moving: false, rx: 0, ry: 0, rz: 0 });
  const cloneBalls = (balls) => balls.map((b) => ({ ...b }));

  // side and lift are the tip offset on the cue ball, -1..1 (right and up are positive).
  function strike(ball, angle, speed, side, lift) {
    // Browsers may differ in the last digit of sin and cos. Rounding it away keeps a shot
    // identical on both screens of an online game; the rest is exact arithmetic everywhere.
    const cx = Math.round(Math.cos(angle) * 1e10) / 1e10, cy = Math.round(Math.sin(angle) * 1e10) / 1e10;
    // Off centre, more of the cue's energy goes into spin and less into pace.
    speed /= 1 + 0.144 * (side * side + lift * lift);
    ball.vx = cx * speed; ball.vy = cy * speed;
    const roll = speed * 1.25 * lift;
    ball.sx = cx * roll; ball.sy = cy * roll;
    ball.z = -speed * 1.1 * side;
    ball.moving = true;
  }

  function integrate(b) {
    b.x += b.vx * DT; b.y += b.vy * DT;
    b.rx += b.sx * DT; b.ry += b.sy * DT; b.rz += b.z * DT;
    const ux = b.vx - b.sx, uy = b.vy - b.sy;
    const u = Math.sqrt(ux * ux + uy * uy);
    if (u > 3.5 * SLIDE * DT) {
      const k = SLIDE * DT / u;
      b.vx -= ux * k; b.vy -= uy * k;
      b.sx += 2.5 * ux * k; b.sy += 2.5 * uy * k;
    } else {
      let vx = (5 * b.vx + 2 * b.sx) / 7, vy = (5 * b.vy + 2 * b.sy) / 7;
      const v = Math.sqrt(vx * vx + vy * vy);
      if (v <= ROLL * DT * 2) vx = vy = 0;
      else { const k = 1 - ROLL * DT / v; vx *= k; vy *= k; }
      b.vx = b.sx = vx; b.vy = b.sy = vy;
    }
    const dz = SPIN_DECAY * DT * (b.vx || b.vy ? 1 : 4); // do not wait on a ball spinning in place
    b.z = Math.abs(b.z) <= dz ? 0 : b.z - Math.sign(b.z) * dz;
    if (!b.vx && !b.vy && !b.sx && !b.sy && !b.z) b.moving = false;
  }

  // Friction between two balls drops as they slide faster over each other (measured by Marlow,
  // fitted by Alciatore). The series stands in for exp(), which browsers may round differently.
  function ballFriction(slip) {
    const x = 1.088 * slip * METRE;
    return 0.01 + 0.108 / (1 + x + x * x / 2 + x * x * x / 6);
  }

  function collide(a, b, emit) {
    let dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= 4 * R * R || d2 === 0) return;
    const wx = b.vx - a.vx, wy = b.vy - a.vy;
    const B = dx * wx + dy * wy;
    if (B >= 0) { // already separating: only undo the overlap
      const d = Math.sqrt(d2), push = (2 * R - d) / 2 / d;
      a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
      return;
    }
    // Rewind to the instant of contact so the collision angle is exact.
    const A = wx * wx + wy * wy;
    const t = Math.min(DT, (B + Math.sqrt(B * B - A * (d2 - 4 * R * R))) / A);
    a.x -= a.vx * t; a.y -= a.vy * t; b.x -= b.vx * t; b.y -= b.vy * t;
    dx = b.x - a.x; dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy), nx = dx / d, ny = dy / d;
    const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (vn > 0) {
      const jn = vn * (1 + BALL_E) / 2;
      // The faces rub sideways (cut and side spin) and up or down (follow and draw). Sideways
      // friction throws the object ball off the line of centres; the other part passes on spin.
      const across = (a.vx - b.vx) * -ny + (a.vy - b.vy) * nx + a.z + b.z;
      const upward = -((a.sx + b.sx) * nx + (a.sy + b.sy) * ny);
      const slip = Math.sqrt(across * across + upward * upward);
      const j = slip > 1e-9 ? Math.min(ballFriction(slip) * jn, slip / 7) / slip : 0;
      const jt = -j * across, lift = 2.5 * j * upward;
      a.vx += -nx * jn - ny * jt; a.vy += -ny * jn + nx * jt;
      b.vx += nx * jn + ny * jt; b.vy += ny * jn - nx * jt;
      a.z += 2.5 * jt; b.z += 2.5 * jt;
      a.sx += nx * lift; a.sy += ny * lift; b.sx += nx * lift; b.sy += ny * lift;
      a.moving = b.moving = true;
      if (emit) emit('hit', a, b, vn);
    }
    a.x += a.vx * t; a.y += a.vy * t; b.x += b.vx * t; b.y += b.vy * t;
  }

  function cushions(b, emit) {
    for (const s of SEGS) {
      let t = ((b.x - s.ax) * s.dx + (b.y - s.ay) * s.dy) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = b.x - s.ax - s.dx * t, dy = b.y - s.ay - s.dy * t;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      b.x += nx * (R - d); b.y += ny * (R - d);
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) continue;
      const e = Math.max(0.62, 0.86 - Math.abs(vn) * 0.00006);
      const jn = -vn * (1 + e);
      const slip = b.vx * -ny + b.vy * nx - b.z;
      const lim = RAIL_MU * jn;
      const jt = -Math.max(-lim, Math.min(lim, slip * 2 / 7));
      b.vx += nx * jn - ny * jt; b.vy += ny * jn + nx * jt;
      b.z -= 2.5 * jt;
      // The nose sits above centre and kills most of the roll into the rail.
      const sn = b.sx * nx + b.sy * ny;
      b.sx -= nx * sn * 1.25; b.sy -= ny * sn * 1.25;
      if (emit) emit('rail', b, null, -vn);
    }
  }

  function pockets(b, emit) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < 6; i++) {
      const p = POCKETS[i], px = b.x - p.x, py = b.y - p.y, d = Math.sqrt(px * px + py * py);
      if (d < p.r) { best = i; break; }
      if (d < p.vis) { b.vx -= px / d * LIP * DT; b.vy -= py / d * LIP * DT; } // tipping over the lip
      if (d < bestD) { bestD = d; if (b.x < -20 || b.y < -20 || b.x > W + 20 || b.y > H + 20) best = i; }
    }
    if (best < 0) return;
    b.on = false; b.moving = false;
    if (emit) emit('pot', b, best, Math.hypot(b.vx, b.vy));
    b.vx = b.vy = b.sx = b.sy = b.z = 0;
  }

  function step(balls, emit) {
    const n = balls.length;
    let any = false;
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (b.on && b.moving) { integrate(b); any = true; }
    }
    if (!any) return false;
    for (let i = 0; i < n; i++) {
      const a = balls[i];
      if (!a.on || !a.moving) continue;
      for (let j = 0; j < n; j++) {
        const b = balls[j];
        if (j === i || !b.on || (j < i && b.moving)) continue; // moving pairs are met once
        const dx = a.x - b.x;
        if (dx > 30 || dx < -30) continue;
        const dy = a.y - b.y;
        if (dy > 30 || dy < -30) continue;
        collide(a, b, emit);
      }
    }
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (!b.on || !b.moving) continue;
      if (b.x > R && b.x < W - R && b.y > R && b.y < H - R) continue;
      cushions(b, emit);
      pockets(b, emit);
    }
    return true;
  }

  // Collects the facts the rules need from a stream of physics events.
  function recorder() {
    const rec = { first: null, railAfter: false, railBalls: new Set(), pots: [], potAt: {}, scratch: false };
    rec.emit = (type, a, b) => {
      if (type === 'hit') {
        if (rec.first === null && (a.n === 0 || b.n === 0)) rec.first = a.n === 0 ? b.n : a.n;
      } else if (type === 'rail') {
        if (rec.first !== null) rec.railAfter = true;
        if (a.n) rec.railBalls.add(a.n);
      } else if (type === 'pot') {
        if (a.n === 0) rec.scratch = true; else { rec.pots.push(a.n); rec.potAt[a.n] = b; }
      }
    };
    return rec;
  }

  function simulate(balls, shot) {
    const copy = cloneBalls(balls);
    const cue = copy[0];
    if (shot.pos) { cue.x = shot.pos.x; cue.y = shot.pos.y; cue.on = true; }
    strike(cue, shot.angle, shot.speed, shot.side || 0, shot.lift || 0);
    const rec = recorder();
    for (let i = 0; i < 40000 && step(copy, rec.emit); i++);
    return { balls: copy, rec };
  }

  // How the cue ball and the first ball it meets leave each other, throw and spin included:
  // { n, ox, oy, cx, cy } with both velocities just after contact, or null if a cushion comes first.
  function contact(balls, shot) {
    const copy = cloneBalls(balls), cue = copy[0];
    if (shot.pos) { cue.x = shot.pos.x; cue.y = shot.pos.y; cue.on = true; }
    strike(cue, shot.angle, shot.speed, shot.side || 0, shot.lift || 0);
    let out = null, done = false;
    const emit = (type, a, b) => {
      if (done) return;
      done = true;
      if (type !== 'hit') return;
      const o = a.n ? a : b, c = a.n ? b : a;
      out = { n: o.n, ox: o.vx, oy: o.vy, cx: c.vx, cy: c.vy };
    };
    for (let i = 0; i < 12000 && !done && step(copy, emit); i++);
    return out;
  }

  function segDistance(x, y) {
    let best = Infinity;
    for (const s of SEGS) {
      let t = ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - s.ax - s.dx * t, y - s.ay - s.dy * t);
      if (d < best) best = d;
    }
    return best;
  }

  // First thing the cue ball meets along an angle: { x, y, ball } with ball null for a cushion.
  function castCue(balls, angle) {
    const c = balls[0], ux = Math.cos(angle), uy = Math.sin(angle);
    let t = Infinity, ball = null;
    for (const b of balls) {
      if (!b.on || b.n === 0) continue;
      const dx = b.x - c.x, dy = b.y - c.y;
      const along = dx * ux + dy * uy;
      if (along <= 0) continue;
      const off2 = dx * dx + dy * dy - along * along;
      if (off2 >= 4 * R * R) continue;
      const hit = along - Math.sqrt(4 * R * R - off2);
      if (hit < t) { t = Math.max(0, hit); ball = b; }
    }
    let s = 0;
    for (let i = 0; i < 2500 && s < t; i++) {
      const x = c.x + ux * s, y = c.y + uy * s;
      // Leaving a cushion the ball is touching must not count as hitting it.
      const d = segDistance(x, y) - R;
      if (d < 0.05 && segDistance(x + ux, y + uy) - R < d) { t = s; ball = null; break; }
      if (POCKETS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r)) { t = s; ball = null; break; }
      s += Math.max(d, 0.5);
    }
    if (s < t && !ball) t = s;
    return { x: c.x + ux * t, y: c.y + uy * t, t, ball };
  }

  function isFree(balls, x, y, ignore = 0) {
    if (x < R || y < R || x > W - R || y > H - R) return false;
    return balls.every((b) => !b.on || b.n === ignore || Math.hypot(b.x - x, b.y - y) >= 2 * R + 0.1);
  }

  function freeSpot(balls, x, y, ignore) {
    for (let d = 0; d < 500; d += 3) {
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
        if (isFree(balls, x + dx, y + dy, ignore)) return { x: x + dx, y: y + dy };
      }
    }
    return { x, y };
  }

  const speedFor = (power) => VMAX * (0.03 + 0.97 * Math.pow(power, 1.5));
  const powerFor = (speed) => Math.pow(Math.max(0, (speed / VMAX - 0.03) / 0.97), 1 / 1.5);

  globalThis.Physics = {
    W, H, R, DT, VMAX, ROLL, POCKETS, POCKET_AIM, CUSHIONS,
    makeBall, cloneBalls, strike, step, recorder, simulate, contact, castCue, isFree, freeSpot, speedFor, powerFor,
  };
})();
