// DOM HUD: counters, wall bar, word chips, messages, meter, screens, share image.
import { TITLE, PRESAVE_URL, SHARE_URL, RULES } from './config.js';

const $ = (id) => document.getElementById(id);
// French typography: no line break before ! ? : ;
export const fr = (t) => t.replace(/ ([!?:;])/g, '\u00a0$1');
const GRENADE_SVG = '<svg viewBox="0 0 24 28" aria-hidden="true"><rect x="9" y="1" width="6" height="5" rx="1" fill="#9aa3b4" stroke="#000" stroke-width="1.5"/><path d="M15 4h5l2 5" fill="none" stroke="#000" stroke-width="2.5"/><path d="M15 4h5l2 5" fill="none" stroke="#c9d1dd" stroke-width="1.2"/><ellipse cx="12" cy="17" rx="9" ry="10" fill="#6a8435" stroke="#000" stroke-width="2"/><rect x="3" y="15" width="18" height="3.4" fill="#ffc50a" stroke="#000" stroke-width="1"/><path d="M7 10v14M12 8v18M17 10v14" stroke="#3f5420" stroke-width="1.4"/></svg>';

export class Hud {
  constructor() {
    this.ammoEl = $('ammo'); this.hp = $('hpfill'); this.sc = $('sc'); this.msg = $('msg'); this.sub = $('sub'); this.tip = $('tip');
    this.meter = $('meter'); this.pk = $('pk'); this.beatEl = $('beat'); this.onbeat = $('onbeat'); this.chips = [...document.querySelectorAll('#words .chip')];
    this.ticks = [...document.querySelectorAll('#meter .tick')];
    this.top = $('top'); this.streakEl = $('streak'); this.pips = [...document.querySelectorAll('#streak i')]; this.mult = $('mult');
    this.ammoEl.innerHTML = Array.from({ length: RULES.grenades }, () => `<i>${GRENADE_SVG}</i>`).join('');
    this.icons = [...this.ammoEl.children];
    this.last = {}; this.msgUntil = 0;
  }
  set(key, v, fn) { if (this.last[key] !== v) { this.last[key] = v; fn(v); } }
  stats(ammo, hp, score, words) {
    this.set('ammo', ammo, (a) => this.icons.forEach((el, i) => el.classList.toggle('spent', i >= a)));
    this.set('hp', hp, (h) => { this.hp.style.transform = `scaleX(${Math.max(0, h) / 100})`; this.hp.parentElement.classList.toggle('low', h <= 33); });
    this.set('sc', score, (s) => { this.sc.textContent = s.toLocaleString('fr-FR'); });
    for (let i = 0; i < 3; i++) this.set('w' + i, words[i].hp > 0 ? words[i].hits : -1, (h) => { this.chips[i].classList.toggle('dead', h < 0); this.chips[i].classList.toggle('hit', h > 0); });
  }
  say(text, sub, T, dur = 1.5, kind = '') {
    this.msg.textContent = fr(text); this.sub.textContent = fr(sub || '');
    this.msg.className = 'h display stroke show ' + kind; this.msgUntil = T + dur;
    this.msg.getAnimations?.().forEach((a) => a.cancel());
    this.msg.animate?.([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.45 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: 'ease-out' });
  }
  tick(T) { if (this.msgUntil && T > this.msgUntil) { this.msgUntil = 0; this.msg.className = 'h display stroke'; this.sub.textContent = ''; } }
  setTip(t) { this.set('tip', t, (v) => { this.tip.textContent = fr(v); this.tip.classList.toggle('show', !!v); }); }
  setMeter(show, g, words) {
    this.set('meterShow', show, (s) => this.meter.classList.toggle('show', s));
    if (!show) return;
    this.pk.style.bottom = (g * 100).toFixed(1) + '%';
    for (let i = 0; i < 3; i++) this.set('tick' + i, words[i].g.toFixed(3) + (words[i].hp > 0), () => { this.ticks[i].style.bottom = (words[i].g * 100) + '%'; this.ticks[i].style.display = words[i].hp > 0 ? '' : 'none'; });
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
export async function shareImage(shot, logo, score, won, day) {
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
  title(won ? 'MUR DÉTRUIT !' : 'LE MUR A TENU…', 1110, 64, '#fff');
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
