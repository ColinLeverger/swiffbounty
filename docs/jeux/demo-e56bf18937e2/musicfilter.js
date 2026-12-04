// Generic: route an <audio> element through a low-pass filter + gain so the
// music can "open up" (0 = muffled, 1 = full band). Create it once, inside a
// user gesture, after the AudioContext exists (iOS needs both).
export function musicFilter(ctx, el, { closedHz = 800, openHz = 18000, closedGain = 0.82, volume = 0.75 } = {}) {
  const src = ctx.createMediaElementSource(el);
  const lp = ctx.createBiquadFilter(), g = ctx.createGain();
  lp.type = 'lowpass'; lp.Q.value = 0.9; lp.frequency.value = closedHz; g.gain.value = volume * closedGain;
  src.connect(lp); lp.connect(g); g.connect(ctx.destination);
  let open = 0, muted = false;
  const apply = (tc) => {
    const t = ctx.currentTime;
    lp.frequency.setTargetAtTime(closedHz * Math.pow(openHz / closedHz, open), t, tc);
    g.gain.setTargetAtTime(muted ? 0 : volume * (closedGain + (1 - closedGain) * open), t, tc);
  };
  return {
    filter: lp, gain: g,
    // smooth ramp to the new openness (seconds = time constant)
    set(k, tc = 0.25) { open = Math.min(1, Math.max(0, k)); apply(tc); },
    mute(m) { muted = m; apply(0.02); },
  };
}
