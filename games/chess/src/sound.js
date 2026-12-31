let ctx, out; export let muted = localStorage.atbMuted === '1';
export const setMuted = m => { muted = m; localStorage.atbMuted = m ? '1' : '0'; };
export function unlock() { if (!ctx) { const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return; ctx = new Audio(); out = ctx.createGain(); out.gain.value = .55; out.connect(ctx.destination); } if (ctx.state === 'suspended') ctx.resume(); }
const ready = () => ctx && !muted && ctx.state === 'running';
function hit(freq, q, dur, vol, when = 0) { const t = ctx.currentTime + when, n = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / d.length * 9); const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = n; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol; s.connect(f).connect(g).connect(out); s.start(t); }
function tone(f0, f1, dur, vol, type = 'sine', when = 0) { const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02); }
export const sfx = {
  place(w = 1) { if (!ready()) return; hit(1500 - w * 90, 2.5, .07, 1.5); hit(340 - w * 18, 5, .13, 2.6); tone(190 - w * 8, 90, .09, .28); },
  lift() { if (ready()) hit(2100, 1.4, .05, .35); },
  clap() { if (ready()) { hit(1300, .9, .1, 1.5); hit(2600, 1, .05, .8); } },
  check() { if (ready()) { tone(660, 655, .5, .13, 'triangle'); tone(880, 872, .7, .11, 'triangle', .1); } },
  end(win) { if (ready()) (win ? [523, 659, 784, 1047] : [440, 415, 330]).forEach((f, i) => tone(f, f * .995, .7, .13, 'triangle', i * .13)); },
  voice(p, up = true) { if (ready()) { tone(330 * p, (up ? 520 : 250) * p, .13, .1, 'triangle'); tone(430 * p, (up ? 640 : 230) * p, .16, .09, 'triangle', .14); } },
};
