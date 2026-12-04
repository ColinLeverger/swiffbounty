#!/usr/bin/env node
// Headless smoke test of one game under docs/ (GAME=jeux/<folder>, default the
// current demo): serves docs/ locally, drives the game with window.test through
// whole runs (wall, helicopter cameras, boss) in both modes and both levels, on
// desktop and phone viewports; asserts the rules (a shield only ever blocks), no
// console error and the draw-call budget; writes screenshots. First, a self-check:
// the game folder must not contain wording from a version where police were targets.
//
//   node tools/smoke.mjs [--out shots/] [--only desk|mob] [--balance N]
// --balance N: no screenshots, N seeded runs per player profile and level,
// prints win rates, run length and ammo left (the figures in GAMES.md).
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
const BALANCE = +opt('--balance', 0);
const BUDGET = 150;

let chromium;
for (const base of [ROOT + '/', process.env.NODE_PATH ? process.env.NODE_PATH + '/' : null, os.homedir() + '/node_modules/']) {
  if (!base) continue;
  try { chromium = createRequire(base)('playwright-core').chromium; } catch (_) { /* next */ }
  if (chromium) break;
}
// Police are never targets (decided 2026-12-04): these strings must never come back.
// (split so that this file does not match the same check run over the repo diff)
const FORBIDDEN = ['cop' + 'Out', 'K.' + 'O.', 'FLIC A CRAQU' + 'É', 'LES POLI' + 'CIERS', 'heli' + 'Hit'];
{
  const dir = path.join(DOCS, (process.env.GAME || 'jeux/demo-e56bf18937e2').replace(/^\/+|\/+$/g, ''));
  const bad = [];
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    const full = path.join(dir, f);
    if (!fs.statSync(full).isFile() || !/\.(js|html|css|json|txt)$/.test(f)) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const w of FORBIDDEN) if (text.includes(w)) bad.push(`${f}: ${w}`);
  }
  if (bad.length) { console.log('SMOKE FAILED: forbidden wording in the game folder:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('wording self-check OK (' + FORBIDDEN.join(', ') + ')');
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
fs.mkdirSync(OUT, { recursive: true });

// Simulated players, run inside the page. A "human" takes 2-3.4 s per shot
// (the meters have to come round), aims at a live target with noise, and
// swats a share of the boss's items while they fly. When a cop's shield would be in
// the way, it waits for him to pass (most of the time: `dodge`).
const SIM = () => {
  window.sim = {
    player(p) { let s = p.seed; return { noise: 9, gnoise: 0.2, swat: 0.6, dodge: 0.8, delay: [2, 1.4], ...p, r: () => (s = (s * 16807) % 2147483647) / 2147483647, next: 0, dec: {} }; },
    aimAt(P, g) {
      if (P.bad) return [P.r() < 0.5 ? 10 : -10, 0.25 + P.r() * 0.1];
      const nx = (P.r() - 0.5) * P.noise, ny = (P.r() - 0.5) * P.gnoise;
      if (g.act === 2) { const live = [0, 1, 2].filter((i) => g.camHit[i] < 0); const [x, y] = test.camAim(live[(P.r() * live.length) | 0]); return [x + nx / 2, y + ny]; }
      if (g.act === 4) { const [x, y] = test.spotAim((P.r() * 2) | 0); return [x + nx / 2, y + ny]; }
      const live = g.wall.words.filter((w) => w.hp > 0), w = live[(P.r() * live.length) | 0];
      return [w.mx + nx, w.g + ny];
    },
    // would a shot at x meet a shield? (the shot crosses the cops' line ~0.85 s after the lock, at 0.41 x)
    shielded(g, x) {
      const T0 = g.T; g.T += 0.85;
      const hit = [0, 1].some((i) => g.copReady(i) && Math.abs(g.copX(i) - x * 0.41) < 1.6);
      g.T = T0; return hit;
    },
    // play until the round ends, `stop` (an expression of g) is true, or game time maxT
    run(P, stop = 'false', maxT = 600, draw = true) {
      const g = test.game, halt = new Function('g', 'return ' + stop);
      for (let k = 0; k < 6000; k++) {
        if (g.st === 'win' || g.st === 'lose') return 'end';
        if (halt(g)) return 'stop';
        if (g.T > maxT) return 'timeout';
        if (g.act === 4) for (const it of g.boss.items) if (it.on) {
          let d = P.dec[it.id]; if (d === undefined) d = P.dec[it.id] = P.r() < P.swat ? 0.3 + P.r() * 0.45 : 9;
          if (it.u >= d) test.smash(it.id);
        }
        if (g.st === 'aimX' && g.T >= P.next) {
          const [x, y] = this.aimAt(P, g);
          if (!P.bad && this.shielded(g, x) && P.r() < P.dodge) P.next = g.T + 0.3;
          else { test.aim(x, y); P.next = g.T + P.delay[0] + P.r() * P.delay[1]; }
        }
        test.step(0.25, draw && k % 4 === 3); // a frame a second: the wall rubble and the camera follow, the GPU keeps up
      }
      return 'steps';
    },
  };
};
const AVG = { seed: 7 }, WEAK = { seed: 11, noise: 14, gnoise: 0.32, swat: 0.25, dodge: 0.3 }, BAD = { seed: 13, bad: true };

const fails = [];
const check = (ok, msg) => { if (!ok) { fails.push(msg); console.log('  FAIL', msg); } };
const browser = await chromium.launch({ executablePath: findChrome(), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const calls = {};

async function open(vp, query = '') {
  const p = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push(e.message));
  // fonts come from Google Fonts: offline runs fall back, do not fail on that
  p.on('requestfailed', (r) => { if (!/fonts\.(googleapis|gstatic)/.test(r.url())) errs.push('request failed ' + r.url()); });
  await p.goto(URL_ + query);
  await p.waitForFunction(() => document.getElementById('go').textContent === 'JOUER', null, { timeout: 90000 });
  await p.evaluate(SIM);
  await p.waitForTimeout(400);
  return { p, errs };
}

if (BALANCE) {
  const { p } = await open({ width: 1280, height: 720 });
  const rows = [];
  for (const level of [1, 2]) for (const [name, prof] of [['average', AVG], ['weak', WEAK], ['bad', BAD]]) {
    const res = await p.evaluate(([prof, level, n]) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        test.reset('grenade', level);
        const P = sim.player({ ...prof, seed: prof.seed * 1000 + i * 7 + 1 });
        const g = test.game;
        sim.run(P, 'g.act >= 2', 600, false); const s2 = g.shots;
        sim.run(P, 'g.act >= 3', 600, false); const cam = g.act >= 3 ? g.shots - s2 : NaN;
        sim.run(P, 'g.act >= 4', 600, false); const boss = g.act >= 4 ? g.ammo : NaN;
        sim.run(P, 'false', 600, false);
        out.push({ win: g.st === 'win', T: g.st === 'win' ? g.winT : g.loseT, ammo: g.ammo, act: g.act, shots: g.shots, cam, boss });
      }
      return out;
    }, [prof, level, BALANCE]);
    const wins = res.filter((r) => r.win), avg = (a, k) => a.length ? (a.reduce((s, r) => s + r[k], 0) / a.length) : 0;
    const acts = [1, 2, 3, 4].map((a) => res.filter((r) => !r.win && r.act === a).length);
    rows.push(`level ${level} ${name.padEnd(7)} wins ${wins.length}/${res.length}  run ${avg(res, 'T').toFixed(0)} s (wins ${avg(wins, 'T').toFixed(0)} s)  shots ${avg(res, 'shots').toFixed(0)}  ammo left on a win ${avg(wins, 'ammo').toFixed(1)}  losses by act ${acts.join('/')}  camera shots ${avg(res.filter((r) => r.cam >= 0), 'cam').toFixed(1)}  ammo at the boss ${avg(res.filter((r) => r.boss >= 0), 'boss').toFixed(1)}`);
    console.log(rows.at(-1));
  }
  await browser.close(); server.close();
  process.exit(0);
}

for (const [name, vp] of [['desk', { width: 1280, height: 720 }], ['mob', { width: 390, height: 844 }]]) {
  if (ONLY && ONLY !== name) continue;
  console.log(`== ${name} ${vp.width}x${vp.height}`);
  const { p, errs } = await open(vp);
  const shot = async (tag) => { await p.waitForTimeout(350); const st = await p.evaluate(() => test.state()); (calls[name] ??= {})[tag] = st.calls; await p.screenshot({ path: `${OUT}/${name}-${tag}.png` }); return st; };
  const step = (s) => p.evaluate((s) => test.step(s), s);
  const state = () => p.evaluate(() => test.state());
  const run = (P, stop, maxT) => p.evaluate(([P, stop, maxT]) => { window.P_ ??= {}; return sim.run(window.P_.p = window.P_.p || sim.player(P), stop, maxT); }, [P, stop, maxT]);
  const newPlayer = (P) => p.evaluate((P) => { window.P_ = { p: sim.player(P) }; }, P);

  // --- start screen: grenade mode and level 1 by default, level 2 locked
  await shot('00-start');
  let lb = await p.evaluate(() => test.levelButton());
  check(lb.disabled && /🔒/.test(lb.text), `${name}: level 2 should start locked (${JSON.stringify(lb)})`);

  // a shot into the first cop's shield: blocked; he stays standing, shield up, and blocks the next one too
  const blockCheck = async (tag) => {
    const b0 = await state();
    await p.evaluate(() => { const [x, y] = test.shieldAim(0); test.aim(x, y); test.step(1.1); });
    let b1 = await state();
    check(b1.blocks === b0.blocks + 1, `${name} ${tag}: the shield did not block (blocks ${b0.blocks} -> ${b1.blocks})`);
    check(b1.copStand[0] && b1.cops === b0.cops, `${name} ${tag}: the cop is not standing with his shield up after a block (${JSON.stringify(b1.copStand)})`);
    check(!b1.warm.some((w) => w), `${name} ${tag}: a shield hit set off the love contagion (${b1.warm})`);
    await step(0.15); await shot(tag);
    await p.evaluate(() => { const [x, y] = test.shieldAim(0); test.aim(x, y); test.step(1.1); });
    b1 = await state();
    check(b1.blocks === b0.blocks + 2 && b1.copStand[0], `${name} ${tag}: the cop stopped blocking after a block (blocks ${b0.blocks} -> ${b1.blocks})`);
    await p.evaluate(() => { test.game.ammo += 2; }); // the two test shots are given back: the run goes on as the average player's
  };

  // --- level 1, grenade: aim, flight, impact, cops, a shield block, helicopter cameras, boss, win
  await p.evaluate(() => { test.reset('grenade', 1); test.step(0.9); });
  let s = await shot('01-aimX');
  check(s.st === 'aimX', `${name}: expected aimX, got ${s.st}`);
  await p.evaluate(() => { test.tap(); test.step(0.5); });
  s = await shot('02-aimY');
  check(s.st === 'aimY', `${name}: expected aimY after tap, got ${s.st}`);
  const w0 = s.words[2];
  await p.evaluate(([x, g]) => test.aim(x, g), [w0.mx, w0.g]);
  await step(0.9); await shot('03-flight');
  await step(0.62); s = await shot('04-impact');
  check(s.hp < 100, `${name}: first word shot did no damage (hp ${s.hp})`);
  await newPlayer(AVG);
  await run(AVG, 'g.copsOn > 0 && g.T - g.copEnter[0] > 1.5');
  s = await shot('05-cops');
  check(s.cops > 0, `${name}: cops never came (hp ${s.hp})`);
  await blockCheck('06-shield-block');
  await run(AVG, 'g.act !== 1');
  s = await state();
  check(s.act === 2, `${name}: the helicopter did not come (act ${s.act}, hp ${s.hp})`);
  await step(1.6); await shot('07-heli-in');
  await run(AVG, 'g.st === "aimX"'); await step(0.5); await shot('08-heli-aim');
  s = await state();
  check(s.camHit.length === 3 && s.camHit.every((h) => !h), `${name}: expected 3 live cameras (${s.camHit})`);
  await run(AVG, 'g.camHit.some((t) => t >= 0)'); await step(0.6); await shot('09-camera-smashed');
  // ammo after = before - shots fired + the bonus for the 3 cameras
  const h0 = await state();
  await run(AVG, 'g.act !== 2');
  s = await state();
  check(s.act >= 3 && s.ammo - h0.ammo + (s.shots - h0.shots) >= 6, `${name}: the cameras did not give their bonus (act ${s.act}, ammo ${h0.ammo} -> ${s.ammo}, shots ${s.shots - h0.shots})`);
  await step(0.5); await shot('10-act3');
  await run(AVG, 'g.act === 4'); await step(0.4); await shot('11-wall-explodes');
  s = await (async () => { await run(AVG, 'g.st === "aimX"'); return shot('12-boss'); })();
  check(s.act === 4 && s.st === 'aimX', `${name}: the boss fight did not start (act ${s.act}, st ${s.st}, ammo ${s.ammo})`);
  if (s.act !== 4) throw new Error(fails.join(' / '));
  // a hit on one of his objects destroys it
  await p.evaluate(() => { const [x, y] = test.spotAim(0); test.aim(x, y); test.step(1.6); });
  s = await state();
  check(s.boss.gone.some((x) => x), `${name}: a weak-spot hit destroyed no object (${s.boss.gone})`);
  await shot('12b-object-destroyed');
  await run(AVG, 'g.boss.items.some((i) => i.on && i.u > 0.45)'); await shot('13-boss-item');
  await run(AVG, 'g.boss.suck > 2'); await shot('14-boss-charge');
  s = await p.evaluate(() => { sim.run(window.P_.p); return test.state(); });
  console.log(`  level 1 average aim: ${s.st} act=${s.act} T=${s.T.toFixed(0)}s ammo=${s.ammo} score=${s.score} shots=${s.shots}`);
  check(s.st === 'win', `${name}: average aim did not win level 1 (act ${s.act}, ammo ${s.ammo})`);
  check(s.T > 100 && s.T < 200, `${name}: level 1 run length ${s.T.toFixed(0)} s outside 100-200 s`);
  await step(0.3); await shot('15-boss-blast');
  await step(1.8); await shot('16-win');
  await step(6); s = await shot('17-win-end');
  check(s.shown, `${name}: end screen not shown after win`);
  check(await p.evaluate(() => !document.getElementById('next').hidden), `${name}: no level 2 button after winning level 1`);
  lb = await p.evaluate(() => test.levelButton());
  check(!lb.disabled, `${name}: level 2 still locked after winning level 1`);

  // --- level 1, bad aim: never finds the words, loses in act 1
  await p.evaluate(() => test.reset('grenade', 1)); await newPlayer(BAD);
  await run(BAD);
  s = await state();
  console.log(`  level 1 bad aim: ${s.st} act=${s.act} hp=${s.hp} ammo=${s.ammo}`);
  check(s.st === 'lose', `${name}: bad aim did not lose (state ${s.st}, act ${s.act})`);
  await step(2.5); await shot('18-lose');
  await step(3); s = await shot('19-lose-end');
  check(s.shown, `${name}: end screen not shown after loss`);

  // --- level 1, mode amour: hearts, a shield block, cameras, boss ending
  await p.evaluate(() => { test.reset('amour', 1); test.step(0.9); });
  await shot('20-amour-aim');
  await newPlayer({ ...AVG, seed: 21 });
  await run(AVG, 'g.copsOn > 0 && g.T - g.copEnter[0] > 1.5');
  await blockCheck('21-amour-shield-block');
  // love contagion: a wall impact right behind the cop warms him up (cosmetic) ...
  let c0 = await state();
  await p.evaluate(() => { const [x, y] = test.nearAim(0); test.aim(x, y); test.step(1.5); });
  let c1 = await state();
  check(c1.warm[0] && c1.blocks === c0.blocks, `${name}: a wall hit next to the cop did not set off the contagion (warm ${c1.warm}, blocks ${c0.blocks} -> ${c1.blocks})`);
  await shot('21b-amour-contagion');
  // ... and his shield still blocks while he is warm
  c0 = await state();
  await p.evaluate(() => { const [x, y] = test.shieldAim(0); test.aim(x, y); test.step(0.8); });
  check((await state()).warm[0], `${name}: the contagion ended before the shield test`);
  await step(0.3);
  c1 = await state();
  check(c1.blocks === c0.blocks + 1 && c1.copStand[0], `${name}: the shield did not block during the contagion (blocks ${c0.blocks} -> ${c1.blocks})`);
  await p.evaluate(() => { test.game.ammo += 2; });
  await run(AVG, 'g.act === 2 && g.st === "aimX"');
  await run(AVG, 'g.camHit.some((t) => t >= 0)'); await step(0.8); await shot('22-amour-camera-hit');
  await run(AVG, 'g.act === 4 && g.st === "aimX"'); await shot('23-amour-boss');
  // love finale: the wall cops put their shields down and dance on the sidewalk, away from the line of fire
  const dance = await p.evaluate(() => test.game.cops.slice(0, test.game.copsOn).map((c) => ({ on: c.group.visible, shield: c.shield.visible, x: +c.group.position.x.toFixed(1) })));
  check(dance.length > 0 && dance.every((c) => c.on && !c.shield && Math.abs(c.x) > 8), `${name}: love finale: cops not dancing on the sidewalk (${JSON.stringify(dance)})`);
  await p.evaluate(() => { const [x, y] = test.spotAim(0); test.aim(x, y); test.step(1.3); }); await shot('23b-amour-object');
  s = await p.evaluate(() => { sim.run(window.P_.p); return test.state(); });
  console.log(`  level 1 amour average aim: ${s.st} act=${s.act} T=${s.T.toFixed(0)}s ammo=${s.ammo}`);
  check(s.st === 'win', `${name}: amour average aim did not win (act ${s.act})`);
  await step(0.8); await shot('24-amour-win');
  await step(2); await shot('25-amour-win2');

  // --- level 1, mode amour, bad aim: lost; the cops walk off arm in arm with him
  await p.evaluate(() => test.reset('amour', 1)); await newPlayer(BAD);
  await run(BAD);
  s = await state();
  check(s.st === 'lose', `${name}: amour bad aim did not lose (state ${s.st})`);
  await step(3.2); await shot('26-amour-lose');

  // --- level 2 (unlocked above), mode amour
  await p.evaluate(() => { test.reset('amour', 2); test.step(0.9); });
  await shot('30-n2-aim');
  await newPlayer({ ...AVG, seed: 33 });
  await run(AVG, 'g.act === 2 && g.st === "aimX"'); await step(0.6); await shot('31-n2-cameras');
  await run(AVG, 'g.act === 4 && g.st === "aimX"'); await shot('32-n2-boss');
  s = await p.evaluate(() => { sim.run(window.P_.p); return test.state(); });
  console.log(`  level 2 amour average aim: ${s.st} act=${s.act} T=${s.T.toFixed(0)}s ammo=${s.ammo}`);
  check(s.st === 'win', `${name}: level 2 average aim did not win (act ${s.act})`);
  await step(1.5); await shot('33-n2-win');

  // --- rules proven through window.test (desktop only: same code on the phone)
  if (name === 'desk') {
    await p.evaluate(() => { test.reset('grenade', 1); test.jump(4); test.step(6.5); });
    // a tap (real pointer event) on an item in flight: +2, no shot fired, aim state unchanged
    await p.evaluate(() => { test.throwNow(); test.step(1.6); });
    const it = (await p.evaluate(() => test.items()))[0];
    const before = await state();
    await p.mouse.click(it.x, it.y);
    s = await state();
    check(s.ammo === before.ammo + 2 && s.shots === before.shots && s.st === before.st && s.boss.items === before.boss.items - 1, `${name}: swat: ammo ${before.ammo}->${s.ammo}, shots ${before.shots}->${s.shots}, st ${before.st}->${s.st}, items ${before.boss.items}->${s.boss.items}`);
    console.log(`  swat: ammo ${before.ammo} -> ${s.ammo}, shots ${before.shots} -> ${s.shots}, state ${before.st} -> ${s.st}`);
    await step(0.2); await shot('40-swat');
    // a tap next to nothing still aims
    await p.mouse.click(40, 360); s = await state();
    check(s.st === 'aimY', `${name}: a tap away from items should lock the direction (st ${s.st})`);
    // an item that lands costs 1
    await p.evaluate(() => { test.reset('grenade', 1); test.jump(4); test.step(6.5); test.throwNow(); test.step(0.1); });
    let a0 = (await state()).ammo; await step(4); s = await state();
    check(s.ammo === a0 - 1, `${name}: landed item: ammo ${a0} -> ${s.ammo}`);
    console.log(`  landed item: ammo ${a0} -> ${s.ammo}`);
    // the super attack steals 4 when nobody stops it
    await p.evaluate(() => { test.game.boss.thr = 99; test.chargeNow(); test.step(0.1); });
    a0 = (await state()).ammo; await step(6.3); s = await state();
    check(s.ammo === a0 - 4 && s.boss.suck < 0, `${name}: super attack: ammo ${a0} -> ${s.ammo}`);
    console.log(`  super attack: ammo ${a0} -> ${s.ammo}`);
    // ... and a weak-spot hit during the charge cancels it (only the shot is spent)
    await p.evaluate(() => { test.game.boss.thr = 99; test.chargeNow(); test.step(1); });
    a0 = (await state()).ammo;
    await p.evaluate(() => { const [x, y] = test.spotAim(0); test.aim(x, y); test.step(1.6); });
    s = await state();
    const cancelled = s.boss.suck < 0;
    await step(5); const s2 = await state();
    check(cancelled && s2.ammo === a0 - 1, `${name}: cancel: suck ${s.boss.suck}, ammo ${a0} -> ${s2.ammo}`);
    console.log(`  super attack cancelled by a weak-spot hit: ${cancelled}, ammo ${a0} -> ${s2.ammo}`);
    // same date, same boss: spot order and item sequence, whatever the player does
    const seq = await p.evaluate(() => {
      const one = (shoot) => { test.reset('grenade', 1); test.jump(4); test.step(6.5); for (let i = 0; i < 12; i++) { if (shoot && test.game.st === 'aimX') { const [x, y] = test.spotAim(0); test.aim(x, y); } test.step(2.5, false); } return test.state().boss.log.join(','); };
      const a = one(false), b = one(true), c = one(false);
      test.game.seed = '2026-12-05'; const d = one(false); test.game.seed = '2026-12-04';
      return { a, b, c, d };
    });
    // a player who kills the boss sooner sees fewer throws: compare what both saw
    const items = (x, n = 99) => x.split(',').filter((e) => e.startsWith('item')).slice(0, n).join(',');
    const spots = (x) => x.split(',').filter((e) => e.startsWith('spot'));
    check(seq.a === seq.c, `${name}: same date, same play, different boss sequence`);
    check(items(seq.a, 5) === items(seq.b, 5) && spots(seq.b).join().startsWith(spots(seq.a).join()), `${name}: same date, other play: item or spot sequence differs (${items(seq.a)} | ${items(seq.b)})`);
    check(seq.a !== seq.d, `${name}: another date gave the same boss sequence`);
    console.log(`  boss sequence 2026-12-04: ${seq.a}\n  boss sequence 2026-12-05: ${seq.d}`);
    // challenge link carries the level
    const url = await p.evaluate(() => import('./challenge.js').then((m) => m.challengeUrl('https://x/y/', '2026-12-04', 1234, 'Ana', 2)));
    const back = await p.evaluate((u) => import('./challenge.js').then((m) => m.readChallenge(new URL(u).search)), url);
    check(back.level === 2 && /[?&]l=2/.test(url), `${name}: challenge link lost the level (${url})`);
  }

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
