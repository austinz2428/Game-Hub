// Sound. The crowd, the whistle and the ball are recordings from real matches (see Credits in the README); the net, the post and the grass are made here.
const CROWD = ['calm', 'sing', 'drums', 'goal1', 'goal2', 'goal3', 'ooh1', 'ooh2', 'ooh3', 'ooh4', 'clap', 'jeer1', 'jeer2'], SHORT = ['kick1', 'kick2', 'kick3', 'kick4', 'kick5', 'kick6', 'blow2', 'blow3', 'blow4', 'blow5'];
const FADE = 2.4, UP = new Float32Array(33).map((_, i) => Math.sin(i / 32 * Math.PI / 2)), DOWN = UP.slice().reverse(), any = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Audio {
  constructor() {
    this.vol = .7; this.exc = .15; this.buf = {}; this.last = {}; this.now = []; this.hush = 0; this.menu = true;
    this.raw = [...CROWD.map(n => n + '.mp3'), ...SHORT.map(n => n + '.wav')].map(f => [f.slice(0, -4), fetch('assets/snd/' + f).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).catch(e => { console.warn('No sound for ' + f, e); return null; })]);
  }
  start() {
    if (this.c) { this.c.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C(), gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.out = c.createDynamicsCompressor(); this.out.threshold.value = -14; this.out.ratio.value = 4; this.out.connect(c.destination); this.master = gain(this.vol, this.out);
    this.bed = gain(1, this.master); this.calm = gain(0, this.bed); this.sing = gain(0, this.bed); this.crowdOut = gain(1, this.master); this.pitch = gain(1, this.master);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.7, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); let y = 0; for (let i = 0; i < q.length; i++) { const t = i / c.sampleRate; y += ((Math.random() * 2 - 1) - y) * (.5 - t * .24); q[i] = t < .045 ? 0 : y * Math.exp(-t * 3.4) * (1 + 3 * Math.exp(-(((t - .1 - ch * .013) / .006) ** 2)) + 2 * Math.exp(-(((t - .17 + ch * .017) / .008) ** 2))); } }
    const v = c.createConvolver(); v.buffer = ir; this.echo = gain(1, v); v.connect(gain(.5, this.master)); // whistle and ball come back off the stands
    for (const [name, p] of this.raw) p.then(b => b && c.decodeAudioData(b)).then(b => { if (b) this.buf[name] = b; }).catch(e => console.warn('No sound for ' + name, e)); this.raw = [];
    this.decks = [{ name: 'calm', to: this.calm, next: 0, at: 0 }, { name: 'sing', to: this.sing, next: 0, at: 0 }]; this.drumT = c.currentTime + 6; setInterval(() => this.tend(), 400);
  }
  setVolume(v) { this.vol = v; if (this.c) this.master.gain.setTargetAtTime(v, this.c.currentTime, .05); }
  duck(on) { if (this.c) this.master.gain.setTargetAtTime(on ? this.vol * .3 : this.vol, this.c.currentTime, .15); }

  // ---------------------------------------------------------------- crowd
  /** the beds never loop: overlapping stretches from random places in the recording, so nothing comes round again in the same order */
  tend() {
    const c = this.c, t = c.currentTime; if (c.state !== 'running') return;
    for (const d of this.decks) { const b = this.buf[d.name]; if (!b || t < d.next - 1) continue; const len = 9 + Math.random() * 6, room = b.duration - len - .1; let at = Math.random() * room; if (Math.abs(at - d.at) < 6) at = (at + room / 2) % room; d.at = at; const s = Math.max(t + .02, d.next); this.stretch(b, at, len, s, d.to); d.next = s + len - FADE; }
    if (this.menu) this.drumT = Math.max(this.drumT, t + 5); else if (t > this.drumT && this.buf.drums) { // the singing end, off to one side
      const b = this.buf.drums, len = 13 + Math.random() * 14, f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.(); f.type = 'lowpass'; f.frequency.value = 2100; g.gain.value = .5 + this.exc * .35; f.connect(g); if (p) { p.pan.value = -.55; g.connect(p).connect(this.bed); } else g.connect(this.bed); this.stretch(b, Math.random() * (b.duration - len - .1), len, t + .05, f); this.drumT = t + len + 8 + Math.random() * 22;
    }
  }
  stretch(b, at, len, t, to) { const c = this.c, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = 0; g.gain.setValueCurveAtTime(UP, t, FADE); g.gain.setValueCurveAtTime(DOWN, t + len - FADE, FADE); s.connect(g).connect(to); s.start(t, at, len + .05); }
  /** one reaction. A bigger one takes over from what is still sounding */
  react(names, g, { at = 0, low = 0, pan = 0, over = true } = {}) {
    const c = this.c; if (!c) return; const list = names.filter(n => this.buf[n]); if (!list.length) return; const n = any(list.length > 1 ? list.filter(q => q !== this.last[names[0]]) : list); this.last[names[0]] = n;
    const t = c.currentTime + at, s = c.createBufferSource(), a = c.createGain(); if (over) { for (const o of this.now) if (o.g <= g * 1.3) o.a.gain.setTargetAtTime(0, t, .45); this.now = []; } s.buffer = this.buf[n]; s.playbackRate.value = .97 + Math.random() * .06; a.gain.value = g; let e = s; if (low) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; e.connect(f); e = f; } e.connect(a); if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; a.connect(p).connect(this.crowdOut); } else a.connect(this.crowdOut);
    s.start(t); const o = { a, g, t }; this.now.push(o); s.onended = () => { this.now = this.now.filter(q => q !== o); };
  }
  ooh(g) { this.react(['ooh1', 'ooh2', 'ooh3', 'ooh4'], g); }
  jeer(g, at = 0) { this.react(['jeer1', 'jeer2'], g, { at }); }
  clap(g, at = 0) { this.react(['clap'], g, { at, over: false }); }
  /** the ground belongs to the home side: their goal lifts everyone, the other side's is one loud corner and then whistles */
  goal(home, size = 1) {
    if (!this.c) return; if (home) { this.react(['goal1', 'goal3'], 1.25 * size); this.react(['goal2'], .8 * size, { over: false }); if (size === 1) this.clap(.35, 9); return; }
    this.hush = this.c.currentTime + 7 * size; this.react(['goal3', 'goal1'], .5 * size, { low: 1700, pan: .7 }); this.react(['jeer1', 'jeer2'], .4 * size, { at: 1.6, over: false });
  }
  /** `level` 0–1: how dangerous play is. The singing carries most of it */
  update(level, menu = false) {
    this.menu = menu; if (!this.c) return; const t = this.c.currentTime, q = t < this.hush ? .4 : 1, k = menu ? .45 : 1; this.exc += (level - this.exc) * .04; this.calm.gain.setTargetAtTime((.34 + this.exc * .22) * k * (q + 1) / 2, t, .3); this.sing.gain.setTargetAtTime((.42 + this.exc * .7) * k * q, t, .35); this.bed.gain.setTargetAtTime(this.now.some(o => o.g > .7 && t > o.t && t < o.t + 5) ? .6 : 1, t, .3);
  }

  // ---------------------------------------------------------------- on the pitch
  hit(n, g, { rate = 1, low = 0, at = 0, echo = .2 } = {}) { const c = this.c, b = this.buf[n]; if (!c || !b) return; const t = c.currentTime + at, s = c.createBufferSource(), a = c.createGain(); s.buffer = b; s.playbackRate.value = rate; a.gain.value = g; let e = s; if (low) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; e.connect(f); e = f; } e.connect(a); a.connect(this.pitch); if (echo) { const w = c.createGain(); w.gain.value = echo; a.connect(w).connect(this.echo); } s.start(t); }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  tone(f0, f1, d, g, at = 0) { if (!this.c) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), a = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); this.env(a, t, .003, g, d); o.connect(a).connect(this.pitch); o.start(t); o.stop(t + d + .1); }
  hiss(f, q, d, g, { at = 0, a = .006, to = f } = {}) { if (!this.c) return; const c = this.c, t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + a + d); this.env(e, t, a, g, d); s.connect(b).connect(e).connect(this.pitch); s.start(t, Math.random()); s.stop(t + a + d + .1); }
  /** the same strike, softer and duller or harder and brighter */
  ball(k, low) { const n = any(SHORT.slice(0, 6).filter(q => q !== this.last.kick)); this.last.kick = n; this.hit(n, .1 + k * .95, { rate: .93 + Math.random() * .12 + (1 - k) * .06, low: low || 900 + k * k * 9000, echo: .1 + k * .25 }); }
  kick(v, header) { const k = clamp(v / 28, .12, 1); if (header) { this.ball(k * .6, 1100); return; } this.ball(k); if (k > .45) this.tone(118, 50, .07 + k * .04, (k - .3) * .55); }
  touch(k = 1) { this.ball(.1 * k, 1500); }
  bounce(v) { this.ball(Math.min(.3, v * .035), 850); }
  /** gloves */
  hands(hard) { this.ball(hard ? .5 : .32, 1500); this.hiss(1900, .8, .035, hard ? .3 : .16); }
  slide() { this.hiss(1500, .5, .38, .16, { a: .05, to: 700 }); this.hiss(420, .7, .3, .14, { a: .04 }); }
  post() { this.ball(.8, 3500); for (const [f, g, d] of [[236, .34, .3], [604, .24, .42], [1118, .13, .3], [1790, .07, .2], [2650, .035, .14]]) this.tone(f, f * .997, d, g); }
  net() { this.hiss(3600, .6, .22, .2, { a: .03, to: 2200 }); this.hiss(1500, .7, .3, .13, { at: .05, a: .05, to: 800 }); }
  whistle(k = 'short') { const seq = k === 'long' ? [['blow2', 0], ['blow2', .5], ['blow5', 1]] : k === 'half' ? [['blow2', 0], ['blow5', .5]] : k === 'mid' ? [['blow4', 0]] : [[any(['blow3', 'blow2']), 0]]; const r = .985 + Math.random() * .03; for (const [n, at] of seq) this.hit(n, .3, { at, rate: r, echo: .55 }); }
}
