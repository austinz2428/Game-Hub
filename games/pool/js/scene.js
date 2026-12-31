// The 3D view: the same table and balls seen by a player bending over the shot in a bar.
//
// Table coordinates (x, y) become (x, 0, y) here, with the cloth at height 0 and y up.
(function () {
  const T = window.THREE;
  const { W, H, R, POCKETS, CUSHIONS } = Physics;
  const FRAME = 62, BED = 27, RAIL_TOP = 23, FLOOR = -310;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  function draw(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  }
  function texture(canvas, flipY = true) {
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.flipY = flipY;
    return t;
  }
  const rgb = (c) => `rgb(${c.join()})`;

  // ---- Balls ----

  // Wraps the ball: stripe round the equator, number discs at the front and at the seam.
  function ballTexture(look) {
    const w = 1024, h = 512, rad = w / (2 * Math.PI), plain = look > 20;
    const base = Render.COLOURS[plain ? look : look > 8 ? look - 8 : look];
    return texture(draw(w, h, (g) => {
      g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
      const ivory = 'rgb(248,243,230)';
      if (look === 0) {
        g.fillStyle = 'rgb(200,44,38)';
        for (let i = 0; i <= 4; i++) { g.beginPath(); g.arc(i * w / 4, h / 2, 0.13 * rad, 0, 7); g.fill(); }
        g.fillRect(0, 0, w, 0.13 * rad); g.fillRect(0, h - 0.13 * rad, w, h);
        return;
      }
      if (plain) return;
      if (look > 8) {
        const band = Math.asin(0.56) * rad;
        g.fillStyle = ivory; g.fillRect(0, 0, w, h / 2 - band); g.fillRect(0, h / 2 + band, w, h);
      }
      for (const x of [0, w / 2, w]) {
        g.fillStyle = ivory; g.beginPath(); g.ellipse(x, h / 2, 0.5 * rad, 0.48 * rad, 0, 0, 7); g.fill();
        g.fillStyle = '#17161a'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.font = `700 ${look > 9 ? 92 : 104}px "Barlow Semi Condensed", sans-serif`;
        const m = g.measureText(look), y = h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
        g.fillText(look, x, y);
        if (look === 6 || look === 9) g.fillRect(x - 22, y + 8, 44, 8);
      }
    }));
  }

  // ---- Table ----

  // Outline of the cloth opening: a rectangle with the pocket circles let into it.
  function opening() {
    const pts = [], cx = W / 2, cy = H / 2, hw = W / 2 + BED, hh = H / 2 + BED;
    for (let i = 0; i < 2400; i++) {
      const a = i / 2400 * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a);
      let d = Math.min(hw / Math.abs(ux || 1e-9), hh / Math.abs(uy || 1e-9));
      for (const p of POCKETS) {
        const dx = p.x - cx, dy = p.y - cy, along = dx * ux + dy * uy, off = p.vis ** 2 - (dx * dx + dy * dy - along * along);
        if (along > 0 && off > 0 && along - Math.sqrt(off) <= d) d = Math.max(d, along + Math.sqrt(off));
      }
      pts.push(new T.Vector2(cx + ux * d, cy + uy * d));
    }
    return pts;
  }

  function roundRect(x, y, w, h, r) {
    const s = new T.Shape();
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  }

  function cushionGeometry(c) {
    const flat = c[1][1] === c[2][1];
    const inward = flat ? [0, Math.sign(c[0][1] - c[1][1])] : [Math.sign(c[0][0] - c[1][0]), 0];
    const v = (i, h, back = 0) => [c[i][0] + inward[0] * back, h, c[i][1] + inward[1] * back];
    const a = [v(0, RAIL_TOP), v(1, 21.5, 2), v(1, 19), v(1, 15), v(1, 0, 9), v(0, 0)];
    const b = [v(3, RAIL_TOP), v(2, 21.5, 2), v(2, 19), v(2, 15), v(2, 0, 9), v(3, 0)];
    const p = [];
    for (let i = 0; i < 4; i++) p.push(...a[i], ...b[i], ...b[i + 1], ...a[i], ...b[i + 1], ...a[i + 1]);
    for (const e of [a, b]) for (let i = 1; i < 5; i++) p.push(...e[0], ...e[i], ...e[i + 1]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  }

  // ---- Cue ----

  const CUE = 580;
  function cueMesh(env) {
    const skin = texture(draw(256, 2048, (g, w, h) => {
      const y = (d) => d / CUE * h;
      const band = (a, b, c) => { g.fillStyle = c; g.fillRect(0, y(a), w, y(b) - y(a)); };
      band(0, 330, '#d9a660'); band(330, CUE, '#24130d');
      for (let i = 0; i < 160; i++) {
        g.fillStyle = Math.random() < 0.6 ? 'rgba(120,66,20,.13)' : 'rgba(255,226,168,.14)';
        g.fillRect(Math.random() * w, Math.random() * y(330), 1 + Math.random() * 3, 150 + Math.random() * 700);
      }
      band(0, 12, '#efe7d3');
      band(326, 330, '#d9ac4d'); band(330, 337, '#1b0e0a'); band(337, 341, '#d9ac4d');
      for (let i = 0; i < 4; i++) { // spliced points
        const x = (i + 0.5) * w / 4;
        for (const [r, c] of [[26, '#a8432a'], [20, '#d9a660']]) {
          g.fillStyle = c; g.beginPath(); g.moveTo(x, y(348 + (26 - r) * 1.5)); g.lineTo(x - r, y(425)); g.lineTo(x + r, y(425)); g.fill();
        }
      }
      band(425, 429, '#d9ac4d'); band(429, 520, '#2a344c');
      g.fillStyle = 'rgba(170,190,230,.28)'; for (let d = 430; d < 520; d += 1.4) g.fillRect(0, y(d), w, 2);
      band(520, 524, '#d9ac4d'); band(570, 573, '#efe7d3');
    }));
    const body = new T.Mesh(new T.CylinderGeometry(2.5, 5.8, CUE, 28, 1, true), new T.MeshStandardMaterial({ map: skin, roughness: 0.32, envMap: env, envMapIntensity: 0.7 }));
    body.rotation.z = -Math.PI / 2; body.position.x = -CUE / 2 - 2; body.castShadow = true;
    const tip = new T.Mesh(new T.SphereGeometry(2.5, 20, 12), new T.MeshStandardMaterial({ color: 0x3f7fc0, roughness: 1 }));
    tip.scale.x = 0.8; tip.position.x = -2;
    const cap = new T.Mesh(new T.SphereGeometry(5.8, 20, 12), new T.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }));
    cap.scale.x = 0.5; cap.position.x = -CUE - 2;
    const g = new T.Group(); g.add(body, tip, cap);
    return g;
  }

  // ---- The bar: painted walls with their lighting baked in, and a few real props ----

  const rnd = (a, b) => a + Math.random() * (b - a);
  function glow(g, x, y, r, colour, a = 1) {
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, `rgba(${colour},${a})`); s.addColorStop(0.35, `rgba(${colour},${a * 0.35})`); s.addColorStop(1, `rgba(${colour},0)`);
    g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function neon(g, text, x, y, size, colour, font = '700 {}px "Barlow Semi Condensed", sans-serif') {
    g.save();
    glow(g, x, y, size * 3.4, colour, 0.3);
    g.font = font.replace('{}', size); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = `rgb(${colour})`; g.shadowBlur = size * 0.5; g.strokeStyle = `rgb(${colour})`; g.lineWidth = size * 0.09;
    g.strokeText(text, x, y); g.strokeText(text, x, y);
    g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = size * 0.03; g.strokeText(text, x, y);
    g.restore();
  }
  function bulbs(g, x0, x1, y, sag, n) {
    g.strokeStyle = '#120c08'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(x0, x1, t), yy = y + sag * 4 * t * (1 - t); i ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(x0, x1, t), yy = y + sag * 4 * t * (1 - t) + 5;
      glow(g, x, yy, 34, '255,176,84', 0.75); g.fillStyle = '#ffe9bd'; g.beginPath(); g.arc(x, yy, 4, 0, 7); g.fill();
    }
  }
  function bricks(g, w, h, a, b) {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 17, r++) for (let x = r % 2 ? -22 : 0; x < w; x += 44) {
      g.fillStyle = b; g.globalAlpha = rnd(0.25, 0.8); g.fillRect(x, y, 42, 15);
    }
    g.globalAlpha = 1;
  }
  function person(g, x, y, s, body, rim, guitar) {
    g.save(); g.translate(x, y); g.scale(s, s);
    const shape = () => {
      g.beginPath(); g.arc(0, -172, 13, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-23, -152); g.quadraticCurveTo(0, -164, 23, -152); g.lineTo(17, -86); g.lineTo(20, 0); g.lineTo(6, 0); g.lineTo(0, -76); g.lineTo(-8, 0); g.lineTo(-22, 0); g.lineTo(-17, -86); g.closePath(); g.fill(); g.stroke();
      if (guitar) { g.save(); g.translate(4, -104); g.rotate(-0.45); g.fillRect(-4, -4, 82, 7); g.beginPath(); g.ellipse(-14, 0, 24, 16, 0, 0, 7); g.fill(); g.stroke(); g.restore(); }
    };
    g.fillStyle = body; g.strokeStyle = rim; g.lineWidth = 3; g.shadowColor = rim; g.shadowBlur = 14; shape();
    g.restore();
  }

  const WALLS = {
    // Far end, straight ahead on the break: the stage.
    stage(g, w, h) {
      g.fillStyle = '#0a0509'; g.fillRect(0, 0, w, h);
      for (let x = 260; x < w - 260; x += 26) {
        const s = g.createLinearGradient(x, 0, x + 26, 0);
        s.addColorStop(0, '#1d0308'); s.addColorStop(0.5, '#6a0c1a'); s.addColorStop(1, '#170206');
        g.fillStyle = s; g.fillRect(x, 60, 26, h - 180);
      }
      g.globalCompositeOperation = 'lighter';
      glow(g, 560, 250, 330, '255,30,110', 0.7); glow(g, 900, 300, 330, '120,40,255', 0.75); glow(g, 1200, 260, 330, '20,190,255', 0.45); glow(g, 1400, 300, 280, '255,40,90', 0.6);
      for (const [x, c] of [[620, '255,70,150'], [860, '150,90,255'], [1120, '60,210,255'], [1380, '255,80,110']]) {
        const b = g.createLinearGradient(0, 40, 0, h - 120); b.addColorStop(0, `rgba(${c},.5)`); b.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = b; g.beginPath(); g.moveTo(x - 6, 40); g.lineTo(x + 6, 40); g.lineTo(x + 110, h - 120); g.lineTo(x - 110, h - 120); g.fill();
        glow(g, x, 44, 60, c, 1);
      }
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#070406'; g.fillRect(200, h - 130, w - 400, 130);
      g.fillStyle = '#0d080b'; for (const x of [330, 420, 1540, 1640]) { g.fillRect(x, h - 270, 78, 140); g.strokeStyle = '#33202c'; g.strokeRect(x + 6, h - 262, 66, 124); }
      person(g, 640, h - 130, 1.3, '#16060f', '#ff4a9d', true);
      person(g, 960, h - 130, 1.36, '#0c0718', '#a77bff', false);
      g.fillStyle = '#111'; g.fillRect(982, h - 366, 4, 236); g.beginPath(); g.arc(984, h - 368, 9, 0, 7); g.fill();
      person(g, 1310, h - 130, 1.3, '#05121a', '#4ad8ff', true);
      g.fillStyle = '#14080f'; g.strokeStyle = '#ff5c8a'; g.lineWidth = 3;
      g.beginPath(); g.arc(1130, h - 170, 40, 0, 7); g.fill(); g.stroke();
      for (const [x, y, w2, h2] of [[1048, 196, 46, 56], [1168, 206, 60, 66], [1092, 246, 36, 28], [1134, 246, 36, 28]]) { g.fillRect(x, h - y, w2, h2); g.strokeRect(x, h - y, w2, h2); }
      for (const [x, y, t] of [[1030, 280, 0.15], [1228, 290, -0.18]]) {
        g.beginPath(); g.moveTo(x, h - y); g.lineTo(x, h - 130); g.stroke();
        g.beginPath(); g.ellipse(x, h - y, 42, 5, t, 0, 7); g.fill(); g.stroke();
      }
      bulbs(g, 20, w - 20, 26, 44, 26);
    },
    // Long side: the bar.
    bar(g, w, h) {
      bricks(g, w, h, '#0b0605', '#1c0f0a');
      glow(g, 1000, 330, 760, '255,140,50', 0.35);
      const x0 = 470, x1 = 1600;
      g.fillStyle = '#120905'; g.fillRect(x0 - 24, 130, x1 - x0 + 48, 320);
      for (let s = 0; s < 3; s++) {
        const y = 226 + s * 100, b = g.createLinearGradient(0, y - 92, 0, y);
        b.addColorStop(0, '#2b1206'); b.addColorStop(1, '#c4681c'); g.fillStyle = b; g.fillRect(x0, y - 92, x1 - x0, 92);
        for (let x = x0 + 14; x < x1 - 20;) {
          const bw = rnd(12, 20), bh = rnd(46, 74), c = ['#3a1c0a', '#5e2708', '#0f3b1f', '#123a4c', '#7b1f12', '#c98b2a', '#d8c79a'][Math.floor(rnd(0, 7))];
          g.fillStyle = c; g.globalAlpha = 0.92; g.beginPath(); g.roundRect(x, y - bh * 0.72, bw, bh * 0.72, 3); g.fill(); g.fillRect(x + bw * 0.33, y - bh, bw * 0.34, bh * 0.34);
          g.fillStyle = 'rgba(255,226,170,.5)'; g.fillRect(x + 2, y - bh * 0.66, 2, bh * 0.5); g.globalAlpha = 1;
          x += bw + rnd(4, 13);
        }
        g.fillStyle = '#ffcf87'; g.fillRect(x0, y, x1 - x0, 4); g.fillStyle = '#1a0c05'; g.fillRect(x0, y + 4, x1 - x0, 6);
      }
      person(g, 820, h - 70, 1.5, '#0d0705', '#a65a22'); person(g, 1290, h - 70, 1.45, '#0c0605', '#8a4a1d');
      neon(g, 'COLD BEER', 250, 230, 66, '40,170,255'); neon(g, 'OPEN LATE', 1820, 230, 62, '255,60,70');
      bulbs(g, 300, 1750, 60, 30, 24);
    },
    // Behind the breaker: brick, posters and a dartboard.
    pictures(g, w, h) {
      bricks(g, w, h, '#120906', '#331a10');
      for (const x of [420, 1020, 1620]) glow(g, x, 210, 380, '255,160,80', 0.42);
      const inks = ['#74301b', '#20424c', '#6a5420', '#43233f', '#2b4a2c', '#7d5a36'];
      [[300, 170, 130, 170], [470, 200, 150, 110], [660, 160, 110, 150], [1230, 170, 130, 170], [1400, 210, 160, 110], [1600, 160, 120, 160], [1760, 200, 110, 130]].forEach(([x, y, pw, ph], i) => {
        g.fillStyle = '#0e0704'; g.fillRect(x - 9, y - 9, pw + 18, ph + 18); g.strokeStyle = '#8b5a28'; g.lineWidth = 3; g.strokeRect(x - 7, y - 7, pw + 14, ph + 14);
        g.fillStyle = '#c9ae83'; g.fillRect(x, y, pw, ph); g.fillStyle = inks[i % 6]; g.fillRect(x + 8, y + 8, pw - 16, ph * 0.62);
        g.fillStyle = '#e8c98f'; g.beginPath(); g.arc(x + pw / 2, y + ph * 0.36, ph * 0.16, 0, 7); g.fill();
      });
      const dx = 1010, dy = 235;
      g.fillStyle = '#0b0605'; g.beginPath(); g.arc(dx, dy, 86, 0, 7); g.fill();
      for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#d9c79c' : '#1a1512'; g.beginPath(); g.moveTo(dx, dy); g.arc(dx, dy, 68, i * Math.PI / 10, (i + 1) * Math.PI / 10); g.fill(); }
      for (const [r, c] of [[66, '#a02a20'], [42, '#1e6b3a']]) { g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.arc(dx, dy, r, 0, 7); g.stroke(); }
      g.fillStyle = '#a02a20'; g.beginPath(); g.arc(dx, dy, 7, 0, 7); g.fill();
      bulbs(g, 60, w - 60, 40, 36, 22);
    },
    // Other long side: street windows, the door and the house sign.
    street(g, w, h) {
      bricks(g, w, h, '#0a0607', '#201114');
      for (const x of [240, 1500]) {
        const s = g.createLinearGradient(0, 130, 0, 430); s.addColorStop(0, '#0a1230'); s.addColorStop(1, '#2a1a45');
        g.fillStyle = s; g.fillRect(x, 130, 360, 300);
        for (let i = 0; i < 26; i++) glow(g, x + rnd(20, 340), rnd(230, 420), rnd(12, 34), ['255,170,80', '90,190,255', '255,80,120', '255,230,160'][i % 4], 0.6);
        g.strokeStyle = '#0c0605'; g.lineWidth = 12; g.strokeRect(x, 130, 360, 300); g.lineWidth = 7; g.beginPath(); g.moveTo(x + 180, 130); g.lineTo(x + 180, 430); g.moveTo(x, 270); g.lineTo(x + 360, 270); g.stroke();
      }
      neon(g, 'Pool Hall', 1040, 220, 118, '255,170,50', '400 {}px "Alfa Slab One", serif');
      g.fillStyle = '#0c0605'; g.fillRect(720, 330, 130, h); g.strokeStyle = '#3a1d10'; g.lineWidth = 5; g.strokeRect(728, 338, 114, h);
      g.fillStyle = '#0d5b2c'; g.fillRect(745, 288, 80, 32); neon(g, 'EXIT', 785, 305, 24, '90,255,150');
      bulbs(g, 60, w - 60, 40, 36, 24);
    },
  };

  function sprite(colour, size, opacity = 1) {
    const t = texture(draw(128, 128, (g) => glow(g, 64, 64, 64, colour, 1)));
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
    s.scale.setScalar(size);
    return s;
  }

  function buildRoom(scene) {
    const x0 = -1500, x1 = 2500, z0 = -1350, z1 = 1850, top = 900, hgt = top - FLOOR;
    const wall = (paint, len, x, z, turn) => {
      const h = 620, w = 2048, sharp = draw(w, h, WALLS[paint]);
      // A touch of blur and falloff keeps the room behind the table, as a lens would.
      const soft = draw(w, h, (g) => {
        g.filter = 'blur(2.4px)'; g.drawImage(sharp, 0, 0); g.filter = 'none';
        const s = g.createLinearGradient(0, h * 0.55, 0, h); s.addColorStop(0, 'rgba(4,2,5,0)'); s.addColorStop(1, 'rgba(4,2,5,.8)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
      });
      const m = new T.Mesh(new T.PlaneGeometry(len, hgt), new T.MeshBasicMaterial({ map: texture(soft) }));
      m.position.set(x, (top + FLOOR) / 2, z); m.rotation.y = turn; scene.add(m);
    };
    wall('stage', z1 - z0, x1, (z0 + z1) / 2, -Math.PI / 2);
    wall('pictures', z1 - z0, x0, (z0 + z1) / 2, Math.PI / 2);
    wall('bar', x1 - x0, (x0 + x1) / 2, z0, 0);
    wall('street', x1 - x0, (x0 + x1) / 2, z1, Math.PI);

    const planks = texture(draw(1024, 1024, (g) => {
      g.fillStyle = '#040203'; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 1024; y += 32) for (let x = -rnd(0, 200); x < 1024;) {
        const l = rnd(160, 380); g.fillStyle = `hsl(${rnd(16, 26)} ${rnd(32, 46)}% ${rnd(5, 9)}%)`; g.fillRect(x, y, l - 2, 30); x += l;
      }
      g.globalCompositeOperation = 'lighter';
      glow(g, 512, 440, 430, '120,72,34', 0.5); glow(g, 960, 440, 300, '150,20,90', 0.4); glow(g, 512, 40, 330, '140,70,20', 0.4);
      g.globalCompositeOperation = 'source-over'; glow(g, 512, 512, 210, '0,0,0', 0.95);
    }));
    const floor = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), new T.MeshBasicMaterial({ map: planks }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(500, FLOOR, 250); scene.add(floor);
    const ceiling = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), new T.MeshBasicMaterial({ color: 0x050304 }));
    ceiling.rotation.x = Math.PI / 2; ceiling.position.set(500, top, 250); scene.add(ceiling);

    // Bar counter, high tables and stools, dark shapes between the table and the walls.
    const dark = new T.MeshStandardMaterial({ color: 0x3a2015, roughness: 0.55 });
    const add = (geo, x, y, z, mat = dark) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
    add(new T.BoxGeometry(2300, 400, 90), 520, FLOOR + 200, z0 + 260);
    add(new T.BoxGeometry(2340, 16, 130), 520, FLOOR + 408, z0 + 265);
    add(new T.BoxGeometry(2300, 5, 4), 520, FLOOR + 390, z0 + 312, new T.MeshBasicMaterial({ color: 0xff9d3c }));
    const seat = new T.CylinderGeometry(44, 40, 16, 20), leg = new T.CylinderGeometry(7, 26, 270, 10);
    const stool = (x, z) => { add(seat, x, FLOOR + 282, z); add(leg, x, FLOOR + 137, z); };
    for (let x = -400; x < 1500; x += 330) stool(x, z0 + 420);
    for (const [x, z] of [[-1000, -500], [-1000, 1050], [2000, -700], [2000, 1250], [500, 1500]]) {
      add(new T.CylinderGeometry(110, 110, 12, 32), x, FLOOR + 400, z); add(new T.CylinderGeometry(9, 9, 400, 10), x, FLOOR + 200, z); add(new T.CylinderGeometry(70, 76, 10, 24), x, FLOOR + 5, z);
      stool(x - 150, z + 60); stool(x + 120, z - 110);
      add(new T.CylinderGeometry(10, 8, 26, 12), x, FLOOR + 419, z, new T.MeshBasicMaterial({ color: 0xffb04a }));
      const s = sprite('255,150,60', 170, 0.7); s.position.set(x, FLOOR + 432, z); scene.add(s);
    }

    // Billiard lamp over the table.
    const sign = texture(draw(1024, 200, (g, w, h) => {
      const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0c4a25'); s.addColorStop(1, '#35b65b'); g.fillStyle = s; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#0a2413'; g.lineWidth = 5; for (let x = 0; x <= w; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      g.fillStyle = '#f2e7c4'; g.beginPath(); g.roundRect(250, 34, 524, 132, 26); g.fill(); g.lineWidth = 6; g.stroke();
      g.fillStyle = '#0d4a26'; g.font = '400 86px "Alfa Slab One", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Pool Hall', 512, 104);
      g.strokeStyle = '#c99a3d'; g.lineWidth = 12; g.strokeRect(0, 0, w, h);
    }));
    const lamp = new T.Group(), glass = new T.MeshBasicMaterial({ map: sign, side: T.DoubleSide });
    for (const s of [1, -1]) {
      const p = new T.Mesh(new T.PlaneGeometry(520, 96), glass); p.position.set(0, 0, s * 78); p.rotation.set(-s * 0.32, s > 0 ? 0 : Math.PI, 0, 'YXZ'); if (s < 0) p.rotation.x = -0.32; lamp.add(p);
      const e = new T.Mesh(new T.PlaneGeometry(150, 96), new T.MeshBasicMaterial({ color: 0x1d7a3c, side: T.DoubleSide })); e.position.set(s * 260, 0, 0); e.rotation.y = s * Math.PI / 2; lamp.add(e);
      const c = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, 300), dark); c.position.set(s * 200, 190, 0); lamp.add(c);
    }
    const bulb = new T.Mesh(new T.PlaneGeometry(500, 160), new T.MeshBasicMaterial({ color: 0xfff0cf })); bulb.rotation.x = Math.PI / 2; bulb.position.y = -36; lamp.add(bulb);
    const lid = new T.Mesh(new T.BoxGeometry(524, 6, 130), dark); lid.position.y = 46; lamp.add(lid);
    lamp.position.set(500, 640, 250); lamp.userData.bulb = bulb; scene.add(lamp);

    const tint = (c, x, y, z, i) => { const l = new T.PointLight(c, i, 2600, 1); l.position.set(x, y, z); scene.add(l); };
    tint(0xff3a86, 1900, 420, 60, 380); tint(0xff9340, 500, 420, -1000, 620); tint(0x5a7dff, -900, 420, 1300, 300);
    return lamp;
  }

  // Small lit box the shiny things reflect.
  function buildEnv(renderer) {
    const s = new T.Scene(), panel = (c, k, w, h, x, y, z) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    s.add(new T.Mesh(new T.BoxGeometry(40, 40, 40), new T.MeshBasicMaterial({ color: 0x0b0807, side: T.BackSide })));
    const ground = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshBasicMaterial({ color: 0x0b3a68 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -3; s.add(ground);
    panel(0xffedcc, 14, 9, 3, 0, 9, 0); panel(0xff3a86, 2.4, 5, 3, 15, 4, 0); panel(0xff9340, 2, 14, 2, 0, 3, -15); panel(0x4d7dff, 1.6, 8, 3, -8, 4, 14);
    const p = new T.PMREMGenerator(renderer), t = p.fromScene(s, 0.01).texture;
    p.dispose();
    return t;
  }

  // ---- Aiming lane ----

  function laneTexture(fade) {
    return texture(draw(256, 64, (g, w, h) => {
      const a = (k) => { const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, `rgba(255,255,255,${k})`); s.addColorStop(1, `rgba(255,255,255,${fade ? 0 : k})`); return s; };
      g.fillStyle = a(0.2); g.fillRect(0, 0, w, h); g.fillStyle = a(0.95); g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
    }));
  }
  const overlay = (o) => new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide, ...o });

  class Scene3D {
    constructor(canvas) {
      this.canvas = canvas;
      const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
      r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
      this.scene = new T.Scene(); this.scene.background = new T.Color(0x040304);
      this.camera = new T.PerspectiveCamera(42, 1, 4, 6000);
      this.env = buildEnv(r);
      this.skins = {}; this.ray = new T.Raycaster();
      this.pos = new T.Vector3(1200, 420, 900); this.look = new T.Vector3(500, 0, 250);
      this.from = { pos: this.pos.clone(), look: this.look.clone() }; this.t = 1; this.mode = ''; this.lift = 0; this.slope = 0.075;
      this.lamp = buildRoom(this.scene); this.buildTable(); this.env = this.surroundings(); this.buildBalls(); this.buildGuides();
      this.cue = cueMesh(this.env); this.scene.add(this.cue);
      this.resize();
    }

    // What the balls reflect: the room itself, seen from the middle of the cloth, with the lamp at
    // its true brightness.
    surroundings() {
      const s = this.scene, p = new T.PMREMGenerator(this.renderer), glow = this.lamp.userData.bulb.material.color;
      glow.multiplyScalar(16); s.position.set(-500, -R * 2, -250); s.updateMatrixWorld(true);
      const env = p.fromScene(s, 0.004, 4, 6000).texture;
      glow.multiplyScalar(1 / 16); s.position.set(0, 0, 0); s.updateMatrixWorld(true);
      p.dispose();
      return env;
    }

    buildTable() {
      const s = this.scene, table = new T.Group(); s.add(table);
      s.add(new T.HemisphereLight(0xffe2c0, 0x1b2a4a, 0.16));
      for (const x of [290, 710]) {
        const l = new T.SpotLight(0xffe2b8, 1.75, 0, 0.84, 0.75, 0);
        l.position.set(x, 600, 250); l.target.position.set(lerp(500, x, 0.8), 0, 250);
        l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.camera.near = 200; l.shadow.camera.far = 1000;
        l.shadow.radius = 5; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.6;
        s.add(l, l.target);
      }
      // Worsted weave: fine threads you only notice up close, and a soft sheen at low angles.
      const weave = new T.CanvasTexture(draw(256, 256, (g) => {
        g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 256; y += 2) for (let x = 0; x < 256; x += 2) {
          const v = 128 + ((x + y) % 8 < 4 ? 26 : -26) + rnd(-34, 34);
          g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 2, 2);
        }
      }));
      weave.wrapS = weave.wrapT = T.RepeatWrapping; weave.repeat.set(22, 11.5); weave.anisotropy = 8;
      this.clothMat = new T.MeshPhysicalMaterial({ color: 0x86b4f0, roughness: 0.94, alphaTest: 0.5, bumpMap: weave, bumpScale: 0.5, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new T.Color(0x9cc4ff) });
      const cloth = new T.Mesh(new T.PlaneGeometry(W + BED * 2, H + BED * 2), this.clothMat);
      cloth.rotation.x = -Math.PI / 2; cloth.position.set(W / 2, 0, H / 2); cloth.receiveShadow = true; table.add(cloth);

      const top = texture(draw(2248, 1248, (g) => { g.setTransform(2, 0, 0, 2, FRAME * 2, FRAME * 2); Render.paintFrame(g); }), false);
      const ow = W + FRAME * 2, oh = H + FRAME * 2;
      top.repeat.set(1 / ow, 1 / oh); top.offset.set(FRAME / ow, FRAME / oh);
      const shape = roundRect(-FRAME, -FRAME, ow, oh, 44); shape.holes.push(new T.Path(opening()));
      const wood = new T.MeshStandardMaterial({ map: top, roughness: 0.34, envMap: this.env, envMapIntensity: 0.45 });
      const side = new T.MeshStandardMaterial({ color: 0x3a1c10, roughness: 0.5, envMap: this.env, envMapIntensity: 0.3 });
      const frame = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 95, bevelEnabled: false, curveSegments: 16 }), [wood, side]);
      frame.rotation.x = Math.PI / 2; frame.position.y = RAIL_TOP; frame.castShadow = frame.receiveShadow = true; table.add(frame);

      const cushion = new T.MeshStandardMaterial({ color: 0x0f56a6, roughness: 0.92, side: T.DoubleSide });
      for (const c of CUSHIONS) { const m = new T.Mesh(cushionGeometry(c), cushion); m.castShadow = m.receiveShadow = true; table.add(m); }

      const pit = new T.MeshBasicMaterial({ color: 0x050405, side: T.BackSide }), base = new T.MeshBasicMaterial({ color: 0x000000 });
      for (const p of POCKETS) {
        const c = new T.Mesh(new T.CylinderGeometry(p.vis - 0.4, p.vis - 0.4, 75 + RAIL_TOP - 1, 40, 1, true), pit); c.position.set(p.x, (RAIL_TOP - 1 - 75) / 2, p.y);
        // Only the back of the liner stands above the cloth, so the mouth stays open.
        const lip = c.clone(); c.scale.y = 74 / (74 + RAIL_TOP); c.position.y = -37.5; table.add(c); lip.visible = false;
        const d = new T.Mesh(new T.CircleGeometry(p.vis, 32), base); d.rotation.x = -Math.PI / 2; d.position.set(p.x, -72, p.y); table.add(d);
      }
      // Chalk left on the rails
      const paper = new T.MeshStandardMaterial({ color: 0x1d5fa8, roughness: 0.7 }), chalk = new T.MeshStandardMaterial({ color: 0x6fb0e6, roughness: 1 });
      for (const [x, z, a] of [[268, -44, 0.3], [742, H + 43, -0.5], [W + 44, 176, 0.9]]) {
        const m = new T.Mesh(new T.BoxGeometry(11.5, 11.5, 11.5), [paper, paper, chalk, paper, paper, paper]);
        m.position.set(x, RAIL_TOP + 5.75, z); m.rotation.y = a; m.castShadow = m.receiveShadow = true; table.add(m);
        const dent = new T.Mesh(new T.CircleGeometry(3.6, 20), new T.MeshStandardMaterial({ color: 0x3f7fc0, roughness: 1 })); dent.rotation.x = -Math.PI / 2; dent.position.y = 5.85; m.add(dent);
      }
      const body = new T.Mesh(new T.BoxGeometry(W + 60, 60, H + 60), side); body.position.set(W / 2, -104, H / 2); table.add(body);
      for (const x of [60, W - 60]) for (const z of [40, H - 40]) { const l = new T.Mesh(new T.CylinderGeometry(42, 26, 190, 24), side); l.position.set(x, -220, z); table.add(l); }
    }

    buildBalls() {
      const geo = new T.SphereGeometry(R, 56, 36);
      const blob = texture(draw(128, 128, (g) => glow(g, 64, 64, 64, '0,6,22', 0.95)));
      const flat = new T.PlaneGeometry(R * 3.1, R * 3.1); flat.rotateX(-Math.PI / 2);
      this.balls = Array.from({ length: 22 }, () => {
        const m = new T.Mesh(geo); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false;
        const s = new T.Mesh(flat, new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
        s.position.y = 0.25; s.renderOrder = 1;
        this.scene.add(m, s);
        return { m, s };
      });
    }

    buildGuides() {
      const strip = new T.PlaneGeometry(1, 1); strip.rotateX(-Math.PI / 2); strip.translate(0.5, 0, 0);
      const lane = (fade) => { const m = new T.Mesh(strip, overlay({ map: laneTexture(fade) })); m.renderOrder = 3; this.scene.add(m); return m; };
      const ring = (a, b) => { const m = new T.Mesh(new T.RingGeometry(a, b, 56), overlay()); m.rotation.x = -Math.PI / 2; m.renderOrder = 4; this.scene.add(m); return m; };
      this.lane = lane(false); this.objLane = lane(true); this.cueLane = lane(true);
      this.ghostRing = ring(R - 1.4, R + 0.6); this.cueRing = ring(R + 1, R + 2.6); this.targetRing = ring(R + 1, R + 2.6);
      const ball = new T.SphereGeometry(R, 40, 28);
      this.ghost = new T.Mesh(ball, overlay({ opacity: 0.16, side: T.FrontSide }));
      this.outline = new T.Mesh(ball, overlay({ side: T.BackSide, transparent: false, depthWrite: true })); this.outline.scale.setScalar(1.075);
      this.scene.add(this.ghost, this.outline);
      this.zones = {};
      const box = new T.PlaneGeometry(250, H); box.rotateX(-Math.PI / 2); box.translate(125, 0, H / 2);
      const half = new T.CircleGeometry(83, 40, Math.PI / 2, Math.PI); half.rotateX(-Math.PI / 2); half.translate(205, 0, 250);
      for (const [k, g] of [['line', box], ['D', half]]) { const m = new T.Mesh(g, overlay({ opacity: 0.13 })); m.position.y = 0.4; this.scene.add(m); this.zones[k] = m; }
      this.handRing = ring(R + 7, R + 10);
    }

    setGame(game) {
      this.game = game;
      const map = texture(draw(2108, 1108, (g) => {
        g.setTransform(2, 0, 0, 2, BED * 2, BED * 2); Render.paintCloth(g, game.table === 'snooker');
        g.globalCompositeOperation = 'destination-out';
        for (const p of POCKETS) { g.beginPath(); g.arc(p.x, p.y, p.vis, 0, 7); g.fill(); }
      }));
      this.clothMat.map?.dispose(); this.clothMat.map = map; this.clothMat.needsUpdate = true;
      this.balls.forEach((b, n) => {
        if (n > 15 && !game.plain) return; // only snooker has more than fifteen
        const look = Render.lookOf(n, game.plain);
        b.m.material = this.skins[look] ||= new T.MeshPhysicalMaterial({ map: ballTexture(look), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, envMap: this.env, envMapIntensity: 0.9 });
      });
    }

    resize() {
      const w = innerWidth, h = innerHeight;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);
      this.tall = w < h * 0.85;
      this.camera.aspect = w / h; this.camera.fov = this.tall ? 62 : 42;
      this.camera.updateProjectionMatrix();
    }

    // ---- Camera ----

    pose(mode, G, time) {
      const c = G.balls[0], ux = Math.cos(G.angle), uz = Math.sin(G.angle), tall = this.tall;
      if (mode === 'aim') { // down on the shot; lift raises the player's head
        const k = this.lift, steep = Math.min(1, Math.max(0, this.slope - 0.075) / 0.5) * (1 - k);
        const back = lerp(150 + G.power * 45, 500, k) + steep * 50, ahead = lerp(190, 200, k) - steep * 70;
        // Keep the eye above the cue when the butt has to come up over a rail or ball.
        const eye = Math.max(lerp(62, 430, k), R + back * Math.tan(Math.min(1.1, this.slope + 0.13)));
        return [c.x - ux * back, eye, c.y - uz * back, c.x + ux * ahead, lerp(12, 0, k), c.y + uz * ahead];
      }
      if (mode === 'rise') {
        const o = this.shot || { x: c.x, y: c.y, ux, uz };
        const b = tall ? 520 : 400;
        return [o.x - o.ux * b, tall ? 460 : 340, o.y - o.uz * b, lerp(o.x + o.ux * 330, 500, 0.45), 0, lerp(o.y + o.uz * 330, 250, 0.45)];
      }
      if (mode === 'roam') {
        const { yaw, pitch, dist } = this.at, flat = Math.cos(pitch) * dist, fit = (v, a, b) => Math.min(b, Math.max(a, v));
        return [fit(500 + Math.cos(yaw) * flat, -1380, 2380), fit(Math.sin(pitch) * dist, 55, 850), fit(250 + Math.sin(yaw) * flat, -930, 1730), 500, 5, 250];
      }
      if (mode === 'place') return tall ? [-900, 760, 250, 330, 0, 250] : [-540, 560, 250, 390, 0, 250];
      if (mode === 'orbit') { const a = 2.45 + Math.sin(time * 0.09) * 0.5, r = tall ? 1250 : 940; return [500 + Math.cos(a) * r, tall ? 520 : 330, 250 + Math.sin(a) * r * 0.9, 500, 20, 250]; }
      return tall ? [-900, 720, 640, 420, 0, 250] : [-170, 430, 930, 480, 0, 235]; // watching the other player
    }

    // ---- Walking round the table while watching ----

    // Where the watcher wants to stand: an angle round the table, a height angle and a distance.
    walk(turn, rise, zoom = 1) {
      if (!this.stand || !this.roaming) {
        const x = this.pos.x - 500, z = this.pos.z - 250, flat = Math.hypot(x, z);
        this.stand = { yaw: Math.atan2(z, x), pitch: Math.atan2(this.pos.y, flat), dist: Math.hypot(flat, this.pos.y) };
        this.at = { ...this.stand }; this.roaming = true;
      }
      const s = this.stand;
      s.yaw += turn; s.pitch = Math.min(1.3, Math.max(0.11, s.pitch + rise)); s.dist = Math.min(this.tall ? 1500 : 1250, Math.max(300, s.dist * zoom));
    }
    sit() { this.stand = null; this.roaming = false; }

    moveCamera(G, dt, time, calm) {
      const human = G.phase === 'aim' && !G.cpu;
      if (human || G.phase === 'menu') this.roaming = false; // your turn: back to your own shot
      else if (G.cpu && this.stand) this.roaming = true; // their turn: back to where you last stood
      const mode = G.phase === 'menu' ? 'orbit' : G.phase === 'over' ? (this.roaming ? 'roam' : 'watch')
        : this.roaming ? 'roam'
        : human ? (G.placing ? 'place' : 'aim')
        : G.phase === 'strike' ? this.mode
        : G.phase === 'roll' ? (this.mode === 'aim' && G.t < 0.4 ? 'aim' : this.mode === 'watch' || G.cpu ? 'watch' : 'rise') : 'watch';
      if (G.phase === 'strike') this.shot = { x: G.balls[0].x, y: G.balls[0].y, ux: Math.cos(G.angle), uz: Math.sin(G.angle) };
      if (mode !== this.mode) {
        this.from.pos.copy(this.pos); this.from.look.copy(this.look);
        this.t = this.mode && !calm ? 0 : 1; this.mode = mode;
      }
      // Straight after the hit the ball leaves but the head stays down for a moment.
      const steep = mode === 'aim' && human ? this.cueSlope(G.balls, G.balls[0], G.angle, R + G.spin.y * 6.5) : this.slope;
      this.slope += (steep - this.slope) * (calm ? 1 : 1 - Math.exp(-dt * 8));
      const held = mode === 'aim' && G.phase === 'roll';
      this.lift += (G.lift - this.lift) * (calm ? 1 : 1 - Math.exp(-dt * 9));
      this.t = Math.min(1, this.t + dt / (mode === 'rise' ? 1.1 : mode === 'roam' ? 0.4 : 0.85));
      if (mode === 'roam') { const k = calm ? 1 : 1 - Math.exp(-dt * 11); for (const a in this.at) this.at[a] += (this.stand[a] - this.at[a]) * k; }
      if (!held) {
        const p = this.pose(mode, G, time), k = ease(this.t);
        this.pos.set(lerp(this.from.pos.x, p[0], k), lerp(this.from.pos.y, p[1], k), lerp(this.from.pos.z, p[2], k));
        this.look.set(lerp(this.from.look.x, p[3], k), lerp(this.from.look.y, p[4], k), lerp(this.from.look.z, p[5], k));
      }
      this.camera.position.copy(this.pos); this.camera.lookAt(this.look);
      this.lamp.visible = this.pos.y < 540; // it would hang in the way of a high view
      this.camera.updateMatrixWorld();
    }

    // ---- Picking ----

    aimRay(px, py) {
      this.ray.setFromCamera(new T.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.camera);
      return this.ray.ray;
    }
    // Table point under the pointer at ball height; above the horizon, a far point that way.
    toWorld(px, py) {
      const { origin: o, direction: d } = this.aimRay(px, py), t = d.y < -0.004 ? (R - o.y) / d.y : 5000;
      return { x: o.x + d.x * t, y: o.z + d.z * t };
    }
    ballAt(px, py, balls, slack = 1) {
      const ray = this.aimRay(px, py), v = new T.Vector3();
      let best = null, near = Infinity;
      for (const b of balls) {
        if (!b.on) continue;
        v.set(b.x, R, b.y);
        const d = v.distanceTo(ray.origin);
        if (ray.distanceToPoint(v) < R * slack + d * 0.006 * slack && d < near) { near = d; best = b; }
      }
      return best;
    }
    toScreen(x, y, h = R) {
      const v = new T.Vector3(x, h, y).project(this.camera);
      return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, hidden: v.z > 1 };
    }
    pixels(x, y) { // size of one table unit on screen at a point
      const d = this.camera.position.distanceTo(new T.Vector3(x, R, y));
      return innerHeight / (2 * Math.tan(this.camera.fov * Math.PI / 360) * d);
    }

    // ---- Per-frame placement ----

    setBall(n, x, h, y, m) {
      const b = this.balls[n], e = b.m.matrix.elements;
      // m rows are the ball's own axes in table space; the stripe axis is the sphere's pole.
      e[0] = m[0]; e[1] = m[2]; e[2] = m[1];
      e[4] = m[6]; e[5] = m[8]; e[6] = m[7];
      e[8] = m[3]; e[9] = m[5]; e[10] = m[4];
      e[12] = x; e[13] = h; e[14] = y;
      b.m.visible = true; b.m.matrixWorldNeedsUpdate = true;
      b.s.visible = h > 2; b.s.position.x = x; b.s.position.z = y; b.s.material.opacity = Math.max(0, 1 - (h - R) / 30);
    }

    placeLane(mesh, x, y, ux, uy, len, width) {
      mesh.visible = len > 1;
      mesh.position.set(x, 0.7, y); mesh.rotation.y = -Math.atan2(uy, ux); mesh.scale.set(Math.max(len, 1), 1, width);
    }

    guide(balls, angle, legal, show, shot, reach) {
      for (const m of [this.lane, this.objLane, this.cueLane, this.ghostRing, this.cueRing, this.targetRing, this.ghost, this.outline]) m.visible = false;
      if (!show || reach === 'off') return;
      const long = reach === 'long', g = Render.predict(balls, angle, legal, shot, reach), c = balls[0], colour = g.bad ? 0xff5a4d : 0xffffff;
      for (const m of [this.lane, this.ghostRing, this.targetRing, this.ghost, this.outline]) m.material.color.setHex(colour);
      const ring = (m, x, y) => { m.visible = true; m.position.set(x, 0.8, y); };
      ring(this.cueRing, c.x, c.y);
      if (g.hit.t > R) this.placeLane(this.lane, c.x + g.ux * (R + 2), c.y + g.uy * (R + 2), g.ux, g.uy, g.hit.t - R - 2, R * 1.9);
      if (g.cut) return;
      ring(this.ghostRing, g.hit.x, g.hit.y);
      if (g.hit.t > R * 2) { this.ghost.visible = true; this.ghost.position.set(g.hit.x, R, g.hit.y); }
      if (!g.hit.ball) return;
      ring(this.targetRing, g.hit.ball.x, g.hit.ball.y);
      this.outline.visible = true; this.outline.position.set(g.hit.ball.x, R, g.hit.ball.y);
      if (g.obj) this.placeLane(this.objLane, g.obj.x, g.obj.y, g.obj.ux, g.obj.uy, g.obj.len * (long ? 1 : 1.7), R * 1.5);
      if (g.cue) this.placeLane(this.cueLane, g.cue.x, g.cue.y, g.cue.ux, g.cue.uy, g.cue.len * (long ? 1 : 1.3), R * 1.5);
    }

    // Raise the butt just enough to clear the rail and any ball behind the cue ball. The tip
    // moves up the ball too (see placeCue), which is worth about 7 units of clearance.
    cueSlope(balls, c, angle, tipHeight) {
      const ux = -Math.cos(angle), uy = -Math.sin(angle);
      let slope = 0.075;
      const clear = (d, h) => { if (d > 0 && d < CUE) slope = Math.max(slope, Math.atan2(h - tipHeight - 7, Math.max(d, 10))); };
      const edge = Math.min(ux > 0 ? (W - c.x) / ux : ux < 0 ? -c.x / ux : 1e9, uy > 0 ? (H - c.y) / uy : uy < 0 ? -c.y / uy : 1e9);
      clear(edge, RAIL_TOP + 5);
      for (const b of balls) {
        if (!b.on || !b.n) continue;
        const dx = b.x - c.x, dy = b.y - c.y, along = dx * ux + dy * uy;
        if (along > 0 && Math.abs(dx * uy - dy * ux) < R + 5) clear(along - 6, R * 2 + 5);
      }
      return Math.min(slope, 0.95);
    }
    placeCue(balls, c, angle, gap, spin, alpha) {
      this.cue.visible = alpha > 0.02;
      if (!this.cue.visible) return;
      const e = this.cueSlope(balls, c, angle, R + spin.y * 6.5), h = R + Math.max(spin.y * 6.5, Math.min(9, (e - 0.075) * 16));
      const d = new T.Vector3(Math.cos(angle) * Math.cos(e), -Math.sin(e), Math.sin(angle) * Math.cos(e));
      this.cue.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d);
      this.cue.position.set(c.x - Math.sin(angle) * spin.x * 6.5, h, c.y + Math.cos(angle) * spin.x * 6.5).addScaledVector(d, -gap);
      this.cue.children.forEach((m) => { m.material.transparent = alpha < 1; m.material.opacity = alpha; });
    }

    render(G, view, legal, dt, time, calm) {
      this.moveCamera(G, dt, time, calm);
      for (const b of this.balls) b.m.visible = b.s.visible = false;
      for (const b of G.balls) if (b.on) this.setBall(b.n, b.x, R + (G.dragBall && !b.n ? 5 : 0), b.y, view.sprites[b.n].m);
      for (const d of G.drops) {
        this.setBall(d.n, d.x, R + d.h, d.y, view.sprites[d.n].m);
      }
      const aiming = G.phase === 'aim' || G.phase === 'strike', c = G.balls[0], stage = G.cpu && G.cpu.stage;
      const hand = G.phase === 'aim' && !G.cpu && G.s.hand;
      this.guide(G.balls, G.angle, legal, aiming && c.on && !G.placing && (!G.cpu || stage === 'aim' || stage === 'pull'), G.planned, G.reach);
      for (const k in this.zones) this.zones[k].visible = !!G.placing && hand === k;
      this.handRing.visible = !!(G.placing && hand);
      if (this.handRing.visible) { this.handRing.position.set(c.x, 0.9, c.y); this.handRing.scale.setScalar(calm || G.dragBall ? 1 : 1 + Math.sin(time * 4) * 0.06); }
      if (aiming && c.on && !G.placing && stage !== 'place') {
        const pull = G.phase === 'strike' ? G.shot.power * (1 - Math.min(1, G.t / 0.09) ** 2) : G.power;
        this.placeCue(G.balls, c, G.angle, R + (G.phase === 'strike' ? 0 : 4) + pull * 72, G.spin, 1);
      } else if (G.cueFade > 0 && G.before) this.placeCue(G.before, G.before[0], G.angle, G.follow(), { x: G.shot.side, y: G.shot.lift }, Math.min(1, G.cueFade * 2));
      else this.cue.visible = false;
      this.renderer.render(this.scene, this.camera);
      // On slow machines trade sharpness for smoothness.
      this.slow = dt > 0.03 ? (this.slow || 0) + 1 : Math.max(0, (this.slow || 0) - 0.5);
      if (this.slow > 45 && this.renderer.getPixelRatio() > 0.75) { this.slow = 0; this.renderer.setPixelRatio(this.renderer.getPixelRatio() * 0.8); }
    }
  }

  window.Scene3D = T ? Scene3D : null;
})();
