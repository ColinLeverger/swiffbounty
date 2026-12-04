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
  avatar: 'assets/avatar.bin.gz',
  logo: 'assets/logo.png',
};

// Beat grid of the music, measured once offline with tools/beat-detect.py
// (spectral-flux onsets + autocorrelation, refined on an exact comb, then the
// sample attack). Placeholder run-the-track.mp3: 94.67 BPM (comb sweep
// 93.5-96.5 in 0.01 steps peaks at 94.67, 5.0x mean onset), first beat 0.406 s.
// Release track police-wont-stop-me.mp3 (kept out of git): 138.00 BPM, 0.487 s.
export const BPM = 94.67;
export const BEAT_OFFSET = 0.406;
export const BEAT_WINDOW = 0.11; // seconds either side of a beat that count as ON BEAT

export const PALETTE = {
  red: 0xf04a23,
  yellow: 0xf9e93b,
  gold: 0xffc50a,
  green: 0x6a8435,
};

// Gameplay. No dead time: the next shot is ready while up to 2 are in the air,
// so a shot takes ~2.5-3 s. Four acts: the wall down to half, the helicopter
// cameras, the rest of the wall, then the boss. Ammo is also life: won (cameras,
// wall down, swatted items) and lost (items that land, the super attack).
// Balance figures from the simulated players are in GAMES.md.
export const RULES = {
  grenades: 24, // starting ammo
  wallHp: 100,
  heliAt: 50, // wall HP where the helicopter comes (act 2)
  heliBonus: 6, // ammo for the 3 surveillance cameras
  breakBonus: 24, // ammo when the wall falls and the boss comes
  boss: { hp: 140, spot: 11, comboStep: 1.5, comboMax: 5, body: 3, swat: 2, land: 1, steal: 4, cancel: 500 },
  wordHits: 4, // hits needed to destroy one graffiti word
  wordDamage: 2.8, // first word hit
  comboStep: 1, // + per consecutive word hit
  comboMax: 2,
  critBonus: 1.5, // impact inside the glowing marker
  critRadius: 1.15,
  wallDamage: 2, // plain wall hit: small but it adds up, and keeps the combo
  onBeatDamage: 0.5, // per on-beat lock
  streakDamage: 1, // per streak level above x1 (x2 after 2 on-beat locks in a row, x3 after 4)
  copsAt: [75, 30], // wall HP thresholds where a riot cop joins (acts 1 and 3)
  swayAt: 50, // markers start to move
  fastAt: 40, // meters go faster
  // meter half-cycle, in beats: first two shots slow, then normal, then fast
  sweepBeats: { learn: 4, normal: 4, fast: 3 },
};

export const STORAGE_KEY = 'pwsm-record';
