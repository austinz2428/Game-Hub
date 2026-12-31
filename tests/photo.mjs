// Takes the front page's photos inside the games: a wide one and a tall one of each, sharper than the games draw themselves.
//
//   node serve.mjs --port 4230 --site .test-site --fresh       after node build.mjs --dev
//   node tests/photo.mjs                takes all eight into site/photo
//   node tests/photo.mjs pool chess     only these games
//   node tests/photo.mjs --try <folder> pool:wide:60,64,68     quick small ones of other moments, to choose from
//
// The same seed and time steps every time, so the same photo comes out again. CAM='{ path: ... }' moves the camera.
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { L } from '../games/football/js/sim.js';
import { seeded as dealt } from '../shared/random.js';
import { footballer } from './unit/play.js';

const args = process.argv.slice(2), trying = args[0] === '--try' ? args[1] : '', wanted = args.slice(trying ? 2 : 0);
const out = trying || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site', 'photo');
const url = process.env.HUB || 'http://localhost:4230', FPS = 30, PRE = 24;
const SHAPES = { wide: [2560, 1600], tall: [1080, 2100] };

/* ---------- In the page: adds up pictures in linear light, for motion blur and smooth edges ---------- */

function studio({ W, H }) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, 'out vec2 uv; void main(){ uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(uv*2.-1.,0.,1.); }'], [gl.FRAGMENT_SHADER, fs]]) {
      const x = gl.createShader(t); gl.shaderSource(x, `#version 300 es\nprecision highp float;\n${s}`); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x);
    }
    gl.linkProgram(p); return p;
  };
  const tex = (f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl.CLAMP_TO_EDGE); for (const k of ['MIN', 'MAG']) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}_FILTER`], f); return t; };
  const src = tex(gl.NEAREST), sum = tex(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, null);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
  const add = prog(`uniform sampler2D s; uniform float k; uniform ivec2 r; out vec4 o;
    vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
    void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*r; vec3 c=vec3(0.); for(int y=0;y<r.y;y++)for(int x=0;x<r.x;x++) c+=lin(texelFetch(s,b+ivec2(x,y),0).rgb); o=vec4(c*k/float(r.x*r.y),1.); }`);
  const show = prog(`uniform sampler2D s; uniform float n; in vec2 uv; out vec4 o; float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){ vec3 c=max(texelFetch(s,ivec2(gl_FragCoord.xy),0).rgb,0.); c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); o=vec4(c+(h(gl_FragCoord.xy+n)+h(gl_FragCoord.yx+n+31.)-1.)/255.,1.); }`);
  gl.bindVertexArray(gl.createVertexArray()); gl.viewport(0, 0, W, H); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  return {
    clear() { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
    add(from, k) { // call this in the same breath as the game's own draw
      gl.bindTexture(gl.TEXTURE_2D, src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(add); gl.uniform1f(gl.getUniformLocation(add, 'k'), k);
      gl.uniform2i(gl.getUniformLocation(add, 'r'), Math.round(from.width / W), Math.round(from.height / H)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    async out(n, quality) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.bindTexture(gl.TEXTURE_2D, sum); gl.useProgram(show); gl.uniform1f(gl.getUniformLocation(show, 'n'), n % 61); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', quality));
      return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); });
    },
  };
}
// Math.random from a seed, so that a second take is the same as the first
function seeded(seed) { let a = seed; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---------- The four scenes. Each sets window.take = { canvas, go(dt), draw() }, with time 0 at the first frame ---------- */

const TAKES = {
  chess: {
    cam: { wide: '() => ({ p: [-0.58, 0.3, 0.44], l: [-0.48, 0.158, -0.24], f: 57 })', tall: '() => ({ p: [-0.4, 0.36, 0.54], l: [-0.17, 0, -0.24], f: 70 })' },
    moment: 72, frames: 236, path: '/play/chess/', sub: 6, shutter: 0.5,
    // Sad eyes stay more open and the moon hangs lower, inside the picture. The slow sway of the head gets the same length as the breathing, so that both fit the loop
    patch: (js) => js.replace('sad: { open: 0.55,', 'sad: { open: 0.8,').replace('ng.arc(370, 150, 34,', 'ng.arc(385, 236, 30,').replace(/Math\.sin\(this\.t \* 0?\.7\) \* 0?\.012/, 'Math.sin(this.t * .8) * .012'),
    async set(page, o) {
      await page.waitForFunction(() => window.dev?.game?.av?.[0], null, { timeout: 30000 });
      return page.evaluate(async ({ T, pre }) => {
        dev.manual = true;
        const TAU = Math.PI * 2, { game, camera, scene, renderer, V, THREE } = dev, clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
        const flush = async () => { for (let i = 0; i < 14; i++) await null; }; // the choreography waits on promises
        const C = Object.assign({
          // Morphy's last move against the Duke of Brunswick and Count Isouard, Paris 1858: rook to d8, mate
          moves: 'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8 d1d7 d8d7 h1d1 e7e6 b5d7 f6d7 b3b8 d7b8', last: 'd1d8',
          begin: 0.45, pace: 1.45, // when the hand sets off, and how much slower than in the game
          path: (p) => { const c = Math.cos(TAU * p), s = Math.sin(TAU * p); return { p: [-0.69 + 0.035 * s, 0.285 + 0.012 * c, 0.345 + 0.035 * c], l: [-0.3, 0.167, -0.24], f: 49.5 + 1.5 * c }; }, // beside Cairn's shoulder, leaning in as she takes it in
        }, window.CAM);
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        game.start({ ids: ['cairn', 'duska'], control: ['human', 'human'], you: 0, level: 'easy', seed: 1, moves: C.moves.split(' '), base: 0 });
        game.paint = () => {}; game.world.paintMarks(() => {}); game.finish = () => {}; // no coloured squares, no falling king
        for (const p of game.pieces) if (p.off && p.side === 1) p.mesh.visible = p.blob.scale.setScalar(0.0001) && false; // the captured black pieces would stand under the title
        const tween = game.tween; game.tween = function (d, ...a) { return tween.call(this, d * (this.slowly ? C.pace : 1), ...a); };
        const [cairn, duska] = game.av, [right, left] = duska.hands, home = V(0, 0.012, -0.06), rook = V(-0.028, 0.05, -0.196), him = V(0.0, 0.43, 0.6);
        for (const a of game.av) { a.face.next = 1e9; a.visibleHead(true); }
        const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
        const lap = () => { duska.rest(left); duska.wrist(right, V(0.235, 0.032, -0.275), E(-0.1, 0.4, -0.04), 'rest'); }; // hands beside the board, close to her
        // What Duska does: [from second, what]
        const ACT = C.act || [
          [-9, () => { duska.mood('calm'); duska.gaze = home; duska.leanMore = 0; lap(); }],
          [0.75, () => { duska.gaze = 'hand'; }],
          [2.45, () => { duska.gaze = rook; }],
          [2.65, () => { duska.mood('shock'); }],
          [2.8, () => { duska.leanMore = -0.14; duska.wrist(left, V(-0.13, 0.115, -0.215), E(1.15, -0.55, 0.35), 'open', 0.75); duska.wrist(right, V(0.3, 0.09, -0.2), E(0.75, 0.1, -0.3), 'open', 0.75); }],
          [3.85, () => { duska.gaze = him; duska.mood('worry'); }],
          [4.75, () => { duska.leanMore = 0.03; lap(); duska.gaze = rook; duska.mood('sad'); duska.tiltGoal = 0.12; }],
          [6.0, () => { duska.mood('calm'); duska.leanMore = 0; duska.tiltGoal = 0; duska.gaze = home; }],
        ];
        const BLINK = C.blink || [1.5, 3.82, 5.2, 6.4];
        cairn.wrist(cairn.hands[1], V(-0.3, -0.25, -0.05), E(0, 0, 0), 'rest'); // the hand he doesn't need waits under the table
        let time = -9, next = 0, started = false, gone = 0, low = 0; const breath = TAU / 0.8 / T;
        const go = async (dt) => {
          const was = time; time += dt;
          while (next < ACT.length && time >= ACT[next][0]) ACT[next++][1]();
          for (const b of BLINK) if (was < b && time >= b) duska.face.bt = 0.17;
          if (!started && time >= C.begin) { started = true; game.slowly = true; const m = game.pos.legal().find((x) => dev.uci(x) === C.last); game.perform(m); game.next = () => {}; }
          const hold = duska.moodName, held = game.pieces.find((p) => p.held), hand = held ? held.mesh.position : cairn.world(cairn.hands[0].p);
          duska.focus = duska.gaze === 'hand' ? hand.clone() : duska.gaze; cairn.focus = held ? held.mesh.position : started && time < 6 ? V(-0.03, 0.2, -0.4) : home;
          for (const a of game.av) { a.focusUntil = 1e9; a.eyeContact = 0; a.t = time * breath - dt; }
          const h = cairn.hands[0]; if (started && !h.locked && time > 1.5) { gone ||= (low = h.tp.y, time); h.speed = 0.36; h.tp.y = low + 0.2 * (1 - ease((time - gone) / 0.7)); } // the stone arm takes its time to leave, over the pieces
          game.update(dt, null, null); await flush();
          if (duska.moodName !== hold) duska.mood(hold); // the game has its own idea of how she feels
        };
        const draw = () => {
          const k = C.path(((time / T) % 1 + 1) % 1); camera.clearViewOffset(); camera.fov = k.f; camera.position.set(...k.p); camera.lookAt(...k.l); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
          for (const a of game.av) a.visibleHead(true); renderer.render(scene, camera);
        };
        while (time < -pre - 1e-9) await go(Math.min(1 / 60, -pre - time));
        window.take = { canvas: renderer.domElement, go, draw };
        return { size: [renderer.domElement.width, renderer.domElement.height], pieces: game.pieces.length, turn: game.pos.turn };
      }, o);
    },
  },
  pool: {
    cam: { wide: '() => ({ p: [535, 82, 412], l: [765, 30, 200], f: 45 })', tall: '() => ({ p: [520, 120, 450], l: [800, -50, 266], f: 64 })' },
    moment: 54, frames: 210, path: '/play/pool/?board=pool.eight', sub: 12, shutter: 0.5,
    async set(page, o) {
      await page.waitForFunction(() => window.game?.phase === 'menu', null, { timeout: 30000 });
      await page.waitForTimeout(500);
      return page.evaluate(async ({ T, pre }) => {
        const TAU = Math.PI * 2, G = game, mix = (a, b, k) => a + (b - a) * k, clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
        const C = Object.assign({
          rack: { seed: 206, cy: 276.39, aim: -0.04292870183399405, speed: 3781 }, hit: 0.8, // seconds before the cue strikes
slow: (t) => 1 - 0.72 * ease((t + 0.07) / 0.04) * (1 - ease((t - 0.22) / 0.7)), // t: seconds after the cue ball meets the rack, as the balls count them. 1 = as fast as on a real table
          path: (p) => { const c = Math.cos(TAU * p), s = Math.sin(TAU * p); return { p: [545 - 38 * c, 76 + 5 * c, 402 + 18 * c + 8 * s], l: [775, 34, 207], f: 42 }; },
        }, window.CAM);
        // The page's own loop is stopped, and the scene is taken from it
        let S; const P = Scene3D.prototype, was = P.render; P.render = function (...a) { S = this; return was.apply(this, a); };
        G.pov = true; await new Promise((r) => { const look = () => (S ? r() : setTimeout(look, 20)); look(); });
        P.render = was; window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 60));
        // A rack of the fifteen balls, turned at random but the same in every take
        const rng = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const { R } = Physics, gap = 2 * R + 0.25; let balls, drops, before, time, own, faces, tp = 0;
        const layout = () => { const r = rng(C.rack.seed), at = []; [1, 2, 3, 4, 5].forEach((n, row) => { for (let c = 0; c < n; c++) at.push([750 + row * gap * Math.sqrt(3) / 2, 250 + (c - (n - 1) / 2) * gap]); }); r(); r(); r(); return [Physics.makeBall(0, 250, C.rack.cy), ...at.map(([x, y], i) => Physics.makeBall(i + 1, x + (r() - 0.5) * 0.12, y + (r() - 0.5) * 0.12))]; };
        const LOOK = C.order || [0, 1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12]; // which ball stands where: solids and stripes mixed, the 8 in the middle
        const turn = rng(C.turns || 5), first = LOOK.map(() => { const m = Render.faceUp(false); Render.rollMatrix(m, (turn() - 0.5) * 50, (turn() - 0.5) * 50, (turn() - 0.5) * 60); return m; });
        S.setGame(Rules.GAMES[0]);
        const back = () => { balls = layout(); faces = first.map((m) => [...m]); drops = []; before = Physics.cloneBalls(balls); own = 0; };
        back(); time = -pre;
        const cam = () => { const k = C.path(((time / T) % 1 + 1) % 1); S.camera.fov = k.f; S.camera.updateProjectionMatrix(); S.camera.position.set(...k.p); S.camera.lookAt(...k.l); S.lamp.visible = true; S.camera.updateMatrixWorld(); };
        const run = (dt) => { // the game's physics, in its own steps of a thousandth of a second
          own += dt;
          while (own >= Physics.DT) {
            own -= Physics.DT;
            Physics.step(balls, (kind, a, b) => { if (kind === 'pot') drops.push({ n: a.n, x: a.x, y: a.y, vx: a.vx, vy: a.vy, p: Physics.POCKETS[b], h: 0, vh: 0, t: 0 }); });
          }
          for (const b of balls) if (b.rx || b.ry || b.rz) { Render.rollMatrix(faces[b.n], b.rx, b.ry, b.rz); b.rx = b.ry = b.rz = 0; }
          for (const d of drops) { // as in the game: it falls while it knocks against the back of the pocket
            d.t += dt / 0.36; d.vh -= 3400 * dt; d.h += d.vh * dt; d.x += d.vx * dt; d.y += d.vy * dt;
            const dx = d.x - d.p.x, dy = d.y - d.p.y, far = Math.hypot(dx, dy), wall = d.p.vis - R * 0.92, out = (d.vx * dx + d.vy * dy) / (far || 1);
            if (far > wall && out > 0) { d.vx = (d.vx - 1.35 * out * dx / far) * 0.7; d.vy = (d.vy - 1.35 * out * dy / far) * 0.7; d.x = d.p.x + dx / far * wall; d.y = d.p.y + dy / far * wall; }
          }
          drops = drops.filter((d) => d.t < 1);
        };
        // A dry run says when the rack is hit, and what will drop
        const log = []; let meet = 0; { const b = layout(); Physics.strike(b[0], C.rack.aim, C.rack.speed, 0, -0.1); let i = 0; for (; i < 9000; i++) if (!Physics.step(b, (k, a, q) => { if (k === 'hit') meet ||= i / 1000; if (k === 'pot') log.push(`${LOOK[a.n]} in pocket ${q} at ${i}`); })) break; log.push(`still at ${i}`); }
        let struck = false;
        const go = (dt) => {
          const was = time; time += dt;
          // Before the first frame the table shows the end of the loop's camera move, with the balls racked again
          if (!struck && was < C.hit && time >= C.hit) { struck = true; Physics.strike(balls[0], C.rack.aim, C.rack.speed, 0, -0.1); }
          if (struck) { const d = dt * C.slow(tp - meet); tp += d; run(d); }
        };
        const draw = () => {
          cam(); for (const b of S.balls) b.m.visible = b.s.visible = false;
          for (const b of balls) if (b.on) { const k = own; S.setBall(b.n, b.x + b.vx * k, R, b.y + b.vy * k, faces[b.n]); S.balls[b.n].m.material = S.skins[LOOK[b.n]] || S.balls[b.n].m.material; }
          for (const d of drops) S.setBall(d.n, d.x, R + d.h, d.y, faces[d.n]);
          S.guide(balls, 0, new Set(), false); for (const k in S.zones) S.zones[k].visible = false; S.handRing.visible = false;
          // The cue draws back and comes through
          const c = before[0], pull = time < C.hit ? 0.25 + 0.55 * ease((time - C.hit + 0.9) / 0.6) : 0, a = (time - C.hit) / 0.6, push = time < C.hit ? pull * (1 - clamp((time - C.hit + 0.1) / 0.1) ** 2) : 0;
          if (a < 1) S.placeCue(before, c, C.rack.aim, time < C.hit ? R + push * 72 : R - 50 * Math.sin(Math.min(1, a * 2.6) * Math.PI / 2), { x: 0, y: -0.1 }, time < C.hit ? 1 : Math.min(1, (1 - a) * 2)); else S.cue.visible = false;
          S.renderer.render(S.scene, S.camera);
        };
        const skins = LOOK.map((n) => S.balls[n].m.material); LOOK.forEach((n, i) => { S.skins[n] = skins[i]; });
        window.take = { canvas: S.renderer.domElement, go, draw };
        return { size: [S.renderer.domElement.width, S.renderer.domElement.height], log };
      }, o);
    },
  },
  waves: {
    cam: { wide: '() => ({ p: [8.8, 1.1, 6.2], at: [0.3, -0.18], f: 0.94 })', tall: '() => ({ p: [8.8, 1.1, 6.2], at: [0.16, 0.12], f: 1.35 })' },
    moment: 22, frames: 210, path: '/play/waves/?board=waves.kaimana', sub: 8, shutter: 0.16,
    // The height of the crest wanders along the wave. Here it does so exactly once per loop.
    patch: (js) => js.replace('X.sin(z * .07 + this.seed)', 'X.sin(z * .1 + this.seed)').replace('sin(z * 0.07 + this.seed)', 'sin(z * .1 + this.seed)').replace('sin(z*.07+uSeed)', 'sin(z*.1+uSeed)'),
    async set(page, o) {
      await page.waitForFunction(() => window.game?.state === 'menu');
      await page.evaluate(() => { game.pause = () => {}; game.set('quality', 2); game.auto = true; game.start(true); });
      await page.waitForFunction(() => game.scene === 'ride' && !game.pending && game.fade < 0.02, null, { timeout: 20000 });
      return page.evaluate(({ T, W, H, pre }) => {
        game.manual = true;
        const TAU = Math.PI * 2, cv = document.getElementById('view'), s = game.surf, w = game.wave, mix = (a, b, k) => a + (b - a) * k, clamp = (x) => Math.max(0, Math.min(1, x));
        const len = 20 * Math.PI, vp = len / T; // over this length the ragged edge of the lip repeats too
        cv.width = W; cv.height = H; game.R.resize(W, H, 4);
        // The same wave every time: one size, one pace, and a barrel that opens and closes once per loop
        w.H = 7.4; w.c = 4.73 * Math.sqrt(w.H); w.seed = 2.2; w.len = 1e9;
        const ph = () => ((w.zb / len) % 1 + 1) % 1;
        // His line: along the wave, in front of or behind the point where the lip lands, and how high on the face. Everything else
        // (heading, lean, spray) follows from it by the game's own rules for water that streams up the face.
        const C = window.CAM = Object.assign({
          start: 0.10, spit: 0.5, wind: 14, land: 0, dim: 0.8,
          hollow: (p) => 0.70 + 0.2 * Math.sin(TAU * p), along: (p) => -1.9 + 0.8 * Math.sin(TAU * p), high: (p) => 1.25 + 0.6 * Math.sin(TAU * 3 * p),
          path: (p) => { const c = Math.cos(TAU * p); return { p: [9.0 + 1.4 * c, 1.12 + 0.1 * c, 6.4 + 1.4 * c], at: [0.2, -0.16], f: 0.9 }; }, // out in the channel, then in close as the barrel spits
        }, window.CAM);
        w.step = function (dt) { this.t += dt; this.set(C.hollow(this.zb / len)); this.vp = vp; this.zb += vp * dt; };
        const n = 840, h = T / n, v = Object.assign(Object.create(Object.getPrototypeOf(w)), w), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sum = (a, b, k) => a.map((x, i) => x + b[i] * k), unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
        const track = Array.from({ length: n }, (_, i) => { // where he is
          const p = i / n, zb = p * len; v.zb = zb; v.set(C.hollow(p)); const z = zb + C.along(p), y = C.high(p);
          let a = 0.62, b = 0.875; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (v.pos(m, z)[1] > y) a = m; else b = m; }
          const f = v.frame(a, z), fl = v.flow(f.P[1]); return { u: a, P: [f.P[0], f.P[1], C.along(p)], N: f.N, e1: f.e1, e2: f.e2, fl, ph: v.phase(z) };
        });
        const near = (i) => track[((i % n) + n) % n], soft = (key, w) => { const old = track.map((q) => q[key]); track.forEach((q, i) => { let t = 0, s = Array.isArray(old[0]) ? [0, 0, 0] : 0; for (let k = -w; k <= w; k++) { const g = 1 + Math.cos(Math.PI * k / (w + 1)), o = old[((i + k) % n + n) % n]; s = Array.isArray(s) ? sum(s, o, g) : s + o * g; t += g; } q[key] = Array.isArray(s) ? s.map((x) => x / t) : s / t; }); };
        track.forEach((q, i) => { q.V = sub(near(i + 1).P, near(i - 1).P).map((x) => x / (2 * h)); q.V[2] += vp; });
        track.forEach((q, i) => { q.a = sub(near(i + 1).V, near(i - 1).V).map((x) => x / (2 * h)); const r = sum(q.V, q.e2, -q.fl); q.th = Math.atan2(dot(r, q.e2), dot(r, q.e1)); q.v = Math.hypot(...r); });
        track.forEach((q, i) => { q.om = (near(i + 1).th - near(i - 1).th) / (2 * h); q.up = unit(sum(unit([q.a[0], q.a[1] + 9.81, q.a[2]]).map((x) => x * 0.8), q.N, 0.55)); });
        soft('a', 20); soft('om', 14); soft('up', 24); soft('N', 6);
        track.forEach((q) => { q.spray = C.spray ? C.spray(Math.abs(q.om) * q.v) : clamp((Math.abs(q.om) * q.v - 5) / 20) * 1.1; q.cov = q.ph > 2.45 ? 1 : 0; q.load = 0; q.drive = 0; q.stall = 0; }); soft('cov', 60); soft('spray', 10);
        const lerp = (a, b, k) => Object.fromEntries(Object.keys(a).map((q) => [q, Array.isArray(a[q]) ? a[q].map((x, i) => mix(x, b[q][i], k)) : mix(a[q], b[q], k)]));
        const pose = (p) => { const x = (((p % 1) + 1) % 1) * n, i = Math.floor(x) % n; return lerp(track[i], track[(i + 1) % n], x - Math.floor(x)); };
        w.zb = 0; w.t = 0;
        s.step = (dt) => {
          w.step(dt); s.t += dt; s.ev = []; s.mode = 'ride'; s.rideT = 30; s.pop = 0; s.over = null;
          const q = pose(ph()); Object.assign(s, { P: [q.P[0], q.P[1], q.P[2] + w.zb], V: q.V, up: q.up, th: q.th, om: q.om, cov: q.cov, spray: q.spray, u: q.u, load: q.load, drive: false, stall: false }); s.f = { ...s.f, N: q.N, e1: q.e1, e2: q.e2, P: s.P };
          if (C.spit !== undefined) { const d = ((ph() - C.spit) % 1 + 1) % 1; if (d < 0.03 && !s.spat) { s.ev.push({ type: 'trick', name: 'Barrel', pts: 1 }); s.spat = true; } else if (d > 0.5) s.spat = false; }
        };
        game.fx.clear(); if (C.wind) game.here.wind = C.wind;
        const mid = track.reduce((m, q) => m.map((v, i) => v + q.P[i] / n), [0, 0, 0]);
        const film = () => {
          const p = ph() - C.start, k = C.path(p), c = game.cam, q = pose(ph()), foot = [0, 1, 2].map((i) => mix(mid[i], q.P[i], k.hold ?? 0.75)), S = [foot[0], foot[1] + 0.8, foot[2] + w.zb];
          c.p = [k.p[0], k.p[1], k.p[2] + w.zb]; c.fov = k.f;
          const d = S.map((v, i) => v - c.p[i]), ty = Math.tan(k.f / 2), yaw = Math.atan2(d[0], d[2]) + Math.atan(ty * W / H * k.at[0]), pit = Math.atan2(d[1], Math.hypot(d[0], d[2])) - Math.atan(ty * k.at[1]);
          c.t = [c.p[0] + Math.sin(yaw) * Math.cos(pit) * 6, c.p[1] + Math.sin(pit) * 6, c.p[2] + Math.cos(yaw) * Math.cos(pit) * 6];
        };
        game.cam.chase = film;
        const draw = game.R.draw.bind(game.R);
        game.R.draw = (o) => { Object.assign(o.post, { uWet: 0, uFade: 0, uWhite: 0, uUnder: 0 }); o.cam = { p: game.cam.p, t: game.cam.t, fov: game.cam.fov }; o.landZ = w.zb + C.land; o.shoreX = 330; for (const a of o.actors) a.dim = Math.max(a.dim, C.dim ?? 0.8); return draw(o); };
        window.take = { canvas: cv, go: (dt) => game.tick(dt), draw: () => game.draw() };
        // Let spray, foam and wake build up for two loops, and stop just before the first frame
        while (((ph() - C.start) % 1 + 1) % 1 > 0.02) game.tick(1 / 120);
        const left = 2 * T - pre - (((ph() - C.start) % 1 + 1) % 1) * T; for (let i = 0; i < Math.round(left * 120); i++) game.tick(left / Math.round(left * 120));
        const span = (f) => [Math.min(...track.map(f)), Math.max(...track.map(f))].map((x) => +x.toFixed(2));
        return { mid: mid.map((x) => +x.toFixed(2)), x: span((q) => q.P[0]), th: span((q) => q.th), om: span((q) => q.om), v: span((q) => q.v), spray: span((q) => q.spray), cov: span((q) => q.cov), u: span((q) => q.u), phase: +ph().toFixed(3) };
      }, o);
    },
  },
  football: {
    // Adeyemi heads Ravensmoor in front, sixteen seconds into a match between two robots
    cam: { wide: '() => ({ p: [4.4, 0.85, 2.6], l: [0.2, 1.64, 1.43], f: 33.5, far: 4.9 })', tall: '() => ({ p: [4.3, 0.5, 2.8], l: [0.05, 0.4, 0.16], f: 59, far: 4.9 })' },
    moment: 30, frames: 60, path: '/play/football/?board=football.amateur', sub: 8, shutter: 0.35, seed: 69, header: 978,
    async before(page) {
      await page.route('**/api/run/*', (r) => r.fulfill({ json: { body: JSON.stringify({ seed: this.seed }), sig: '' } }));
      await page.addInitScript(() => { window.__test = 1; if (location.pathname.includes('football')) localStorage.setItem('matchday.here', '{"quality":"high"}'); });
    },
    async set(page, o) {
      await page.waitForFunction(() => window.game?.mode === 'menu', null, { timeout: 30000 });
      await page.evaluate(() => { window.requestAnimationFrame = () => 0; game.gfx.q.px = 2; game.gfx.resize(); });
      await page.waitForTimeout(500);
      await page.evaluate(() => game.startMatch());
      await page.waitForFunction(() => game.M);
      // Runs the match in the page's own steps up to a second before the header
      return page.evaluate(`((o) => {
        const G = game, { M, D, gfx, stage } = G, act = (() => { const L = ${L}; return ${footballer}; })()((${dealt})(${this.seed})), idle = { x: 0, z: 0, sprint: false, held: {}, hit: {} };
        const input = () => (M.mark ? idle : act(M)), render = gfx.render.bind(gfx); gfx.render = () => {}; G.input.take = input;
        D.shT = 99; G.step(0.0001); // past the walk out
        while (M.n < ${this.header} - Math.round(60 * (1 + o.pre))) { if (M.mark) M.carryOn(); else { M.step(input()); M.ev.length = 0; } }
        D.goal = () => {}; D.later = null; D.frame = () => {}; D.shot = 'photo';
        for (const l of [gfx.key, gfx.f2, gfx.hemi]) l.intensity *= 1.3; gfx.mOut.uniforms.sat.value = 1.2; // a photo behind a dark edge can take more light than a match
        const hero = M.pl.find((p) => p.team === 0 && p.d.num === 9), s = M.teams[0].dir;
        let at = null; // where the header happens: the camera stands still
        const go = (dt) => { for (let left = dt; left > 1e-9; left -= 1 / 120) G.step(Math.min(left, 1 / 120)); D.shot = 'photo'; if (M.n <= ${this.header}) at = [hero.x, hero.z]; };
        const draw = () => {
          const k = window.CAM.path(0), c = gfx.cam, P = (v) => [at[0] + v[0] * s, v[1], at[1] + v[2] * s];
          c.position.set(...P(k.p)); c.fov = k.f; c.lookAt(...P(k.l)); c.updateProjectionMatrix(); c.updateMatrixWorld();
          gfx.dof = k.dof ?? 2.2; gfx.dofDist = k.far; gfx.shadowR = 14; gfx.focus.set(at[0], 0, at[1]); gfx.fade = 0;
          for (const q of G.people) q.detail(true);
          stage.mk.visible = stage.mk2.visible = stage.ld.visible = false; stage.update(0, true, gfx.focus, gfx.q.grass); render(0);
        };
        window.take = { canvas: document.getElementById('game'), go, draw };
        return { size: [gfx.W, gfx.H], hero: hero.d.name, n: M.n };
      })(${JSON.stringify(o)})`);
    },
  },
};

/* ---------- Taking them ---------- */

async function shoot(name, shape, frames) {
  const g = TAKES[name], [w, h] = SHAPES[shape], W = trying ? Math.round(w / 2.5) : w, H = trying ? Math.round(h / 2.5) : h, dpr = trying ? 1 : 2, sub = trying ? 4 : g.sub;
  const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
  page.on('pageerror', (e) => console.log(name, 'page error:', e.message));
  await page.addInitScript(seeded, 7);
  if (g.patch) await page.route('**/main.js', async (r) => { const res = await r.fetch(), body = await res.text(), now = g.patch(body); if (now === body) console.log(name, 'the patch found nothing to change'); await r.fulfill({ response: res, body: now }); });
  if (g.before) await g.before(page);
  await page.goto(url + g.path);
  await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important; }' });
  await page.evaluate((c) => { window.CAM = eval(`(${c})`); }, process.env.CAM || `{ path: ${g.cam[shape]} }`);
  await g.set(page, { T: g.frames / FPS, W: W * dpr, H: H * dpr, pre: PRE / FPS });
  await page.evaluate(`window.studio = (${studio})(${JSON.stringify({ W, H })})`);
  const pics = await page.evaluate(async ({ frames, sub, shutter, FPS, PRE, q }) => {
    const pics = [];
    for (let i = -PRE; i <= Math.max(...frames); i++) {
      if (!frames.includes(i)) { for (let k = 0; k < 4; k++) await take.go(1 / FPS / 4); continue; }
      studio.clear();
      for (let k = 0; k < sub; k++) { await take.go(shutter / FPS / sub); take.draw(); studio.add(take.canvas, 1 / sub); }
      pics.push([i, await studio.out(i + 100, q)]);
      for (let k = 0; k < 3; k++) await take.go((1 - shutter) / FPS / 3);
    }
    return pics;
  }, { frames, sub, shutter: g.shutter, FPS, PRE, q: 0.9 });
  for (const [i, data] of pics) {
    const file = path.join(out, trying ? `${name}-${shape}-${i}.webp` : `${name}-${shape}.webp`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(path.basename(file).padEnd(18), Math.round(statSync(file).size / 1024), 'KB');
  }
  await browser.close();
}

mkdirSync(out, { recursive: true });
const jobs = (wanted.length ? wanted : Object.keys(TAKES)).flatMap((job) => { const [name, shape, at] = job.split(':'); return (shape ? [shape] : Object.keys(SHAPES)).map((s) => [name, s, at ? at.split(',').map(Number) : [TAKES[name].moment]]); });
for (const job of jobs) await shoot(...job);
