#!/usr/bin/env python3
"""Offline BPM + first-beat detection for the game track (run once, result is
hardcoded in docs/jeu/config.js).

Usage:
    ffmpeg -i docs/assets/audio/police-wont-stop-me.mp3 -ac 1 -ar 22050 -f f32le /tmp/track.f32
    python3 tools/beat-detect.py /tmp/track.f32

Method: spectral-flux onset envelope (512-sample hop, log-magnitude STFT,
half-wave rectified), tempo = autocorrelation peak of that envelope in the
70-180 BPM range (refined with parabolic interpolation), then the beat phase
= the offset that maximises the summed onset strength on a comb of beats at
that tempo. Needs numpy only.
"""
import sys

import numpy as np

SR = 22050
HOP = 512
WIN = 2048


def onset_envelope(x):
    n = 1 + (len(x) - WIN) // HOP
    idx = np.arange(WIN)[None, :] + HOP * np.arange(n)[:, None]
    frames = x[idx] * np.hanning(WIN)[None, :]
    mag = np.log1p(100 * np.abs(np.fft.rfft(frames, axis=1)))
    flux = np.maximum(0, np.diff(mag, axis=0)).sum(axis=1)
    flux = np.concatenate([[0], flux])
    flux -= np.convolve(flux, np.ones(16) / 16, mode="same")  # remove slow trend
    return np.maximum(flux, 0)


def tempo(env, fps):
    env = env - env.mean()
    ac = np.correlate(env, env, mode="full")[len(env) - 1:]
    lo, hi = int(fps * 60 / 180), int(fps * 60 / 70)
    lag = lo + int(np.argmax(ac[lo:hi]))
    a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
    frac = 0.5 * (a - c) / (a - 2 * b + c)
    return 60 * fps / (lag + frac), ac, lo, hi


def phase(env, fps, bpm):
    period = 60 * fps / bpm
    best, best_off = -1, 0.0
    for off in np.arange(0, period, 0.05):
        pos = np.arange(off, len(env) - 1, period)
        s = np.interp(pos, np.arange(len(env)), env).sum()
        if s > best:
            best, best_off = s, off
    return best_off / fps


def comb_refine(env, fps, bpm, span=0.2, step=0.01):
    """Productions made in a DAW sit on an exact grid: sweep the tempo finely
    and keep the one whose beat comb collects the most onset energy."""
    best = (-1, bpm, 0.0)
    for b in np.arange(round(bpm) - span * 5, round(bpm) + span * 5 + 1e-9, step):
        period = 60 * fps / b
        for off in np.arange(0, period, 0.1):
            pos = np.arange(off, len(env) - 1, period)
            s = np.interp(pos, np.arange(len(env)), env).mean()
            if s > best[0]:
                best = (s, b, off / fps)
    return best[1], best[2], best[0] / env.mean()


def attack_offset(x, bpm, off, beats=32):
    """The STFT onset time is early by part of a window: find the true sample
    attack (steepest 5 ms RMS rise) near each of the first beats, average the
    phase."""
    w = int(0.005 * SR)
    e = np.sqrt(np.convolve(x * x, np.ones(w) / w, mode="same"))
    period = 60 / bpm
    ph = []
    for k in range(beats):
        t0 = off + k * period
        a, b = int((t0 - 0.03) * SR), int((t0 + 0.12) * SR)
        i = int(np.argmax(np.diff(e[a:b])))
        ph.append((a + i) / SR - k * period)
    ph = np.array(ph)
    med = np.median(ph)
    return float(ph[np.abs(ph - med) < 0.03].mean())


def main():
    x = np.fromfile(sys.argv[1], dtype=np.float32)
    env = onset_envelope(x)
    fps = SR / HOP
    bpm, ac, lo, hi = tempo(env, fps)
    # report the runner-up peaks too, to see half/double-tempo ambiguity
    top = sorted(range(lo, hi), key=lambda i: -ac[i])[:5]
    print("autocorr top lags (BPM):", [round(60 * fps / i, 2) for i in top])
    off = phase(env, fps, bpm)
    print(f"autocorr BPM {bpm:.2f}  comb phase {off:.3f} s")
    bpm, off, gain = comb_refine(env, fps, bpm)
    print(f"comb-refined BPM {bpm:.2f} (comb gain {gain:.1f}x mean onset)  phase {off:.3f} s")
    first = attack_offset(x, bpm, off)
    print(f"RESULT  BPM {bpm:.2f}  first beat {first:.3f} s  period {60 / bpm:.4f} s")
    # stability: estimate on each half of the track
    h = len(env) // 2
    print("BPM first half %.2f, second half %.2f" % (tempo(env[:h], fps)[0], tempo(env[h:], fps)[0]))


if __name__ == "__main__":
    main()
