// BGM（Web Audio でその場で合成するオリジナル曲。音声ファイルは使わない）
// 曲：title（タイトル）／game（対局）／riichi（誰かがリーチした局）
import { makeRng } from '../core/tiles.js';

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------- 曲データ ----------
// chords: 1小節ごとのコード { bass: 低音の音, tones: 和音の構成音 }
const SONGS = {
  title: {
    bpm: 70,
    swing: 0,
    chords: [
      { bass: 38, tones: [53, 57, 60, 64] }, // Dm9
      { bass: 38, tones: [53, 57, 60, 64] },
      { bass: 34, tones: [50, 53, 57, 62] }, // B♭maj7
      { bass: 34, tones: [50, 53, 57, 62] },
      { bass: 43, tones: [53, 57, 58, 62] }, // Gm9
      { bass: 43, tones: [53, 57, 58, 62] },
      { bass: 45, tones: [55, 57, 62, 64] }, // A7sus4
      { bass: 45, tones: [55, 57, 61, 64] }, // A7
    ],
    scale: [62, 65, 67, 69, 72, 74, 77, 79], // D マイナーペンタトニック
    seed: 11,
  },
  game: {
    bpm: 86,
    swing: 0.16,
    chords: [
      { bass: 41, tones: [57, 60, 64, 67] }, // Fmaj7
      { bass: 40, tones: [55, 59, 62, 64] }, // Em7
      { bass: 38, tones: [53, 57, 60, 64] }, // Dm9
      { bass: 36, tones: [55, 59, 62, 64] }, // Cmaj9
      { bass: 41, tones: [57, 60, 64, 67] },
      { bass: 40, tones: [55, 59, 62, 64] },
      { bass: 38, tones: [53, 57, 60, 65] }, // Dm11
      { bass: 43, tones: [53, 57, 59, 62] }, // G7sus
    ],
    scale: [72, 74, 76, 79, 81, 84, 86], // C メジャーペンタトニック
    seed: 5,
  },
  riichi: {
    bpm: 116,
    swing: 0,
    chords: [
      { bass: 33, tones: [57, 60, 64, 69] }, // Am
      { bass: 29, tones: [57, 60, 65, 69] }, // F
      { bass: 31, tones: [55, 59, 62, 67] }, // G
      { bass: 28, tones: [56, 59, 62, 64] }, // E7
    ],
    scale: [69, 71, 72, 74, 76, 77, 79, 81],
    seed: 3,
  },
};

// 決まった乱数でメロディを作る（毎回同じ曲になる）
function composeMelody(song, bars) {
  const rng = makeRng(song.seed);
  const notes = []; // { step, len, midi }
  const sc = song.scale;
  let idx = Math.floor(sc.length / 2);
  const rhythms = song === SONGS.title
    ? [[0, 8], [8, 4], [12, 4]]
    : song === SONGS.riichi
      ? [[0, 2], [2, 2], [4, 4], [10, 2], [12, 4]]
      : [[0, 3], [3, 3], [6, 2], [10, 4], [14, 2]];
  for (let bar = 0; bar < bars; bar++) {
    // 2小節に1回は休む（間をつくる）
    if (song !== SONGS.riichi && bar % 2 === 1 && rng() < 0.6) {
      notes.push({ step: bar * 16, len: 8, midi: nearestChordTone(song, bar, sc[idx]) });
      continue;
    }
    for (const [st, len] of rhythms) {
      if (rng() < 0.25) continue;
      idx = Math.max(0, Math.min(sc.length - 1, idx + Math.round((rng() - 0.5) * 3.2)));
      let m = sc[idx];
      if (st === 0) m = nearestChordTone(song, bar, m);
      notes.push({ step: bar * 16 + st, len, midi: m });
    }
  }
  return notes;
}

function nearestChordTone(song, bar, m) {
  const tones = song.chords[bar % song.chords.length].tones;
  let best = m, bd = 99;
  for (const t of tones) for (let o = 0; o <= 3; o++) {
    const c = t + 12 * o;
    if (Math.abs(c - m) < bd) { bd = Math.abs(c - m); best = c; }
  }
  return best;
}

export class Music {
  constructor(sound) {
    this.sound = sound;
    this.volume = 0.45;
    this.enabled = true;
    this.want = null; // 流したい曲
    this.playing = null; // { name, gain, step, next, melody }
    this.fading = [];
    this.timer = null;
  }

  get ctx() { return this.sound.ctx; }

  setup() {
    const c = this.ctx;
    if (!c || this.out) return !!c;
    this.out = c.createGain();
    this.out.gain.value = this.enabled ? this.volume : 0;
    this.duckGain = c.createGain();
    this.duckGain.gain.value = 1;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.duckGain.connect(this.out);
    this.out.connect(comp);
    comp.connect(c.destination);
    // 残響
    this.reverb = c.createConvolver();
    const len = Math.floor(c.sampleRate * 2.4);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    this.reverb.buffer = buf;
    this.revSend = c.createGain();
    this.revSend.gain.value = 0.35;
    this.revSend.connect(this.reverb);
    this.reverb.connect(this.duckGain);
    this.noiseBuf = this.sound.noiseBuf;
    this.timer = setInterval(() => this.tick(), 25);
    return true;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.out) this.out.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.15);
  }

  // 結果画面などで音量を下げる
  duck(on) {
    if (!this.duckGain) return;
    this.duckGain.gain.setTargetAtTime(on ? 0.4 : 1, this.ctx.currentTime, 0.3);
  }

  play(name) {
    this.want = name;
    if (!this.setup()) return; // 最初のタップ前は待つ
    if (this.playing && this.playing.name === name) return;
    const c = this.ctx;
    const now = c.currentTime;
    if (this.playing) {
      const old = this.playing;
      old.gain.gain.setTargetAtTime(0, now, 0.35);
      old.stopAt = now + 1.6;
      this.fading.push(old);
    }
    if (!name) { this.playing = null; return; }
    const song = SONGS[name];
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(1, now + 0.05, 0.5);
    gain.connect(this.duckGain);
    gain.connect(this.revSend);
    const melBars = song.chords.length < 8 ? song.chords.length * 2 : song.chords.length;
    this.playing = {
      name, song, gain, step: 0, next: now + 0.1, melBars, melody: composeMelody(song, melBars),
    };
  }

  // 最初のタップで AudioContext が使えるようになったら呼ぶ
  resume() {
    if (this.want && (!this.playing || this.playing.name !== this.want)) this.play(this.want);
  }

  tick() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    this.fading = this.fading.filter((f) => {
      if (now < f.stopAt) { this.schedule(f, now); return true; }
      f.gain.disconnect();
      return false;
    });
    if (this.playing) this.schedule(this.playing, now);
  }

  schedule(p, now) {
    const stepDur = 60 / p.song.bpm / 4;
    // タブが裏に回って遅れた場合は追いつかせる
    if (p.next < now - 0.5) p.next = now + 0.05;
    while (p.next < now + 0.2) {
      let t = p.next;
      if (p.song.swing && p.step % 4 === 2) t += stepDur * p.song.swing * 2;
      this.playStep(p, p.step, t, stepDur);
      p.step++;
      p.next += stepDur;
    }
  }

  playStep(p, step, t, sd) {
    const song = p.song;
    const nBars = song.chords.length;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const ch = song.chords[bar % nBars];
    const out = p.gain;
    const mel = p.melody;
    const ms = step % (p.melBars * 16);
    for (const n of mel) if (n.step === ms) this.lead(p.name, t, n.midi, n.len * sd, out);

    if (p.name === 'title') {
      if (s === 0 && bar % 2 === 0) this.pad(t, ch.tones, sd * 32, out, 0.07);
      if (s === 0) this.bass(t, ch.bass, sd * 14, out, 0.2, true);
      // 琴のようなアルペジオ
      if (s % 2 === 0) {
        const arp = [0, 2, 1, 3, 2, 4, 3, 1];
        const tones = [...ch.tones, ch.tones[0] + 12, ch.tones[1] + 12];
        const k = arp[(s / 2) % arp.length];
        this.pluck(t, tones[k] + 12, sd * 6, out, 0.07 + (s === 0 ? 0.03 : 0));
      }
      if (s === 8 && bar % 4 === 3) this.chime(t, ch.tones[3] + 24, out);
    } else if (p.name === 'game') {
      // ドラム
      if (s === 0 || s === 10 || (s === 7 && bar % 2 === 1)) this.kick(t, out, 0.55);
      if (s === 4 || s === 12) this.rim(t, out, 0.22);
      if (s % 2 === 0) this.hat(t, out, s % 4 === 0 ? 0.05 : 0.08);
      // エレピのコード
      if (s === 0) this.epiano(t, ch.tones, sd * 9, out, 0.09);
      if (s === 10 && bar % 2 === 0) this.epiano(t, ch.tones.slice(1), sd * 4, out, 0.05);
      // ベース
      if (s === 0) this.bass(t, ch.bass, sd * 6, out, 0.32);
      if (s === 10) this.bass(t, ch.bass + 7, sd * 3, out, 0.22);
      if (s === 14) this.bass(t, ch.bass + 12, sd * 2, out, 0.16);
    } else if (p.name === 'riichi') {
      if (s % 4 === 0) this.kick(t, out, 0.6);
      if (s === 4 || s === 12) this.snare(t, out, 0.22);
      this.hat(t, out, s % 2 ? 0.04 : 0.07);
      // 刻むベース
      const pat = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 0, 12, 10, 7];
      this.bass(t, ch.bass + 12 + pat[s], sd * 0.9, out, 0.2);
      if (s === 0) this.pad(t, ch.tones, sd * 16, out, 0.06, 1400);
      // 速いアルペジオ
      const tones = [...ch.tones, ch.tones[0] + 12];
      this.pluck(t, tones[(s * 3) % tones.length] + 12, sd * 1.5, out, s % 4 === 0 ? 0.06 : 0.035);
    }
  }

  // ---------- 音色 ----------
  env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  osc(type, freq, t, dur, out, peak, a = 0.005, detune = 0) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    const g = c.createGain();
    this.env(g, t, a, peak, dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  pluck(t, m, dur, out, v) {
    const c = this.ctx;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5000, t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.25);
    f.connect(out);
    this.osc('triangle', mtof(m), t, Math.max(0.3, dur), f, v, 0.003);
    this.osc('square', mtof(m), t, 0.12, f, v * 0.25, 0.002);
  }

  epiano(t, tones, dur, out, v) {
    tones.forEach((m, i) => {
      const tt = t + i * 0.012;
      this.osc('sine', mtof(m), tt, dur, out, v, 0.01);
      this.osc('sine', mtof(m) * 2, tt, dur * 0.3, out, v * 0.25, 0.005);
    });
  }

  pad(t, tones, dur, out, v, cutoff = 900) {
    const c = this.ctx;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    f.connect(out);
    for (const m of tones) {
      for (const d of [-7, 7]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = d;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(v / tones.length, t + dur * 0.3);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(f);
        o.start(t); o.stop(t + dur + 0.05);
      }
    }
  }

  bass(t, m, dur, out, v, soft = false) {
    this.osc('sine', mtof(m), t, dur, out, v, soft ? 0.05 : 0.01);
    if (!soft) this.osc('triangle', mtof(m), t, dur * 0.5, out, v * 0.3, 0.005);
  }

  // 尺八風のリード（ビブラート＋息の音）
  lead(name, t, m, dur, out) {
    const c = this.ctx;
    if (name === 'riichi') { this.pluck(t, m, dur, out, 0.06); return; }
    if (name === 'game') {
      this.pluck(t, m, dur, out, 0.055);
      return;
    }
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(mtof(m) * 0.985, t);
    o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.12);
    const lfo = c.createOscillator();
    lfo.frequency.value = 5;
    const lg = c.createGain();
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(mtof(m) * 0.012, t + dur * 0.6);
    lfo.connect(lg); lg.connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.12);
    g.gain.setValueAtTime(0.075, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.1);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur * 1.15);
    lfo.start(t); lfo.stop(t + dur * 1.15);
    // 息
    this.noise(t, dur * 0.4, out, 0.012, 'bandpass', mtof(m) * 2, 2);
  }

  chime(t, m, out) {
    this.osc('sine', mtof(m), t, 2.5, out, 0.05, 0.002);
    this.osc('sine', mtof(m) * 2.76, t, 1.2, out, 0.015, 0.002);
  }

  noise(t, dur, out, v, type = 'highpass', freq = 7000, q = 1) {
    const c = this.ctx;
    if (!this.noiseBuf) return;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, 0.002, v, dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t, Math.random() * 0.3); src.stop(t + dur + 0.05);
  }

  kick(t, out, v) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = c.createGain();
    this.env(g, t, 0.002, v, 0.28);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + 0.32);
  }

  hat(t, out, v) { this.noise(t, 0.04, out, v, 'highpass', 8000); }
  rim(t, out, v) { this.noise(t, 0.06, out, v, 'bandpass', 1800, 3); this.osc('triangle', 820, t, 0.04, out, v * 0.4); }
  snare(t, out, v) { this.noise(t, 0.14, out, v, 'bandpass', 2400, 0.8); this.osc('triangle', 200, t, 0.08, out, v * 0.6); }
}
