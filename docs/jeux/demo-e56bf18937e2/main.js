// Wiring: game loop, input (tap where you throw, tap to swat), screens, mode,
// level and difficulty (aim) choice, end-screen actions, test hooks.
import { Game } from './game.js?v=c5ad442da2';
import { Audio } from './audio.js?v=c5ad442da2';
import { Hud, shareImage, share, fr } from './hud.js?v=c5ad442da2';
import { TITLE, SHARE_URL, STORAGE_KEY, DIFFS } from './config.js?v=c5ad442da2';
import { THEME_IDS } from './theme.js?v=c5ad442da2';
import { readChallenge, challengeUrl, cleanName, cleanLevel, cleanDiff, NAME_MAX } from './challenge.js?v=c5ad442da2';
import { pref } from './prefs.js?v=c5ad442da2';
import { toScreen } from './pick.js?v=c5ad442da2';
import { today } from './seed.js?v=c5ad442da2';

const $ = (id) => document.getElementById(id);
const pts = (n) => n.toLocaleString('fr-FR');
const longDate = (d) => { const [y, m, j] = d.split('-').map(Number); return new Date(y, m - 1, j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
const namePref = pref(STORAGE_KEY + '-name', '');
const modePref = pref(STORAGE_KEY + '-mode', 'grenade', THEME_IDS);
const levelPref = pref(STORAGE_KEY + '-level', '1', ['1', '2']);
const unlockPref = pref(STORAGE_KEY + '-n2', '', ['1']); // level 2 opens after winning level 1 once
const diffPref = pref(STORAGE_KEY + '-diff', 'normal', DIFFS); // Simple / Normal (meters), never locked
// how to play, per difficulty (the start screen)
const HOWTO = {
  simple: '<b>Touche là où tu lances.</b> Pile sur le temps, ça part droit et la série monte jusqu’à <b>×3</b>. Contre le patron, <b>touche ses objets</b> en vol.',
  normal: '<b>1<sup>er</sup> toucher</b> : la direction. <b>2<sup>e</sup></b> : la hauteur. Tape sur le temps : la série monte jusqu’à <b>×3</b>. Contre le patron, <b>touche ses objets</b> en vol.',
};

export async function start(assets) {
  const audio = new Audio(assets.musicUrl);
  const hud = new Hud();
  const game = new Game($('c'), assets, audio, hud);
  for (const img of document.querySelectorAll('img.logo')) img.src = assets.logo.src;

  // daily wall, or the wall (and level) of the challenge link (even another day's)
  const q = new URLSearchParams(location.search);
  const ch = readChallenge(location.search), day = today();
  if (q.get('niveau') === '2') unlockPref.set('1'); // test link: opens level 2
  game.seed = ch ? ch.date : day;
  $('daily').textContent = fr(game.seed === day ? `Mur du jour : ${longDate(day)}` : `Mur du ${longDate(game.seed)}`);
  if (ch && ch.score) {
    $('chal').textContent = `Bats les ${pts(ch.score)} ${ch.name ? 'de ' + ch.name : 'd’un ami'}`;
    $('chal').hidden = false;
  }
  let myName = cleanName(namePref.get());
  $('name').maxLength = NAME_MAX; $('name').value = myName;
  $('name').addEventListener('change', () => {
    myName = cleanName($('name').value); $('name').value = myName;
    namePref.set(myName);
  });

  // mode and level: remembered, chosen on the start screen (mode also on the end screen)
  const unlocked = () => unlockPref.get() === '1';
  let level = ch && ch.level > 1 || q.get('niveau') === '2' ? 2 : cleanLevel(levelPref.get());
  if (level === 2 && !unlocked() && !(ch && ch.level === 2)) level = 1;
  const applyMode = (id) => {
    modePref.set(id); game.setTheme(id); hud.theme(game.theme);
    $('pitch').textContent = fr(game.theme.pitch);
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === id));
  };
  const applyLevel = (n) => {
    level = n; levelPref.set(n); game.setLevel(n);
    for (const b of document.querySelectorAll('[data-level]')) {
      const L = +b.dataset.level, locked = L === 2 && !unlocked() && !(ch && ch.level === 2);
      b.disabled = locked; b.setAttribute('aria-pressed', String(L === n));
      b.textContent = L === 1 ? '1 · La ville' : locked ? '2 · La campagne 🔒' : '2 · La campagne';
      b.title = locked ? 'Gagne le niveau 1 pour l’ouvrir' : '';
    }
  };
  // difficulty: a challenge link plays the friend's difficulty (one that is switched off plays Normal)
  const applyDiff = (d) => {
    d = cleanDiff(d); if (!DIFFS.includes(d)) d = 'normal';
    diffPref.set(d); game.setDiff(d);
    $('howto').innerHTML = HOWTO[d] || HOWTO.normal;
    for (const b of document.querySelectorAll('[data-diff]')) { b.hidden = !DIFFS.includes(b.dataset.diff); b.setAttribute('aria-pressed', String(b.dataset.diff === d)); }
  };
  for (const b of document.querySelectorAll('[data-diff]')) b.addEventListener('click', () => applyDiff(b.dataset.diff));
  applyDiff(ch ? ch.diff : diffPref.get());
  for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => applyMode(b.dataset.mode));
  for (const b of document.querySelectorAll('[data-level]')) b.addEventListener('click', () => applyLevel(+b.dataset.level));
  applyMode(modePref.get()); applyLevel(level);

  let manual = false, last = null, running = true, shot = null, endShown = null;

  game.onEnd = (won) => {
    const th = game.theme;
    if (won && level === 1) { unlockPref.set('1'); applyLevel(1); }
    $('et').textContent = fr(won ? game.bw(th.winTitle) : game.act === 4 ? `${game.boss.V.name} T’A EU…` : 'LE MUR TIENT ENCORE…');
    $('ep').textContent = fr(won ? game.bw(th.winText(game.shots)) : game.act === 4 ? `Plus de ${th.ammo} : il a tout gardé. Retente ta chance !` : th.loseText);
    $('es').textContent = game.score.toLocaleString('fr-FR');
    $('eb').textContent = fr(game.best.toLocaleString('fr-FR') + (game.newBest && game.score > 0 ? ' · nouveau record !' : ''));
    $('end').classList.toggle('won', won);
    $('next').hidden = !(won && level === 1);
    const beat = ch && ch.score && game.score > ch.score, need = ch && ch.score ? ch.score - game.score + 1 : 0;
    $('cres').hidden = !(ch && ch.score);
    $('cres').textContent = fr(beat ? 'Tu l’as battu, renvoie‑lui !' : `Encore ${pts(need)} point${need > 1 ? 's' : ''} pour battre ${ch && ch.name ? ch.name : 'ton ami'}`);
    $('cres').classList.toggle('beat', !!beat);
    $('share').classList.toggle('hot', !!beat);
    $('end').hidden = false;
    hud.playing(false);
    shot = game.snapshot();
    $('share').disabled = false;
    endShown = { won, headline: won ? game.bw(th.winTitle) : 'LE MUR A TENU…' };
  };

  const go = () => {
    audio.unlock(); audio.play();
    $('start').hidden = true; $('end').hidden = true;
    hud.playing(true);
    game.newRound(true);
  };
  $('go').addEventListener('click', go);
  $('again').addEventListener('click', go);
  $('next').addEventListener('click', () => { applyLevel(2); go(); });
  $('go').disabled = false; $('go').textContent = 'JOUER';
  document.body.classList.add('ready');

  $('share').addEventListener('click', async () => {
    $('share').disabled = true;
    try {
      const url = challengeUrl(SHARE_URL, game.seed, game.score, myName, level, game.diff);
      const blob = await shareImage(shot, assets.logo, game.score, endShown ? endShown.headline : '', longDate(game.seed));
      const r = await share(blob, game.score, url, longDate(game.seed));
      if (r === 'downloaded') $('share').textContent = 'Image enregistrée';
    } finally { $('share').disabled = false; }
  });

  const mute = $('mute');
  mute.addEventListener('click', (e) => {
    audio.setMuted(!audio.muted);
    mute.setAttribute('aria-pressed', String(audio.muted));
    mute.setAttribute('aria-label', audio.muted ? 'Activer le son' : 'Couper le son');
    mute.classList.toggle('off', audio.muted);
    e.currentTarget.blur();
  });

  // Normal: a tap locks the laser, then the gauge. Simple: tap where you throw; the mouse moves
  // the reticle. A tap on a luxury item in flight destroys it and does nothing else.
  // Space / Enter: the next lock (Normal) or a throw at the reticle (Simple).
  $('v').addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); if (!game.swat(e.clientX, e.clientY)) game.tapAt(e.clientX, e.clientY); });
  $('v').addEventListener('pointermove', (e) => game.hover(e.clientX, e.clientY));
  addEventListener('keydown', (e) => {
    if ((e.code === 'Space' || e.code === 'Enter') && !/^(BUTTON|A|INPUT)$/.test(e.target.tagName)) { e.preventDefault(); if (!e.repeat && (game.meter || game.hoverS)) game.tapAt(...(game.hoverS || [0, 0])); }
  });
  addEventListener('resize', () => game.resize());

  // pause everything when the tab is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { running = false; audio.pause(); }
    else { running = true; last = null; if (game.st !== 'start') audio.play(); requestAnimationFrame(loop); }
  });

  function loop(now) {
    if (!running) return;
    const dt = last === null ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!manual) { game.update(dt); game.draw(dt); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Headless driving (same shape as V1's hooks)
  window.test = {
    game,
    reset(mode, lvl, diff) { manual = true; audio.forceVirtual = true; if (mode) applyMode(mode); if (lvl) applyLevel(lvl); if (diff) applyDiff(diff); $('start').hidden = true; $('end').hidden = true; hud.playing(true); game.newRound(true); },
    step(s, draw = true) { manual = true; const n = Math.max(1, Math.round(s / 0.016)); for (let i = 0; i < n; i++) game.update(0.016); if (draw) game.draw(0.016, s); },
    smash(id) { const it = game.boss.items.find((o) => o.on && o.id === id); if (it) game.smash(it); return !!it; },
    // throw toward (x, y) on the act's plane; off = seconds off the beat (0 = on it, undefined = the clock)
    throwAt: (x, y, off) => game.throwAt(x, y, off),
    // Normal: lock both meters at plane point (x, y) (y < 0.6: short), both on the beat or not; tap() = one real lock
    lockAt: (x, y, ob) => game.lockAt(x, y, ob),
    tap: () => game.tap(),
    jump: (act) => game.jump(act),
    // the boss: force a throw now / the super attack now
    throwNow() { game.boss.thr = 0; },
    chargeNow() { game.boss.next = 0; },
    // screen position (CSS px) of a world point; where each shot in flight ends (the wall plane, or the ground when short)
    screenOf: (x, y, z) => toScreen(game.camera, game._v3.clone().set(x, y, z), game._v2),
    flights: () => game.balls.filter((b) => b.on).map((b) => { const e = game.ballPos(b, b.short ? b.land : 1, game._v2.clone()); return { x: e.x, y: e.y, z: e.z, bx: b.x, by: b.y }; }),
    // screen positions (CSS px) of the luxury items in flight
    items: () => { const n = game.boss.livePoints(); return game.boss.live.slice(0, n).map((it, i) => ({ id: it.id, u: it.u, ...toScreen(game.camera, game.boss.pts[i], game._v3) })); },
    // current aims [x, y] for test.throwAt: a weak spot, a hanging camera or drone, the wall right behind a cop
    // (it blocks). Each predicts where the target will be when the shot gets there (the flight).
    spotAim(i, lead = 1) { game.boss.spot(i, game.T + lead, game._v3); return [game._v3.x, game._v3.y]; },
    camAim(i, lead = 0.945) { const p = game.heli.camAt(i, game.T + lead); return [p.x, p.y]; },
    // a high shot that lands on the wall right behind cop i (it clears his shield): love-mode contagion
    wallAboveCop(i) { const T0 = game.T; game.T += 1; const x = game.copX(i); game.T = T0; return [x, 9.5]; },
    wallBehindCop(i) { const T0 = game.T; game.T += 0.41; const x = game.copX(i); game.T = T0; return [x / 0.41, 2]; },
    // a low shot that meets crossing cow i on level 2 (the shot crosses her path ~0.23 s after the throw)
    cowAim(i) { const x = game.world.country.laneX(i, game.T + 0.233)[0]; return [x / 0.233, 2]; },
    unlocked, theme: () => game.theme.id, level: () => level,
    levelButton: () => { const b = document.querySelector('[data-level="2"]'); return { disabled: b.disabled, text: b.textContent }; },
    state: () => ({
      st: game.st, act: game.act, hp: game.hp, ammo: game.ammo, score: game.score, shots: game.shots, cops: game.copsOn, blocks: game.blocks, warm: game.warm.map((t) => game.T - t < 1.2),
      // each wall cop on duty: standing (upright, not leaving) with his shield up
      copStand: game.cops.map((c) => c.group.visible && c.shield.visible && c.group.rotation.x === 0), T: game.T, diff: game.diff, cowBlocks: game.cowBlocks, wind: game.wind, cows: game.cowXs(),
      words: game.wall.words.map((w) => ({ text: w.text, y: w.y, w: w.w, hp: w.hp, hits: w.hits, mx: w.mx })),
      camHit: game.camHit.map((t) => t >= 0), boss: game.boss.on ? { hp: game.boss.hp, spots: game.boss.t.slice(), suck: game.boss.suck, items: game.boss.items.filter((i) => i.on).length, log: game.boss.log.slice(), gone: game.boss.gone.map((t) => t >= 0), lost: game.boss.lost.slice(), phase: game.boss.phase, max: game.boss.max, name: game.boss.V.name } : null,
      inFlight: game.inFlight(), chain: game.chain, level: game.level_(), filterHz: Math.round(audio.filterHz()),
      seed: game.seed, copP: game.copP.map((c) => [c.w, c.ph, c.amp].map((v) => +v.toFixed(4))), ph: game.wall.words.map((w) => +w.ph.toFixed(4)),
      calls: game.renderer.info.render.calls, tris: game.renderer.info.render.triangles, shown: game.shown, title: TITLE, ammoStart: game.R.grenades, record: game.recordKey, drones: game.heli.drones, meter: game.meter,
      gauge: getComputedStyle(document.getElementById('meter')).opacity,
    }),
  };
}
