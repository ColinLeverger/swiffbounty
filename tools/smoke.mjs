#!/usr/bin/env node
// Headless smoke test of one game under docs/ (GAME=jeux/<folder>, default the
// current demo): serves docs/ locally, drives the game with
// window.test through a won and a lost round on desktop and phone viewports,
// asserts no console error and the draw-call budget, writes screenshots.
//
//   node tools/smoke.mjs [--out shots/] [--only desk|mob]
// Needs playwright-core (resolved from the repo, $NODE_PATH or ~/node_modules)
// and a Chromium (CHROME=/path, else the Playwright cache).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('--out', path.join(ROOT, 'tools/smoke-shots')));
const ONLY = opt('--only', '');
const BUDGET = 150;

let chromium;
for (const base of [ROOT + '/', process.env.NODE_PATH ? process.env.NODE_PATH + '/' : null, os.homedir() + '/node_modules/']) {
  if (!base) continue;
  try { chromium = createRequire(base)('playwright-core').chromium; } catch (_) { /* next */ }
  if (chromium) break;
}
if (!chromium) {
  console.error('smoke: playwright-core not found. Install it once with `npm i -g playwright-core` or `npm i --prefix ~ playwright-core`, then a browser with `npx playwright install chromium`.');
  process.exit(2);
}
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  if (!fs.existsSync(cache)) return undefined;
  const dirs = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().reverse();
  for (const d of dirs) for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) { const p = path.join(cache, d, sub); if (fs.existsSync(p)) return p; }
  return undefined;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.gz': 'application/gzip', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(DOCS, u);
  if (!f.startsWith(DOCS)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'content-length': fs.statSync(f).size });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const GAME = (process.env.GAME || 'jeux/demo-e56bf18937e2').replace(/^\/+|\/+$/g, '');
// a fixed day (same wall every run) and seeded aim noise: the outcome does not depend on the date or on luck
const URL_ = `http://127.0.0.1:${server.address().port}/${GAME}/?d=20261204`;
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
fs.mkdirSync(OUT, { recursive: true });

const fails = [];
const check = (ok, msg) => { if (!ok) { fails.push(msg); console.log('  FAIL', msg); } };
const browser = await chromium.launch({ executablePath: findChrome(), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const calls = {};

for (const [name, vp] of [['desk', { width: 1280, height: 720 }], ['mob', { width: 390, height: 844 }]]) {
  if (ONLY && ONLY !== name) continue;
  console.log(`== ${name} ${vp.width}x${vp.height}`);
  const p = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push(e.message));
  // fonts come from Google Fonts: offline runs fall back, do not fail on that
  p.on('requestfailed', (r) => { if (!/fonts\.(googleapis|gstatic)/.test(r.url())) errs.push('request failed ' + r.url()); });
  await p.goto(URL_);
  await p.waitForFunction(() => document.getElementById('go').textContent === 'JOUER', null, { timeout: 90000 });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${OUT}/${name}-0-start.png` });
  const shot = async (tag, s) => { const st = await p.evaluate(() => test.state()); (calls[name] ??= {})[tag] = st.calls; await p.screenshot({ path: `${OUT}/${name}-${tag}.png` }); return st; };
  const step = (s) => p.evaluate((s) => test.step(s), s);
  const state = () => p.evaluate(() => test.state());
  const play = async (policy, max = 90) => { // fire until the round ends
    for (let i = 0; i < max; i++) {
      await step(0.8);
      const s = await state();
      if (s.st === 'win' || s.st === 'lose') return s;
      if (s.st === 'aimX') { const [x, y] = policy(s); await p.evaluate(([x, y]) => test.aim(x, y), [x, y]); }
    }
    return state();
  };

  // --- round 1: aim, flight, impact on a word, cops, win
  await p.evaluate(() => { test.reset(); test.step(0.9); });
  let s = await shot('1-aimX');
  check(s.st === 'aimX', `${name}: expected aimX, got ${s.st}`);
  await p.evaluate(() => { test.tap(); test.step(0.5); });
  s = await shot('2-aimY');
  check(s.st === 'aimY', `${name}: expected aimY after tap, got ${s.st}`);
  const w0 = s.words[2];
  await p.evaluate(([x, g]) => test.aim(x, g), [w0.mx, w0.g]);
  await step(0.9); s = await shot('3-flight');
  await step(0.62); s = await shot('4-impact');
  check(s.hp < 100, `${name}: first word shot did no damage (hp ${s.hp})`);
  // average aim: aim at a live word with noise, until cops are on
  seed = 7;
  const avg = (s) => { const live = s.words.filter((w) => w.hp > 0); const w = live[(rand() * live.length) | 0]; return [w.mx + (rand() - 0.5) * 9, w.g + (rand() - 0.5) * 0.2]; };
  for (let i = 0; i < 12 && s.cops < 1 && s.st !== 'win'; i++) { await step(0.8); s = await state(); if (s.st === 'aimX') await p.evaluate(([x, y]) => test.aim(x, y), avg(s)); }
  await step(2.2); s = await state();
  if (s.cops > 0) { s = await shot('5-cops'); }
  check(s.cops > 0 || s.st === 'win', `${name}: cops never came (hp ${s.hp})`);
  s = await play(avg);
  console.log(`  avg-aim round: ${s.st} hp=${s.hp} ammo=${s.ammo} score=${s.score} shots=${s.shots}`);
  check(s.st === 'win', `${name}: average aim did not win (hp ${s.hp})`);
  await step(0.25); await shot('6-win-blast');
  await step(1.6); await shot('7-win');
  await step(6); s = await shot('8-win-end');
  check(s.shown, `${name}: end screen not shown after win`);

  // --- round 2: a player who never finds the words loses
  await p.evaluate(() => test.reset());
  s = await play(() => [rand() < 0.5 ? 10 : -10, 0.25 + rand() * 0.1]);
  console.log(`  bad-aim round: ${s.st} hp=${s.hp} ammo=${s.ammo}`);
  check(s.st === 'lose', `${name}: bad aim did not lose (state ${s.st}, hp ${s.hp})`);
  await step(2.5); await shot('9-lose');
  await step(3); s = await shot('10-lose-end');
  check(s.shown, `${name}: end screen not shown after loss`);
  check(errs.length === 0, `${name}: console errors: ${errs.join(' | ')}`);
  for (const [k, v] of Object.entries(calls[name])) check(v < BUDGET, `${name}: ${v} draw calls in ${k} (budget ${BUDGET})`);
  await p.close();
}
await browser.close();
server.close();
console.log('draw calls per state:', JSON.stringify(calls));
console.log(`screenshots: ${OUT}`);
if (fails.length) { console.log(`SMOKE FAILED (${fails.length})`); process.exit(1); }
console.log('SMOKE OK');
