// Синтезированные звуки на Web Audio API — без внешних аудиофайлов.
// Контекст создаётся только после действия пользователя (unlock).

const STORAGE_KEY = 'chaos-survivors-sound';
const VOLUME_KEY = 'chaos-survivors-volume';
const MASTER_SCALE = 0.78;

function clampVolume(v) {
  if (!Number.isFinite(v)) return 0.7;
  return Math.max(0, Math.min(1, Math.round(v * 100) / 100));
}

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.volume = 0.7;
    this.last = {};
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'off') this.enabled = false;
    } catch {
      /* localStorage может быть недоступен */
    }
    try {
      const savedVol = Number(window.localStorage.getItem(VOLUME_KEY));
      if (Number.isFinite(savedVol)) this.volume = clampVolume(savedVol);
    } catch {
      /* ignore */
    }
  }

  applyGain(immediate = false) {
    if (!this.master || !this.ctx) return;
    const target = this.enabled ? this.volume * MASTER_SCALE : 0;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    if (immediate) this.master.gain.setValueAtTime(target, now);
    else this.master.gain.setTargetAtTime(target, now, 0.03);
  }

  getVolume() {
    return this.volume;
  }

  setVolume(v) {
    this.volume = clampVolume(v);
    try {
      window.localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
      /* ignore */
    }
    this.applyGain();
    return this.volume;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ensure()) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  ensure() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume * MASTER_SCALE : 0;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 24;
      comp.ratio.value = 8;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.buildNoise();
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  buildNoise() {
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  setEnabled(on) {
    this.enabled = !!on;
    try {
      window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (on) {
      this.unlock();
    }
    this.applyGain();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  ready() {
    return this.enabled && this.ctx && this.ctx.state !== 'closed';
  }

  tone(o = {}) {
    if (!this.ready()) return;
    const {
      freq = 440,
      freqEnd = freq,
      type = 'sine',
      dur = 0.15,
      vol = 0.2,
      delay = 0,
      attack = 0.006,
    } = o;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  noise(o = {}) {
    if (!this.ready() || !this.noiseBuffer) return;
    const {
      dur = 0.2,
      vol = 0.2,
      type = 'bandpass',
      freq = 900,
      freqEnd = freq,
      q = 1,
      delay = 0,
      attack = 0.004,
    } = o;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, freq), t0);
    if (freqEnd !== freq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  arpeggio(notes, step, opt = {}) {
    notes.forEach((freq, i) => {
      this.tone({ freq, type: opt.type || 'triangle', dur: opt.dur || 0.22, vol: opt.vol || 0.13, delay: i * step });
    });
  }

  play(name) {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    const minGap = { pickup: 45, shoot: 35, hit: 30, kill: 45, click: 30, cast: 60, slam: 90, chaosWarn: 250 }[name] ?? 20;
    if (this.last[name] && now - this.last[name] < minGap) return;
    this.last[name] = now;

    switch (name) {
      case 'click':
        this.tone({ freq: 520, freqEnd: 700, type: 'sine', dur: 0.06, vol: 0.1 });
        break;
      case 'select':
        this.tone({ freq: 520, type: 'triangle', dur: 0.09, vol: 0.12 });
        this.tone({ freq: 780, type: 'triangle', dur: 0.14, vol: 0.12, delay: 0.07 });
        break;
      case 'shoot':
        this.noise({ dur: 0.08, vol: 0.16, type: 'bandpass', freq: 2400, freqEnd: 700, q: 1.6 });
        this.tone({ freq: 520, freqEnd: 260, type: 'triangle', dur: 0.09, vol: 0.1 });
        break;
      case 'slash':
        this.noise({ dur: 0.2, vol: 0.3, type: 'bandpass', freq: 1500, freqEnd: 320, q: 0.9 });
        this.tone({ freq: 320, freqEnd: 100, type: 'sawtooth', dur: 0.14, vol: 0.06 });
        break;
      case 'cast':
        this.tone({ freq: 420, freqEnd: 960, type: 'triangle', dur: 0.18, vol: 0.12 });
        this.tone({ freq: 630, freqEnd: 1260, type: 'sine', dur: 0.22, vol: 0.07, delay: 0.04 });
        this.noise({ dur: 0.18, vol: 0.1, type: 'bandpass', freq: 900, freqEnd: 2600, q: 2.2 });
        break;
      case 'pulse':
        this.tone({ freq: 392, freqEnd: 784, type: 'sine', dur: 0.32, vol: 0.1 });
        this.tone({ freq: 588, freqEnd: 1176, type: 'triangle', dur: 0.36, vol: 0.06, delay: 0.04 });
        break;
      case 'heal':
        this.arpeggio([660, 880, 1100], 0.06, { type: 'sine', dur: 0.2, vol: 0.08 });
        break;
      case 'hit':
        this.tone({ freq: 200, freqEnd: 95, type: 'square', dur: 0.06, vol: 0.1 });
        this.noise({ dur: 0.05, vol: 0.12, type: 'bandpass', freq: 2600, freqEnd: 1400, q: 1.2 });
        break;
      case 'kill':
        this.noise({ dur: 0.24, vol: 0.26, type: 'bandpass', freq: 700, freqEnd: 120, q: 0.8 });
        this.tone({ freq: 150, freqEnd: 48, type: 'sine', dur: 0.26, vol: 0.22 });
        break;
      case 'hurt':
        this.tone({ freq: 240, freqEnd: 70, type: 'sawtooth', dur: 0.26, vol: 0.22 });
        this.noise({ dur: 0.16, vol: 0.22, type: 'lowpass', freq: 900, freqEnd: 200 });
        break;
      case 'pickup':
        this.tone({ freq: 880, freqEnd: 1320, type: 'sine', dur: 0.07, vol: 0.07 });
        break;
      case 'levelup':
        this.arpeggio([523, 659, 784, 1047], 0.07, { type: 'sine', dur: 0.3, vol: 0.12 });
        this.noise({ dur: 0.45, vol: 0.08, type: 'highpass', freq: 2500, freqEnd: 6000, delay: 0.05 });
        break;
      case 'upgrade':
        this.arpeggio([392, 523, 659, 784, 1047], 0.075, { type: 'triangle', dur: 0.32, vol: 0.14 });
        this.noise({ dur: 0.6, vol: 0.1, type: 'highpass', freq: 3000, freqEnd: 7000, delay: 0.1 });
        break;
      case 'wave':
        this.tone({ freq: 196, type: 'sawtooth', dur: 0.5, vol: 0.07, attack: 0.08 });
        this.tone({ freq: 294, type: 'sawtooth', dur: 0.55, vol: 0.07, delay: 0.12, attack: 0.08 });
        this.tone({ freq: 392, type: 'triangle', dur: 0.6, vol: 0.08, delay: 0.24, attack: 0.08 });
        break;
      case 'enemyShoot':
        this.tone({ freq: 680, freqEnd: 260, type: 'triangle', dur: 0.2, vol: 0.09 });
        this.noise({ dur: 0.12, vol: 0.08, type: 'bandpass', freq: 1800, freqEnd: 600, q: 2 });
        break;
      case 'enemyWindup':
        this.tone({ freq: 420, freqEnd: 650, type: 'sine', dur: 0.22, vol: 0.035 });
        break;
      case 'roar':
        this.tone({ freq: 120, freqEnd: 55, type: 'sawtooth', dur: 0.8, vol: 0.22, attack: 0.05 });
        this.tone({ freq: 86, freqEnd: 42, type: 'sawtooth', dur: 0.9, vol: 0.18, delay: 0.08, attack: 0.05 });
        this.noise({ dur: 0.7, vol: 0.2, type: 'lowpass', freq: 400, freqEnd: 120, q: 1 });
        break;
      case 'bossWarn':
        this.tone({ freq: 98, type: 'sawtooth', dur: 0.5, vol: 0.1, attack: 0.05 });
        this.tone({ freq: 98, type: 'sawtooth', dur: 0.7, vol: 0.12, delay: 0.55, attack: 0.05 });
        this.tone({ freq: 130, type: 'sawtooth', dur: 0.7, vol: 0.08, delay: 0.55, attack: 0.05 });
        break;
      case 'slam':
        this.noise({ dur: 0.5, vol: 0.45, type: 'lowpass', freq: 500, freqEnd: 60, q: 0.8 });
        this.tone({ freq: 85, freqEnd: 30, type: 'sine', dur: 0.55, vol: 0.42 });
        break;
      case 'slamWarn':
        this.tone({ freq: 160, freqEnd: 260, type: 'sawtooth', dur: 0.45, vol: 0.05, attack: 0.1 });
        break;
      case 'charge':
        this.noise({ dur: 0.5, vol: 0.3, type: 'bandpass', freq: 260, freqEnd: 1500, q: 1.4 });
        this.tone({ freq: 110, freqEnd: 260, type: 'sawtooth', dur: 0.45, vol: 0.08 });
        break;
      case 'nova':
        this.tone({ freq: 170, freqEnd: 880, type: 'sine', dur: 0.4, vol: 0.12 });
        this.noise({ dur: 0.45, vol: 0.14, type: 'bandpass', freq: 600, freqEnd: 3200, q: 1.2 });
        break;
      case 'zone':
        this.tone({ freq: 520, freqEnd: 300, type: 'sine', dur: 0.18, vol: 0.05 });
        break;
      case 'zoneBoom':
        this.noise({ dur: 0.32, vol: 0.26, type: 'lowpass', freq: 700, freqEnd: 90, q: 0.8 });
        this.tone({ freq: 95, freqEnd: 38, type: 'sine', dur: 0.34, vol: 0.22 });
        break;
      case 'bossDeath':
        this.noise({ dur: 1.3, vol: 0.5, type: 'lowpass', freq: 900, freqEnd: 50, q: 0.8 });
        this.tone({ freq: 110, freqEnd: 28, type: 'sawtooth', dur: 1.4, vol: 0.25 });
        this.arpeggio([392, 523, 659, 784], 0.12, { type: 'triangle', dur: 0.5, vol: 0.12 });
        break;
      case 'victory':
        this.arpeggio([523, 659, 784, 1047, 1319, 1568], 0.13, { type: 'triangle', dur: 0.5, vol: 0.14 });
        this.tone({ freq: 261, type: 'sine', dur: 1.6, vol: 0.1, attack: 0.2 });
        this.tone({ freq: 392, type: 'sine', dur: 1.6, vol: 0.08, attack: 0.2 });
        break;
      case 'chaosWarn':
        this.tone({ freq: 310, freqEnd: 620, type: 'triangle', dur: 0.35, vol: 0.1, attack: 0.04 });
        this.tone({ freq: 155, freqEnd: 310, type: 'sine', dur: 0.45, vol: 0.08, delay: 0.08 });
        break;
      case 'chaosEvent':
        this.arpeggio([262, 392, 523, 784], 0.085, { type: 'triangle', dur: 0.35, vol: 0.12 });
        this.noise({ dur: 0.55, vol: 0.16, type: 'bandpass', freq: 500, freqEnd: 3400, q: 1.1 });
        break;
      case 'chaosEnd':
        this.arpeggio([784, 523, 392, 262], 0.095, { type: 'sine', dur: 0.32, vol: 0.09 });
        this.noise({ dur: 0.4, vol: 0.08, type: 'highpass', freq: 2200, freqEnd: 400 });
        break;
      case 'defeat':
        this.arpeggio([330, 262, 196, 147], 0.2, { type: 'sawtooth', dur: 0.5, vol: 0.09 });
        this.tone({ freq: 73, type: 'sine', dur: 1.2, vol: 0.2, attack: 0.1 });
        break;
      default:
        break;
    }
  }
}
