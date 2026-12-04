// Wiring: game loop, input, screens, end-screen actions, test hooks.
import { Game } from './game.js';
import { Audio } from './audio.js';
import { Hud, shareImage, share, fr } from './hud.js';
import { TITLE, RULES } from './config.js';

const $ = (id) => document.getElementById(id);

export async function start(assets) {
  const audio = new Audio(assets.musicUrl);
  const hud = new Hud();
  const game = new Game($('c'), assets, audio, hud);
  for (const img of document.querySelectorAll('img.logo')) img.src = assets.logo.src;
  $('ng').textContent = RULES.grenades;

  let manual = false, last = null, running = true, shot = null;

  game.onEnd = (won) => {
    $('et').textContent = fr(won ? 'MUR DÉTRUIT !' : 'LE MUR TIENT ENCORE…');
    $('ep').textContent = fr(won ? `Tu as fait tomber le mur avec ${RULES.grenades - game.ammo} grenades.` : 'Les flics t’ont embarqué. Retente ta chance !');
    $('es').textContent = game.score.toLocaleString('fr-FR');
    $('eb').textContent = fr(game.best.toLocaleString('fr-FR') + (game.newBest && game.score > 0 ? ' · nouveau record !' : ''));
    $('end').classList.toggle('won', won);
    $('end').hidden = false;
    hud.playing(false);
    shot = game.snapshot();
    $('share').disabled = false;
  };

  const go = () => {
    audio.unlock(); audio.play();
    $('start').hidden = true; $('end').hidden = true;
    hud.playing(true);
    game.newRound(true);
  };
  $('go').addEventListener('click', go);
  $('again').addEventListener('click', go);
  $('go').disabled = false; $('go').textContent = 'JOUER';
  document.body.classList.add('ready');

  $('share').addEventListener('click', async () => {
    $('share').disabled = true;
    try {
      const blob = await shareImage(shot, assets.logo, game.score, game.st === 'win');
      const r = await share(blob, game.score);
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

  // tap anywhere on the play area; Space / Enter
  $('v').addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); game.tap(); });
  addEventListener('keydown', (e) => {
    if ((e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { e.preventDefault(); if (!e.repeat) game.tap(); }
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
    reset() { manual = true; audio.forceVirtual = true; $('start').hidden = true; $('end').hidden = true; hud.playing(true); game.newRound(true); },
    step(s) { manual = true; const n = Math.max(1, Math.round(s / 0.016)); for (let i = 0; i < n; i++) game.update(0.016); game.draw(0.016, s); },
    tap: () => game.tap(),
    aim: (x, y, ob) => game.aim(x, y, ob),
    state: () => ({
      st: game.st, hp: game.hp, ammo: game.ammo, score: game.score, shots: game.shots, cops: game.copsOn, tx: game.tx, ty: game.ty,
      words: game.wall.words.map((w) => ({ text: w.text, y: w.y, w: w.w, hp: w.hp, hits: w.hits, mx: w.mx, g: w.g })),
      inFlight: game.inFlight(), chain: game.chain, level: game.level(), filterHz: Math.round(audio.filterHz()),
      calls: game.renderer.info.render.calls, tris: game.renderer.info.render.triangles, shown: game.shown, title: TITLE,
    }),
  };
}
