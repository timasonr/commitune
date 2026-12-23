// Sound: voices, master chain and a look-ahead sequencer on the AudioContext clock.

// Rows top to bottom, Sunday to Saturday: D5 C5 A4 G4 E4 D4 C4 (C major pentatonic).
const ROW_FREQ = [587.33, 523.25, 440.0, 392.0, 329.63, 293.66, 261.63];
// Bass every 4 columns, cycling A2 F2 C3 G2.
const BASS_FREQ = [110.0, 87.31, 130.81, 98.0];
const LEVEL_GAIN = [0, 0.25, 0.45, 0.7, 1.0];

const LOOKAHEAD = 0.12; // seconds of audio scheduled ahead while visible
const LOOKAHEAD_HIDDEN = 1.5; // background tabs throttle timers to ~1 s
const TICK_MS = 25;

export const SOUNDS = ['keys', 'chip', 'bells'];

// Each voice: partials [type, ratio, gain, decayScale], envelope and per-note peak.
const VOICES = {
  keys: {
    peak: 0.2,
    attack: 0.008,
    decay: 0.9,
    partials: [
      ['triangle', 1, 1, 1],
      ['sine', 2, 0.18, 0.6],
    ],
    filter: 2600,
    bass: { type: 'triangle', peak: 0.32, filter: 900 },
  },
  chip: {
    peak: 0.085,
    attack: 0.004,
    decay: 0.22,
    partials: [['square', 1, 1, 1]],
    filter: 3800,
    bass: { type: 'square', peak: 0.13, filter: 700 },
  },
  bells: {
    peak: 0.16,
    attack: 0.003,
    decay: 1.6,
    partials: [
      ['sine', 1, 1, 1],
      ['sine', 2.76, 0.28, 0.45],
      ['sine', 5.4, 0.1, 0.2],
    ],
    filter: 7000,
    bass: { type: 'sine', peak: 0.42, filter: 1200 },
  },
};

export class Engine {
  constructor() {
    this.ctx = null;
    this.sound = 'keys';
    this.bpm = 120;
    this.loop = true;
    this.weeks = [];
    this.playing = false;
    this.events = []; // [{ time, col }] steps scheduled but not yet shown; col -1 = end
    this._timer = null;
  }

  /** Create or resume the AudioContext. Call from a user gesture. */
  ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      const ctx = new Ctx({ latencyHint: 'interactive' });
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 10;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      const master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(comp).connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.bus = this._newBus();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    return true;
  }

  get stepDur() {
    return 30 / this.bpm; // eighth note
  }

  /** Audio clock adjusted for output latency, for visuals. */
  visualTime() {
    if (!this.ctx) return 0;
    return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0);
  }

  _newBus() {
    const g = this.ctx.createGain();
    g.connect(this.master);
    return g;
  }

  /** Fade out everything already scheduled on the sequencer bus. */
  _dropBus(fade = 0.04) {
    const old = this.bus;
    const t = this.ctx.currentTime;
    old.gain.cancelScheduledValues(t);
    old.gain.setValueAtTime(old.gain.value, t);
    old.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => old.disconnect(), (fade + 0.1) * 1000);
    this.bus = this._newBus();
  }

  _tone(dest, t, freq, gain, voice) {
    const ctx = this.ctx;
    const v = VOICES[voice];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = v.filter;
    filter.connect(dest);
    // Partials are listed longest first; the first one owns the filter's lifetime.
    v.partials.forEach(([type, ratio, pg, decayScale], i) => {
      const peak = v.peak * gain * pg;
      const decay = v.decay * decayScale;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * ratio;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(peak, t + v.attack);
      env.gain.exponentialRampToValueAtTime(Math.max(peak * 0.001, 1e-5), t + v.attack + decay);
      env.gain.linearRampToValueAtTime(0, t + v.attack + decay + 0.02);
      osc.connect(env).connect(filter);
      osc.start(t);
      osc.stop(t + v.attack + decay + 0.05);
      if (i === 0) osc.onended = () => filter.disconnect();
    });
  }

  _bass(dest, t, freq, gain, dur, voice) {
    const ctx = this.ctx;
    const b = VOICES[voice].bass;
    const peak = b.peak * gain;
    const osc = ctx.createOscillator();
    osc.type = b.type;
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = b.filter;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.02);
    env.gain.setTargetAtTime(peak * 0.6, t + 0.02, dur * 0.3);
    env.gain.setTargetAtTime(0, t + dur * 0.85, dur * 0.12);
    osc.connect(filter).connect(env).connect(dest);
    osc.start(t);
    osc.stop(t + dur * 1.6);
    osc.onended = () => env.disconnect();
  }

  /** Play a single day's note right now (grid click). */
  playNote(row, level) {
    if (!this.ensure()) return;
    const gain = LEVEL_GAIN[level] || 0.25;
    this._tone(this.master, this.ctx.currentTime + 0.005, ROW_FREQ[row], gain, this.sound);
  }

  _scheduleStep(col, t) {
    const week = this.weeks[col];
    const voice = this.sound;
    week.forEach((cell, row) => {
      if (cell && cell.level > 0) this._tone(this.bus, t, ROW_FREQ[row], LEVEL_GAIN[cell.level], voice);
    });
    if (col % 4 === 0) {
      let sum = 0;
      for (let c = col; c < Math.min(col + 4, this.weeks.length); c++) {
        for (const cell of this.weeks[c]) if (cell) sum += cell.level;
      }
      if (sum > 0) {
        const density = Math.min(1, sum / 56); // 56 = 4 weeks at level 2 on every day
        const gain = 0.35 + 0.65 * Math.sqrt(density);
        const span = Math.min(4, this.weeks.length - col);
        this._bass(this.bus, t, BASS_FREQ[(col / 4) % 4], gain, span * this.stepDur, voice);
      }
    }
    this.events.push({ time: t, col });
  }

  _tick() {
    const ctx = this.ctx;
    const ahead = document.hidden ? LOOKAHEAD_HIDDEN : LOOKAHEAD;
    // If the timer stalled, skip forward rather than burst a backlog of notes.
    if (this.nextTime < ctx.currentTime - 0.05) this.nextTime = ctx.currentTime + 0.02;
    while (this.playing && this.nextTime < ctx.currentTime + ahead) {
      if (this.nextCol >= this.weeks.length) {
        if (this.loop) {
          this.nextCol = 0;
        } else {
          this.events.push({ time: this.nextTime, col: -1 });
          this.playing = false;
          clearInterval(this._timer);
          this._timer = null;
          return;
        }
      }
      this._scheduleStep(this.nextCol, this.nextTime);
      this.nextTime += this.stepDur;
      this.nextCol += 1;
    }
  }

  start(weeks, fromCol = 0) {
    if (!this.ensure()) return false;
    this.stop(0.02);
    this.weeks = weeks;
    this.playing = true;
    this.nextCol = Math.max(0, Math.min(fromCol, weeks.length - 1));
    this.nextTime = this.ctx.currentTime + 0.06;
    this._tick();
    this._timer = setInterval(() => this._tick(), TICK_MS);
    return true;
  }

  /** Jump to a column while playing. */
  seek(col) {
    if (!this.playing) return;
    this._dropBus(0.03);
    this.events = [];
    this.nextCol = Math.max(0, Math.min(col, this.weeks.length - 1));
    this.nextTime = this.ctx.currentTime + 0.04;
    this._tick();
  }

  stop(fade = 0.12) {
    this.playing = false;
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this.events = [];
    if (this.ctx) this._dropBus(fade);
  }

  /** Steps whose time has come on the audio clock (for visuals). */
  due() {
    const now = this.visualTime();
    let n = 0;
    while (n < this.events.length && this.events[n].time <= now) n++;
    return n ? this.events.splice(0, n) : [];
  }
}
