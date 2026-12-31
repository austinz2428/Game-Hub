import { clamp, smooth } from './gl.js';
const $ = id => document.getElementById(id), num = n => n.toFixed(2), calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const good = (n, hi) => typeof n === 'number' && n > 0 && n <= hi ? n : 0;
export class UI {
  constructor(game, input) {
    this.g = game; this.i = input; this.tipT = 0; this.sync = []; this.mend(); input.pads(); const on = (id, f) => $(id).addEventListener('click', f);
    on('heat', () => game.start(true)); on('today', () => game.start(false)); on('free', () => game.free()); on('open-set', () => this.settings()); on('h-pause', () => game.pause(true)); on('p-go', () => game.pause(false)); on('p-quit', () => game.menu()); on('p-set', () => this.settings()); on('set-ok', () => $('set').close()); on('s-next', () => this.nextUp()); on('s-quit', () => game.menu());
    $('pause').addEventListener('close', () => { if (game.state === 'pause' && !$('pause').open) game.pause(false); }); $('pause').addEventListener('keydown', e => { if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { e.preventDefault(); game.pause(false); } }); $('set').addEventListener('pointerdown', e => { if (e.target !== $('set')) return; const r = $('set').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('set').close(); });
    $('spots').innerHTML = game.SPOTS.map((s, i) => `<button class="spot" role="radio" data-i="${i}"><b>${s.name}</b><span>${s.H} m ${s.dir > 0 ? 'right' : 'left'}</span><small><i>${s.about}<em></em></i></small></button>`).join('');
    this.radio($('spots'), () => game.SPOTS.indexOf(game.spot), i => { game.pick(i); this.bests(); }); this.seg('look', game.LOOKS.map(l => l.name), () => game.look, i => game.set('look', i)); this.seg('stance', ['Regular', 'Goofy'], () => game.stance > 0 ? 0 : 1, i => game.set('stance', i ? -1 : 1)); this.seg('quality', game.Q.map(q => q.name), () => game.quality, i => game.set('quality', i)); this.seg('camera', ['Near', 'Far'], () => game.view === 1 ? 1 : 0, i => game.set('view', i));
    const v = $('vol'), pv = () => { v.style.setProperty('--v', v.value * 100 + '%'); v.setAttribute('aria-valuetext', +v.value ? Math.round(v.value * 100) + '%' : 'Off'); }; v.value = game.volume; pv(); v.addEventListener('input', () => { pv(); game.set('volume', +v.value); }); this.bests();
    addEventListener('keydown', e => { const d = { ArrowRight: 'r', ArrowDown: 'd', ArrowLeft: 'l', ArrowUp: 'u' }[e.key]; if (d && !e.defaultPrevented && document.body.dataset.state !== 'ride' && !e.target.closest?.('input')) { e.preventDefault(); this.move(d); } });
    let still; addEventListener('pointermove', () => { document.body.classList.remove('still'); clearTimeout(still); still = setTimeout(() => document.body.classList.add('still'), 1800); });
  }
  mend() { // saved data can be old, edited by hand or cut short
    const g = this.g, b = g.best && typeof g.best === 'object' ? g.best : {}; g.best = {}; for (const s of g.SPOTS) { const r = b[s.id], wave = good(r?.wave, 10), heat = good(r?.heat, 20); if (wave) g.best[s.id] = { wave, ...(heat && { heat }) }; }
    g.rides = Math.floor(good(g.rides, 1e9)); if (!Number.isFinite(g.volume)) g.volume = .8;
  }
  seg(id, names, get, set) { const el = $(id); el.innerHTML = names.map((n, i) => `<button role="radio" data-i="${i}">${n}</button>`).join(''); this.radio(el, get, set); }
  radio(el, get, set) {
    const bs = [...el.children], sync = () => bs.forEach((b, i) => { const on = i === get(); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }), go = (i, f) => { set(i); sync(); if (f) bs[i].focus(); };
    bs.forEach((b, i) => { b.addEventListener('click', () => go(i)); b.addEventListener('keydown', e => { const n = bs.length, k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (k) { e.preventDefault(); go((i + k + n) % n, 1); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); go(e.key === 'Home' ? 0 : n - 1, 1); } }); }); sync(); this.sync.push(sync);
  }
  bests() { [...$('spots').children].forEach((b, i) => { const r = this.g.best[this.g.SPOTS[i].id]; b.querySelector('em').textContent = r?.wave ? `. Best wave ${num(r.wave)}${r.heat ? `, best heat ${num(r.heat)}` : ''}` : ''; }); }
  state(s) { document.body.dataset.state = s; for (const [id, on] of [['menu', s === 'menu'], ['hud', s === 'ride' || s === 'pause'], ['sheet', s === 'sheet']]) { $(id).hidden = !on; $(id).inert = !on; } if (s !== 'sheet') { cancelAnimationFrame(this.cnt); clearTimeout(this.foc); } if (s !== 'pause') for (const d of ['set', 'pause']) if ($(d).open) $(d).close(); }
  focus(el) { el.focus({ focusVisible: this.i.byKeys, preventScroll: true }); }
  menu() { $('load').textContent = ''; this.bests(); this.state('menu'); this.focus($('free')); }
  ride(keep) { this.state('ride'); document.activeElement?.blur(); if (!keep) { $('tricks').replaceChildren(); this.tube(false); this.stepT = 0; this.sv = undefined; $('h-speed').classList.remove('on'); this.tip(''); } const g = this.g; $('h-wave').textContent = g.heat ? `Wave ${Math.min(5, g.scores.length + 1)} of 5` : g.daily ? 'Today’s wave' : ''; $('h-tot').textContent = g.heat && g.scores.length ? `Best two ${num(g.total())}` : ''; document.body.classList.toggle('free', !g.heat && !g.daily); if (!keep) { this.roamT = 0; if (this.i.device === 'touch') { $('t-u').textContent = 'Drive'; $('t-j').textContent = 'Jump'; } } }
  /** Freestyle keeps the picture clean: a few hints the first times, then nothing */
  roam(s, dt) {
    if (this.known === undefined) this.known = this.g.store.get('roamed', 0); this.roamT += dt; if (this.known >= 2 || s.mode === 'wipe') return this.tip(''); const L = [`Turn with ${this.key('turn')}. Go anywhere: down the face, along it, over the back.`, `Hold ${this.key('up')} for speed.`, `Hold ${this.key('hold')} up the face to fly off the top.`, `In the air, ${this.key('turn')} spins and ${this.key('up')} or ${this.key('down')} flips.`], k = Math.floor(this.roamT / 7); this.tip(k < L.length && this.roamT % 7 > .6 && this.roamT % 7 < 6 ? L[k] : ''); if (k >= L.length) { this.known++; this.g.store.set('roamed', this.known); this.roamT = -1e9; }
  }
  pause() { this.state('pause'); $('p-quit').textContent = this.leave(); if (!$('pause').open) $('pause').showModal(); this.focus($('p-go')); }
  leave() { const g = this.g; return g.heat && g.scores.length && g.scores.length < 5 ? 'Leave the heat' : 'Back to the beach'; }
  settings() { for (const f of this.sync) f(); $('set').showModal(); $('set').scrollTop = 0; }
  back() { if (document.body.dataset.state !== 'sheet') return; const q = $('s-quit'); if (this.leave() === 'Leave the heat' && document.activeElement !== q) return q.focus({ focusVisible: true }); this.g.menu(); } // part way through a heat the first Escape only points at the way out
  tip(h) { const t = $('tip'); if (h && this.said !== h) t.innerHTML = this.said = h; t.classList.toggle('on', !!h); }
  key(k) { const d = this.i.device; return d === 'touch' ? `<b>${{ up: 'Paddle', jump: 'Stand', turn: 'the round pad', down: 'Stall', hold: 'Jump' }[k]}</b>` : d === 'pad' ? `<kbd>${{ up: 'RT', jump: 'A', turn: 'Left stick', down: 'LT', hold: 'A' }[k]}</kbd>` : { up: '<kbd>W</kbd>', jump: '<kbd>Space</kbd>', turn: '<kbd>A</kbd> <kbd>D</kbd>', down: '<kbd>S</kbd>', hold: '<kbd>Space</kbd>' }[k]; }
  trick(n) { const d = document.createElement('div'), t = document.createElement('span'); t.textContent = n; d.append(t); if (/^Barrel| air/.test(n)) d.className = 'big'; d.addEventListener('animationend', e => { if (e.target === d) d.remove(); }); $('tricks').replaceChildren(d); }
  tube(on) { $('h-tube').classList.toggle('on', on); }
  missed(why) { this.miss = why === 'The wave went by' ? 'That one went by. Start paddling earlier.' : why; this.tipT = 3; }
  hud(s, w, dt) {
    const g = this.g, riding = s.mode === 'ride' || s.mode === 'air', set = (el, v) => { if (el.textContent !== v) el.textContent = v; }; $('h-speed').classList.toggle('on', riding); if (riding) { this.sv = (this.sv ?? s.speed) + (s.speed - (this.sv ?? s.speed)) * (1 - Math.exp(-dt * 8)); set($('h-speed').firstChild, String(Math.round(this.sv * 3.6))); }
    const tb = s.tubeNow > .45; this.tube(tb); if (tb) set($('h-tube').firstChild, s.tubeNow.toFixed(1)); if (this.i.device === 'touch') { const up = riding || s.over; set($('t-u'), up ? 'Drive' : 'Paddle'); set($('t-j'), up ? 'Jump' : 'Stand'); }
    if (s.over) return this.tip(''); this.tipT -= dt; if (s.mode === 'wait' || s.mode === 'paddle') { if (this.miss && this.tipT > 0) return this.tip(this.miss); this.miss = ''; if (s.ready) return this.tip(this.i.device === 'touch' ? `Tap ${this.key('jump')}` : `${this.key('jump')} to stand up`); return this.tip(s.mode === 'wait' && (g.rides < 4 || s.P[0] < 3 * w.H) ? `Hold ${this.key('up')}${this.i.device === 'touch' ? '' : ' to paddle'}` : ''); }
    if (s.warn > .5 && s.rideT > 1.5) this.warnT = .7; else this.warnT = (this.warnT || 0) - dt; if (this.warnT > 0) { if (s.warn > .5) this.warnS = { lip: `The lip is coming down. Hold ${this.key('up')}`, foam: `The foam is catching you. Hold ${this.key('up')}`, high: 'Too high. Turn down' }[s.warnWhy] || ''; if (this.warnS) return this.tip(this.warnS); }
    if (g.rides >= 4) return this.tip(''); this.stepT += dt; // one thing at a time, over the first few waves
    const L = [[`Turn with ${this.key('turn')}. Let go and the board finds its line.`, 4.5], [g.here.dir > 0 ? 'Right goes up the wave, left goes down. Climb to the lip, then turn hard.' : 'Left goes up the wave, right goes down. Climb to the lip, then turn hard.', 5], [`Hold ${this.key('down')} to slow down and let the barrel cover you.`, 5], [`Hold ${this.key('hold')} on the way up to fly off the lip.`, 5]], k = g.rides + Math.floor(this.stepT / 5.5); this.tip(k < L.length && this.stepT % 5.5 < L[k][1] && s.rideT > .8 ? L[k][0] : '');
  }
  count(v) { // the number climbs to its value; nothing waits for it
    const el = $('s-score').firstElementChild, t0 = performance.now(), quick = calm(); $('s-said').textContent = `Score ${num(v)}`; cancelAnimationFrame(this.cnt); const f = () => { const k = quick ? 1 : smooth(0, 1, clamp((performance.now() - t0) / 900)); el.textContent = num(v * k); if (k < 1) this.cnt = requestAnimationFrame(f); }; f();
  }
  sheet(o) {
    this.state('sheet'); const g = this.g, last = g.heat && g.scores.length >= 5; this.final = false; this.out = o; $('sheet').scrollTop = 0; $('sheet').classList.remove('final'); $('s-why').textContent = o.why; $('s-rec').textContent = o.record ? 'Your best wave here' : ''; $('s-hub').hidden = true; this.count(o.score);
    const by = []; for (const t of o.tricks) { const q = by.find(x => x.name === t.name); q ? (q.n++, q.pts += t.pts) : by.push({ name: t.name, n: 1, pts: t.pts }); } by.sort((a, b) => b.pts - a.pts); $('s-list').innerHTML = by.map((t, i) => `<li style="--i:${Math.min(i, 8)}"><span>${t.name}</span><em>${t.n > 1 ? '× ' + t.n : ''}</em></li>`).join(''); $('s-list').hidden = !by.length; if (by.length > 5) $('s-list').tabIndex = 0; else $('s-list').removeAttribute('tabindex');
    $('s-facts').hidden = false; $('s-facts').innerHTML = [['Wave', o.H.toFixed(1) + ' m'], ['Ridden', Math.max(0, Math.round(o.len)) + ' m'], ['Top speed', Math.round(o.top * 3.6) + ' km/h'], ...(o.tube > .4 ? [['In the barrel', o.tube.toFixed(1) + ' s']] : [])].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    const top = this.top(); $('s-heat').innerHTML = g.heat ? '<ol aria-label="Heat so far">' + [0, 1, 2, 3, 4].map(i => i < g.scores.length ? `<li class="${top.includes(i) ? 'top' : ''} ${i === g.scores.length - 1 ? 'new' : ''}">${num(g.scores[i])}</li>` : '<li class="no"><span class="vh">Not surfed yet</span></li>').join('') + `</ol><p>Best two <b>${num(g.total())}</b></p>` : '';
    $('s-next').textContent = last ? 'See the heat result' : g.daily ? 'Surf it again' : 'Next wave'; $('s-quit').textContent = this.leave(); this.settle();
  }
  settle() { this.ready = performance.now() + 500; clearTimeout(this.foc); this.foc = setTimeout(() => { if (!$('sheet').contains(document.activeElement)) this.focus($('s-next')); }, 500); } // late, so a key still being tapped at the end of the ride does not skip the score
  top() { return this.g.scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]).slice(0, 2).map(q => q[1]); }
  result() { // the end of a heat: five waves, two that count
    const g = this.g, top = this.top(); this.final = true; $('sheet').scrollTop = 0; $('sheet').classList.add('final'); $('s-why').textContent = 'Heat total'; $('s-rec').textContent = this.out.heatRecord ? 'Your best heat here' : ''; $('s-hub').hidden = true; this.count(g.total()); $('s-list').hidden = false; $('s-list').removeAttribute('tabindex'); $('s-facts').hidden = true; $('s-heat').innerHTML = '';
    $('s-list').innerHTML = g.scores.map((s, i) => `<li class="${top.includes(i) ? 'top' : ''}" style="--i:${i};--s:${clamp(s / 10)}"><span>Wave ${i + 1}</span><i></i><em>${num(s)}</em>${top.includes(i) ? '<span class="vh">Counts</span>' : ''}</li>`).join(''); $('s-next').textContent = 'Surf another heat'; $('s-quit').textContent = 'Back to the beach'; this.settle(); this.focus($('s-next'));
  }
  nextUp() { const g = this.g; if (g.heat && g.scores.length >= 5) this.final ? g.start(true) : this.result(); else g.next(); }
  root() { return $('set').open ? $('set') : $('pause').open ? $('pause') : { sheet: $('sheet'), menu: $('menu') }[document.body.dataset.state]; }
  home(r) { const el = r === $('set') ? $('vol') : r === $('pause') ? $('p-go') : r === $('sheet') ? $('s-next') : $('free'); el.focus({ focusVisible: true }); }
  move(d) { // arrow keys and gamepad: go to the nearest control that way
    const r = this.root(); if (!r) return; const cur = document.activeElement; if (!r.contains(cur) || !cur.matches('button,input,a')) return this.home(r); if (cur.type === 'range' && (d === 'l' || d === 'r')) { d === 'r' ? cur.stepUp() : cur.stepDown(); cur.dispatchEvent(new Event('input')); return; }
    const box = el => { const b = el.getBoundingClientRect(); return d === 'r' ? [b.left, b.right, b.top, b.bottom] : d === 'l' ? [-b.right, -b.left, b.top, b.bottom] : d === 'd' ? [b.top, b.bottom, b.left, b.right] : [-b.bottom, -b.top, b.left, b.right]; }, c = box(cur); let to = null, low = Infinity;
    for (const el of r.querySelectorAll('button,input,a')) { if (el === cur || !el.getClientRects().length) continue; const b = box(el); if (b[0] < c[1] - 6) continue; const s = b[0] - c[1] + 3 * Math.max(0, b[2] - c[3], c[2] - b[3]) + .02 * Math.abs(b[2] + b[3] - c[2] - c[3]); if (s < low) { low = s; to = el; } }
    if (!to) return; const G = to.closest('[role=radiogroup]'); if (G) { if (G.contains(cur)) to.click(); else to = G.querySelector('[aria-checked=true]') || to; } to.focus({ focusVisible: true }); to.scrollIntoView({ block: 'nearest' });
  }
  frame() {
    const n = this.i.nav, r = this.root(); this.i.nav = {}; if (!r) return; if (n.dir) this.move(n.dir); if (r === $('sheet') && performance.now() < this.ready) return;
    if (n.b) { if (r === $('pause')) this.g.pause(false); else if (r.close) r.close(); else if (r === $('sheet')) this.back(); return; } if (n.st && !r.close) return (r === $('menu') ? $('free') : $('s-next')).click(); if (n.a) { const a = document.activeElement; if (r.contains(a) && a.matches('button,a')) a.click(); else if (!r.contains(a) || !a.matches('input')) this.home(r); }
  }
  fail(m) { for (const d of ['set', 'pause']) if ($(d).open) $(d).close(); $('fail').firstElementChild.textContent = m; $('fail').hidden = false; document.body.classList.add('ready'); $('again').focus(); }
}
