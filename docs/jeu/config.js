// Police Won't Stop Me: game configuration. Edit values here, not in the code.

// TODO(pre-save): replace with the real pre-save link of the release once it exists.
export const PRESAVE_URL = 'https://example.com/PRESAVE-URL-A-REMPLACER';

export const TITLE = "Police Won't Stop Me";
export const SITE_URL = '../';
export const SHARE_URL = 'https://swiffbounty.com/jeu/'; // where the game will live once linked from the site

export const ASSETS = {
  music: '../assets/audio/police-wont-stop-me.mp3',
  avatar: 'assets/avatar.bin.gz',
  logo: 'assets/logo.png',
};

// Beat grid of the track, measured once offline with tools/beat-detect.py
// (spectral-flux onsets + autocorrelation, refined on an exact comb, then
// the sample attack): 138.00 BPM, first beat at 0.487 s.
export const BPM = 138;
export const BEAT_OFFSET = 0.487;
export const BEAT_WINDOW = 0.11; // seconds either side of a beat that count as ON BEAT

export const PALETTE = {
  red: 0xf04a23,
  yellow: 0xf9e93b,
  gold: 0xffc50a,
  green: 0x6a8435,
};

// Gameplay (ported from V1, tuned for words-as-targets).
export const RULES = {
  grenades: 15,
  wallHp: 100,
  wordHits: 2, // hits needed to destroy one graffiti word
  wordDamage: 11, // first word hit
  comboStep: 2, // + per consecutive word hit
  comboMax: 6,
  critBonus: 5, // impact inside the glowing marker
  critRadius: 1.15,
  wallDamage: 6, // plain wall hit: small but it adds up, and keeps the combo
  onBeatDamage: 2, // per on-beat tap
  copsAt: [66, 33], // wall HP thresholds where a riot cop joins
  swayAt: 50, // markers start to move
  fastAt: 40, // meters go faster
  // meter half-cycle, in beats: first two shots slow, then normal, then fast
  sweepBeats: { learn: 4, normal: 3, fast: 2 },
};

export const STORAGE_KEY = 'pwsm-record';
