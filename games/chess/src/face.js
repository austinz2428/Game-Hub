// Expressions: how far the eyes and the mouth are open. The eyes are painted live on a texture, one for each eye.
import * as THREE from 'three';

export const MOODS = {
  calm: { open: 1, joy: 0, sad: 0, jaw: 0 }, think: { open: .72, joy: 0, sad: 0, jaw: -.04 }, happy: { open: 1, joy: 1, sad: 0, jaw: .16 }, grin: { open: .9, joy: .5, sad: 0, jaw: .08 },
  shock: { open: 1.1, joy: 0, sad: 0, jaw: .24 }, worry: { open: 1, joy: 0, sad: .6, jaw: .06 }, sad: { open: .55, joy: 0, sad: 1, jaw: -.06 },
};

export class Face {
  constructor(meshes, look) {
    this.look = look; this.m = { ...MOODS.calm }; this.goal = MOODS.calm; this.gx = this.gy = this.blink = this.bt = 0; this.next = 2;
    this.eyes = ['eyeR', 'eyeL'].map(n => { const c = document.createElement('canvas'); c.width = c.height = 512; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const mesh = meshes.find(m => m.name === n); mesh.material = mesh.material.clone(); mesh.material.map = tex; return { g: c.getContext('2d'), tex, side: n === 'eyeR' ? 1 : -1 }; });
  }
  mood(n) { this.goal = MOODS[n]; }
  update(dt, gx, gy) {
    const a = 1 - Math.exp(-dt * 11), e = 1 - Math.exp(-dt * 26); for (const k in this.m) this.m[k] += (this.goal[k] - this.m[k]) * a;
    if (Math.hypot(gx - this.gx, gy - this.gy) > .02) { this.gx += (gx - this.gx) * e; this.gy += (gy - this.gy) * e; }
    this.next -= dt; if (this.next < 0) { this.next = 1.6 + Math.random() * 3.6; this.bt = .17; if (Math.random() < .18) this.next = .26; } this.bt = Math.max(0, this.bt - dt); this.blink = Math.sin(this.bt / .17 * Math.PI);
    this.paint();
  }
  // Colours come from cast.js, lids close from above and rise with a smile.
  paint() {
    const { m, look: l } = this, open = Math.min(1.05, m.open) * (1 - this.blink), key = [open, m.joy, m.sad, this.gx, this.gy].map(v => v.toFixed(2)).join(); if (key === this.key) return; this.key = key;
    for (const { g, tex, side } of this.eyes) {
      g.fillStyle = l.white; g.fillRect(0, 0, 512, 512); const x = 256 + side * 14 + this.gx * 80, y = 256 - this.gy * 80, r = 256 * l.size, disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
      const gr = g.createLinearGradient(0, y - r, 0, y + r); gr.addColorStop(0, l.iris[0]); gr.addColorStop(1, l.iris[1]); disc(x, y, r, gr); disc(x, y, r * .56, l.pupil); disc(x - r * .34, y - r * .4, r * .2, '#fff');
      const lid = (y, tilt, up) => { const e = up ? -40 : 552; g.fillStyle = l.lid; g.strokeStyle = l.line; g.lineWidth = 14; g.beginPath(); g.moveTo(-20, y - tilt * side); g.quadraticCurveTo(256, y - 30, 532, y + tilt * side); g.lineTo(532, e); g.lineTo(-20, e); g.closePath(); g.fill(); g.stroke(); };
      lid(20 + (1 - open) * 500 + m.sad * 60, m.sad * -70, true); if (m.joy > .03) lid(530 - m.joy * 190, 0, false); tex.needsUpdate = true;
    }
  }
}
