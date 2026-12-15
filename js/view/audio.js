// 効果音（Web Audio で合成。外部ファイル不要）
export class Sound {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.5, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  noise(t, dur, { type = 'bandpass', freq = 2000, q = 1, gain = 0.5 } = {}) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }

  tone(t, dur, { freq = 440, to = null, type = 'sine', gain = 0.3, attack = 0.002 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ctx || this.volume <= 0) return;
    const t = this.ctx.currentTime + 0.005;
    switch (name) {
      case 'draw': // 軽いコトッ
        this.noise(t, 0.05, { freq: 1600, q: 2.5, gain: 0.18 });
        this.tone(t, 0.06, { freq: 520, to: 380, gain: 0.08 });
        break;
      case 'discard': // はっきりしたカチッ
        this.noise(t, 0.035, { type: 'highpass', freq: 2600, gain: 0.7 });
        this.tone(t, 0.07, { freq: 2900, to: 1900, type: 'triangle', gain: 0.22 });
        this.tone(t, 0.09, { freq: 230, to: 140, gain: 0.25 });
        this.noise(t + 0.012, 0.03, { freq: 4200, q: 4, gain: 0.25 });
        break;
      case 'call':
        this.noise(t, 0.04, { type: 'highpass', freq: 2200, gain: 0.5 });
        this.tone(t, 0.12, { freq: 660, to: 990, type: 'triangle', gain: 0.18 });
        break;
      case 'select':
        this.tone(t, 0.05, { freq: 1300, gain: 0.06 });
        break;
      case 'button':
        this.tone(t, 0.08, { freq: 880, to: 1320, type: 'triangle', gain: 0.12 });
        break;
      case 'riichi':
        this.noise(t, 0.5, { type: 'bandpass', freq: 900, q: 0.6, gain: 0.35 });
        this.tone(t, 0.45, { freq: 220, to: 880, type: 'sawtooth', gain: 0.07, attack: 0.05 });
        [523, 659, 784].forEach((f, i) => this.tone(t + 0.18 + i * 0.05, 0.5, { freq: f, type: 'triangle', gain: 0.12 }));
        this.tone(t + 0.15, 0.3, { freq: 90, to: 50, gain: 0.5 });
        break;
      case 'win':
        this.tone(t, 0.6, { freq: 70, to: 38, gain: 0.7 });
        this.noise(t, 0.4, { type: 'lowpass', freq: 600, gain: 0.6 });
        [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(t + 0.12 + i * 0.06, 0.9, { freq: f, type: 'triangle', gain: 0.13 }));
        break;
      case 'ryukyoku':
        [440, 349, 262].forEach((f, i) => this.tone(t + i * 0.14, 0.4, { freq: f, type: 'triangle', gain: 0.12 }));
        break;
      default: break;
    }
  }
}
