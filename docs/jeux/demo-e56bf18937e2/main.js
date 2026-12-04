// Wiring: game loop, input (tap to aim, tap to swat), screens, mode and level
// choice, end-screen actions, test hooks.
import { Game } from './game.js';
import { Audio } from './audio.js';
import { Hud, shareImage, share, fr } from './hud.js';
import { TITLE, RULES, SHARE_URL, STORAGE_KEY } from './config.js';
import { THEME_IDS } from './theme.js';
import { readChallenge, challengeUrl, cleanName, cleanLevel, NAME_MAX } from './challenge.js';
import { pref } from './prefs.js';
import { toScreen } from './pick.js';
import { today } from './seed.js';

const $ = (id) => document.getElementById(id);
const pts = (n) => n.toLocaleString('fr-FR');
const longDate = (d) => { const [y, m, j] = d.split('-').map(Number); return new Date(y, m - 1, j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
const namePref = pref(STORAGE_KEY + '-name', '');
const modePref = pref(STORAGE_KEY + '-mode', 'grenade', THEME_IDS);
const levelPref = pref(STORAGE_KEY + '-level', '1', ['1', '2']);
const unlockPref = pref(STORAGE_KEY + '-n2', '', ['1']); // level 2 opens after winning level 1 once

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
  for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => applyMode(b.dataset.mode));
  for (const b of document.querySelectorAll('[data-level]')) b.addEventListener('click', () => applyLevel(+b.dataset.level));
  applyMode(modePref.get()); applyLevel(level);

  let manual = false, last = null, running = true, shot = null, endShown = null;

  game.onEnd = (won) => {
    const th = game.theme;
    if (won && level === 1) { unlockPref.set('1'); applyLevel(1); }
    $('et').textContent = fr(won ? th.winTitle : game.act === 4 ? 'LE PATRON T’A EU…' : 'LE MUR TIENT ENCORE…');
    $('ep').textContent = fr(won ? th.winText(game.shots) : game.act === 4 ? `Plus de ${th.ammo} : il a tout gardé. Retente ta chance !` : th.loseText);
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
    endShown = { won, headline: won ? th.winTitle : 'LE MUR A TENU…' };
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
      const url = challengeUrl(SHARE_URL, game.seed, game.score, myName, level);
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

  // tap anywhere on the play area; a tap on a luxury item in flight destroys it and does not aim. Space / Enter aim only.
  $('v').addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); if (!game.swat(e.clientX, e.clientY)) game.tap(); });
  addEventListener('keydown', (e) => {
    if ((e.code === 'Space' || e.code === 'Enter') && !/^(BUTTON|A|INPUT)$/.test(e.target.tagName)) { e.preventDefault(); if (!e.repeat) game.tap(); }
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
    reset(mode, lvl) { manual = true; audio.forceVirtual = true; if (mode) applyMode(mode); if (lvl) applyLevel(lvl); $('start').hidden = true; $('end').hidden = true; hud.playing(true); game.newRound(true); },
    step(s, draw = true) { manual = true; const n = Math.max(1, Math.round(s / 0.016)); for (let i = 0; i < n; i++) game.update(0.016); if (draw) game.draw(0.016, s); },
    smash(id) { const it = game.boss.items.find((o) => o.on && o.id === id); if (it) game.smash(it); return !!it; },
    tap: () => game.tap(),
    aim: (x, y, ob) => game.aim(x, y, ob),
    jump: (act) => game.jump(act),
    // the boss: force a throw now / the super attack now
    throwNow() { game.boss.thr = 0; },
    chargeNow() { game.boss.next = 0; },
    // screen positions (CSS px) of the luxury items in flight
    items: () => { const n = game.boss.livePoints(); return game.boss.live.slice(0, n).map((it, i) => ({ id: it.id, u: it.u, ...toScreen(game.camera, game.boss.pts[i], game._v3) })); },
    // current aims [x, g] for test.aim: a weak spot, a hanging camera, the shield of a wall cop (it blocks)
    // (each predicts where the target will be when the shot gets there: swing + flight)
    spotAim(i) { game.boss.spot(i, game.T + 1.44, game._v3); return [game._v3.x, game.targets()[i].g]; },
    camAim(i) { const g = game.targets()[i].g, p = game.heli.camAt(i, game.T + 1.4); return [p.x / 0.945, g]; },
    // a high shot that lands on the wall right behind cop i (it clears his shield): love-mode contagion
    nearAim(i) { const T0 = game.T; game.T += 1.44; const x = game.copX(i); game.T = T0; return [x, 0.62]; },
    shieldAim(i) { const T0 = game.T; game.T += 0.85; const x = game.copX(i); game.T = T0; return [x / 0.41, 0.26]; },
    unlocked, theme: () => game.theme.id, level: () => level,
    levelButton: () => { const b = document.querySelector('[data-level="2"]'); return { disabled: b.disabled, text: b.textContent }; },
    state: () => ({
      st: game.st, act: game.act, hp: game.hp, ammo: game.ammo, score: game.score, shots: game.shots, cops: game.copsOn, blocks: game.blocks, warm: game.warm.map((t) => game.T - t < 1.2),
      // each wall cop on duty: standing (upright, not leaving) with his shield up
      copStand: game.cops.map((c) => c.group.visible && c.shield.visible && c.group.rotation.x === 0), tx: game.tx, ty: game.ty, T: game.T,
      words: game.wall.words.map((w) => ({ text: w.text, y: w.y, w: w.w, hp: w.hp, hits: w.hits, mx: w.mx, g: w.g })),
      camHit: game.camHit.map((t) => t >= 0), boss: game.boss.on ? { hp: game.boss.hp, spots: game.boss.t.slice(), suck: game.boss.suck, items: game.boss.items.filter((i) => i.on).length, log: game.boss.log.slice(), gone: game.boss.gone.map((t) => t >= 0) } : null,
      inFlight: game.inFlight(), chain: game.chain, level: game.level_(), filterHz: Math.round(audio.filterHz()),
      seed: game.seed, copP: game.copP.map((c) => [c.w, c.ph, c.amp].map((v) => +v.toFixed(4))), ph: game.wall.words.map((w) => +w.ph.toFixed(4)),
      calls: game.renderer.info.render.calls, tris: game.renderer.info.render.triangles, shown: game.shown, title: TITLE, ammoStart: RULES.grenades,
    }),
  };
}
