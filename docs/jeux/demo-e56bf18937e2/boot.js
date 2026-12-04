// Boot: feature check, asset download with real progress, then the game.
import { ASSETS, DEMO, PRESAVE_URL, SITE_URL } from './config.js?v=58c5ee9bdc';

const $ = (id) => document.getElementById(id);

function poster(reason) {
  if (reason) console.warn('Police Won’t Stop Me: affiche statique,', reason);
  document.body.classList.add('fallback');
  $('poster').hidden = false;
  $('start').hidden = true;
}
for (const a of document.querySelectorAll('a.presave')) { if (PRESAVE_URL) a.href = PRESAVE_URL; else a.hidden = true; }
if (DEMO) { $('demo').hidden = false; for (const m of document.querySelectorAll('.demomark')) m.hidden = false; }
for (const a of document.querySelectorAll('a.site')) a.href = SITE_URL;

function supported() {
  try {
    const c = document.createElement('canvas');
    if (!c.getContext('webgl2')) return 'WebGL2 indisponible';
  } catch (_) { return 'WebGL2 indisponible'; }
  if (!('DecompressionStream' in window)) return 'DecompressionStream indisponible';
  return '';
}

// fetch with byte progress; `onBytes(n)` gets deltas
async function fetchBytes(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); onBytes(b.length); return b; }
  const reader = res.body.getReader(), chunks = [];
  let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
const gunzip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const image = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });

async function boot() {
  const why = supported();
  if (why) return poster(why);
  const bar = $('loadbar'), label = $('loadpct');
  // weights in bytes; the code counts once its modules resolve
  const total = 1900000 + 770000 + 900000;
  let got = 0;
  const bump = (n) => { got += n; const p = Math.min(99, Math.round(got / total * 100)); bar.style.transform = `scaleX(${p / 100})`; label.textContent = p + ' %'; };
  try {
    const [music, avatarGz, logo, mod] = await Promise.all([
      fetchBytes(ASSETS.music, bump),
      fetchBytes(ASSETS.avatar, bump),
      image(ASSETS.logo),
      import('./main.js?v=58c5ee9bdc').then((m) => { bump(900000); return m; }),
      document.fonts?.load('400 40px "Alfa Slab One"').catch(() => {}),
    ]);
    const avatar = await gunzip(avatarGz);
    const musicUrl = URL.createObjectURL(new Blob([music], { type: 'audio/mpeg' }));
    await mod.start({ musicUrl, avatar, logo });
    bar.style.transform = 'scaleX(1)'; label.textContent = '100 %';
  } catch (e) {
    console.error(e);
    poster(e.message);
  }
}
boot();
