// Recorded surf, mixed by where you are: distance to the break, speed over the water, inside the tube, under water.
import { clamp, mix, smooth } from './gl.js';
const LOOPS = { sea: 22, roar: 20, rush: 9, under: 13 }, SHOTS = ['hit1', 'hit2'];
export class Sound {
  constructor() { this.vol = 1; this.buf = {}; this.g = {}; this.hits = 0; }
  async start() {
    if (this.ac) { if (!document.hidden) this.ac.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { this.build(new AC()); await this.load(); } catch (e) { console.warn('No sound:', e.message); }
  }
  build(ac) { // everything meets in one filter (distance, water in the ears), then a compressor and a limiter
    this.ac = ac; const node = (k, o) => { const n = ac['create' + k](); for (const q in o) n[q].value !== undefined ? n[q].value = o[q] : n[q] = o[q]; return n; };
    this.lp = node('BiquadFilter', { type: 'lowpass', frequency: 16000, Q: .4 }); this.res = node('BiquadFilter', { type: 'peaking', frequency: 230, Q: 1, gain: 0 }); this.glue = node('DynamicsCompressor', { threshold: -20, knee: 14, ratio: 3, attack: .02, release: .3 }); this.out = node('Gain', { gain: 0 }); const lim = node('DynamicsCompressor', { threshold: -7, knee: 0, ratio: 20, attack: .002, release: .12 }), end = node('Gain', { gain: .72 });
    this.lp.connect(this.res).connect(this.glue).connect(lim).connect(end).connect(this.out).connect(ac.destination);
    this.wet = ac.createDelay(.2); this.wet.delayTime.value = .043; const fb = node('Gain', { gain: .42 }); this.wetG = node('Gain', { gain: 0 }); this.lp.connect(this.wet); this.wet.connect(fb).connect(this.wet); this.wet.connect(this.wetG).connect(this.glue); // the hollow ring of the tube
  }
  async load() {
    const { ac } = this; await Promise.all([...Object.keys(LOOPS), ...SHOTS].map(async n => { try { const r = await fetch(`assets/snd/${n}.mp3`); if (!r.ok) throw 0; this.buf[n] = await ac.decodeAudioData(await r.arrayBuffer()); } catch { console.warn('No sound for', n); } }));
    for (const n in LOOPS) if (this.buf[n]) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.buf[n]; s.loop = true; s.loopStart = .2; s.loopEnd = .2 + LOOPS[n]; g.gain.value = 0; s.connect(g).connect(n === 'under' ? this.glue : this.lp); s.start(0, .2 + Math.random() * 3); this.g[n] = g; this[n + 'S'] = s; }
  }
  to(p, v, k = .12) { p.setTargetAtTime(v, this.ac.currentTime, k); }
  hit(n, v = 1, rate = 1) { if (!this.ac || this.ac.state !== 'running' && !this.test || !this.buf[n] || this.hits > 5) return; const s = this.ac.createBufferSource(), g = this.ac.createGain(); s.buffer = this.buf[n]; s.playbackRate.value = rate * mix(.95, 1.05, Math.random()); g.gain.value = v; s.connect(g).connect(this.lp); this.hits++; s.onended = () => { this.hits--; g.disconnect(); }; s.start(); }
  /** o: near 0..1, size (m), speed (m/s), spray, cov, under, paddle 0..1, still = paused, scene, slow = replay */
  levels(o) {
    const { near, cov, under } = o, v = clamp(o.speed / 20), big = clamp((o.size - 4) / 6.5), dry = 1 - under, menu = o.scene === 'menu';
    return { out: this.vol * (o.still ? .3 : o.slow ? .5 : menu ? .6 : 1), sea: (menu ? .5 : .42) * dry, roar: (menu ? .34 : .08 + mix(.7, .95, big) * near + .25 * cov) * mix(1, .25, under), rush: (Math.pow(v, 1.5) * .5 + o.spray * .7) * dry * (1 - .25 * cov) + .07 * o.paddle, under: under * 1.25, roarRate: mix(1.12, .88, big) * (o.slow ? .9 : 1), rushRate: .75 + .45 * v + .15 * o.spray, lp: o.still ? 700 : mix(mix(16000, 4800, cov), 380, smooth(0, .8, under)) * (menu ? .6 : 1), res: cov * 8 * dry, wet: cov * .45 * dry };
  }
  update(o) {
    if (!this.ac) return; const { g } = this, L = this.levels(o); this.to(this.out.gain, L.out, .25); for (const n in g) this.to(g[n].gain, L[n], n === 'rush' ? .07 : n === 'under' ? .1 : .15);
    if (this.rushS) this.to(this.rushS.playbackRate, L.rushRate, .12); if (this.roarS) this.to(this.roarS.playbackRate, L.roarRate, .5); this.to(this.lp.frequency, L.lp, .07); this.to(this.res.gain, L.res); this.to(this.wetG.gain, L.wet);
  }
}
