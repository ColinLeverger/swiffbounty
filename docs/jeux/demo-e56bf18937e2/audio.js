// Music bed + beat clock + procedural sound effects (WebAudio).
import { BPM, BEAT_OFFSET } from './config.js';
import { musicFilter } from './musicfilter.js';

const PERIOD = 60 / BPM;

export class Audio {
  constructor(musicUrl) {
    this.el = new window.Audio();
    this.el.src = musicUrl; this.el.loop = true; this.el.preload = 'auto'; this.el.volume = 0.75;
    this.ctx = null; this.muted = false; this.virtual = 0; this.lastEl = -1; this.forceVirtual = false;
  }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; this.master.connect(this.ctx.destination);
        // the music goes through the graph so it can open up with the streak; volume lives in the graph now
        try { this.music = musicFilter(this.ctx, this.el, { volume: 0.75 }); this.el.volume = 1; this.music.mute(this.muted); } catch (e) { console.warn('music filter off:', e.message); }
      }
    }
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
  }
  play() { this.el.muted = this.muted; if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return this.el.play().catch(() => {}); }
  pause() { this.el.pause(); }
  setMuted(m) { this.muted = m; this.el.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; this.music?.mute(m); }
  // 0 = muffled music, 1 = full band (streak)
  setOpen(k) { this.music?.set(k); }
  filterHz() { return this.music ? this.music.filter.frequency.value : 0; }

  // Song time drives the beat. When the track is not actually playing
  // (blocked autoplay, headless tests) a virtual clock runs at the same tempo.
  tick(dt) {
    const playing = !this.forceVirtual && !this.el.paused && this.el.readyState >= 2;
    if (playing) {
      const t = this.el.currentTime;
      // currentTime can be coarse: advance smoothly, resync when it drifts
      this.virtual += dt;
      if (Math.abs(this.virtual - t) > 0.05 || t < this.lastEl) this.virtual = t;
      this.lastEl = t;
    } else this.virtual += dt;
    return this.virtual;
  }
  get beat() { return (this.virtual - BEAT_OFFSET) / PERIOD; }
  // seconds to the nearest beat (signed)
  offBeat() { const b = this.beat; return (b - Math.round(b)) * PERIOD; }

  // ---- procedural SFX ----
  _noise(dur, f0, f1, vol, type = 'lowpass', delay = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, n = (c.sampleRate * dur) | 0, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = c.createBufferSource(); s.buffer = b;
    const f = c.createBiquadFilter(); f.type = type; const t = c.currentTime + delay;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t);
  }
  _tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  swoosh() { this._noise(0.28, 500, 3500, 0.3, 'bandpass'); }
  hammer() { // metal clang + thud
    this._tone('square', 880, 420, 0.12, 0.12); this._tone('triangle', 1320, 900, 0.25, 0.08);
    this._tone('sine', 140, 50, 0.18, 0.5); this._noise(0.08, 4000, 800, 0.25, 'highpass');
  }
  boom(big) {
    this._tone('sine', big ? 90 : 120, 28, big ? 1.4 : 0.7, big ? 0.9 : 0.7);
    this._noise(big ? 1.6 : 0.9, big ? 1000 : 1500, 40, big ? 1 : 0.7);
    this._noise(0.25, 6000, 1200, 0.25, 'highpass');
    if (big) this._noise(2.2, 300, 30, 0.6, 'lowpass', 0.15);
  }
  thud() { this._tone('sine', 110, 45, 0.2, 0.4); this._noise(0.2, 700, 100, 0.3); }
  block() { this._tone('square', 300, 180, 0.15, 0.1); this._noise(0.3, 2500, 300, 0.5, 'bandpass'); this.boom(false); }
  siren(dur = 1.6) { // two-tone French "pin-pon"
    if (!this.ctx || this.muted) return;
    for (let i = 0; i < Math.round(dur / 0.4); i++) { const f = i % 2 ? 588 : 440; this._tone('sawtooth', f, f * 0.999, 0.38, 0.06, i * 0.4); this._tone('square', f / 2, f / 2, 0.38, 0.03, i * 0.4); }
  }
  tick2() { this._tone('sine', 1760, 1700, 0.05, 0.08); }
  onBeat() { this._tone('triangle', 1320, 1980, 0.18, 0.12); this._tone('sine', 2640, 2600, 0.12, 0.06, 0.05); }
}
