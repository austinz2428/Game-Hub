// Canvas drawing: the table, lit rolling balls, the cue and the aiming guide.
(function () {
  const { W, H, R, POCKETS, CUSHIONS } = Physics;
  const FRAME = 62; // rail width outside the cushion nose

  // ---- Balls: each is shaded per pixel from its 3D orientation ----

  const COLOURS = {
    0: [250, 246, 234], 1: [246, 186, 24], 2: [24, 52, 158], 3: [214, 34, 28], 4: [98, 40, 148],
    5: [240, 108, 22], 6: [12, 122, 66], 7: [134, 28, 30], 8: [22, 22, 26],
    // Snooker balls carry no numbers: red, yellow, green, brown, blue, pink, black.
    21: [186, 20, 26], 22: [244, 196, 30], 23: [8, 104, 62], 24: [122, 66, 30], 25: [26, 74, 190], 26: [240, 130, 160], 27: [20, 20, 24],
  };
  // Which painted ball stands for number n in a game.
  const lookOf = (n, plain) => (!plain || !n ? n : n < 16 ? 21 : n + 6);
  const IVORY = [248, 243, 230];
  const DIGIT = 64;
  const digits = {};
  function digitMap(n) {
    if (digits[n]) return digits[n];
    const c = document.createElement('canvas');
    c.width = c.height = DIGIT;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = `700 ${n > 9 ? 40 : 46}px "Barlow Semi Condensed", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const m = g.measureText(n);
    const y = DIGIT / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    g.fillText(n, DIGIT / 2, y);
    if (n === 6 || n === 9) g.fillRect(22, y + 4, 20, 4);
    const d = g.getImageData(0, 0, DIGIT, DIGIT).data, a = new Float32Array(DIGIT * DIGIT);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
    return (digits[n] = a);
  }
  const ramp = (e0, e1, x) => { const t = (x - e0) / (e1 - e0); return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); };

  // m holds the ball's own axes in table space: [X, Y, Z]. The number sits on +X and -X.
  function paintBall(canvas, n, m, r, turned) {
    const size = Math.ceil(r) * 2 + 2;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const img = g.createImageData(size, size), px = img.data;
    const c = size / 2, plain = n > 20, base = COLOURS[plain ? n : n > 8 ? n - 8 : n], striped = n > 8 && !plain;
    const digit = n && !plain ? digitMap(n) : null, soft = 1.3 / r;
    let i = 0;
    for (let py = 0; py < size; py++) {
      for (let qx = 0; qx < size; qx++, i += 4) {
        const x = (qx + 0.5 - c) / r, y = (py + 0.5 - c) / r, d2 = x * x + y * y;
        const edge = (1 - Math.sqrt(d2)) * r + 0.5;
        if (edge <= 0) continue;
        const z = Math.sqrt(Math.max(0, 1 - d2));
        const wx = turned ? -y : x, wy = turned ? x : y;
        const lx = wx * m[0] + wy * m[1] + z * m[2];
        const ly = wx * m[3] + wy * m[4] + z * m[5];
        const lz = wx * m[6] + wy * m[7] + z * m[8];
        let cr = base[0], cg = base[1], cb = base[2];
        if (n === 0) {
          const far = Math.max(Math.abs(lx), Math.abs(ly), Math.abs(lz));
          const dot = ramp(0.985 - soft * 0.2, 0.985 + soft * 0.2, far);
          cr += (206 - cr) * dot; cg += (48 - cg) * dot; cb += (40 - cb) * dot;
        } else if (!plain) {
          let white = striped ? ramp(0.56 - soft, 0.56 + soft, Math.abs(lz)) : 0;
          const off = Math.hypot(ly, lz);
          white = Math.max(white, 1 - ramp(0.47 - soft, 0.47 + soft, off));
          cr += (IVORY[0] - cr) * white; cg += (IVORY[1] - cg) * white; cb += (IVORY[2] - cb) * white;
          if (off < 0.46) {
            const u = ((lx > 0 ? ly : -ly) / 0.9 + 0.5) * DIGIT, v = (lz / 0.9 + 0.5) * DIGIT;
            const ui = u | 0, vi = v | 0;
            if (ui >= 0 && vi >= 0 && ui < DIGIT - 1 && vi < DIGIT - 1) {
              const fu = u - ui, fv = v - vi, k = vi * DIGIT + ui;
              const ink = (digit[k] * (1 - fu) + digit[k + 1] * fu) * (1 - fv) + (digit[k + DIGIT] * (1 - fu) + digit[k + DIGIT + 1] * fu) * fv;
              cr *= 1 - ink * 0.92; cg *= 1 - ink * 0.92; cb *= 1 - ink * 0.9;
            }
          }
        }
        const lit = Math.max(0, -0.36 * x - 0.46 * y + 0.81 * z);
        const shade = (0.34 + 0.76 * lit) * (0.72 + 0.28 * z);
        const h = Math.max(0, -0.189 * x - 0.242 * y + 0.951 * z);
        const h2 = h * h, h8 = h2 * h2 * h2 * h2, h64 = h8 * h8 * h8 * h8 * h8 * h8 * h8 * h8;
        const gloss = h64 * h64 * 235 + h8 * 14;
        const rim = (1 - z) * (1 - z) * 0.3; // cloth colour bouncing back
        px[i] = cr * shade + gloss + 20 * rim;
        px[i + 1] = cg * shade + gloss + 120 * rim;
        px[i + 2] = cb * shade + gloss + 210 * rim;
        px[i + 3] = edge >= 1 ? 255 : edge * 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  function rollMatrix(m, dx, dy, dz) {
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      const ux = dx / d, uy = dy / d, c = Math.cos(d / R), s = Math.sin(d / R);
      for (let i = 0; i < 9; i += 3) {
        const a = m[i] * ux + m[i + 1] * uy, z = m[i + 2], b = a * c + z * s;
        m[i] += (b - a) * ux; m[i + 1] += (b - a) * uy; m[i + 2] = z * c - a * s;
      }
    }
    if (dz) {
      const c = Math.cos(dz / R), s = Math.sin(dz / R);
      for (let i = 0; i < 9; i += 3) {
        const x = m[i], y = m[i + 1];
        m[i] = x * c - y * s; m[i + 1] = x * s + y * c;
      }
    }
  }
  // Number facing the viewer, upright on screen.
  const faceUp = (turned) => (turned ? [0, 0, 1, 0, 1, 0, -1, 0, 0] : [0, 0, 1, 1, 0, 0, 0, 1, 0]);

  class BallSprite {
    constructor(n, m) { this.n = this.look = n; this.m = m || BallSprite.random(); this.canvas = document.createElement('canvas'); this.key = ''; }
    static random() {
      const m = faceUp(false);
      rollMatrix(m, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, Math.random() * 90);
      return m;
    }
    roll(dx, dy, dz) { if (dx || dy || dz) { rollMatrix(this.m, dx, dy, dz); this.key = ''; } }
    image(r, turned) {
      const key = r.toFixed(2) + turned;
      if (key !== this.key) { paintBall(this.canvas, this.look, this.m, r, turned); this.key = key; }
      return this.canvas;
    }
  }

  // ---- Table ----

  const path = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function woodRail(g, pts, horizontal, rand) {
    g.save();
    path(g, pts); g.clip();
    const at = (p) => (horizontal ? p[1] : p[0]);
    const lo = Math.min(...pts.map(at)), hi = Math.max(...pts.map(at));
    const grad = horizontal ? g.createLinearGradient(0, lo, 0, hi) : g.createLinearGradient(lo, 0, hi, 0);
    [['0', '#4a2413'], ['.18', '#7c4122'], ['.5', '#8d4d29'], ['.82', '#713a1d'], ['1', '#3d1d0f']].forEach(([o, c]) => grad.addColorStop(+o, c));
    g.fillStyle = grad;
    g.fillRect(-FRAME, -FRAME, W + FRAME * 2, H + FRAME * 2);
    const long = horizontal ? W + FRAME * 2 : H + FRAME * 2;
    for (let i = 0; i < 90; i++) {
      const v = lo + rand() * (hi - lo), start = -FRAME + rand() * long * 0.8, len = 120 + rand() * 500, bow = (rand() - 0.5) * 7;
      g.strokeStyle = rand() < 0.6 ? `rgba(38,14,5,${0.08 + rand() * 0.2})` : `rgba(230,160,96,${0.05 + rand() * 0.12})`;
      g.lineWidth = 0.5 + rand() * 1.5;
      g.beginPath();
      if (horizontal) { g.moveTo(start, v); g.quadraticCurveTo(start + len / 2, v + bow, start + len, v); }
      else { g.moveTo(v, start); g.quadraticCurveTo(v + bow, start + len / 2, v, start + len); }
      g.stroke();
    }
    g.restore();
  }

  function paintFrame(g) {
    const rand = seeded(8), F = FRAME;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 50; g.shadowOffsetY = 18;
    g.fillStyle = '#2b140a';
    g.beginPath(); g.roundRect(-F, -F, W + 2 * F, H + 2 * F, 44); g.fill();
    g.restore();

    // Wooden frame, mitred at the corners.
    g.save();
    g.beginPath(); g.roundRect(-F, -F, W + 2 * F, H + 2 * F, 44); g.clip();
    const X = W + F, Y = H + F;
    woodRail(g, [[-F, -F], [X, -F], [W, 0], [0, 0]], true, rand);
    woodRail(g, [[-F, Y], [X, Y], [W, H], [0, H]], true, rand);
    woodRail(g, [[-F, -F], [0, 0], [0, H], [-F, Y]], false, rand);
    woodRail(g, [[X, -F], [W, 0], [W, H], [X, Y]], false, rand);
    g.strokeStyle = 'rgba(255,206,150,.35)'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(-F + 2.5, -F + 2.5, W + 2 * F - 5, H + 2 * F - 5, 42); g.stroke();
    // Brass pocket plates.
    for (const p of POCKETS) {
      const side = p.x === 500, r = p.vis + (side ? 9 : 13);
      const bg = g.createLinearGradient(p.x - r, p.y - r, p.x + r, p.y + r);
      bg.addColorStop(0, '#f3d48a'); bg.addColorStop(0.45, '#b98835'); bg.addColorStop(1, '#6f4a17');
      g.fillStyle = bg;
      g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 8;
      g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill();
      g.shadowBlur = 0;
    }
    g.restore();

    // Mother-of-pearl sights.
    const sight = (x, y) => {
      path(g, [[x - 4.5, y], [x, y - 6.5], [x + 4.5, y], [x, y + 6.5]]);
      g.fillStyle = '#f4ead4'; g.fill(); g.strokeStyle = 'rgba(40,16,6,.7)'; g.lineWidth = 1; g.stroke();
    };
    for (const x of [125, 250, 375, 625, 750, 875]) { sight(x, -45); sight(x, H + 45); }
    for (const y of [125, 250, 375]) { sight(-45, y); sight(W + 45, y); }
  }

  function paintCloth(g, snooker) {
    const rand = seeded(5), bed = 27;
    g.save();
    path(g, [[-bed, -bed], [W + bed, -bed], [W + bed, H + bed], [-bed, H + bed]]); g.clip();
    const cloth = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 620);
    cloth.addColorStop(0, '#2f93dc'); cloth.addColorStop(0.5, '#1f79c4'); cloth.addColorStop(1, '#114a8b');
    g.fillStyle = cloth; g.fillRect(-bed, -bed, W + 2 * bed, H + 2 * bed);
    const tile = document.createElement('canvas'); tile.width = tile.height = 192;
    const tg = tile.getContext('2d'), td = tg.createImageData(192, 192);
    for (let i = 0; i < td.data.length; i += 4) {
      const v = rand() < 0.5 ? 0 : 255;
      td.data[i] = td.data[i + 1] = td.data[i + 2] = v; td.data[i + 3] = rand() * 17;
    }
    tg.putImageData(td, 0, 0);
    const weave = g.createPattern(tile, 'repeat'); weave.setTransform(new DOMMatrix([0.7, 0, 0, 0.45, 0, 0]));
    g.fillStyle = weave; g.fillRect(-bed, -bed, W + 2 * bed, H + 2 * bed);
    g.strokeStyle = 'rgba(222,240,255,.42)'; g.lineWidth = 1.6;
    const line = snooker ? 205 : 250;
    g.beginPath(); g.moveTo(line, 0); g.lineTo(line, H); g.stroke();
    if (snooker) { g.beginPath(); g.arc(line, 250, 83, Math.PI / 2, Math.PI * 1.5); g.stroke(); }
    g.fillStyle = 'rgba(222,240,255,.6)';
    const marks = snooker ? [[205, 167], [205, 250], [205, 333], [500, 250], [750, 250], [920, 250]] : [[250, 250], [750, 250]];
    for (const [x, y] of marks) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    g.restore();

  }

  function paintTable(g, snooker) {
    paintFrame(g);
    paintCloth(g, snooker);

    // Pockets.
    for (const p of POCKETS) {
      const hole = g.createRadialGradient(p.x, p.y + 4, p.vis * 0.3, p.x, p.y, p.vis);
      hole.addColorStop(0, '#020203'); hole.addColorStop(0.72, '#0b0a0c'); hole.addColorStop(1, '#2a201c');
      g.fillStyle = hole;
      g.beginPath(); g.arc(p.x, p.y, p.vis, 0, 7); g.fill();
    }

    // Cushions, with the shadow they throw on the cloth.
    for (const c of CUSHIONS) {
      g.save();
      g.shadowColor = 'rgba(3,20,48,.6)'; g.shadowBlur = 16; g.shadowOffsetX = 2; g.shadowOffsetY = 5;
      const [bx, by] = c[0], [nx, ny] = c[1], flat = c[1][1] === c[2][1];
      const cg = flat ? g.createLinearGradient(0, by, 0, ny) : g.createLinearGradient(bx, 0, nx, 0);
      cg.addColorStop(0, '#0f4c90'); cg.addColorStop(0.7, '#2378c4'); cg.addColorStop(1, '#4da7ea');
      g.fillStyle = cg;
      path(g, c); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(170,218,255,.55)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(...c[1]); g.lineTo(...c[2]); g.stroke();
      g.strokeStyle = 'rgba(30,12,4,.75)'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(...c[0]); g.lineTo(...c[3]); g.stroke();
    }
  }

  // ---- Classic cue: drawn pointing along +x with the tip at x = 0 ----

  const CUE_LEN = 560;
  function paintCue(g) {
    const half = (d) => 3.1 + d / CUE_LEN * 4.6;
    const part = (a, b, stops) => {
      const w = half(b), lg = g.createLinearGradient(0, -w, 0, w);
      stops.forEach((c, i) => lg.addColorStop(i / (stops.length - 1), c));
      g.fillStyle = lg;
      path(g, [[-a, -half(a)], [-b, -half(b)], [-b, half(b)], [-a, half(a)]]); g.fill();
    };
    const maple = ['#b98a4e', '#f3d8a0', '#e7c283', '#8f6431'];
    const ebony = ['#1a0e0a', '#6a4634', '#2d1811', '#0c0504'];
    const brass = ['#8a6420', '#ffe9ab', '#c99a3d', '#5f430f'];
    const linen = ['#1b2233', '#55617f', '#2c3650', '#10141f'];
    const white = ['#b9b3a4', '#ffffff', '#f1ebdc', '#99917f'];
    part(4, 16, white);
    part(16, 300, maple);
    part(300, 304, brass); part(304, 312, ebony); part(312, 316, brass);
    part(316, 400, ebony);
    // Spliced points reaching up from the wrap.
    for (const [y0, y1] of [[-0.9, -0.1], [0.1, 0.9]]) {
      path(g, [[-320, (y0 + y1) / 2 * half(320)], [-400, y0 * half(400)], [-400, y1 * half(400)]]);
      g.fillStyle = '#d9ab64'; g.fill();
    }
    part(400, 404, brass); part(404, 496, linen);
    g.fillStyle = 'rgba(200,214,245,.16)';
    for (let x = 406; x < 495; x += 3) g.fillRect(-x, -half(x), 1, half(x) * 2);
    part(496, 500, brass); part(500, 546, ebony); part(546, 550, white); part(550, CUE_LEN, ebony);
    g.fillStyle = '#3f7fc0';
    g.beginPath(); g.moveTo(-4, -3.1); g.quadraticCurveTo(0.8, 0, -4, 3.1); g.fill();
  }

  // What the aimed shot does first: where the cue ball meets something, and where the two
  // balls then set off. bad means that ball may not be hit first.
  // shot adds pace and spin, which bend both paths a little. reach is the player's aim line:
  // 'short' stops close to the cue ball, 'medium' hints at both paths, 'long' follows them on.
  const SHORT = 190;
  function predict(balls, angle, legal, shot, reach = 'medium') {
    const hit = Physics.castCue(balls, angle), ux = Math.cos(angle), uy = Math.sin(angle);
    const out = { hit, ux, uy, bad: !!hit.ball && !legal.has(hit.ball.n), obj: null, cue: null, cut: false };
    if (reach === 'short') {
      if (hit.t > SHORT) Object.assign(out, { cut: true, bad: false, hit: { x: balls[0].x + ux * SHORT, y: balls[0].y + uy * SHORT, t: SHORT, ball: null } });
      return out;
    }
    if (!hit.ball || out.bad) return out;
    const nx = (hit.ball.x - hit.x) / (2 * R), ny = (hit.ball.y - hit.y) / (2 * R), full = ux * nx + uy * ny;
    const real = shot && Physics.contact(balls, { angle, ...shot }), met = real && real.n === hit.ball.n;
    const speed = met ? Math.hypot(real.ox, real.oy) : 0;
    const dx = speed > 1 ? real.ox / speed : nx, dy = speed > 1 ? real.oy / speed : ny;
    const long = reach === 'long', rest = long && balls.filter((b) => b.n && b !== hit.ball);
    const run = (from, x, y) => Physics.castCue([from, ...rest], Math.atan2(y, x)).t;
    out.obj = { x: hit.ball.x + dx * R, y: hit.ball.y + dy * R, ux: dx, uy: dy, len: long ? run(hit.ball, dx, dy) : 18 + 80 * full };
    const tx = ux - nx * full, ty = uy - ny * full, thin = Math.hypot(tx, ty);
    if (thin > 0.04) {
      const cx = tx / thin, cy = ty / thin;
      out.cue = { x: hit.x + cx * R, y: hit.y + cy * R, ux: cx, uy: cy, len: long ? Math.min(run(hit, cx, cy), 420 * thin) : 80 * thin };
    }
    return out;
  }

  // ---- View ----

  class View {
    constructor(canvas) {
      this.canvas = canvas; this.g = canvas.getContext('2d');
      this.table = document.createElement('canvas');
      this.sprites = Array.from({ length: 22 }, (_, n) => new BallSprite(n));
      this.resize();
    }
    // Change the cloth markings and ball set to suit a game.
    setGame(game) {
      this.sprites.forEach((s) => { s.look = lookOf(s.n, game.plain); s.key = ''; });
      const snooker = game.table === 'snooker';
      if (snooker !== !!this.snooker) { this.snooker = snooker; this.resize(); }
    }
    resize() {
      const vw = innerWidth, vh = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
      const turned = vw < vh * 0.85, small = vh < 520;
      const pad = turned ? { l: 58, r: 10, t: 122, b: 14 } : small ? { l: 62, r: 48, t: 60, b: 8 } : { l: 92, r: 76, t: 104, b: 24 };
      const ow = W + FRAME * 2, oh = H + FRAME * 2;
      const tw = turned ? oh : ow, th = turned ? ow : oh;
      const s = Math.max(0.1, Math.min((vw - pad.l - pad.r) / tw, (vh - pad.t - pad.b) / th));
      const x = pad.l + (vw - pad.l - pad.r - tw * s) / 2, y = pad.t + (vh - pad.t - pad.b - th * s) / 2;
      Object.assign(this, { vw, vh, dpr, turned, small, s, box: { x, y, w: tw * s, h: th * s } });
      this.ox = x + FRAME * s; this.oy = turned ? y + (W + FRAME) * s : y + FRAME * s;
      for (const c of [this.canvas, this.table]) { c.width = Math.round(vw * dpr); c.height = Math.round(vh * dpr); }
      const g = this.table.getContext('2d');
      this.apply(g); paintTable(g, this.snooker);
    }
    // Portrait screens show the table standing up, head string at the bottom.
    apply(g) {
      const k = this.s * this.dpr;
      if (this.turned) g.setTransform(0, -k, k, 0, this.ox * this.dpr, this.oy * this.dpr);
      else g.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    }
    toWorld(px, py) {
      const x = (px - this.ox) / this.s, y = (py - this.oy) / this.s;
      return this.turned ? { x: -y, y: x } : { x, y };
    }
    toScreen(x, y) {
      return this.turned ? { x: this.ox + y * this.s, y: this.oy - x * this.s } : { x: this.ox + x * this.s, y: this.oy + y * this.s };
    }
    ball(n, sx, sy, scale = 1, alpha = 1) {
      const g = this.g, r = R * this.s * this.dpr, img = this.sprites[n].image(r, this.turned), k = img.width * scale;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = alpha;
      g.drawImage(img, sx * this.dpr - k / 2, sy * this.dpr - k / 2, k, k);
      g.globalAlpha = 1;
    }
    shadow(sx, sy, lift = 0) {
      const g = this.g, r = R * this.s;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const x = sx + r * (0.22 + lift), y = sy + r * (0.34 + lift * 1.4), rr = r * (1.25 + lift);
      const sh = g.createRadialGradient(x, y, r * 0.3, x, y, rr);
      sh.addColorStop(0, 'rgba(2,14,38,.62)'); sh.addColorStop(0.6, 'rgba(2,14,38,.34)'); sh.addColorStop(1, 'rgba(2,14,38,0)');
      g.fillStyle = sh;
      g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
    }

    // The channel that collects potted balls, right of the table.
    returnRail(items) {
      if (this.turned) return;
      const g = this.g, r = R * this.s, w = r * 2 + 8;
      const h = r * 2 * 15 + 12, x = this.box.x + this.box.w + (this.small ? 8 : 20), y = this.box.y + (this.box.h - h) / 2;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const lg = g.createLinearGradient(x, 0, x + w, 0);
      lg.addColorStop(0, '#05080f'); lg.addColorStop(0.5, '#101a2b'); lg.addColorStop(1, '#070b14');
      g.fillStyle = lg; g.strokeStyle = '#8c6a30'; g.lineWidth = 2;
      g.beginPath(); g.roundRect(x, y, w, h, w / 2); g.fill(); g.stroke();
      const top = y + r + 4, bottom = y + h - r - 4;
      const gap = Math.min(r * 2, (bottom - top) / Math.max(1, items.length - 1));
      items.forEach((it, i) => {
        const rest = bottom - i * gap;
        this.ball(it.n, x + w / 2, top + (rest - top) * it.t);
      });
    }

    guide(balls, angle, legal, shot, reach) {
      if (reach === 'off') return;
      const g = this.g, { hit, bad, ux, uy, obj, cue, cut } = predict(balls, angle, legal, shot, reach), c = balls[0];
      this.apply(g);
      g.lineCap = 'round';
      const line = (x0, y0, x1, y1) => {
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
        g.strokeStyle = 'rgba(4,22,50,.45)'; g.lineWidth = 4.2; g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      };
      if (hit.t > R * 2) line(c.x + ux * (R + 3), c.y + uy * (R + 3), hit.x - ux * R, hit.y - uy * R);
      if (cut) return;
      g.beginPath(); g.arc(hit.x, hit.y, R - 1, 0, 7);
      g.strokeStyle = 'rgba(4,22,50,.45)'; g.lineWidth = 4.2; g.stroke();
      g.strokeStyle = bad ? '#ff5a4d' : '#fff'; g.lineWidth = 2; g.stroke();
      if (bad) { // wrong ball: cross it out and drop the prediction
        const k = 6;
        g.beginPath(); g.moveTo(hit.x - k, hit.y - k); g.lineTo(hit.x + k, hit.y + k); g.moveTo(hit.x + k, hit.y - k); g.lineTo(hit.x - k, hit.y + k); g.stroke();
      }
      for (const p of [obj, cue]) if (p) line(p.x, p.y, p.x + p.ux * p.len, p.y + p.uy * p.len);
    }

    // Ring a pocket and name whose it is.
    pocketTag(k, text, active) {
      const p = POCKETS[k], c = this.toScreen(p.x, p.y), g = this.g, r = p.vis * this.s;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.strokeStyle = active ? '#fff' : 'rgba(255,255,255,.4)'; g.lineWidth = active ? 3 : 2;
      g.beginPath(); g.arc(c.x, c.y, r + 2, 0, 7); g.stroke();
      g.fillStyle = active ? '#fff' : 'rgba(255,255,255,.55)';
      g.font = `700 ${Math.max(12, r * 0.62)}px "Barlow Semi Condensed", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, c.x, c.y);
    }

    // A brass target over the pocket that has been called. x, y and r are in screen pixels.
    callTag({ x, y }, r) {
      const g = this.g;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = 'rgba(12,19,34,.62)'; g.fill();
      g.lineWidth = Math.max(3, r * 0.24); g.strokeStyle = '#e9bd5d'; g.stroke();
      g.beginPath(); g.arc(x, y, r * 0.34, 0, 7); g.fillStyle = '#e9bd5d'; g.fill();
    }

    cue(x, y, angle, gap, alpha) {
      const g = this.g;
      for (const shadow of [true, false]) {
        this.apply(g);
        g.globalAlpha = alpha * (shadow ? 0.32 : 1);
        g.translate(x + (shadow ? 7 : 0), y + (shadow ? 13 : 0));
        g.rotate(angle); g.translate(-gap, 0);
        if (shadow) { path(g, [[0, -3], [-CUE_LEN, -8], [-CUE_LEN, 8], [0, 3]]); g.fillStyle = '#020a1c'; g.fill(); }
        else paintCue(g);
      }
      g.globalAlpha = 1;
    }

    clear() {
      const g = this.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      g.drawImage(this.table, 0, 0);
    }
  }

  window.Render = { View, COLOURS, paintFrame, paintCloth, predict, paintBall, lookOf, rollMatrix, faceUp };
})();
