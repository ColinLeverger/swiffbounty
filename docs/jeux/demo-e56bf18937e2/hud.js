// DOM HUD: ammo, act bar, word chips, messages, height gauge, floating damage numbers, wind, screens, share image.
import { TITLE, PRESAVE_URL, SHARE_URL } from './config.js?v=c5ad442da2';

const $ = (id) => document.getElementById(id);
// French typography: no line break before ! ? : ;
export const fr = (t) => t.replace(/ ([!?:;])/g, '\u00a0$1');
export class Hud {
  constructor() {
    this.ammoEl = $('ammo'); this.ammoN = $('ammon'); this.ammoIcon = $('ammoi'); this.hp = $('hpfill'); this.lbl = $('lbl'); this.sc = $('sc');
    this.box = $('say'); this.msg = $('msg'); this.sub = $('sub'); this.tip = $('tip');
    this.beatEl = $('beat'); this.onbeat = $('onbeat'); this.chips = [...document.querySelectorAll('#words .chip')];
    this.words = $('words'); this.windEl = $('wind'); this.windArrows = $('windar');
    this.meter = $('meter'); this.pk = $('pk'); this.ticks = [...document.querySelectorAll('#meter .tick')];
    // floating damage numbers: a small pool of divs, each following a world point
    this.pops = [...document.querySelectorAll('#pops div')].map((el) => ({ el, t: -9, p: { x: 0, y: 0, z: 0 } }));
    this.top = $('top'); this.streakEl = $('streak'); this.pips = [...document.querySelectorAll('#streak i')]; this.mult = $('mult');
    this.last = {}; this.msgUntil = 0;
  }
  set(key, v, fn) { if (this.last[key] !== v) { this.last[key] = v; fn(v); } }
  // theme: icon (SVG markup from theme.js) and name of the ammo
  theme(t) { this.ammoIcon.innerHTML = t.icon; this.ammoEl.setAttribute('aria-label', t.ammo + ' restant(e)s'); }
  // bar: 0-1 of the current act's bar; words: the word chips (null hides them)
  stats(ammo, bar, label, score, words) {
    this.set('ammo', ammo, (a) => {
      const up = a > (this.prevAmmo ?? a); this.prevAmmo = a;
      this.ammoN.textContent = a; this.ammoEl.classList.toggle('low', a <= 3);
      this.ammoEl.animate?.([{ transform: `scale(${up ? 1.35 : 0.8})` }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    });
    this.set('hp', Math.round(bar * 200), (h) => { this.hp.style.transform = `scaleX(${Math.max(0, h) / 200})`; this.hp.parentElement.classList.toggle('low', h <= 66); });
    this.set('lbl', label, (l) => { this.lbl.textContent = l; });
    this.set('sc', score, (s) => { this.sc.textContent = s.toLocaleString('fr-FR'); });
    this.set('words', !!words, (w) => { this.words.hidden = !w; });
    if (words) for (let i = 0; i < 3; i++) this.set('w' + i, words[i].hp > 0 ? words[i].hits : -1, (h) => { this.chips[i].classList.toggle('dead', h < 0); this.chips[i].classList.toggle('hit', h > 0); });
  }
  // one message at a time: the big line, then its sub-line stacked under it
  say(text, sub, T, dur = 1.5, kind = '') {
    this.msg.textContent = fr(text); this.sub.textContent = fr(sub || '');
    this.msg.className = 'display stroke ' + kind; this.box.className = 'h show'; this.msgUntil = T + dur;
    this.msg.getAnimations?.().forEach((a) => a.cancel());
    this.msg.animate?.([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.45 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: 'ease-out' });
  }
  tick(T) { if (this.msgUntil && T > this.msgUntil) { this.msgUntil = 0; this.box.className = 'h'; } }
  setTip(t) { this.set('tip', t, (v) => { this.tip.textContent = fr(v); this.tip.classList.toggle('show', !!v); }); }
  // Normal aim, height gauge: g 0-1 is the cursor, tg the targets' heights ({ g, hp > 0 = live }); null hides it
  setMeter(show, g, tg) {
    this.set('meterShow', show, (s) => this.meter.classList.toggle('show', s));
    if (!show) return;
    this.pk.style.bottom = (g * 100).toFixed(1) + '%';
    for (let i = 0; i < 3; i++) this.set('tick' + i, tg[i].hp > 0 ? tg[i].g.toFixed(3) : 'off', (v) => { this.ticks[i].style.display = v === 'off' ? 'none' : ''; if (v !== 'off') this.ticks[i].style.bottom = (+v * 100) + '%'; });
  }
  // level 2 wind: k in -1..1 (sign = direction in the world, +x shows on the left of the screen), null hides it
  wind(k) {
    this.set('windOn', k !== null, (on) => this.windEl.classList.toggle('show', on));
    if (k === null) return;
    const n = Math.abs(k) < 0.12 ? 0 : Math.abs(k) < 0.45 ? 1 : Math.abs(k) < 0.8 ? 2 : 3;
    this.set('windK', n * Math.sign(k), (v) => { this.windArrows.textContent = v === 0 ? '·' : (v > 0 ? '←' : '→').repeat(Math.abs(v)); });
  }
  // a damage number at world point p (copied): kind '' | 'crit' | 'small'; love mode: pink, with a heart
  pop(p, text, kind, love, T) {
    const o = this.pops.reduce((a, b) => (b.t < a.t ? b : a));
    o.t = T; o.p.x = p.x; o.p.y = p.y; o.p.z = p.z;
    o.el.textContent = love ? text + ' 💗' : text;
    o.el.className = 'display stroke show ' + kind + (love ? ' love' : '');
  }
  hidePop(o) { o.t = -9; o.el.classList.remove('show'); o.el.style.opacity = '0'; }
  // a new round: run time restarts at 0, so old numbers must not come back
  clearPops() { for (const o of this.pops) this.hidePop(o); }
  // per frame: move the live numbers up from their point and fade them; project(p) -> {x, y} or null
  tickPops(T, project) {
    for (const o of this.pops) {
      const a = T - o.t;
      if (a > 0.95 || a < 0) { if (o.t > -9) this.hidePop(o); continue; }
      const s = project(o.p);
      if (!s) continue;
      const k = Math.min(1, a / 0.12);
      o.el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - 30 - a * 70).toFixed(1)}px) translate(-50%, -50%) scale(${(1.6 - 0.6 * k).toFixed(2)})`;
      o.el.style.opacity = (1 - Math.max(0, (a - 0.6) / 0.35)).toFixed(2);
    }
  }
  beat() {
    this.beatEl.animate?.([{ transform: 'scale(1.35)', opacity: 1 }, { transform: 'scale(1)', opacity: 0.55 }], { duration: 260, easing: 'ease-out' });
    this.top.animate?.([{ transform: 'translateY(1.5px)' }, { transform: 'translateY(0)' }], { duration: 160 });
  }
  // streak: 4 pips fill with consecutive on-beat locks, the multiplier shows next to them
  streak(chain, level) {
    this.set('streak', chain, (c) => {
      this.pips.forEach((el, i) => el.classList.toggle('on', i < c));
      this.mult.textContent = '×' + level;
      this.streakEl.className = 'h lv' + level;
    });
  }
  // level > 0: the streak just went up to that multiplier
  onBeat(level) {
    this.onbeat.textContent = level ? `SÉRIE ×${level} !` : 'ON BEAT !';
    this.onbeat.animate?.([{ transform: 'translate(-50%,0) scale(.6) rotate(-6deg)', opacity: 0 }, { transform: 'translate(-50%,-10px) scale(1.15) rotate(-6deg)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-30px) scale(1) rotate(-6deg)', opacity: 0 }], { duration: 900, easing: 'ease-out' });
  }
  playing(on) { document.body.classList.toggle('playing', on); }
}

// ---- share image (canvas composite, reusing V1's title card idea) ----
export async function shareImage(shot, logo, score, headline, day) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#0b0a14'; x.fillRect(0, 0, W, H);
  if (shot) { // cover-crop the game frame in the top part
    const r = Math.max(W / shot.width, 900 / shot.height), w = shot.width * r, h = shot.height * r;
    x.drawImage(shot, (W - w) / 2, (900 - h) / 2, w, h);
  }
  const g = x.createLinearGradient(0, 560, 0, 960); g.addColorStop(0, 'rgba(11,10,20,0)'); g.addColorStop(1, '#0b0a14');
  x.fillStyle = g; x.fillRect(0, 560, W, 400);
  if (logo) { const lw = 420, lh = lw * logo.height / logo.width; x.drawImage(logo, 40, 30, lw, lh); }
  x.textAlign = 'center'; x.lineJoin = 'round';
  const title = (txt, y, fs, fill) => { x.font = `400 ${fs}px "Alfa Slab One", Impact, sans-serif`; x.lineWidth = fs * 0.2; x.strokeStyle = '#000'; x.strokeText(txt, W / 2, y, W * 0.92); x.fillStyle = fill; x.fillText(txt, W / 2, y, W * 0.92); };
  title(TITLE.toUpperCase(), 930, 82, '#ffc50a');
  ['#f04a23', '#f9e93b', '#6a8435'].forEach((k, i) => { x.fillStyle = k; x.fillRect(W / 2 - 330, 970 + i * 16, 660, 16); });
  title(headline, 1110, 64, '#fff');
  x.font = '700 54px Inter, sans-serif'; x.fillStyle = '#f9e93b'; x.fillText(`Score : ${score.toLocaleString('fr-FR')}`, W / 2, 1195);
  x.font = '700 40px Inter, sans-serif'; x.fillStyle = '#fff'; x.fillText(`Bats mes ${score.toLocaleString('fr-FR')} points, mur du ${day}`, W / 2, 1262, W * 0.92);
  x.font = '500 32px Inter, sans-serif'; x.fillStyle = '#cfcbe0'; x.fillText(SHARE_URL.replace(/^https?:\/\//, '').replace(/\/$/, ''), W / 2, 1312, W * 0.92);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

// url: the challenge link (this page + ?d=&s=&n=)
export async function share(blob, score, url, day) {
  const file = new File([blob], 'police-wont-stop-me.png', { type: 'image/png' });
  const data = { title: TITLE, text: `J'ai fait ${score.toLocaleString('fr-FR')} points sur ${TITLE} de Swiff Bounty (mur du ${day}). Bats-moi :`, url, files: [file] };
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share(data); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}

export function presave() { window.open(PRESAVE_URL, '_blank', 'noopener'); }
