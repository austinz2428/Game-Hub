// Formation board: pick a shape, drag players to new places, or drop one on another to swap them.
import { FORMATIONS, FORMATION_ORDER, REACH, shapeOf, placeName } from './teams.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PX = z => 50 + z * 43, PY = x => 90 - (x + 1) * 43.5; // slot -> percent of the board, attacking upwards
const mini = s => `<svg viewBox="0 0 100 100" aria-hidden="true">${s.slice(1).map(([x, z]) => `<circle cx="${(50 + z * 44).toFixed(1)}" cy="${(50 - x * 49).toFixed(1)}" r="6.5"/>`).join('')}</svg>`;
const MARKS = '<svg class="marks" viewBox="0 0 74 100" preserveAspectRatio="none" aria-hidden="true"><path d="M2 2H72V98H2ZM2 50H72M17 2V17H57V2M28 2V7.5H46V2M17 98V83H57V98M28 98V92.5H46V98M29 17A9.4 9.4 0 0 0 45 17M29 83A9.4 9.4 0 0 1 45 83"/><circle cx="37" cy="50" r="9.4"/></svg>';

export class Board {
  constructor(el, opts, save) {
    this.el = el; this.o = opts; this.save = save; this.held = null; this.drag = null;
    el.innerHTML = `<div><div class="side"><h2>Formation</h2><div class="who"></div><div class="shapes" role="radiogroup" aria-label="Formation"></div><p id="boardhelp">Drag a player to move them. Drop one on another to swap.</p><div class="actions"><button class="btn primary" data-do="back">Done</button></div></div><div class="board" role="group" aria-label="Players">${MARKS}</div><p class="sr" role="status"></p></div>`;
    this.q = s => el.querySelector(s); this.pitch = this.q('.board'); this.shapes = this.q('.shapes'); this.say = t => { this.q('.sr').textContent = t; };
    this.pitch.addEventListener('pointerdown', e => this.down(e)); this.pitch.addEventListener('pointermove', e => this.move(e)); this.pitch.addEventListener('pointerup', e => this.up(e)); this.pitch.addEventListener('pointercancel', () => this.cancel());
  }
  open(m) { this.m = m; const h = m.teams.findIndex(t => t.human); this.both = h < 0; this.team(this.both ? this.i ?? 0 : h); }
  team(i) {
    this.i = i; this.held = this.drag = null; const T = this.T = this.m.teams[i], t = T.d; this.load();
    this.q('.who').innerHTML = this.both ? `<div class="seg" role="radiogroup" aria-label="Team" style="--n:2;--i:${i}"><i></i>${this.m.teams.map((q, k) => `<button role="radio" data-club-i="${k}" aria-checked="${k === i}" tabindex="${k === i ? 0 : -1}">${esc(q.d.name)}</button>`).join('')}</div>` : '';
    for (const b of this.pitch.querySelectorAll('.man')) b.remove();
    this.men = T.pl.map((p, k) => { if (p.off) return null; const b = document.createElement(k ? 'button' : 'div'); b.className = 'man'; b.dataset.k = k; b.style.setProperty('--k', k ? t.primary : t.gk.shirt); b.style.setProperty('--ki', k ? t.ink : t.gk.num); b.innerHTML = `<b>${p.d.num}</b><span>${esc(p.d.name)}</span>`; if (k) b.setAttribute('aria-describedby', 'boardhelp'); this.pitch.append(b); return b; }); this.paint();
  }
  load() { const s = shapeOf(this.T.d, this.saved); this.f = s.f; this.slots = s.slots; }
  get saved() { return this.o.shapes?.[this.T.d.id]; }
  /** a custom shape is kept when a preset is chosen, so it can be picked again */
  commit(f, custom = this.saved?.custom) { this.save(this.i, { f, ...(custom && { custom }) }); this.load(); this.paint(); }
  paint() {
    const c = this.saved?.custom, L = [...FORMATION_ORDER.map(f => [f, [...f].join('-'), FORMATIONS[f]]), ...(c ? [['custom', 'Custom', shapeOf(this.T.d, { f: 'custom', custom: c }).slots]] : [])], had = this.shapes.contains(document.activeElement);
    this.shapes.innerHTML = L.map(([f, n, s]) => `<button role="radio" data-f="${f}" aria-checked="${f === this.f}" tabindex="${f === this.f ? 0 : -1}">${mini(s)}<span>${n}</span></button>`).join(''); if (had) this.shapes.querySelector('[tabindex="0"]').focus(); this.men.forEach((_, k) => this.place(k));
  }
  place(k, s = this.slots[k]) { const b = this.men[k]; if (!b) return; b.style.setProperty('--mx', PX(s[1]).toFixed(2)); b.style.setProperty('--my', PY(s[0]).toFixed(2)); if (k) { const p = this.T.pl[k].d; b.setAttribute('aria-label', `${p.num} ${p.name}, ${placeName(s)}`); b.setAttribute('aria-pressed', this.held?.k === k); } b.classList.toggle('held', this.held?.k === k || this.drag?.k === k && this.drag.on); }
  /** the team-mate a player would swap with if dropped at slot s */
  over(k, s) { const r = this.pitch.getBoundingClientRect(); let best = null, bd = 30; this.men.forEach((b, i) => { if (!b || !i || i === k) return; const q = this.slots[i], d = Math.hypot((q[1] - s[1]) * .43 * r.width, (q[0] - s[0]) * .435 * r.height); if (d < bd) { bd = d; best = i; } }); return best; }
  aim(k, s) { this.to = this.over(k, s); this.men.forEach((b, i) => b?.classList.toggle('swap', i === this.to)); this.place(k, s); }
  drop(k, s) {
    const i = this.over(k, s), a = this.slots.map(q => [...q]), n = j => this.T.pl[j].d.name; if (i !== null) [a[k], a[i]] = [a[i], a[k]]; else a[k] = s.map(v => Math.round(v * 1000) / 1000); this.clear(); this.commit('custom', a); this.say(i !== null ? `${n(k)} and ${n(i)} swapped` : `${n(k)}, ${placeName(a[k])}`);
  }
  clear() { this.held = this.drag = this.to = null; for (const b of this.men) b?.classList.remove('swap', 'held', 'live'); }
  cancel() { const had = this.held || this.drag; this.clear(); this.men.forEach((_, k) => this.place(k)); return !!had; }
  at(e, off = [0, 0]) { const r = this.pitch.getBoundingClientRect(), x = (e.clientX - off[0] - r.left) / r.width * 100, y = (e.clientY - off[1] - r.top) / r.height * 100; return this.fit([(90 - y) / 43.5 - 1, (x - 50) / 43]); }
  fit([x, z]) { return [clamp(x, REACH[0], REACH[1]), clamp(z, -REACH[2], REACH[2])]; }

  // ------------------------------------------------ pointer
  down(e) { this.ate = false; const b = e.target.closest('button.man'); if (!b || e.button || this.drag) return; const k = +b.dataset.k, r = this.pitch.getBoundingClientRect(), s = this.slots[k]; this.drag = { k, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, off: [e.clientX - r.left - PX(s[1]) / 100 * r.width, e.clientY - r.top - PY(s[0]) / 100 * r.height] }; b.setPointerCapture(e.pointerId); }
  move(e) { const d = this.drag; if (!d || d.id !== e.pointerId) return; if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return; const h = this.held; this.held = null; d.on = true; if (h) this.place(h.k); this.men[d.k].classList.add('live'); } this.aim(d.k, this.at(e, d.off)); }
  up(e) { const d = this.drag; if (!d || d.id !== e.pointerId) return; this.drag = null; if (d.on) { this.ate = true; this.drop(d.k, this.at(e, d.off)); } }

  // ------------------------------------------------ click, keyboard and gamepad: pick up, move, put down
  /** true when the board dealt with it */
  click(e) {
    const b = e.target.closest('button'), on = this.pitch.contains(e.target);
    if (on) {
      if (this.ate) { this.ate = false; return true; } const h = this.held, k = b ? +b.dataset.k : null;
      if (h) { if (k === h.k) this.drop(k, h.s); else if (k) this.drop(h.k, this.slots[k]); else if (e.detail) this.drop(h.k, this.at(e)); this.men[h.k].focus({ preventScroll: true }); }
      else if (k) { this.held = { k, s: [...this.slots[k]] }; this.place(k); this.say(`${this.T.pl[k].d.name} picked up`); } return true;
    }
    if (this.held) this.cancel(); if (b?.dataset.f) { this.commit(b.dataset.f); this.shapes.querySelector('[tabindex="0"]').focus({ preventScroll: true }); return true; }
    if (b?.dataset.clubI) { this.team(+b.dataset.clubI); this.q('.who [tabindex="0"]').focus(); return true; } return false;
  }
  key(e) {
    const k = e.key, h = this.held, D = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k], a = document.activeElement;
    if (k === 'Escape') return this.cancel(); if (h && D) { h.s = this.fit([h.s[0] + D[0] * .04, h.s[1] + D[1] * .05]); this.aim(h.k, h.s); return true; } if (h && k === 'Tab') { this.cancel(); return false; }
    const g = a?.closest?.('.shapes,.who'); if (!g || !D && k !== 'Home' && k !== 'End') return false; const B = [...g.querySelectorAll('button')], i = B.indexOf(a), n = B.length; let j;
    if (k === 'Home') j = 0; else if (k === 'End') j = n - 1; else if (g === this.shapes && D[0]) { const c = getComputedStyle(g).gridTemplateColumns.split(' ').length; j = i - D[0] * c; if (j < 0 || j >= n) return false; } else { j = i + (D[1] || 0); if (D[0] || j < 0 || j >= n) return false; }
    B[j].click(); return true;
  }
}
