// Music bed + beat clock + procedural sound effects (WebAudio).
import { BPM, BEAT_OFFSET } from './config.js?v=c5ad442da2';
import { musicFilter } from './musicfilter.js?v=c5ad442da2';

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
  pause() { this.el.pause(); if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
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
  // mode amour: a soft thump and a little chime instead of an explosion
  pop(big) {
    this._tone('sine', big ? 160 : 220, 60, big ? 0.6 : 0.3, 0.6);
    this._noise(big ? 0.5 : 0.25, 2500, 400, 0.25, 'bandpass');
    [1047, 1319, 1568].forEach((f, i) => this._tone('triangle', f, f * 1.01, 0.35, big ? 0.1 : 0.07, 0.04 + i * 0.06));
  }
  swat() { this._noise(0.2, 2500, 600, 0.35, 'bandpass'); this._tone('square', 660, 990, 0.12, 0.06); }
  ouch() { this._noise(0.4, 500, 80, 0.6); this._tone('sine', 180, 70, 0.3, 0.4); }
  chop() { this._noise(0.09, 260, 90, 0.22); }
  // the boss charges his super attack: a rising growl over `dur` seconds
  charge(dur) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(420, t + dur);
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + dur * 0.2); g.gain.setValueAtTime(0.07, t + dur * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur);
    this.charging = { o, g };
  }
  stopCharge() { if (!this.charging) return; try { const t = this.ctx.currentTime; this.charging.g.gain.cancelScheduledValues(t); this.charging.g.gain.setTargetAtTime(0, t, 0.03); this.charging.o.stop(t + 0.2); } catch (_) { /* already stopped */ } this.charging = null; }
  moo() { this._voice('sawtooth', 125, 92, 1.2, 0.09, 520); }
  cluck() { for (let i = 0; i < 3; i++) this._voice('square', 720 + i * 90, 480, 0.07, 0.025, 2200, i * 0.13); }
  _voice(type, f0, f1, dur, vol, cut, at = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), v = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    f.type = 'lowpass'; f.frequency.value = cut;
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + dur * 0.2); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(v); v.connect(this.master); o.start(t); o.stop(t + dur);
  }
  // the passing police car: a continuous two-tone siren, loudness I (0-1),
  // pitch shifted by its speed toward (-) or away from (+) the listener (doppler)
  carSiren(I, vz, T) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.sir) {
      const o = c.createOscillator(), f = c.createBiquadFilter(), v = c.createGain();
      o.type = 'triangle'; f.type = 'lowpass'; f.frequency.value = 1100; v.gain.value = 0;
      o.connect(f); f.connect(v); v.connect(this.master); o.start();
      this.sir = { o, f, v };
    }
    const t = c.currentTime, dop = 1 / (1 + Math.max(-0.25, Math.min(0.25, vz / 120)));
    this.sir.o.frequency.setTargetAtTime((Math.sin(T * 3.6) > 0 ? 740 : 555) * dop, t, 0.05);
    this.sir.f.frequency.setTargetAtTime(500 + 1300 * I, t, 0.2);
    this.sir.v.gain.setTargetAtTime(this.muted ? 0 : I * I * 0.045, t, 0.1);
  }
  onBeat() { this._tone('triangle', 1320, 1980, 0.18, 0.12); this._tone('sine', 2640, 2600, 0.12, 0.06, 0.05); }
}
