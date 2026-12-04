// Wiring: game loop, input, screens, end-screen actions, test hooks.
import { Game } from './game.js';
import { Audio } from './audio.js';
import { Hud, shareImage, share, fr } from './hud.js';
import { TITLE, RULES, SHARE_URL, STORAGE_KEY } from './config.js';
import { readChallenge, challengeUrl, cleanName, NAME_MAX } from './challenge.js';
import { today } from './seed.js';

const $ = (id) => document.getElementById(id);
const pts = (n) => n.toLocaleString('fr-FR');
const longDate = (d) => { const [y, m, j] = d.split('-').map(Number); return new Date(y, m - 1, j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
const NAME_KEY = STORAGE_KEY + '-name';

export async function start(assets) {
  const audio = new Audio(assets.musicUrl);
  const hud = new Hud();
  const game = new Game($('c'), assets, audio, hud);
  for (const img of document.querySelectorAll('img.logo')) img.src = assets.logo.src;
  $('ng').textContent = RULES.grenades;

  // daily wall, or the wall of the challenge link (even another day's)
  const ch = readChallenge(location.search), day = today();
  game.seed = ch ? ch.date : day;
  $('daily').textContent = fr(game.seed === day ? `Mur du jour : ${longDate(day)}` : `Mur du ${longDate(game.seed)}`);
  if (ch && ch.score) {
    $('chal').textContent = `Bats les ${pts(ch.score)} ${ch.name ? 'de ' + ch.name : 'd’un ami'}`;
    $('chal').hidden = false;
  }
  let myName = '';
  try { myName = cleanName(localStorage.getItem(NAME_KEY)); } catch (_) { /* private mode */ }
  $('name').maxLength = NAME_MAX; $('name').value = myName;
  $('name').addEventListener('change', () => {
    myName = cleanName($('name').value); $('name').value = myName;
    try { localStorage.setItem(NAME_KEY, myName); } catch (_) { /* private mode */ }
  });

  let manual = false, last = null, running = true, shot = null;

  game.onEnd = (won) => {
    $('et').textContent = fr(won ? 'MUR DÉTRUIT !' : 'LE MUR TIENT ENCORE…');
    $('ep').textContent = fr(won ? `Tu as fait tomber le mur avec ${RULES.grenades - game.ammo} grenades.` : 'Les flics t’ont embarqué. Retente ta chance !');
    $('es').textContent = game.score.toLocaleString('fr-FR');
    $('eb').textContent = fr(game.best.toLocaleString('fr-FR') + (game.newBest && game.score > 0 ? ' · nouveau record !' : ''));
    $('end').classList.toggle('won', won);
    const beat = ch && ch.score && game.score > ch.score, need = ch && ch.score ? ch.score - game.score + 1 : 0;
    $('cres').hidden = !(ch && ch.score);
    $('cres').textContent = fr(beat ? 'Tu l’as battu, renvoie‑lui !' : `Encore ${pts(need)} point${need > 1 ? 's' : ''} pour battre ${ch && ch.name ? ch.name : 'ton ami'}`);
    $('cres').classList.toggle('beat', !!beat);
    $('share').classList.toggle('hot', !!beat);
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
      const url = challengeUrl(SHARE_URL, game.seed, game.score, myName);
      const blob = await shareImage(shot, assets.logo, game.score, game.st === 'win', longDate(game.seed));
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

  // tap anywhere on the play area; Space / Enter
  $('v').addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); game.tap(); });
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
    reset() { manual = true; audio.forceVirtual = true; $('start').hidden = true; $('end').hidden = true; hud.playing(true); game.newRound(true); },
    step(s) { manual = true; const n = Math.max(1, Math.round(s / 0.016)); for (let i = 0; i < n; i++) game.update(0.016); game.draw(0.016, s); },
    tap: () => game.tap(),
    aim: (x, y, ob) => game.aim(x, y, ob),
    state: () => ({
      st: game.st, hp: game.hp, ammo: game.ammo, score: game.score, shots: game.shots, cops: game.copsOn, tx: game.tx, ty: game.ty,
      words: game.wall.words.map((w) => ({ text: w.text, y: w.y, w: w.w, hp: w.hp, hits: w.hits, mx: w.mx, g: w.g })),
      inFlight: game.inFlight(), chain: game.chain, level: game.level(), filterHz: Math.round(audio.filterHz()),
      seed: game.seed, copP: game.copP.map((c) => [c.w, c.ph, c.amp].map((v) => +v.toFixed(4))), ph: game.wall.words.map((w) => +w.ph.toFixed(4)),
      calls: game.renderer.info.render.calls, tris: game.renderer.info.render.triangles, shown: game.shown, title: TITLE,
    }),
  };
}
