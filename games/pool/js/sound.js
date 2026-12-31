// Table sounds: recorded clips (js/clips.js) shaped by how hard and where each thing happened,
// played through a small synthetic room. pan runs from -1 (left) to 1 (right).
(function () {
  let ctx = null, out = null, room = null, noise = null, cloth = null;
  const clips = {}, last = {}, lastClip = {};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const Sound = {
    muted: false,
    unlock() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        build(new AC());
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    // speed is how fast the two closed on each other, in table units a second.
    hit(speed, pan = 0) {
      const v = clamp(speed / 2200, 0, 1);
      play('hit', 5, v > 0.004, () => clip('hit', { gain: 0.03 + 0.9 * Math.pow(v, 0.8), rate: 0.95 + v * 0.08, bright: 2200 + 15000 * Math.sqrt(v), pan, wet: 0.16 }));
    },
    rail(speed, pan = 0) {
      const v = clamp(speed / 2200, 0, 1);
      play('rail', 25, v > 0.012, () => clip('rail', { gain: 0.75 * Math.pow(v, 0.85), rate: 0.86 + v * 0.16, bright: 500 + 4200 * v, pan, wet: 0.12 }));
    },
    cue(power, pan = 0) {
      play('cue', 0, true, () => {
        clip('cue', { gain: 0.16 + 0.75 * power, rate: 0.84 + power * 0.1, bright: 2600 + 12000 * power, pan, wet: 0.14 });
        if (power > 0.6) thump(95, 0.09, (power - 0.6) * 0.7, pan);
      });
    },
    // The ball knocks the back of the pocket, drops, then rolls away inside the table.
    pot(speed = 600, pan = 0) {
      const v = clamp(speed / 1800, 0, 1);
      play('pot', 15, true, () => {
        clip('drop', { gain: 0.4 + 0.5 * v, rate: 0.94 + v * 0.08, bright: 2400 + 6000 * v, pan, wet: 0.2 });
        thump(120, 0.12, 0.2 + 0.4 * v, pan);
        clip('roll', { gain: 0.42, rate: 1, bright: 1500, pan: pan * 0.6, wet: 0.1, delay: 0.3 });
      });
    },
    // A potted ball reaching the others in the tray.
    tray(others) {
      if (others) play('tray', 40, true, () => clip('hit', { gain: 0.14, rate: 0.82, bright: 2100, pan: 0.5, wet: 0.1 }));
      else play('tray', 40, true, () => clip('rail', { gain: 0.14, rate: 1.1, bright: 1100, pan: 0.5, wet: 0.1 }));
    },
    // Balls running over the cloth; call every frame with their summed speed.
    roll(speed) {
      if (!ctx) return;
      const v = Sound.muted ? 0 : clamp(speed / 5000, 0, 1);
      cloth.gain.gain.setTargetAtTime(0.05 * Math.sqrt(v), ctx.currentTime, 0.06);
      cloth.filter.frequency.setTargetAtTime(170 + 500 * v, ctx.currentTime, 0.06);
    },
    foul() { play('foul', 0, true, () => { tone(196, 0.16, 0.1); tone(147, 0.26, 0.1, 0.13); }); },
    win() { play('win', 0, true, () => { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.4, 0.1, i * 0.1)); }); },
    build, // for rendering offline
  };

  function build(context) {
    ctx = context;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.ratio.value = 8; limiter.attack.value = 0.002; limiter.release.value = 0.12;
    out = ctx.createGain(); out.connect(limiter); limiter.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // A furnished bar: a few early reflections, then a short tail that loses its treble first.
    const len = Math.round(ctx.sampleRate * 0.55), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const h = ir.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        low += ((Math.random() * 2 - 1) - low) * (0.12 + 0.6 * Math.exp(-t * 14));
        h[i] = t < 0.012 ? 0 : low * Math.exp(-t * 11) * 0.5;
      }
      for (const [ms, g] of [[9, 0.5], [14, 0.36], [21, 0.3], [32, 0.2]]) h[Math.round((ms + ch * 1.7) / 1000 * ctx.sampleRate)] += g;
    }
    room = ctx.createConvolver(); room.buffer = ir; room.connect(out);
    const s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    s.buffer = noise; s.loop = true; filter.type = 'lowpass'; filter.frequency.value = 200; gain.gain.value = 0;
    s.connect(filter); filter.connect(gain); gain.connect(out); s.start();
    cloth = { filter, gain };
    for (const [name, list] of Object.entries(window.SoundClips || {})) clips[name] = list.map(decode);
  }

  // 16-bit mono WAV with a plain 44-byte header, as clips.js stores them.
  function decode(text) {
    const raw = atob(text), bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0)), view = new DataView(bytes.buffer);
    const n = (bytes.length - 44) >> 1, buffer = ctx.createBuffer(1, n, view.getUint32(24, true)), d = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = view.getInt16(44 + i * 2, true) / 32768;
    return buffer;
  }

  function play(name, gapMs, loud, fn) {
    if (!ctx || Sound.muted || !loud) return;
    const now = performance.now();
    if (now - (last[name] || -1e9) < gapMs) return;
    last[name] = now;
    fn();
  }
  function place(node, pan, wet) {
    let end = node;
    if (ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = clamp(pan, -1, 1) * 0.7; node.connect(end); }
    end.connect(out);
    if (wet) { const send = ctx.createGain(); send.gain.value = wet; end.connect(send); send.connect(room); }
  }
  function clip(name, { gain, rate, bright, pan, wet, delay = 0 }) {
    const list = clips[name];
    if (!list || !list.length) return;
    let i = Math.floor(Math.random() * list.length);
    if (i === lastClip[name]) i = (i + 1) % list.length; // never the same take twice running
    lastClip[name] = i;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = list[i]; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    f.type = 'lowpass'; f.frequency.value = Math.min(bright, ctx.sampleRate * 0.45); f.Q.value = 0.4;
    g.gain.value = gain * (0.92 + Math.random() * 0.16);
    s.connect(f); f.connect(g); place(g, pan, wet);
    s.start(ctx.currentTime + delay);
  }
  // Weight under a hard knock: the slate and frame taking the blow.
  function thump(freq, dur, vol, pan) {
    const at = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * 0.55, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); place(g, pan, 0); o.start(at); o.stop(at + dur);
  }
  function tone(freq, dur, vol, delay = 0) {
    const at = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + dur);
  }
  window.Sound = Sound;
})();
