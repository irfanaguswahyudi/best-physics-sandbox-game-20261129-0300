// Procedural WebAudio sounds — no audio assets, nothing loaded over the
// network. The context is created lazily on the first user gesture.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let windNodes = null;

  function ensure() {
    if (!ctx) {
      try {
        const AC = window.AudioContext ?? window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, filterFreq, gain, type = 'lowpass') {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(c.destination);
    src.start(t);
  }

  return {
    unlock() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (windNodes) windNodes.gain.gain.value = muted ? 0 : 0.05;
      return muted;
    },
    click() { tone(660, 0.06, 'square', 0.08); },
    thud(strength) {
      const s = Math.min(1, strength / 900);
      tone(90 + s * 40, 0.16, 'sine', 0.12 + s * 0.25, 45);
      noise(0.1, 400, 0.08 + s * 0.15);
    },
    creak() {
      tone(180, 0.22, 'sawtooth', 0.05, 90);
    },
    crack() {
      noise(0.18, 2400, 0.3, 'highpass');
      tone(220, 0.1, 'triangle', 0.12, 70);
    },
    boom() {
      tone(70, 0.7, 'sine', 0.5, 28);
      noise(0.5, 300, 0.4);
    },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => {
        setTimeout(() => tone(f, 0.28, 'triangle', 0.16), i * 110);
      });
    },
    windLoop(on) {
      const c = ensure();
      if (!c) return;
      if (on && !windNodes) {
        const len = c.sampleRate * 2;
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 500;
        const g = c.createGain();
        g.gain.value = muted ? 0 : 0.05;
        src.connect(filter).connect(g).connect(c.destination);
        src.start();
        windNodes = { src, gain: g };
      } else if (!on && windNodes) {
        try { windNodes.src.stop(); } catch { /* already stopped */ }
        windNodes = null;
      }
    },
  };
}
