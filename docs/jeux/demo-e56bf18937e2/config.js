// Police Won't Stop Me: game configuration. Edit values here, not in the code.

// DEMO build: unlisted, noindex, placeholder music. Release-day checklist in GAMES.md.
export const DEMO = true;

// Pre-save link of the release. Empty = the pre-save buttons are hidden (demo).
export const PRESAVE_URL = '';

export const TITLE = "Police Won't Stop Me";
export const SITE_URL = '../../';
// Shared link = this page's own URL, so the demo shares the demo and the release shares the release.
export const SHARE_URL = new URL('./', location.href).href;

export const ASSETS = {
  // PLACEHOLDER: an already-published site track. The release track is never committed before release day.
  music: '../../assets/audio/run-the-track.mp3',
  avatar: 'assets/avatar.bin.gz?v=c5ad442da2',
  logo: 'assets/logo.png?v=c5ad442da2',
};

// Beat grid of the music, measured once offline with tools/beat-detect.py
// (spectral-flux onsets + autocorrelation, refined on an exact comb, then the
// sample attack). Placeholder run-the-track.mp3: 94.67 BPM (comb sweep
// 93.5-96.5 in 0.01 steps peaks at 94.67, 5.0x mean onset), first beat 0.406 s.
// Release track police-wont-stop-me.mp3 (kept out of git): 138.00 BPM, 0.487 s.
export const BPM = 94.67;
export const BEAT_OFFSET = 0.406;

export const PALETTE = {
  red: 0xf04a23,
  yellow: 0xf9e93b,
  gold: 0xffc50a,
  green: 0x6a8435,
};

// Gameplay. Two ways to aim, same rules: Normal (default), a laser sweeps sideways
// and a tap locks the direction, then a gauge sweeps the height and a tap throws;
// Simple, one tap throws toward the tapped point. Up to 2 shots in the air.
// Four acts: the wall down to half, the helicopter cameras (drones on level 2),
// the rest of the wall, then the boss in 3 phases. Ammo is also life: won
// (cameras, wall down, swatted items) and lost (items that land, the super attack).
// RULES is the default difficulty (short and forgiving, the game promotes a song).
// HARD is merged over it for "Difficile", which is off (see DIFFS). Wall thresholds
// (heliAt, copsAt, swayAt) are fractions of wallHp. Balance figures in GAMES.md.
export const RULES = {
  grenades: 30, // starting ammo
  wallHp: 100,
  heliAt: 0.5, // wall share left when the helicopter comes (act 2)
  heliBonus: 6, // ammo for the 3 surveillance cameras
  breakBonus: 14, // ammo when the wall falls and the boss comes
  beatWindow: 0.11, // seconds either side of a beat that count as ON BEAT (a lock or a Simple throw)
  drift: 1.5, // Simple: off-beat drift at the worst timing (world units, seeded direction)
  sweepBeats: { normal: 4, fast: 3 }, // Normal: meter half-cycle in beats (then near the end)
  fastAt: 0.4, // Normal: meters go faster below this share of the wall's (or the boss's) HP
  boss: {
    hp: 85, spot: 11, comboStep: 1.5, comboMax: 5, body: 3, crit: 4, critRadius: 0.55,
    swat: 2, land: 1, steal: 4, cancel: 500,
    phases: [2 / 3, 1 / 3], // HP shares where he loses one luxury item for good
    itemDur: [3.6, 3.1], throwGap: [4.4, 3.4], // item flight time and gap, before / after half HP
    chargeFirst: 13, chargeEvery: 16,
  },
  wordHits: 7, // hits needed to destroy one graffiti word
  wordDamage: 1.8, // first word hit
  comboStep: 1, // + per consecutive word hit
  comboMax: 2,
  critBonus: 1.5, // impact inside the glowing marker
  critRadius: 1.15,
  wallDamage: 2, // plain wall hit: small but it adds up, and keeps the combo
  onBeatDamage: 0.5, // a shot thrown on the beat
  streakDamage: 1, // per streak level above x1 (x2 after 2 on-beat shots in a row, x3 after 4)
  copsAt: [0.75, 0.3], // wall shares where a riot cop joins (acts 1 and 3)
  swayAt: 0.5, // markers start to move
  // level 2 "La campagne": one new rule per act
  country: { wind: 1.3, windRate: 0.22, droneSpeed: 0.8, droneSize: 0.95, cowSpeed: 1.1 },
  l2: { grenades: 8, heliBonus: 4 }, // extra ammo on level 2: wind and drones cost shots
};
export const HARD = {
  grenades: 50, wallHp: 240, breakBonus: 12, beatWindow: 0.08, drift: 2.2, wordHits: 18, wordDamage: 1.4, comboMax: 1.5,
  l2: { grenades: 0, heliBonus: 0 },
  boss: { hp: 140, itemDur: [3.1, 2.6], throwGap: [3.7, 2.8], chargeFirst: 11, chargeEvery: 14 },
  country: { wind: 2.8, windRate: 0.3, droneSpeed: 1.45, droneSize: 0.65, cowSpeed: 1.4 },
};
// Normal: the two meters; Simple: tap where you throw (same RULES). "Difficile 🔥" (the
// meters with HARD) is hidden: add 'hard' here to bring back its button and its links.
export const DIFFS = ['simple', 'normal'];
// RULES with HARD merged over it (one level of nesting)
export function rulesFor(diff) {
  if (diff !== 'hard') return RULES;
  const r = { ...RULES };
  for (const [k, v] of Object.entries(HARD)) r[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...RULES[k], ...v } : v;
  return r;
}

export const STORAGE_KEY = 'pwsm-record';
