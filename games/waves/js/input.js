import { clamp } from './gl.js';
const KEY = { KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', Space: 'j' }, state = () => document.body.dataset.state, dialog = () => document.querySelector('dialog[open]');
export class Input {
  constructor(el) {
    this.down = new Set(); this.stale = new Set(); // keys held now, and those that must be let go before they count again
    this.hit = new Set(); this.st = 0; this.touch = { x: 0, on: new Set() }; this.nav = {}; this.use(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; this.use('keys'); const a = KEY[e.code], ride = state() === 'ride', h = this.hit; if (e.repeat && e.code === 'Enter' && e.target.closest?.('button')) e.preventDefault(); // holding Enter must not run through one screen after another
      if (a) { this.down.add(e.code); if (ride) { e.preventDefault(); if (!e.repeat) h.add(a); } } if (e.repeat || dialog()) return; // an open dialog has the keyboard to itself
      if (!e.defaultPrevented && (e.code === 'Escape' || e.code === 'KeyP' && ride)) h.add('pause'); if (e.code === 'KeyC') h.add('view'); if (e.code === 'Enter') h.add('skip');
    });
    addEventListener('keyup', e => { this.down.delete(e.code); this.stale.delete(e.code); if (e.code === 'Space' && state() === 'ride') e.preventDefault(); }); addEventListener('blur', () => { this.down.clear(); this.flush(); });
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.use('touch'); else if (this.device === 'touch') this.use('keys'); this.byKeys = false; }, true); el.addEventListener('pointerdown', () => { if (state() === 'ride') this.hit.add('skip'); });
  }
  use(d) { this.byKeys = d !== 'touch'; if (this.device !== d) document.body.dataset.device = this.device = d; }
  flush() { this.hit.clear(); for (const c of this.down) if (KEY[c] === 'j') this.stale.add(c); this.padStale = true; this.touch.x = 0; this.touch.on.clear(); if (this.knob) this.knob.style.transform = ''; this.wasJ = false; this.nav = {}; }
  held(a) { for (const c of this.down) if (KEY[c] === a && !this.stale.has(c)) return true; return this.touch.on.has(a); }
  pads() { // on-screen controls: a steering pad under the left thumb, three buttons under the right
    const pad = document.getElementById('steer'), kn = this.knob = pad.firstElementChild; let id = null; const mv = e => { if (e.pointerId !== id) return; const r = pad.getBoundingClientRect(), x = clamp((e.clientX - r.left - r.width / 2) / (r.width * .36), -1, 1); this.touch.x = x; kn.style.transform = `translateX(${x * (r.width / 2 - 44)}px)`; };
    pad.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; try { pad.setPointerCapture(id); } catch { } mv(e); }); pad.addEventListener('pointermove', mv); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, e => { if (e.pointerId !== id) return; id = null; this.touch.x = 0; kn.style.transform = ''; });
    for (const b of document.querySelectorAll('[data-hold]')) { const a = b.dataset.hold, on = v => { b.classList.toggle('on', v); this.touch.on[v ? 'add' : 'delete'](a); }; b.addEventListener('pointerdown', e => { try { b.setPointerCapture(e.pointerId); } catch { } on(true); this.hit.add(a); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => on(false)); }
    document.getElementById('touch').addEventListener('contextmenu', e => e.preventDefault());
  }
  pad(dt) { // gamepad: what is held for the ride, and single presses for the menus
    const g = [...(navigator.getGamepads?.() || [])].find(q => q && q.connected); if (!g) { this.gp = null; return null; }
    const b = i => !!g.buttons[i]?.pressed, ax = i => Math.abs(g.axes[i] || 0) > .16 ? g.axes[i] : 0, was = this.gp || {}, now = { a: b(0), b: b(1), y: b(3), st: b(9) }, x = ax(0) || b(15) - b(14), y = ax(1) || b(13) - b(12), press = {}; for (const k in now) press[k] = now[k] && !was[k];
    if (Object.values(now).includes(true) || Math.abs(x) + Math.abs(y) > .3 || b(6) || b(7)) this.use('pad'); if (!now.a) this.padStale = false;
    const dir = Math.max(Math.abs(x), Math.abs(y)) < .55 ? '' : Math.abs(x) > Math.abs(y) ? x > 0 ? 'r' : 'l' : y > 0 ? 'd' : 'u'; now.dir = dir; now.wait = dir && dir === was.dir ? was.wait - dt : .4; if (dir && dir !== was.dir || now.wait < 0) { this.nav.dir = dir; if (now.wait < 0) now.wait = .13; } for (const k of ['a', 'b', 'st']) if (press[k]) this.nav[k] = true;
    this.gp = now; return { x, u: b(7) || y < -.6, d: b(6) || y > .6, j: now.a && !this.padStale, press };
  }
  read(dt) {
    const h = this.hit, g = this.pad(dt), P = g?.press || {}, ride = state() === 'ride'; const x = this.held('r') - this.held('l') || this.touch.x || g?.x || 0, j = this.held('j') || !!g?.j;
    this.st += clamp(x - this.st, -dt * 9, dt * 9); const out = { steer: this.st, up: this.held('u') || !!g?.u, down: this.held('d') || !!g?.d, space: j, jump: h.has('j') || !!P.a, release: !!this.wasJ && !j, pause: h.has('pause') || !!P.st && (ride || state() === 'pause' && !document.querySelector('#set[open]')), view: h.has('view') || !!P.y, skip: h.has('skip') || h.has('j') || !!P.a }; this.wasJ = j; h.clear(); if (ride) this.nav = {}; return out;
  }
}
