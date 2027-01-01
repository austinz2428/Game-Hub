// Keyboard, gamepad and touch, merged into one state for the simulation.
export const DEFAULT_KEYS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', pass: 'Space', shoot: 'Mouse0', switch: 'KeyF', slide: 'KeyZ', rush: 'KeyR', through: 'KeyE', lob: 'KeyQ', onetwo: 'KeyF', finesse: 'KeyR', skill: 'Mouse2', help: 'KeyC', pause: 'Escape' };
// a key can do one job with the ball and another without it
const ATTACK = ['pass', 'shoot', 'through', 'lob', 'onetwo', 'finesse'], DEFEND = ['switch', 'slide', 'rush', 'help'], clash = (a, b) => !(ATTACK.includes(a) && DEFEND.includes(b) || DEFEND.includes(a) && ATTACK.includes(b));
const EXTRA = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', sprint: 'ShiftRight' }, ALSO = { KeyB: 'through', KeyV: 'skill', Mouse0: 'shoot' }; // work as well, unless given another job
const PAD = { 0: 'pass', 1: 'shoot', 3: 'through', 2: 'lob', 6: 'skill', 7: 'sprint', 9: 'pause' }, WITH = { 0: [4, 'onetwo'], 1: [5, 'finesse'] }; // held shoulder buttons change what A and B do
export const PAD_LABEL = { pass: 'A', shoot: 'B', switch: 'A', slide: 'B', rush: 'Y', through: 'Y', lob: 'X', onetwo: 'LB + A', finesse: 'RB + B', sprint: 'RT', skill: 'LT', help: 'X', pause: 'Start' };
const HITS = ['pass', 'shoot', 'switch', 'slide', 'through', 'lob', 'onetwo', 'finesse', 'skill'];
const SHARED = { pass: 'switch', shoot: 'slide', onetwo: 'switch', finesse: 'slide' }; // gamepad and touch have fewer buttons, so these two do both jobs, through ball sends the keeper out when defending, and lob calls a team-mate
export const keyName = c => ({ Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', Space: 'Space', Escape: 'Esc', Enter: 'Enter', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']' })[c] || c.replace(/^Key|^Digit/, '').replace('Numpad', 'Num ');

/** Firefox opens its own menu on Shift + right-click and does not ask the page, except while the page holds the pointer. Shift is sprint, so there the pointer is held during play */
const GRAB = /Firefox\//.test(navigator.userAgent) && 'requestPointerLock' in Element.prototype;

export class Input {
  constructor(keys) {
    this.keys = { ...DEFAULT_KEYS, ...keys }; if (!keys?.rush) this.keys.rush = ['KeyR', 'KeyT', 'KeyG', 'KeyV', 'KeyX', 'KeyC', 'KeyH', 'KeyY', 'KeyN', 'KeyM', 'KeyU'].find(c => !Object.values(keys || {}).includes(c)); for (const [a, list] of [['skill', ['Mouse2', 'KeyV', 'KeyX', 'KeyG']], ['help', ['KeyC', 'KeyX', 'KeyT', 'KeyG', 'KeyH']]]) if (!keys?.[a]) this.keys[a] = list.find(c => !Object.entries(this.keys).some(([k, v]) => k !== a && v === c)); if (!keys?.onetwo) this.keys.onetwo = this.keys.switch; if (!keys?.finesse) this.keys.finesse = this.keys.rush; this.down = new Set(); this.hits = new Set(); this.touch = { x: 0, z: 0, held: new Set() }; this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'; this.on = false; this.grab = true; this.loose = false; this.padPrev = []; this.padAs = []; this.onpause = this.onnav = this.onany = () => {}; this.capture = null;
    addEventListener('keydown', e => {
      if (this.capture && e.code === 'Tab') return; if (this.capture) { e.preventDefault(); e.stopPropagation(); const f = this.capture; this.capture = null; f(e.code); return; }
      const a = this.actions(e.code); if (this.live && a.length && !e.ctrlKey && !e.metaKey) e.preventDefault(); if (e.repeat) return; this.device = 'keys';
      if (this.live && a.includes('pause')) { this.onpause(); return; } if (!a.length) { if (this.live && (e.code === 'Enter' || e.code === 'Space')) this.onany(); return; }
      for (const k of a) this.down.add(k); if (this.live) { this.hold(); if (this.hit(a)) this.onany(); }
    }, true);
    let type = 'mouse'; addEventListener('pointerdown', e => { type = e.pointerType; }, true);
    addEventListener('mousedown', e => {
      if (type !== 'mouse') return; const code = 'Mouse' + e.button, b = e.target.closest?.('button');
      if (this.capture) { if (e.button === 0 && !b?.classList.contains('wait')) return; e.preventDefault(); e.stopPropagation(); const f = this.capture; this.capture = null; const eat = q => { q.preventDefault(); q.stopPropagation(); }; for (const n of ['click', 'contextmenu']) { addEventListener(n, eat, { capture: true, once: true }); setTimeout(() => removeEventListener(n, eat, true), 500); } f(code); return; }
      if (!this.live || b) return; e.preventDefault(); this.device = 'keys'; const a = this.actions(code); if (a.includes('pause')) { this.onpause(); return; } for (const k of a) this.down.add(k); this.hit(a); this.hold(); this.onany();
    }, true);
    addEventListener('mouseup', e => { for (const a of this.actions('Mouse' + e.button)) this.down.delete(a); }); addEventListener('contextmenu', e => e.preventDefault(), true); // nothing on the page to copy, and the button is part of the controls
    addEventListener('keyup', e => { for (const a of this.actions(e.code)) this.down.delete(a); });
    document.addEventListener('pointerlockchange', () => { const idle = !this.on || this.loose; if (document.pointerLockElement) { if (idle) document.exitPointerLock(); } else if (!idle) this.onpause(true); }); // Esc gives the pointer back before the page hears of it
    addEventListener('blur', () => { this.down.clear(); this.touch.held.clear(); this.touch.x = this.touch.z = 0; });
  }
  /** in play: presses reach the match. Out of play the pointer is given back */
  get live() { return this.on; }
  set live(v) { this.on = v; if (v) this.hold(); else if (document.pointerLockElement) document.exitPointerLock(); }
  /** a scene you can skip: the pointer is yours until play goes on */
  set free(v) { if (v === this.loose) return; this.loose = v; if (!v) this.hold(); else if (document.pointerLockElement) document.exitPointerLock(); }
  hold() { if (!GRAB || !this.grab || !this.on || this.loose || this.device !== 'keys' || document.pointerLockElement) return; try { document.body.requestPointerLock()?.catch?.(() => {}); } catch { /* refused: tried again at the next press */ } }
  /** everything a key does */
  actions(code) { const a = Object.keys(this.keys).filter(k => this.keys[k] === code); if (a.length) return a; const x = Object.keys(EXTRA).find(k => EXTRA[k] === code) || ALSO[code]; return x ? [x] : []; }
  hit(list) { const h = list.filter(a => HITS.includes(a)); for (const a of h) this.hits.add(a); return h.length > 0; }
  bind(a, code) { const o = Object.keys(this.keys).find(k => this.keys[k] === code && k !== a && clash(a, k)); if (o) this.keys[o] = this.keys[a]; this.keys[a] = code; } // a clash swaps the two keys
  clear() { this.down.clear(); this.hits.clear(); this.touch.held.clear(); }
  press(a) { this.device = 'touch'; this.touch.held.add(a); if (HITS.includes(a)) { this.hits.add(a); if (SHARED[a]) this.hits.add(SHARED[a]); this.onany(); } }
  release(a) { this.touch.held.delete(a); }
  /** once per rendered frame */
  poll() {
    let gx = 0, gz = 0; const held = new Set(); const p = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected && g.mapping === 'standard');
    if (p) {
      gx = p.axes[0]; gz = p.axes[1]; if (Math.hypot(gx, gz) < .22) gx = gz = 0; const B = p.buttons.map(b => b.pressed || b.value > .4); if (B[14]) gx = -1; if (B[15]) gx = 1; if (B[12]) gz = -1; if (B[13]) gz = 1;
      B.forEach((on, i) => { const was = this.padPrev[i]; if (on && !was) this.padAs[i] = WITH[i] && B[WITH[i][0]] ? WITH[i][1] : PAD[i]; const a = this.padAs[i] ?? PAD[i]; if (on && a) held.add(a); if (on && !was) { this.device = 'pad'; if (this.live) { if (a === 'pause') this.onpause(); else if (HITS.includes(a)) { this.hits.add(a); if (SHARED[a]) this.hits.add(SHARED[a]); this.onany(); } } else this.onnav({ 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight', 0: 'Enter', 1: 'Escape', 9: 'Escape' }[i]); } });
      const ax = Math.abs(p.axes[0]) > .6 ? Math.sign(p.axes[0]) : 0, ay = Math.abs(p.axes[1]) > .6 ? Math.sign(p.axes[1]) : 0; if (!this.live && (ax !== this.pax || ay !== this.pay) && (ax || ay)) { this.device = 'pad'; this.onnav(ax ? (ax > 0 ? 'ArrowRight' : 'ArrowLeft') : ay > 0 ? 'ArrowDown' : 'ArrowUp'); } this.pax = ax; this.pay = ay; this.padPrev = B; if (gx || gz) this.device = 'pad';
    }
    const D = this.down, T = this.touch; let x = (D.has('right') ? 1 : 0) - (D.has('left') ? 1 : 0) + gx + T.x, z = (D.has('down') ? 1 : 0) - (D.has('up') ? 1 : 0) + gz + T.z; const m = Math.hypot(x, z); if (m > 1) { x /= m; z /= m; }
    const on = a => D.has(a) || held.has(a) || T.held.has(a); this.state = { x, z, sprint: on('sprint') || Math.hypot(T.x, T.z) > .97, held: { shoot: on('shoot'), finesse: on('finesse'), lob: on('lob'), rush: D.has('rush') || held.has('through') || T.held.has('through'), jockey: on('skill'), help: D.has('help') || held.has('lob') || T.held.has('lob') } }; return this.state;
  }
  /** for a simulation step: world-space direction for a camera heading; presses are delivered once */
  take(fx = 0, fz = -1) { const s = this.state, hit = {}; for (const h of HITS) hit[h] = this.hits.has(h); this.hits.clear(); return { x: -fz * s.x - fx * s.z, z: fx * s.x - fz * s.z, sprint: s.sprint, held: s.held, hit }; }
}
