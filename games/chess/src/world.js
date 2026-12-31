// The room, the table and the board.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SQ } from './pieces.js';

export const FLOOR = -.74, BOARD_Y = .012;
export const at = (f, r, y = BOARD_Y) => new THREE.Vector3((f - 3.5) * SQ, y, (3.5 - r) * SQ);

let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export function texture(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function wood(g, x, y, w, h, base, dark, light, scale = 1) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = base; g.fillRect(x, y, w, h);
  const ph = rnd() * 99, n = h / (2.2 * scale);
  for (let i = 0; i < n; i++) {
    const yy = y + i / n * h + rnd() * 3; g.strokeStyle = rnd() < .62 ? dark : light; g.globalAlpha = .05 + rnd() * .22; g.lineWidth = (.5 + rnd() * 2.6) * scale;
    g.beginPath(); for (let k = 0; k <= 14; k++) { const u = k / 14; g.lineTo(x + u * w, yy + (Math.sin(u * 5 + ph + yy * .006 / scale) * 9 + Math.sin(u * 13 + ph * 2 + yy * .02 / scale) * 3) * scale); } g.stroke();
  }
  g.globalAlpha = .16; g.fillStyle = dark; for (let i = 0; i < w * h / 900 / scale; i++) g.fillRect(x + rnd() * w, y + rnd() * h, (6 + rnd() * 26) * scale, scale);
  g.restore();
}

export const FRAME = .034; const HALF = SQ * 4 + FRAME;
function boardTexture() {
  const S = 2048, [c, g] = canvas(S, S), px = S / (HALF * 2), f = FRAME * px, q = SQ * px;
  wood(g, 0, 0, S, S, '#bdb089', '#8d7e58', '#d6caa5', 1.4);
  for (let r = 0; r < 8; r++) for (let i = 0; i < 8; i++) {
    const x = f + i * q, y = f + r * q, l = (i + r) % 2 === 0;
    g.save(); g.translate(x + q / 2, y + q / 2); if (rnd() < .5) g.rotate(Math.PI);
    l ? wood(g, -q / 2, -q / 2, q, q, '#c3b792', '#968762', '#d9cfae') : wood(g, -q / 2, -q / 2, q, q, '#573715', '#311d08', '#7d5626'); g.restore();
  }
  g.strokeStyle = '#2a1808'; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(f + i * q, f); g.lineTo(f + i * q, S - f); g.moveTo(f, f + i * q); g.lineTo(S - f, f + i * q); g.stroke(); }
  g.lineWidth = 6; g.strokeRect(f, f, S - f * 2, S - f * 2);
  g.fillStyle = '#1d1611'; g.font = `600 ${f * .62}px "Gabarito Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) for (const turn of [0, Math.PI]) {
    g.save(); g.translate(S / 2, S / 2); g.rotate(turn); const d = S / 2 - f * .5, k = turn ? 7 - i : i;
    g.fillText('ABCDEFGH'[k], (i - 3.5) * q, d); g.fillText(8 - (turn ? 7 - i : i), -d, (i - 3.5) * q); g.restore();
  }
  return c;
}

const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...o });
const place = (geo, x, y, z) => { geo.translate(x, y, z); return geo; };
const boxG = (w, h, d, x, y, z, r = .012) => place(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), x, y, z);

export function buildWorld(scene) {
  const add = (geo, mat, cast = false, receive = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; scene.add(m); return m; };
  scene.background = new THREE.Color('#170705'); scene.fog = new THREE.Fog('#1d0906', 3.2, 9);

  // table
  const [tc, tg] = canvas(2048, 1400); for (let i = 0; i < 6; i++) wood(tg, 0, i * 1400 / 6, 2048, 1400 / 6 + 1, ['#573a1a', '#5c3f1f', '#513515'][i % 3], '#2e1605', '#835526', 1.7);
  tg.fillStyle = 'rgba(30,14,3,.55)'; for (let i = 1; i < 6; i++) tg.fillRect(0, i * 1400 / 6 - 1, 2048, 2);
  const top = add(new RoundedBoxGeometry(1.44, .045, .98, 4, .016), new THREE.MeshPhysicalMaterial({ map: texture(tc), roughness: .5, clearcoat: .3, clearcoatRoughness: .35 }), true);
  top.position.y = -.0225;
  { const p = top.geometry.attributes.position, uv = top.geometry.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.44 + .5, p.getZ(i) / .98 + .5 + p.getY(i)); }
  const dark = std('#3a1e0c', { roughness: .55 });
  add(mergeGeometries([boxG(1.3, .07, .84, 0, -.08, 0), ...[-1, 1].flatMap(x => [-1, 1].map(z => boxG(.07, .68, .07, x * .62, -.4, z * .39)))]), dark, true);

  // board
  const side = std('#a89a74', { roughness: .5 }), bt = texture(boardTexture());
  const board = add(new THREE.BoxGeometry(HALF * 2, BOARD_Y, HALF * 2), [side, side, new THREE.MeshPhysicalMaterial({ map: bt, roughness: .6, clearcoat: .12, clearcoatRoughness: .4 }), side, side, side], true);
  board.position.y = BOARD_Y / 2;

  // square markers, repainted by the game
  const [mc, mg] = canvas(1024, 1024), mt = texture(mc);
  const marks = new THREE.Mesh(new THREE.PlaneGeometry(SQ * 8, SQ * 8), new THREE.MeshBasicMaterial({ map: mt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
  marks.rotation.x = -Math.PI / 2; marks.position.y = BOARD_Y + .0004; marks.renderOrder = 1; scene.add(marks);

  // score sheet
  const [pc, pg] = canvas(700, 1000), pt = texture(pc);
  const sheet = add(new THREE.PlaneGeometry(.147, .21), std('#fff', { map: pt, roughness: .95 })); sheet.rotation.set(-Math.PI / 2, 0, -.14); sheet.position.set(.555, .001, .24);
  const paper = new THREE.Group(); scene.add(paper);
  const pen = add(new THREE.CapsuleGeometry(.0038, .115, 4, 12), new THREE.MeshPhysicalMaterial({ color: '#7d0f10', clearcoat: 1, roughness: .3 }), true); pen.rotation.set(Math.PI / 2, 0, .5); pen.position.set(.655, .004, .22); paper.add(sheet, pen);

  // room
  const W = 5.6, D = 6.2, H = 2.7;
  const [fc, fg] = canvas(1024, 1024); for (let i = 0; i < 9; i++) wood(fg, 0, i * 114, 1024, 114, ['#4c2a14', '#55311a', '#432410'][i % 3], '#241005', '#7a4b26', 1.6);
  const ft = texture(fc); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(2.4, 2.6);
  const floor = add(new THREE.PlaneGeometry(W, D), std('#fff', { map: ft, roughness: .6 })); floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR;
  const [rc, rg] = canvas(1024, 768); rg.fillStyle = '#5c1512'; rg.fillRect(0, 0, 1024, 768);
  for (const [i, w, c] of [[26, 8, '#d8b071'], [50, 3, '#d8b071'], [84, 26, '#2b1b2c'], [128, 3, '#d8b071']]) { rg.strokeStyle = c; rg.lineWidth = w; rg.strokeRect(i, i, 1024 - i * 2, 768 - i * 2); }
  rg.fillStyle = '#d8b071'; for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) { rg.save(); rg.translate(190 + x * 92, 192 + y * 96); rg.rotate(Math.PI / 4); rg.globalAlpha = .75; rg.fillRect(-11, -11, 22, 22); rg.fillStyle = '#5c1512'; rg.fillRect(-5, -5, 10, 10); rg.restore(); }
  const rug = add(new THREE.PlaneGeometry(3, 2.5), std('#fff', { map: texture(rc), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.y = FLOOR + .004;
  const wallM = std('#571713', { roughness: .95, side: THREE.BackSide });
  add(place(new THREE.BoxGeometry(W, H, D), 0, FLOOR + H / 2, 0), [wallM, wallM, std('#2a100b', { side: THREE.BackSide }), new THREE.MeshBasicMaterial({ visible: false }), wallM, wallM]);
  // panelling round the lower wall
  const pan = [], y0 = FLOOR;
  for (const [ax, len, off] of [['z', W, D / 2], ['x', D, W / 2]]) for (const sg of [-1, 1]) {
    const parts = [boxG(len, .92, .02, 0, y0 + .46, 0, .002), boxG(len, .05, .06, 0, y0 + .94, 0), boxG(len, .12, .05, 0, y0 + .06, 0)], n = Math.round(len / .62);
    for (let i = 0; i < n; i++) parts.push(boxG(len / n - .12, .6, .035, (i + .5) * len / n - len / 2, y0 + .5, 0));
    const g = mergeGeometries(parts); if (ax === 'x') g.rotateY(Math.PI / 2); g.translate(ax === 'x' ? sg * (off - .012) : 0, 0, ax === 'z' ? sg * (off - .012) : 0); pan.push(g);
  }
  add(mergeGeometries(pan), std('#4a2712', { roughness: .5 }));

  // bookcases behind both seats
  const books = [], shelf = [], hues = ['#7b2320', '#2f4a4a', '#b98a3e', '#d9c9a3', '#39284a', '#5a6b3b', '#8f4a23', '#24384f'];
  for (const sg of [-1, 1]) for (const cx of [-1.45, 1.45]) {
    const z = sg * (D / 2 - .19), w = 1.35, h = 2.05;
    shelf.push(boxG(.04, h, .32, cx - w / 2, y0 + h / 2, z), boxG(.04, h, .32, cx + w / 2, y0 + h / 2, z), boxG(w, h, .02, cx, y0 + h / 2, z + sg * .15, .002));
    for (let k = 0; k <= 5; k++) {
      const y = y0 + .03 + k * .4; shelf.push(boxG(w, .03, .32, cx, y, z)); if (k === 5) break;
      for (let x = -w / 2 + .05; x < w / 2 - .06;) {
        const bw = .022 + rnd() * .035, bh = .2 + rnd() * .12; if (rnd() < .1) { x += .07 + rnd() * .09; continue; }
        books.push([cx + x + bw / 2, y + .015 + bh / 2, z - sg * .02, bw * .94, bh, .2, hues[rnd() * hues.length | 0], rnd() < .07 ? .12 : 0]); x += bw;
      }
    }
  }
  add(mergeGeometries(shelf), std('#3b1d0c', { roughness: .55 }));
  const bm = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, .08), std('#fff', { roughness: .7 }), books.length), o = new THREE.Object3D();
  books.forEach((b, i) => { o.position.set(b[0], b[1], b[2]); o.scale.set(b[3], b[4], b[5]); o.rotation.z = b[7]; o.updateMatrix(); bm.setMatrixAt(i, o.matrix); bm.setColorAt(i, new THREE.Color(b[6])); }); scene.add(bm);

  // a night window between the bookcases
  const [nc, ng] = canvas(512, 768), sky = ng.createLinearGradient(0, 0, 0, 768); sky.addColorStop(0, '#0b1230'); sky.addColorStop(.6, '#2b2f63'); sky.addColorStop(1, '#8a4a5e'); ng.fillStyle = sky; ng.fillRect(0, 0, 512, 768);
  ng.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { ng.globalAlpha = rnd() * .8; ng.fillRect(rnd() * 512, rnd() * 420, 2, 2); } ng.globalAlpha = 1;
  ng.fillStyle = '#fff3d4'; ng.beginPath(); ng.arc(370, 150, 34, 0, 7); ng.fill();
  for (const [c, b, a] of [['#23224a', 420, 150], ['#14132e', 540, 130]]) for (let x = -10; x < 512;) { const w = 34 + rnd() * 50, h = b + rnd() * a; ng.fillStyle = c; ng.fillRect(x, h, w, 768); for (let y = h + 12; y < 760; y += 16) for (let q = x + 7; q < x + w - 8; q += 12) if (rnd() < .3) { ng.fillStyle = rnd() < .8 ? '#ffc46b' : '#9fd4ff'; ng.fillRect(q, y, 5, 8); } x += w; }
  const wt = texture(nc), frame = [];
  for (const sg of [-1, 1]) {
    const z = sg * (D / 2 - .03), w = add(new THREE.PlaneGeometry(1, 1.35), new THREE.MeshBasicMaterial({ map: wt, fog: false })); w.position.set(0, .82, z); if (sg > 0) w.rotation.y = Math.PI;
    for (const x of [-.52, 0, .52]) frame.push(boxG(x ? .06 : .03, 1.42, .06, x, .82, z)); for (const y of [.12, .82, 1.52]) frame.push(boxG(1.1, y === .82 ? .03 : .06, .06, 0, y, z)); frame.push(boxG(1.2, .04, .16, 0, .09, z - sg * .05));
  }
  add(mergeGeometries(frame), std('#4f2a13', { roughness: .5 }));
  // curtains
  for (const sg of [-1, 1]) for (const x of [-.68, .68]) { const g = new THREE.PlaneGeometry(.24, 1.75, 40, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 130) * .022); g.computeVertexNormals(); const m = add(g, std('#7d1c18', { side: THREE.DoubleSide })); m.position.set(x, .76, sg * (D / 2 - .1)); }

  // chairs
  for (const sg of [-1, 1]) {
    const lea = std('#4b2a1d', { roughness: .5 }), g = [boxG(.56, .1, .5, 0, -.31, 0, .045), boxG(.54, .72, .09, 0, .06, .27, .045)]; const m = add(mergeGeometries(g), lea, true);
    const legs = add(mergeGeometries([...[-1, 1].flatMap(x => [-1, 1].map(z => boxG(.04, .4, .04, x * .23, -.54, z * .2)))]), dark); const grp = new THREE.Group(); const pad = add(boxG(.5, .055, .44, 0, -.24, -.01, .026), std('#8c1d18', { roughness: .85 }), true); grp.add(m, legs, pad); grp.position.z = sg * .77; grp.rotation.y = sg > 0 ? 0 : Math.PI; scene.add(grp);
  }

  // side lamps
  const shade = new THREE.MeshBasicMaterial({ color: '#ffb866', side: THREE.DoubleSide, fog: false }), brass = std('#b08442', { metalness: .85, roughness: .35 });
  for (const [x, z] of [[-2.35, -2.2], [2.35, 2.2], [2.35, -2.2], [-2.35, 2.2]]) {
    add(place(new THREE.CylinderGeometry(.13, .2, .26, 32, 1, true), x, .62, z), shade, false, false); add(place(new THREE.CylinderGeometry(.012, .012, 1.2, 12), x, -.1, z), brass); add(place(new THREE.CylinderGeometry(.14, .16, .03, 32), x, FLOOR + .015, z), brass);
  }
  for (const [x, z] of [[-1.9, -1.9], [1.9, 1.9]]) { const l = new THREE.PointLight('#ff9d4d', 5, 6, 1.6); l.position.set(x, .75, z); scene.add(l); }

  // pendant over the board
  const pend = new THREE.LatheGeometry([[.03, .14], [.05, .13], [.12, .07], [.2, 0]].map(p => new THREE.Vector2(...p)), 48);
  add(place(pend, 0, 1.12, 0), std('#6e1512', { side: THREE.DoubleSide, roughness: .35, metalness: .2 }), false, false); add(place(new THREE.SphereGeometry(.045, 24, 16), 0, 1.15, 0), new THREE.MeshBasicMaterial({ color: '#ffe9c4', fog: false }), false, false); add(place(new THREE.CylinderGeometry(.004, .004, .8, 8), 0, 1.66, 0), dark, false, false);
  const key = new THREE.SpotLight('#ffe2b8', 5.6, 5, .86, .75, 1.7); key.position.set(-.1, 1.14, .02); key.target.position.set(0, 0, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = .3; key.shadow.camera.far = 2.6; key.shadow.bias = -.0004; key.shadow.normalBias = .002; key.shadow.radius = 5; scene.add(key, key.target);
  // soft front fill so faces read under the overhead light
  for (const sg of [-1, 1]) { const f = new THREE.PointLight('#ffd9b5', .3, 2.2, 1.4); f.position.set(sg * .32, .42, sg * .02); scene.add(f); }
  scene.add(new THREE.HemisphereLight('#ffd6b0', '#5a2413', .75));

  // reflections come from a small studio: warm panels in a dark red room
  const env = new THREE.Scene(); env.background = new THREE.Color('#2a0e09');
  for (const [x, y, z, w, h, c, i] of [[0, 4, 0, 2.6, 2.6, '#ffe6c2', 9], [-5, 1.5, -3, 1.5, 3, '#ffb56b', 5], [5, 1.5, 3, 1.5, 3, '#ffb56b', 5], [0, 2, -6, 2, 3, '#8fa2ff', 2.4], [0, 2, 6, 2, 3, '#8fa2ff', 2.4]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); }

  return {
    env, key, sheetFor(seat) { paper.rotation.y = seat ? Math.PI : 0; },
    paintMarks(fn) { mg.clearRect(0, 0, 1024, 1024); fn(mg, (f, r) => [f * 128, (7 - r) * 128]); mt.needsUpdate = true; },
    writeSheet(names, sans) {
      const g = pg; g.fillStyle = '#efe5cd'; g.fillRect(0, 0, 700, 1000); g.fillStyle = '#5d1a16'; g.font = '600 34px "Gabarito Variable"'; g.textAlign = 'left'; g.fillText(names[0], 90, 72); g.fillText(names[1], 390, 72);
      g.strokeStyle = 'rgba(93,26,22,.35)'; g.lineWidth = 2; for (let i = 0; i < 17; i++) { g.beginPath(); g.moveTo(34, 96 + i * 54); g.lineTo(666, 96 + i * 54); g.stroke(); } g.beginPath(); g.moveTo(80, 96); g.lineTo(80, 960); g.moveTo(376, 96); g.lineTo(376, 960); g.stroke();
      const start = Math.max(0, Math.ceil(sans.length / 2) - 16);
      for (let i = 0; i < 16; i++) { const n = start + i; g.fillStyle = 'rgba(93,26,22,.6)'; g.font = '500 24px "Gabarito Variable"'; g.fillText(n + 1, 38, 134 + i * 54); g.fillStyle = '#1d2a56'; g.font = '400 50px Kalam'; if (sans[n * 2]) g.fillText(sans[n * 2], 100, 138 + i * 54); if (sans[n * 2 + 1]) g.fillText(sans[n * 2 + 1], 396, 138 + i * 54); }
      pt.needsUpdate = true;
    },
  };
}
