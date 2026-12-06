// Game: V1's state machine and rules, words as targets, two ways to aim (Normal:
// the two beat-locked meters, a laser for the direction then a gauge for the
// height; Simple: tap where you throw, beat timing as precision), four acts (wall, helicopter cameras or drones, rest
// of the wall, boss in 3 phases), level 2's wind and crossing cows, camera
// direction, and per-frame orchestration of the scene. Mode-specific words and
// looks come from theme.js, the numbers from config.js (rulesFor(difficulty)).
import * as THREE from 'three';
import { rulesFor, STORAGE_KEY, BPM } from './config.js?v=c5ad442da2';
import { Avatar, pose, placement, cl, sm, lp } from './avatar.js?v=c5ad442da2';
import { World, blobs } from './world.js?v=c5ad442da2';
import { Wall } from './wall.js?v=c5ad442da2';
import { Cop, NONE } from './cops.js?v=c5ad442da2';
import { Heli, ZH } from './heli.js?v=c5ad442da2';
import { Boss } from './boss.js?v=c5ad442da2';
import { ZLANE, COW_HW, COW_H } from './country.js?v=c5ad442da2';
import { THEMES } from './theme.js?v=c5ad442da2';
import { rng, today } from './seed.js?v=c5ad442da2';
import { pick, toScreen } from './pick.js?v=c5ad442da2';
import { createFx } from './fx.js?v=c5ad442da2';
import { createPost } from './post.js?v=c5ad442da2';
import { toon, mergeParts, M4 } from './toon.js?v=c5ad442da2';

export const Z0 = -15, ZW = -0.4, ZC = -9, TF = 1.0, GRAV = 4.2;
const SHIELD_TOP = 4.45, WALL_TOP = 14.6, LOW = 0.4;
// Normal aim: the gauge g (0-1) maps to a height on the act's plane; below SHORT the shot
// falls short, above OVER it flies over. The laser sweeps x in -AMP..AMP on the same plane.
const SHORT = 0.18, OVER = 0.94, AMP = 7.4;
const hitY = (g) => (g > OVER ? 19 : 0.6 + (g - SHORT) / (OVER - SHORT) * 13.2);
const gForY = (y) => SHORT + (y - 0.6) / 13.2 * (OVER - SHORT);
const tri = (x) => { x = ((x % 2) + 2) % 2; return x < 1 ? x : 2 - x; };
const MAX_FLIGHT = 2; // shots in the air at once: more is unreadable
const PILE_MAX = 30;
const HALF_BEAT = 30 / BPM; // the worst timing: half a beat off
const READY = new Set(['aim', 'aimX', 'aimY']); // waiting for the player's aim (Simple: aim; Normal: aimX, then aimY)
const AIMING = new Set([...READY, 'wait']);
// feature-detected: navigator.vibrate does not exist on iOS
const buzz = (p) => { try { navigator.vibrate?.(p); } catch (_) { /* not allowed */ } };
const POSE = { ...NONE }; // reused every frame, no allocation
const copPose = (walk, run, ph, hold, fear, reach, back) => { POSE.walk = walk; POSE.run = run; POSE.ph = ph; POSE.hold = hold; POSE.fear = fear; POSE.reach = reach; POSE.back = back; return POSE; };

function grenadeGeometry() {
  return mergeParts([
    [new THREE.IcosahedronGeometry(0.2, 1), 0x6a8435, M4(0, 0, 0, 0, 0, 0, 1, 1.18, 1)],
    [new THREE.CylinderGeometry(0.205, 0.205, 0.07, 10), 0xffc50a, M4(0, 0.02, 0)],
    [new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8), 0x9aa3b4, M4(0, 0.26, 0)],
    [new THREE.BoxGeometry(0.05, 0.03, 0.26), 0xc9d1dd, M4(0, 0.29, -0.11, 0.5)],
    [new THREE.TorusGeometry(0.06, 0.012, 4, 10), 0xc9d1dd, M4(0.09, 0.31, 0, 0, Math.PI / 2)],
  ]);
}
// a plump 3D heart: the classic heart curve, swept into two rounded halves
function heartGeometry() {
  const nt = 36, nr = 7, pos = [], idx = [];
  const pt = (i, j, s) => {
    const t = i / nt * Math.PI * 2, r = Math.sin(j / nr * Math.PI / 2);
    const x = Math.sin(t) ** 3, y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) / 16;
    return [x * r, y * r, s * 0.48 * Math.cos(j / nr * Math.PI / 2) ** 0.8];
  };
  for (const s of [-1, 1]) {
    const b = pos.length / 3;
    for (let j = 0; j <= nr; j++) for (let i = 0; i < nt; i++) pos.push(...pt(i, j, s));
    for (let j = 0; j < nr; j++) for (let i = 0; i < nt; i++) {
      const a = b + j * nt + i, c = b + j * nt + (i + 1) % nt, d = a + nt, e = c + nt;
      if (s > 0) idx.push(a, c, e, a, e, d); else idx.push(a, e, c, a, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return mergeParts([[g, 0xff1f55, M4(0, 0, 0, 0, 0, 0, 0.3, 0.3, 0.3)]]);
}

export class Game {
  constructor(canvas, assets, audio, hud) {
    this.canvas = canvas; this.audio = audio; this.hud = hud; this.logo = assets.logo;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.info.autoReset = false;
    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.3, 300);
    this.world = new World(scene);
    this.wall = new Wall(scene);
    this.avatar = new Avatar(assets.avatar, scene);
    this.cops = [new Cop(scene), new Cop(scene)];
    this.heli = new Heli(scene);
    this.boss = new Boss(scene);
    this.fx = createFx(scene);
    this.blob = blobs(scene, 16);
    this.geos = { grenade: grenadeGeometry(), heart: heartGeometry() };
    const gm = toon({ vertexColors: true }, { rim: 0.6 });
    // shots on the tee and in the air: one instanced draw
    this.gren = new THREE.InstancedMesh(this.geos.grenade, gm, MAX_FLIGHT + 2); this.gren.frustumCulled = false; scene.add(this.gren);
    this.balls = Array.from({ length: MAX_FLIGHT }, () => ({ on: false, t: 0, x: 0, y: 0, short: false, over: false, land: 0, checked: false, ck2: false, ck3: false, ob: false, wind: 0, mult: 1 }));
    this.pile = new THREE.InstancedMesh(this.geos.grenade, gm, PILE_MAX); scene.add(this.pile);
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.4), transparent: true, opacity: 0.8 }), 10 * MAX_FLIGHT);
    this.trail.frustumCulled = false; scene.add(this.trail);
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2, 2.2) }), 12);
    this.dots.frustumCulled = false; scene.add(this.dots);
    const pl = placement(Z0); this.off = pl.off; this.ballY = pl.ballY;
    this.post = createPost(r, scene, this.camera);
    this.camPos = new THREE.Vector3(-6, 3, Z0 - 6); this.camAt = new THREE.Vector3(0, 3, Z0 + 3);
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._e = new THREE.Euler();
    this.flashPos = new THREE.Vector3(0, 3, -1);
    this.target = new THREE.Vector3(0, 0, Z0); // where the boss aims his items
    this._tap = { x: 0, y: 0, gx: 0, gz: null }; this._ret = { x: 0, y: 0, gx: 0, gz: null };
    this.hoverS = null; // last pointer position (CSS px): the reticle follows it
    this.pin = null; // world point of the last tap: the reticle stays on it until the pointer moves
    this.T = 0; this.st = 'start'; this.ts = 0; this.timeScale = 1; this.slowLeft = 0;
    this.lastBeat = 0; this.shake = 0; this.flashK = 0; this.white = 0;
    this.blasts = [];
    this.seed = today(); // daily wall: the layout of a run comes from the date
    this.level = 1; this.theme = THEMES.grenade; this.setDiff('normal');
    this.tg = [0, 1, 2].map(() => ({ g: 0, hp: 0 })); // the gauge's target ticks (Normal)
    this.newRound(false);
    this.st = 'start';
    this.resize();
  }

  setTheme(id) {
    this.theme = THEMES[id] || THEMES.grenade;
    this.gren.geometry = this.pile.geometry = this.geos[this.theme.projectile];
    this.trail.material.color.setRGB(...this.theme.trail);
  }
  setLevel(n) { this.level = n; this.fx.day = n === 2; this.world.setLevel(n); this.wall.uniforms.uIvy.value = n === 2 ? 1 : 0; this.boss.setVariant(n === 2 ? 'proprio' : 'patron'); }
  // 'normal' (the two meters), 'simple' (tap where you throw, same numbers) or 'hard'
  // ("Difficile": the meters, HARD's numbers; hidden for now). Each has its own record and daily seed.
  setDiff(d) { this.diff = d === 'hard' || d === 'simple' ? d : 'normal'; this.meter = this.diff !== 'simple'; this.R = rulesFor(this.diff); }
  get recordKey() { return STORAGE_KEY + (this.level > 1 ? '-n' + this.level : '') + (this.diff !== 'normal' ? '-' + this.diff : ''); }
  // level 2 calls the act-2 targets drones: same rules, other words
  cw(t) { return this.level === 2 ? t.replace(/une caméra/g, 'un drone').replace(/CAMÉRA/g, 'DRONE').replace(/caméra/g, 'drone').replace(/Elles filment/g, 'Ils filment') : t; }
  // the boss's own name in the generic texts (LE PATRON on level 1)
  bw(t) { const w = this.boss.V.word; return t.replace(/PATRON/g, w).replace(/patron/g, w.toLowerCase()); }

  // ---- round ----
  newRound(go = true) {
    // same date (level and difficulty), same run: markers, sway, cop patrols, boss spots and items,
    // off-beat drift directions, wind, drones and cows. Run time restarts at 0.
    const R = this.R, key = 'pwsm:' + this.seed + (this.level > 1 ? ':n' + this.level : '') + (this.diff !== 'normal' ? ':' + this.diff : '');
    const rnd = rng(key);
    this.rngSpot = rng(key + ':spots'); this.rngItem = rng(key + ':items'); this.rngAim = rng(key + ':aim');
    const rw = rng(key + ':wind'), C = R.country, two = this.level === 2;
    this.windP = { a: two ? C.wind : 0, w: C.windRate, p1: rw() * 6.283, p2: rw() * 6.283 }; this.wind = 0;
    this.heli.setDrones(two, rng(key + ':drones'), C.droneSpeed, C.droneSize);
    this.world.country.setLane(two, rng(key + ':cows'), C.cowSpeed);
    this.T = 0;
    this.copP = [0, 1].map(() => ({ w: 0.6 + rnd() * 0.5, ph: rnd() * 6.283, amp: 4.6 + rnd() * 1.2 }));
    this.ammo = R.grenades + (this.level === 2 ? R.l2.grenades : 0); this.hp = R.wallHp; this.score = 0; this.combo = 0; this.shots = 0;
    this.act = 1; this.camHit = [-1, -1, -1]; this.camY = [0, 0, 0]; this.camX = [0, 0, 0]; this.blocks = 0; this.cowBlocks = 0;
    for (const b of this.balls) b.on = false;
    this.chain = 0; this.launchT = -9; this.lastHitT = 0; this.stopT = 0; this.audio.setOpen(0); this.hud.streak(0, 1);
    this.blasts.length = 0; this.shake = 0; this.winT = this.loseT = this.breakT = 0; this.wallDone = false; this.shown = false; this.phi = -0.12;
    this.copsOn = 0; this.retT = -9; this.pin = null; this.tx = 0; this.ty = 0; this.obX = false; this.copEnter = [0, 0]; this.warm = [-9, -9];
    this.white = 0; this.timeScale = 1; this.slowLeft = 0; this.nextSnd = 3; this.chopT = 0; this.hurtT = -9; this.countdown = -1;
    this.wall.reset(rnd); this.fx.clear(); this.heli.hide(); this.boss.hide(); this.audio.stopCharge();
    this.hud.msgUntil = 1e-9; this.hud.tick(1); this.hud.clearPops();
    if (go) this.ready();
  }
  set(s) { this.st = s; this.ts = this.T; }
  ready() { this.set(this.meter ? 'aimX' : 'aim'); }
  inFlight() { let n = 0; for (const b of this.balls) if (b.on) n++; return n; }
  // streak multiplier from consecutive on-beat shots: x2 after 2, x3 after 4
  level_() { return this.chain >= 4 ? 3 : this.chain >= 2 ? 2 : 1; }
  // level 2: sideways wind at T (world units a shot is pushed at the wall), seeded, two slow waves
  windAt(T) { const W = this.windP; return W.a * (0.7 * Math.sin(T * W.w + W.p1) + 0.3 * Math.sin(T * W.w * 2.7 + W.p2)); }
  burst(x, y, z, big) { if (this.theme.burst === 'love') this.fx.love(x, y, z, big); else this.fx.blast(x, y, z, big); }

  lock(ob) {
    const lv = this.level_();
    if (ob) { this.chain++; this.audio.onBeat(); this.beatFlash = 1; }
    else { this.chain = 0; this.audio.tick2(); }
    const nl = this.level_();
    if (ob) this.hud.onBeat(nl > lv ? nl : 0);
    this.hud.streak(this.chain, nl);
    this.audio.setOpen(Math.min(1, this.chain / 4));
    return ob;
  }

  // ---- aim: tap where you throw ----
  // Screen point (CSS px) -> the point on the plane of the current act's targets: the wall
  // (and the boss, just behind it) or, in act 2, the hanging cameras / drones. Only that plane
  // is read: whatever stands in front of it (a cop and his shield, a cow) is never a target.
  // The lob then flies to the point, and meets a shield or a cow on the way, or not.
  // out.gz: where a tap below the wall meets the ground (a short shot), else null.
  planeAt(cx, cy, out) {
    const c = this.camera, z = this.act === 2 ? ZH : ZW;
    const v = this._v3.set(cx / innerWidth * 2 - 1, 1 - cy / innerHeight * 2, 0.5).unproject(c).sub(c.position);
    const t = (z - c.position.z) / v.z;
    if (!(t > 0)) return null;
    out.x = c.position.x + v.x * t; out.y = c.position.y + v.y * t; out.gz = null; out.gx = out.x;
    if (out.y < LOW && v.y < 0) { const tg = -c.position.y / v.y; out.gz = c.position.z + v.z * tg; out.gx = c.position.x + v.x * tg; }
    return out;
  }
  canThrow() { return this.st === 'aim' && this.inFlight() < MAX_FLIGHT && this.ammo > 0; }
  // a real pointer move unpins the reticle (a finger's jitter during a tap does not)
  hover(cx, cy) {
    const h = this.hoverS;
    if (this.pin && h && Math.hypot(cx - h[0], cy - h[1]) < 12) return;
    this.hoverS = [cx, cy]; this.pin = null;
  }
  // a tap on the play area (not on a flying item): throw toward it
  tapAt(cx, cy) {
    if (this.meter) return this.tap();
    this.hoverS = [cx, cy]; this.retT = this.T;
    // pin the reticle to the tapped spot on the plane: the camera push that follows the
    // shot must not slide the cross off the word the player aimed at
    const p = this.planeAt(cx, cy, this._tap);
    this.pin = p ? { x: p.x, y: p.y, act: this.act } : null;
    if (!this.canThrow()) { if (this.st === 'aim') this.audio.tick2(); return false; }
    return !!p && this.throwAt(p.x, p.y, undefined, p.gz, p.gx);
  }
  // Throw toward (x, y) on the act's plane. off: seconds off the beat (undefined = now, from the
  // music clock). Within beatWindow the shot lands dead-on and feeds the streak; off the beat it
  // drifts from the point in proportion to the timing error, in a direction drawn from the run's
  // seeded stream (the same inputs give the same run). gz/gx: ground point of a short tap.
  throwAt(x, y, off, gz = null, gx = x) {
    if (!this.canThrow()) return false;
    const R = this.R, e = Math.abs(off ?? this.audio.offBeat()), ob = this.lock(e <= R.beatWindow);
    const k = ob ? 0 : cl((e - R.beatWindow) / (HALF_BEAT - R.beatWindow)), a = this.rngAim() * 6.283;
    const dx = Math.cos(a) * R.drift * k; // a drift that ends below the wall keeps its x on the ground too
    this.launch(x + dx, y + Math.sin(a) * R.drift * k * 0.7, ob, gz, gx + dx);
    return true;
  }

  // ---- aim, Normal: two meters locked by taps ----
  // meter half-cycle in beats: faster near the end of the wall or the boss
  halfBeats() {
    const S = this.R.sweepBeats, fast = this.act === 4 ? this.boss.hp <= this.R.fastAt * this.boss.max : this.hp <= this.R.fastAt * this.R.wallHp;
    return fast ? S.fast : S.normal;
  }
  // the laser's x and the gauge's g at a beat (the music clock): both move on the beat grid
  // (level 2: the laser reaches a bit further, so the player can lead the wind)
  laserX(beat) { return (AMP + this.windP.a) * Math.cos(Math.PI * beat / this.halfBeats() + 1.1); }
  gaugeAt(beat) { return tri((beat - this.y0Beat) / this.halfBeats()); }
  // first tap locks the direction, second the height and throws. Each lock on the beat feeds
  // the streak, as in V1; the meters are the precision, so a meter shot never drifts.
  tap() {
    if (this.st === 'aimX') {
      this.obX = this.lock(Math.abs(this.audio.offBeat()) <= this.R.beatWindow);
      this.y0Beat = Math.floor(this.audio.beat); this.ty = 0; this.set('aimY');
      return true;
    }
    if (this.st !== 'aimY') return false;
    if (this.inFlight() >= MAX_FLIGHT || this.ammo <= 0) { this.audio.tick2(); return false; }
    const ob = this.lock(Math.abs(this.audio.offBeat()) <= this.R.beatWindow) && this.obX;
    this.meterShot(this.tx, this.ty, ob);
    return true;
  }
  // a locked (x, g) -> a shot through that point of the act's plane (a short one lands on the ground)
  meterShot(x, g, ob) {
    if (g >= SHORT) this.launch(x, hitY(g), ob, null, x);
    else { const land = 0.3 + 0.55 * cl(g / SHORT); this.launch(x, 0, ob, Z0 + land * (ZW - Z0), x * land); }
    if (this.st !== 'wait') this.ready();
  }
  // test hook: lock both meters at plane point (x, y) (y < 0.6: short), optionally both on the beat
  lockAt(x, y, ob = false) {
    if (!READY.has(this.st) || !this.meter || this.inFlight() >= MAX_FLIGHT || this.ammo <= 0) return false;
    this.lock(ob); this.lock(ob);
    this.meterShot(x, y < 0.6 ? SHORT / 2 : gForY(y), ob);
    return true;
  }
  // the gauge's target ticks for the current act: words, cameras / drones, or the boss's two spots
  targets() {
    const tg = this.tg, T = this.T;
    for (let i = 0; i < 3; i++) {
      let y = 0, live = false;
      if (this.act === 2) { y = this.heli.camAt(i, T).y; live = this.camLive(i); }
      else if (this.act === 4) { if (i < 2) { this.boss.spot(i, T, this._v3); y = this._v3.y; live = this.boss.on; } }
      else { const w = this.wall.words[i]; y = w.y; live = w.hp > 0; }
      tg[i].g = cl(gForY(y)); tg[i].hp = live ? 1 : 0;
    }
    return tg;
  }

  // a tap on a luxury item in flight destroys it; returns true when the tap was used
  swat(cx, cy) {
    if (this.act !== 4 || !AIMING.has(this.st)) return false;
    const n = this.boss.livePoints();
    const i = pick(this.camera, this.boss.pts, n, cx, cy, Math.max(48, Math.min(innerWidth, innerHeight) * 0.09), this._v3);
    if (i < 0) return false;
    this.smash(this.boss.live[i]);
    return true;
  }
  smash(it) {
    it.on = false; this.boss.itemPos(it, it.pos);
    this.ammo += this.R.boss.swat; this.score += 150;
    this.burst(it.pos.x, it.pos.y, it.pos.z, false); this.audio.swat(); buzz(15);
    this.hud.say(`DÉTRUIT ! +${this.R.boss.swat} ${this.theme.emoji}`, '', this.T, 1, 'good');
    if (this.st === 'wait') this.ready();
  }

  // a shot that will pass through (px, py) on the act's plane (b.x, b.y: where it meets the wall
  // plane), bent sideways by the wind it meets on level 2
  launch(px, py, ob, gz, gx) {
    this.ammo--; this.shots++;
    const b = this.balls.find((x) => !x.on), y0 = 0.2, G = GRAV * TF * TF;
    const u = this.act === 2 ? (ZH - Z0) / (ZW - Z0) : 1;
    b.on = true; b.t = 0; b.wind = this.windAt(this.T);
    b.short = py < LOW; b.land = b.short ? cl(((gz ?? ZW) - Z0) / (ZW - Z0), 0.15, 0.95) : 1;
    b.x = (b.short ? gx : px) / (b.short ? b.land : u); b.y = (py - y0 + G * u * u) / u - G + y0;
    b.over = b.y > WALL_TOP; b.checked = false; b.ck2 = false; b.ck3 = false; b.ob = ob; b.mult = this.level_();
    this.audio.hammer(); this.audio.swoosh(); this.shake = Math.max(this.shake, 0.12);
    this.stopT = Math.max(this.stopT, 0.06); buzz(12); this.launchT = this.T;
    this.fx.sparks.emit(0, this.ballY, Z0, 0, 3, 4, 0.3, 0.08, 0.04, [6, 5, 3, 1], [2, 1, 0.3, 0]);
    for (let i = 0; i < 8; i++) this.fx.sparks.emit(0, this.ballY, Z0, (Math.random() - 0.5) * 6, Math.random() * 5, 3 + Math.random() * 5, 0.25, 0.07, 0.03, [6, 5, 3, 1], [2, 1, 0.3, 0]);
    if (this.ammo <= 0) this.set('wait');
  }
  ballPos(b, t, out) {
    const u = t / TF, y0 = 0.2;
    if (b.short) { const k = Math.min(1, u / b.land), f = k * b.land; return out.set(b.x * f + b.wind * f * f, y0 + 3.2 * b.land * 4 * k * (1 - k), lp(Z0, lp(Z0, ZW, b.land), k)); }
    const vy = (b.y - y0 + GRAV * TF * TF) / TF;
    return out.set(b.x * u + b.wind * u * u, y0 + vy * t - GRAV * t * t, lp(Z0, ZW, u));
  }

  copX(i) {
    const T = this.T, c = this.copP[i], patrol = Math.sin(T * c.w + c.ph) * c.amp;
    const k = sm(0, 1.4, T - this.copEnter[i]);
    return lp(i === 0 ? 15 : -15, patrol, k);
  }
  // a wall cop whose shield blocks shots (a block changes nothing for him)
  copReady(i) { return (this.act === 1 || this.act === 3) && i < this.copsOn && this.T - this.copEnter[i] > 1.2; }
  // level 2: x of the crossing cows that can stand in a shot's way (acts 1 to 3), else []
  cowXs(T = this.T) { const c = this.world.country; return c.lane && this.act < 4 ? c.lane.map((_, i) => c.laneX(i, T)[0]) : []; }

  boom(x, y, z, big) {
    this.burst(x, y, z, big);
    if (this.theme.burst === 'love') this.audio.pop(big); else this.audio.boom(big);
    this.shake = Math.max(this.shake, big ? 0.6 : 0.28);
    this.flashK = big ? 2.2 : 1.1; this.flashPos.set(x, Math.max(1, y), z - 1.2);
  }
  // shots in the air when an act changes are given back
  refund() { for (const b of this.balls) if (b.on) { b.on = false; this.ammo++; } }

  // ---- acts ----
  startHeli() {
    this.act = 2; this.refund(); this.combo = 0;
    this.hp = Math.max(this.hp, this.R.heliAt * this.R.wallHp - 5);
    this.camHit.fill(-1); this.heli.start(this.T);
    this.set('heli');
    this.hud.say('ALERTE ! SURVEILLANCE !', this.level === 2 ? '3 drones de surveillance arrivent' : 'L’hélico descend 3 caméras', this.T, 2.6, 'blue');
    this.audio.siren(2.4);
  }
  heliDone() {
    this.act = 3; const bonus = this.R.heliBonus + (this.level === 2 ? this.R.l2.heliBonus : 0); this.ammo += bonus; this.heli.leave(this.T + 1.6);
    this.hud.say('BIEN JOUÉ ! FINIS LE MUR !', `+${bonus} ${this.theme.ammo}`, this.T, 2.4, 'good');
    if (this.wall.words.every((x) => x.hp <= 0)) this.startBreak();
  }
  startBreak() {
    this.act = 4; this.refund(); this.combo = 0;
    this.hp = 0; this.score += 1000; this.ammo += this.R.breakBonus;
    this.breakT = this.T; this.blasts.length = 0; this.world.country.setLane(false); // the cows go back to their meadow
    this.set('break');
    this.hud.say('LE MUR EXPLOSE !', '', this.T, 2.4, 'big');
    this.timeScale = 0.22; this.slowLeft = 1.1;
    this.boom(0, 4.5, -0.8, true); this.white = 1; this.audio.setOpen(1);
    this.boss.start(this.T + 0.4, this.rngSpot, this.rngItem, this.R.boss);
  }
  winGame() {
    this.score += this.ammo * 400 + 2000;
    for (const x of this.balls) x.on = false;
    for (const it of this.boss.items) it.on = false;
    this.boss.end(this.T); this.audio.stopCharge(); this.audio.setOpen(1);
    this.winT = this.T; this.set('win');
    this.hud.say(this.bw(this.theme.bossEnd), '', this.T, 3, 'big');
    const bx = this.boss.x(this.T), bz = this.boss.z(this.T), love = this.theme.burst === 'love';
    this.timeScale = 0.3; this.slowLeft = 0.8;
    if (love) { this.burst(bx, 8, bz - 2, true); this.audio.pop(true); this.white = 0.45; }
    else {
      // his fortune bursts out of him (cash, gold, champagne); he is left in his plain suit and runs
      this.audio.boom(true); this.shake = 0.6; this.white = 0.6; this.flashK = 1.6; this.flashPos.set(bx, 6, bz - 2);
      this.fx.rings.emit(bx, 6.5, bz - 2, 0, 0, 0, 0.6, 1, 14, [3, 2.4, 0.6, 1], [0.8, 0.5, 0.1, 0]);
      for (let i = 0; i < 20; i++) this.fx.sparks.emit(bx, 6.5, bz - 2, (Math.random() - 0.5) * 16, Math.random() * 12, -Math.random() * 8, 0.6, 0.12, 0.05, [6, 4.5, 1.2, 1], [2, 1, 0.2, 0]);
    }
    // banknotes, gold and champagne bottles rain down in both modes
    for (let i = 0; i < 70; i++) this.fx.debris.emit(bx + (Math.random() - 0.5) * 4, 5 + Math.random() * 4, bz - 1.5, (Math.random() - 0.5) * 12, 4 + Math.random() * 9, -2 - Math.random() * 7, 0.3 + (i % 5 === 0 ? 0.2 : 0), FORTUNE[i % FORTUNE.length]);
  }
  lose() {
    this.loseT = this.T; this.set('lose'); this.audio.stopCharge();
    for (const it of this.boss.items) it.on = false;
    this.hud.say(this.theme.empty, '', this.T, 2.5, 'bad'); this.audio.siren(3); this.audio.setOpen(1);
  }
  // test hook: jump to an act (2 helicopter, 3 rest of the wall, 4 boss)
  jump(act) {
    if (act >= 2 && this.act < 2) { this.hp = this.R.heliAt * this.R.wallHp; this.startHeli(); }
    if (act === 2) return;
    if (this.act === 2) { this.camHit.fill(this.T - 9); this.heliDone(); this.heli.hide(); }
    if (act === 4 && this.act < 4) this.startBreak();
  }

  bossEvent(type, it) {
    const T = this.T, B = this.R.boss, V = this.boss.V;
    if (type === 'throw') this.audio.swoosh();
    else if (type === 'land') {
      this.ammo = Math.max(0, this.ammo - B.land); this.shake = Math.max(this.shake, 0.35); this.hurtT = T; buzz(40);
      this.fx.puff(it.to.x, it.to.y, it.to.z); this.audio.ouch();
      this.hud.say(`AÏE ! −${B.land} ${this.theme.emoji}`, 'Touche les objets en vol', T, 1.1, 'bad');
    } else if (type === 'charge') {
      this.audio.charge(6); this.countdown = -1;
      this.hud.say(`${V.superName} !`, 'Touche une cible pour l’arrêter', T, 1.4, 'blue');
    } else if (type === 'steal') {
      const n = Math.min(B.steal, this.ammo); this.ammo -= n; this.shake = Math.max(this.shake, 0.4); buzz([30, 30, 60]);
      const bx = this.boss.x(T), bz = this.boss.z(T);
      for (let i = 0; i < n * 5; i++) this.fx.hearts.emit(this.off[0] + 1.5, 1, Z0 - 1.5, bx * 0.5 + (Math.random() - 0.5) * 4, 8 + Math.random() * 4, (bz - Z0) * 0.6, 1.4, 0.5, 0.2, this.theme.burst === 'love' ? [1.6, 0.12, 0.3, 1] : [0.9, 1.1, 0.4, 1], [1, 0.4, 1.2, 0]);
      this.hud.say(`${V.steal} ${n} ${n > 1 ? this.theme.ammo.toUpperCase() : this.theme.ammo1.toUpperCase()} !`, '', T, 1.8, 'bad');
    }
  }

  result(kind, p, b, w, crit) {
    const R = this.R, B = R.boss, th = this.theme, V = this.boss.V;
    let msg = '', sub = '', dmg = 0, pts = 0, style = '', bossDmg = 0;
    const mult = b.mult, beat = b.ob ? R.onBeatDamage : 0;
    this.lastHitT = this.T; this.lastP = [p.x, p.y, p.z]; // where the last shot ended (tests)
    if (kind === 'word') {
      this.combo++;
      dmg = R.wordDamage + Math.min(R.comboMax, (this.combo - 1) * R.comboStep) + (crit ? R.critBonus : 0) + beat + (mult - 1) * R.streakDamage;
      this.stopT = Math.max(this.stopT, 0.09); buzz(30);
      pts = 500 * this.combo + (crit ? 250 : 0);
      w.hits++;
      if (w.hits >= R.wordHits) {
        w.hp = 0; this.wall.smashWord(w, this.T, this.fx); buzz([40, 30, 70]);
        msg = `${w.text.replace('!!!', '')} : ${th.destroyed}`; style = 'big'; pts += 1000;
      } else {
        this.wall.crater(p.x, p.y, crit ? 1.5 : 1.2, 2, this.T, this.fx); this.wall.newMarker(w);
        msg = crit ? th.crit : th.wordHit;
      }
      if (this.combo > 1) sub = `COMBO ×${this.combo}`;
    } else if (kind === 'wall') {
      dmg = R.wallDamage; pts = 100;
      this.wall.crater(p.x, p.y, 0.9, 1, this.T, this.fx);
      msg = th.wallHit; sub = this.hint(p);
    } else if (kind === 'cam') {
      this.combo++; pts = 600;
      msg = this.cw(th.camHit); sub = this.cw(`CAMÉRAS ${this.camHit.filter((t) => t >= 0).length}/3`); style = 'good';
    } else if (kind === 'spot') {
      // juice: hit-stop (game clock only, the music keeps going), a shove, a damage number
      this.combo++; this.stopT = Math.max(this.stopT, 0.08); this.shake = Math.max(this.shake, 0.24); buzz(30);
      bossDmg = Math.round(B.spot + Math.min(B.comboMax, (this.combo - 1) * B.comboStep) + beat + (mult - 1) * R.streakDamage + (crit ? B.crit : 0));
      pts = 500 * Math.min(this.combo, 5) + (crit ? 250 : 0);
      msg = crit ? th.crit : th.bossHit(V.names[w]); if (this.combo > 1) sub = `COMBO ×${this.combo}`;
      this.hud.pop(p, crit ? `CRITIQUE −${bossDmg}` : `−${bossDmg}`, crit ? 'crit' : '', th.burst === 'love', this.T);
      if (this.boss.cancel()) { this.audio.stopCharge(); pts += B.cancel; msg = `ATTAQUE ANNULÉE ! +${B.cancel}`; style = 'big'; }
    } else if (kind === 'body') {
      bossDmg = B.body; pts = 100; msg = th.bossBody; sub = 'Vise les cibles qui brillent';
      this.stopT = Math.max(this.stopT, 0.04); this.shake = Math.max(this.shake, 0.12);
      this.hud.pop(p, `−${bossDmg}`, 'small', th.burst === 'love', this.T);
    } else if (kind === 'block') {
      this.combo = 0; this.blocks++; msg = 'BLOQUÉ !'; sub = 'Le bouclier arrête tout : vise plus haut, ou attends qu’il passe'; style = 'blue';
    } else if (kind === 'cow') {
      this.combo = 0; this.cowBlocks++; msg = 'MEUH !'; sub = 'La vache est sur le chemin : vise plus haut, ou attends qu’elle passe'; style = 'blue';
    } else {
      this.combo = 0;
      if (kind === 'short') { msg = 'TROP COURT !'; sub = this.meter ? 'Arrête le viseur plus haut' : 'Touche plus haut, sur le mur'; }
      else if (kind === 'over') { msg = 'TROP HAUT !'; sub = this.act === 4 ? 'Vise ses cibles' : 'Là, c’est par-dessus le mur'; }
      else if (kind === 'guard') { msg = this.cw('D’ABORD LES CAMÉRAS !'); sub = this.cw(this.meter ? 'Vise les caméras' : 'Touche les caméras pour lancer dessus'); }
      else { msg = 'À CÔTÉ !'; sub = p.x > (this.act === 4 ? this.boss.x(this.T) : 0) ? 'Un peu à droite !' : 'Un peu à gauche !'; }
    }
    // love mode: an impact on the wall near a patrolling cop warms him up for a moment (cosmetic)
    if (th.burst === 'love' && (kind === 'word' || kind === 'wall') && this.contagion(p.x)) sub = sub || 'L’amour est contagieux 💘';
    pts = Math.round(pts * mult);
    if (mult > 1 && pts) sub = (sub ? sub + ' · ' : '') + `SÉRIE ×${mult}`;
    this.hp -= dmg; this.score += pts;
    if (bossDmg) { this.boss.hp -= bossDmg; this.boss.hit(bossDmg, this.T); }
    if (this.act === 4 && this.boss.hp <= 0) { this.boss.hp = 0; this.winGame(); return; }
    if (this.act === 4 && this.phaseUp()) return;
    const allDown = this.wall.words.every((x) => x.hp <= 0);
    if (this.act === 3 && (this.hp <= 0 || allDown)) { this.startBreak(); return; }
    if (this.act === 1 && (this.hp <= R.heliAt * R.wallHp || allDown)) { this.startHeli(); return; }
    this.hud.say(msg, sub, this.T, kind === 'word' || kind === 'spot' ? 1.6 : kind === 'block' ? 1.2 : 2.1, style || (kind === 'word' || kind === 'spot' || kind === 'cam' ? 'good' : kind === 'wall' || kind === 'body' ? '' : 'bad'));
    if (kind === 'cam' && this.camHit.every((t) => t >= 0)) { this.heliDone(); return; }
    // cops join at 3/4 and 1/3 of the wall: siren + silhouettes ~1 s before shields count
    const want = R.copsAt.filter((h) => this.hp <= h * R.wallHp).length;
    if ((this.act === 1 || this.act === 3) && want > this.copsOn) {
      this.copEnter[this.copsOn] = this.T + 0.6; this.copsOn = want;
      this.audio.siren(2);
      this.copMsgT = this.T + 0.65;
    }
  }
  // the boss crossed a phase threshold: he loses one object for good, staggers back, cash spills
  phaseUp() {
    const T = this.T, k = this.boss.nextPhase(T);
    if (k < 0) return false;
    const bx = this.boss.x(T), bz = this.boss.z(T) - 1.6, [sx, sy] = this.boss.V.spots[k], c = this.boss.V.bits[k];
    this.stopT = Math.max(this.stopT, 0.16); this.shake = Math.max(this.shake, 0.55); this.flashK = 1.6; this.flashPos.set(bx + sx, sy, bz - 1); buzz([40, 30, 80]);
    this.burst(bx + sx, sy, bz, false); this.audio.boom(true);
    for (let i = 0; i < 26; i++) this.fx.debris.emit(bx + sx, sy, bz, (Math.random() - 0.5) * 10, 3 + Math.random() * 7, -1 - Math.random() * 5, 0.2 + Math.random() * 0.15, i < 10 ? c[i & 1] : FORTUNE[i % FORTUNE.length]);
    this.hud.say(`PHASE ${this.boss.phase + 1} !`, `Il perd ${this.boss.V.lost[k].toLowerCase()} pour de bon`, T, 2.2, 'big');
    return true;
  }

  // where to aim next, after a wall hit next to a word
  hint(p) {
    const w = this.wall.nearestWord(p.x, p.y);
    if (!w) return '';
    if (Math.abs(p.y - w.y) > w.h / 2) return p.y < w.y ? 'Un peu plus haut !' : 'Un peu plus bas !';
    return p.x < -w.w / 2 ? 'Un peu à gauche !' : 'Un peu à droite !';
  }

  camLive(i) { return this.camHit[i] < 0 && this.heli.ready(i, this.T); }

  // ---- per frame ----
  update(dtReal) {
    if (this.slowLeft > 0) this.slowLeft -= dtReal; else if (this.timeScale < 1) this.timeScale = Math.min(1, this.timeScale + dtReal * 1.5);
    // hit-stop: a few frames of near-freeze on impact (the beat clock keeps going)
    const dt = dtReal * (this.stopT > 0 ? 0.06 : this.timeScale);
    this.stopT -= dtReal;
    this.T += dt;
    this.audio.tick(dtReal);
    const beat = this.audio.beat, T = this.T, e = T - this.ts;
    if (Math.floor(beat) !== Math.floor(this.lastBeat)) { this.hud.beat(); this.beatPulse = 1; }
    this.lastBeat = beat;
    this.beatPulse = (this.beatPulse || 0) * Math.exp(-8 * dtReal);
    this.beatFlash = (this.beatFlash || 0) * Math.exp(-5 * dtReal);
    this.shake *= Math.exp(-6 * dt);
    this.flashK *= Math.exp(-7 * dt);
    this.white *= Math.exp(-2.2 * dtReal);
    this.hud.tick(T);
    this.fx.update(dt);
    if (this.level === 1 && Math.random() < 0.6) this.fx.fire.emit(8.4 + (Math.random() - 0.5) * 0.6, 1.4, -7 + (Math.random() - 0.5) * 0.6, 0, 1.5 + Math.random(), 0, 0.5 + Math.random() * 0.4, 0.5, 0.9, FIRE_A, FIRE_B, 1);
    const st = this.st, playing = st !== 'start';
    this.wind = this.windAt(T); this.world.country.wind = this.wind;
    if (this.copMsgT && T > this.copMsgT) { this.copMsgT = 0; if (AIMING.has(st)) this.hud.say('LES FLICS ARRIVENT !', 'Leurs boucliers bloquent les tirs bas', T, 2, 'blue'); }
    // ambience: animals in the countryside, rotor noise while the helicopter is around
    if (this.level === 2 && playing && T > this.nextSnd) { if (Math.random() < 0.4) this.audio.moo(); else this.audio.cluck(); this.nextSnd = T + 3 + Math.random() * 5; }
    if (this.heli.on && playing && st !== 'lose' && T - this.heli.tOut < 3 && T > this.chopT) { this.chopT = T + 0.12; this.audio.chop(); }
    if (AIMING.has(st) || st === 'heli' || st === 'break') {
      // aim pose, then the follow-through of the last throw
      const aimPhi = st === 'aimY' ? -0.3 - this.ty * 1.9 : st === 'aim' || st === 'aimX' ? -0.32 + Math.sin(T * 2.4) * 0.07 : -0.32;
      const f = T - this.launchT;
      this.phi = f < 0.8 ? lp(2.35 * Math.sin(cl(f / 0.42) * Math.PI / 2), aimPhi, sm(0.3, 0.8, f)) : lp(this.phi, aimPhi, 1 - Math.exp(-14 * dt));
    }
    if (this.act === 4 && AIMING.has(st)) {
      this.target.set(this.off[0] + 1, 0, Z0);
      this.boss.tick(dt, T, this.target, (type, it) => this.bossEvent(type, it));
      // super attack countdown, once per second
      if (this.boss.suck >= 0) { const n = Math.ceil(6 - this.boss.suck); if (n !== this.countdown && this.boss.suck > 1.4) { this.countdown = n; this.hud.say(`${this.boss.V.superName} DANS ${n}…`, 'Touche une cible pour l’arrêter', T, 1.05, 'blue'); } }
      if (this.boss.suck >= 0 && Math.random() < 0.5) { const bx = this.boss.x(T), bz = this.boss.z(T); this.fx.rings.emit(bx, 12.6, bz - 1.4, 0, 0, 0, 0.35, 5, 0.6, [1.4, 0.4, 2.4, 0.6], [2.4, 1.6, 0.4, 1]); }
    }
    if (st === 'wait') {
      // out of ammo: the last shots land, then the cops win (a swatted item or a bonus saves the run)
      if (this.ammo > 0) this.ready();
      else if (this.inFlight() === 0 && T - Math.max(this.ts, this.lastHitT) > 1.2) this.lose();
    } else if (st === 'heli') {
      if (e > 3.8) { this.ready(); this.hud.say(this.cw(this.theme.camGo), this.cw('Elles filment tout'), T, 2.4, 'blue'); }
    } else if (st === 'break') {
      if (e > 5.6) { this.ready(); this.hud.say(`${this.boss.V.name} ! VISE SON LUXE !`, `+${this.R.breakBonus} ${this.theme.ammo} · touche ses objets en vol`, T, 2.8, 'big'); }
    } else if ((st === 'win' || st === 'lose') && !this.shown && e > (st === 'win' ? 5 : 4.6)) {
      this.shown = true;
      let best = 0;
      try { best = +localStorage.getItem(this.recordKey) || 0; if (this.score > best) localStorage.setItem(this.recordKey, this.score); } catch (_) { /* private mode */ }
      this.best = Math.max(best, this.score); this.newBest = this.score > best;
      this.onEnd?.(st === 'win');
    }
    // ammo gone between shots (an item landed, the super attack)
    if (READY.has(this.st) && this.ammo <= 0) this.set('wait');
    if (this.st === 'aimX') this.tx = this.laserX(beat);
    else if (this.st === 'aimY') this.ty = this.gaugeAt(beat);
    for (const b of this.balls) if (b.on) this.fly(b, dt);
    // HUD
    const ncam = this.act === 2 ? this.camHit.filter((t) => t >= 0).length : 0;
    const label = this.act === 2 ? this.cw(`CAMÉRAS ${ncam}/3`) : this.act === 4 ? `${this.boss.V.name} · PHASE ${Math.min(3, (this.boss.phase || 0) + 1)}/3` : 'LE MUR';
    const bar = this.act === 2 ? 1 - ncam / 3 : this.act === 4 ? this.boss.hp / this.boss.max : this.hp / this.R.wallHp;
    this.hud.stats(this.ammo, bar, label, this.score, this.act === 1 || this.act === 3 ? this.wall.words : null);
    this.hud.wind(this.level === 2 && playing && this.act < 4 && AIMING.has(st) ? this.wind / this.windP.a : null);
    this.hud.setMeter(this.st === 'aimY', this.ty, this.st === 'aimY' ? this.targets() : null);
    this.hud.setTip(this.tipText());
  }

  // one shot in the air: cops' shields (blocked), the hanging cameras, then the wall, the boss or the ground
  fly(b, dt) {
    b.t += dt;
    const T = this.T, end = b.short ? TF * b.land : b.over ? TF * 1.5 : TF, pt = this.ballPos(b, Math.min(b.t, end), this._v);
    // level 2: a crossing cow stops a low shot (the shot is spent; the cow moos, nothing happens to her)
    if (!b.ck3 && !b.short && pt.z >= ZLANE) {
      b.ck3 = true;
      const q = this.ballPos(b, TF * (ZLANE - Z0) / (ZW - Z0), this._v2), xs = this.cowXs();
      for (const x of xs) if (Math.abs(q.x - x) < COW_HW && q.y < COW_H) {
        b.on = false; this.blocked(q.x, q.y, ZLANE - 0.3); this.audio.moo(); this.audio.thud();
        this.result('cow', q, b);
        return;
      }
    }
    if (!b.checked && !b.short && pt.z >= ZC) {
      b.checked = true;
      const q = this.ballPos(b, TF * (ZC - Z0) / (ZW - Z0), this._v2);
      for (let i = 0; i < 2; i++) if (this.copReady(i) && Math.abs(q.x - this.copX(i)) < 1.3 && q.y < SHIELD_TOP) {
        b.on = false; this.blocked(q.x, q.y, ZC - 0.3); this.audio.block();
        this.result('block', q, b);
        return;
      }
    }
    if (this.act === 2 && !b.ck2 && !b.short && !b.over && pt.z >= ZH) {
      b.ck2 = true;
      const q = this.ballPos(b, TF * (ZH - Z0) / (ZW - Z0), this._v2);
      for (let i = 0; i < 3; i++) {
        if (!this.camLive(i)) continue;
        const c = this.heli.camAt(i, T);
        if (Math.abs(q.x - c.x) < this.heli.hw && Math.abs(q.y - c.y) < this.heli.hh) {
          b.on = false; this.camHit[i] = T; this.camY[i] = c.y; this.camX[i] = c.x;
          this.boom(q.x, q.y, ZH - 0.4, false); this.result('cam', q, b);
          return;
        }
      }
    }
    if (b.t < end) return;
    b.on = false;
    if (b.short) { this.boom(pt.x, 0.4, pt.z, false); this.result('short', pt, b); }
    else if (b.over) { this.audio.thud(); this.result('over', pt, b); }
    else if (Math.abs(pt.x) > 12.2) { this.fx.puff(pt.x, pt.y, pt.z); this.audio.thud(); this.result('wide', pt, b); }
    else if (this.act === 2) { this.boom(pt.x, pt.y, ZW, false); this.result('guard', pt, b); }
    else if (this.act === 4) {
      const hit = this.boss.spotAt(pt.x, pt.y, T), bz = this.boss.z(T) - 1.3;
      if (hit) {
        // the object breaks into bits of its own colours, the spot moves to another object;
        // dead centre (critRadius) is a CRITIQUE
        const o = this.boss.smash(hit[0], T), c = this.boss.V.bits[o];
        this.boom(pt.x, pt.y, bz, false);
        for (let i = 0; i < 14; i++) this.fx.debris.emit(pt.x, pt.y, bz, (Math.random() - 0.5) * 9, 2 + Math.random() * 6, -1 - Math.random() * 4, 0.2 + Math.random() * 0.15, c[i & 1]);
        this.result('spot', pt, b, o, hit[1] < this.R.boss.critRadius);
      }
      else if (this.boss.bodyAt(pt.x, pt.y, T)) { this.boom(pt.x, pt.y, bz, false); this.result('body', pt, b); }
      else { this.fx.puff(pt.x, pt.y, pt.z); this.audio.thud(); this.result('wide', pt, b); }
    } else {
      this.boom(pt.x, pt.y, ZW, false);
      const w = this.wall.wordAt(pt.x, pt.y);
      if (w) { const crit = Math.hypot(pt.x - this.wall.markerX(w, T, this.swaying()), pt.y - w.y) < this.R.critRadius; this.result('word', pt, b, w, crit); }
      else this.result('wall', pt, b);
    }
  }

  swaying() { return this.hp <= this.R.swayAt * this.R.wallHp; }

  tipText() {
    const st = this.st, n = this.shots;
    if (!READY.has(st)) return '';
    if (this.meter) {
      if (this.act === 4 && this.boss.items.some((it) => it.on)) return 'Touche les objets en vol : +2';
      if (st === 'aimX') {
        if (this.act === 4) return 'Touche quand le laser passe sur un objet qui brille';
        if (this.act === 2) return this.cw('Touche quand le laser passe sur une caméra');
        if (n === 2 && this.level === 2) return 'Le vent pousse tes tirs : vise à côté';
        return n === 0 ? 'Touche quand le laser passe sur un MOT' : n === 1 ? 'Vise le rond jaune : coup CRITIQUE' : 'Touche : DIRECTION';
      }
      if (this.act === 2) return this.cw('Touche quand le viseur est sur la caméra');
      if (this.act === 4) return 'Touche quand le viseur est sur l’objet qui brille';
      return n === 0 ? 'Touche quand le viseur est sur un MOT : BOUM' : n === 1 ? 'Touche pile sur le temps : la SÉRIE monte' : 'Touche : HAUTEUR et lance';
    }
    if (this.act === 4) return this.boss.items.some((it) => it.on) ? 'Touche les objets en vol : +2' : this.T - this.breakT < 14 ? 'Touche ses objets qui brillent' : '';
    if (this.act === 2) return this.cw('Touche une caméra pour lancer dessus');
    if (n === 0) return 'Touche un MOT pour lancer dessus';
    if (n === 1) return 'Lance pile sur le temps : ça part droit';
    if (n === 2) return 'Hors du temps, le tir dévie';
    if (n === 3) return this.level === 2 ? 'Le vent pousse tes tirs : vise à côté' : 'Vise le rond jaune : coup CRITIQUE';
    return '';
  }

  // ---- camera ----
  frame(out, at) {
    const a = this.aspect, st = this.st, T = this.T;
    if (st === 'start') { out.set(-6.5 + Math.sin(T * 0.25), 2.8, Z0 - 6.5); at.set(0.5, 3.2, Z0 + 3); return; }
    // aim framing: portrait fills the width with the words, landscape keeps the whole scene;
    // the helicopter and the boss acts look a bit higher
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const up = this.act === 2 ? 2.8 : this.act === 4 ? 1.8 : 0;
    let D, lookY;
    if (a < 1) { D = 7.3 / (tan * a); lookY = 6.4 + up * 0.6; D = Math.min(D, 52); out.set(-0.03 * D, lookY + 0.06 * D, -D); at.set(0.2, lookY, 0); }
    else { D = Math.max(31, 11.4 / tan) + up; lookY = 3.7 + up; out.set(-0.12 * D, lookY + 0.11 * D, -D); at.set(0.6, lookY, 0); }
    // a light push toward the newest shot in the air; the aim framing stays readable
    let b = null;
    for (const x of this.balls) if (x.on && (!b || x.t < b.t)) b = x;
    if (b && AIMING.has(st)) {
      const fl = 0.3 * sm(0.05, 0.6, b.t), fy = Math.min(b.y, 12);
      if (a < 1) this._v2.set(b.x * 0.3, Math.max(14, fy + 4), -24);
      else this._v2.set(b.x * 0.3 - 1.5, Math.max(9.5 + up, fy + 2), -19 - up);
      out.lerp(this._v2, fl);
      this._v2.set(b.x * 0.8, cl(fy, 3, 11), 0);
      at.lerp(this._v2, fl * 0.8);
    }
    if (st === 'heli') { // look up at the helicopter coming in
      const e = T - this.ts, k = sm(0, 0.8, e) * (1 - sm(3, 3.8, e));
      out.lerp(this._v2.set(-4, 3, a < 1 ? Z0 - 12 : Z0 - 8), k); at.lerp(this._v2.set(this.heli.where(T, this._v3).x * 0.4, 10.5, -2), k);
    }
    if (st === 'break') { // the wall blows, then the boss walks in
      const e = T - this.breakT, k = sm(0, 1.5, e) * (1 - sm(4.6, 5.6, e)), kb = sm(2.2, 4, e);
      out.lerp(this._v2.set(-3, lp(4, 3, kb), a < 1 ? Z0 - 16 : Z0 - 9), k); at.lerp(this._v2.set(0, lp(4.6, 8, kb), lp(-2, 4, kb)), k);
    }
    if (st === 'win') {
      const k = sm(0, 2.5, T - this.winT);
      out.lerp(this._v2.set(-3, 4, a < 1 ? Z0 - 16 : Z0 - 10), k); at.lerp(this._v2.set(this.boss.x(T) * 0.5, 7.5, 0), k);
    }
    if (st === 'lose') {
      const k = sm(0.5, 3, T - this.loseT);
      out.lerp(this._v2.set(-4, 5, Z0 - (a < 1 ? 16 : 11)), k); at.lerp(this._v2.set(this.off[0], 2.4, Z0 - 2), k);
    }
  }

  draw(dtReal, camDt = dtReal) {
    const T = this.T, st = this.st, r = this.renderer;
    r.info.reset();
    // camera with damping + shake
    this.frame(this._v, this._v2);
    const k = st === 'start' ? 1 : 1 - Math.exp(-6 * camDt);
    this.camPos.lerp(this._v, k); this.camAt.lerp(this._v2, k);
    const s = this.shake * 0.5;
    this.camera.position.set(this.camPos.x + Math.sin(T * 83) * s, this.camPos.y + Math.sin(T * 67) * s, this.camPos.z);
    this.camera.lookAt(this.camAt);
    // avatar
    const a = st === 'win' ? T - this.winT : st === 'lose' ? T - this.loseT : T - this.ts;
    const p = pose(st === 'heli' || st === 'break' ? 'aim' : st, a, T, this.phi, this.off);
    if (T - this.launchT < 0.5) p.mouth = 0.8;
    if (st === 'lose' && this.theme.burst === 'love') { p.angry = 0; p.mouth = 0.5; p.lean = 0; p.hP = 0.1; }
    const hu = T - this.hurtT; if (hu < 0.55) { const w = Math.sin(hu / 0.55 * Math.PI); p.lean -= 0.35 * w; p.hP -= 0.3 * w; p.mouth = 0.6 * w; }
    const sk = this.avatar.update(p);
    this.blob.begin(); this.blob.add(p.x, p.z, 2.6);
    // shots: on the tee, pile, flight + trail
    const aiming = AIMING.has(st) && st !== 'wait' || st === 'start' || st === 'heli' || st === 'break';
    let ng = 0, nt = 0;
    if (aiming) { this._m.makeRotationY(Math.PI).setPosition(0, Math.max(0.24, this.ballY), Z0); this.gren.setMatrixAt(ng++, this._m); }
    for (const b of this.balls) {
      if (!b.on) continue;
      this.ballPos(b, b.t, this._v);
      this._m.makeRotationFromEuler(this._e.set(b.t * 14, 0, b.t * 9)).setPosition(this._v); this.gren.setMatrixAt(ng++, this._m);
      for (let i = 1; i <= 10; i++) {
        const t = b.t - i * 0.022; if (t <= 0) break;
        this.ballPos(b, t, this._v); const sc = 0.15 * (1 - i / 11);
        this._m.makeScale(sc, sc, sc).setPosition(this._v); this.trail.setMatrixAt(nt++, this._m);
      }
    }
    this.gren.count = ng; this.gren.instanceMatrix.needsUpdate = true;
    this.trail.count = nt; this.trail.instanceMatrix.needsUpdate = true;
    const np = Math.min(Math.max(0, this.ammo - 1), PILE_MAX);
    for (let i = 0; i < np; i++) { this._m.makeRotationY(i * 1.7).setPosition(this.off[0] + 1.3 + (i % 5) * 0.46, 0.24 + ((i / 15) | 0) * 0.3, Z0 - 1.7 - (((i % 15) / 5) | 0) * 0.46); this.pile.setMatrixAt(i, this._m); }
    this.pile.count = np; this.pile.instanceMatrix.needsUpdate = true;
    // wall + markers + aim
    const broken = this.act === 4, boom = broken ? Math.min(T - this.breakT, 3.2) : 0;
    if (!broken || !this.wallDone) { this.wall.layout(T, broken, boom); this.wallDone = boom >= 3.2; } // the rubble is static once settled
    const dmg = 1 - Math.max(0, this.hp) / this.R.wallHp;
    const glow = broken ? 3 * (1 - sm(1.2, 3, boom)) : 0.8 + dmg * 0.7;
    // night: warm light through the holes; day (level 2): the sky, dim, so bloom does not turn it into orange haze
    if (this.level === 2) this.wall.glowColor.setRGB(0.42, 0.58, 0.74); else this.wall.glowColor.setRGB(1.25 * glow, 0.62 * glow, 0.16 * glow);
    this.wall.backing.material.uniforms.uOpen.value = broken ? sm(0, 0.15, boom) : 0;
    this.wall.backing.visible = !broken || boom < 3;
    this.wall.backLight.intensity = (broken ? 160 * sm(0, 0.5, boom) * (1 - sm(2, 3, boom)) : dmg * 30) * (this.level === 2 ? 0.25 : 1);
    const M = this.wall.markers; M.begin();
    const showMarks = AIMING.has(st);
    const big = this.aspect < 1 ? 2.45 : 2.1, pulse = this.beatPulse || 0;
    if (showMarks) {
      if (this.act === 2) { for (let i = 0; i < 3; i++) if (this.camLive(i)) { const c = this.heli.camAt(i, T); M.add(c.x, c.y, ZH + 0.7, big, 0, 1, pulse); } } // behind the camera: the ring frames it
      else if (this.act === 4) { for (let i = 0; i < 2; i++) { this.boss.spot(i, T, this._v3); M.add(this._v3.x, this._v3.y, this._v3.z, big, 0, 1, pulse + (this.boss.suck >= 0 ? 0.6 + 0.6 * Math.sin(T * 14) : 0)); } }
      else for (const w of this.wall.words) if (w.hp > 0) M.add(this.wall.markerX(w, T, this.swaying()), w.y, -0.62, big, 0, 1, pulse);
    }
    // reticle where the pointer is (desktop) or where the last tap was (touch): a cross on the
    // act's plane, the arc the shot will take, and a ring showing how far a throw right now
    // would drift. On the beat the ring closes onto the cross; it opens between beats.
    let nd = 0;
    const u = this.act === 2 ? (ZH - Z0) / (ZW - Z0) : 1, G = GRAV * TF * TF, zp = (this.act === 2 ? ZH : ZW) - 0.3;
    if (st === 'aimX' || st === 'aimY') {
      // Normal: the laser (a tall thin line) sweeps the plane; then the cross rides the gauge's height
      // and the dots show the lob, a short one ending on the ground
      const short = st === 'aimY' && this.ty < SHORT, y = st === 'aimX' ? 7.2 : hitY(this.ty);
      if (st === 'aimX') M.add(this.tx, 7.4, zp, 0.16, 2, 0.9, 0, 15);
      else if (!short && y < 15) M.add(this.tx, y, zp, 1.5, 1, 1, this.beatFlash || 0);
      const b = this._aimBall || (this._aimBall = { x: 0, y: 0, short: false, land: 1, wind: 0 });
      b.short = short; b.land = short ? 0.3 + 0.55 * cl(this.ty / SHORT) : 1;
      b.x = short ? this.tx : this.tx / u; b.y = (y - 0.2 + G * u * u) / u - G + 0.2;
      for (let i = 1; i < 12; i++) {
        this.ballPos(b, TF * (short ? b.land : u * 0.7) * (i / 13), this._v);
        const sc = 0.07 + 0.02 * Math.sin(T * 8 - i);
        this._m.makeScale(sc, sc, sc).setPosition(this._v); this.dots.setMatrixAt(nd++, this._m);
      }
    }
    const P = st !== 'aim' || !this.hoverS ? null : this.pin && this.pin.act === this.act ? this.pin : this.planeAt(this.hoverS[0], this.hoverS[1], this._ret);
    if (P && P.y >= LOW && P.y < WALL_TOP + 2) {
      const R = this.R, z = zp, e = Math.abs(this.audio.offBeat());
      const k = e <= R.beatWindow ? 0 : cl((e - R.beatWindow) / (HALF_BEAT - R.beatWindow)), on = k === 0;
      const a = this.canThrow() ? 1 : 0.35;
      M.add(P.x, P.y, z, on ? 1.5 : 1.25, 1, a, on ? 1 : 0);
      M.add(P.x, P.y, z - 0.02, (0.6 + R.drift * k) * 2 / 0.9, 2, a * (on ? 1 : 0.75), on ? 1 : 0, (0.6 + R.drift * k * 0.7) * 2 / 0.9);
      const b = this._aimBall || (this._aimBall = { x: 0, y: 0, short: false, land: 1, wind: 0 });
      b.short = false; b.land = 1; b.x = P.x / u; b.y = (P.y - 0.2 + G * u * u) / u - G + 0.2;
      for (let i = 1; i < 12; i++) {
        this.ballPos(b, TF * u * (i / 13) * 0.7, this._v);
        const sc = (0.07 + 0.02 * Math.sin(T * 8 - i)) * a;
        this._m.makeScale(sc, sc, sc).setPosition(this._v); this.dots.setMatrixAt(nd++, this._m);
      }
    }
    this.dots.count = nd; this.dots.instanceMatrix.needsUpdate = true;
    M.end();
    // cops, helicopter, boss
    this.drawCops(T, sk);
    const love = this.theme.burst === 'love';
    this.heli.update(T, dtReal, this.camHit, this.camY, this.camX, love, this.fx, this.blob);
    this.boss.draw(T, st === 'win' ? T - this.winT : -1, love, this.blob);
    this.boss.drawItems(T);
    if (st === 'win' && love && T - this.winT < 5 && Math.random() < 0.5) { const m = this.boss.mesh.position; this.fx.swoon(m.x + (Math.random() - 0.5) * 3, 10 + Math.random() * 2, m.z - 1.5); }
    this.blob.end();
    // world, fx, post
    const car = this.world.update(T, this.audio.beat, this.camera, dtReal, this.flashPos, Math.min(1.5, this.flashK) + (st === 'break' ? 2 * Math.exp(-boom * 1.2) : 0), 1);
    this.audio.carSiren(st === 'start' ? 0 : car.I, car.vz, T);
    if (st === 'break' && boom < 3) { // the climax keeps going: secondary blasts
      while (this.blasts.length < 6 && boom > this.blasts.length * 0.35) { const i = this.blasts.length; this.blasts.push(i); this.burst((i % 2 ? 1 : -1) * (2 + i * 1.3), 2 + (i * 1.7) % 6, -0.5, i % 3 === 0); this.shake = Math.max(this.shake, 0.35); }
    }
    const g = this.post.grade;
    g.uWhite.value = Math.min(1, this.white * 1.1);
    g.uPulse.value = this.beatPulse || 0;
    g.uFlash.value.setRGB(0.06, 0.04, 0.02).multiplyScalar(Math.min(1.5, this.flashK));
    this.post.render(dtReal);
    this.hud.tickPops(T, (p) => toScreen(this.camera, p, this._v3));
  }

  // love-mode contagion from an impact at wall x: hearts over the nearby cops, a smile, the shield
  // a little lower for ~1 s. Cosmetic only: copReady() and the block test do not read it.
  contagion(x) {
    let n = 0;
    for (let i = 0; i < this.copsOn; i++) if (this.T - this.copEnter[i] > 1.2 && Math.abs(x - this.copX(i)) < 2.5) { this.warm[i] = this.T; n++; }
    return n > 0;
  }

  // a shot stopped by a shield: the shot is spent, the cop does not react.
  // grenade: a clank of sparks and a puff; amour: the heart bounces back off the shield
  blocked(x, y, z) {
    const R = Math.random;
    if (this.theme.burst === 'love') this.fx.hearts.emit(x, y, z - 0.3, (R() - 0.5) * 2, 4, -5, 0.9, 0.6, 0.5, [2.4, 0.3, 0.7, 1], [1.2, 0.2, 0.5, 0], (R() - 0.5) * 3);
    else this.fx.puff(x, y, z - 0.3);
    for (let i = 0; i < 10; i++) this.fx.sparks.emit(x, y, z - 0.3, (R() - 0.5) * 6, R() * 4, -1 - R() * 3, 0.25, 0.07, 0.03, [5, 5, 4, 1], [1.5, 1.5, 1.2, 0]);
    this.shake = Math.max(this.shake, 0.1);
  }

  drawCops(T, sk) {
    const st = this.st;
    for (const c of this.cops) { c.group.visible = false; c.smile.visible = false; c.shield.position.set(0, 2.75, 0.85); c.shield.rotation.x = 0; }
    const love = this.theme.burst === 'love';
    if (love && this.act === 4 && st !== 'lose') { // love: shields down, they dance on the sidewalk, out of the line of fire
      const k = sm(0.3, 2.2, T - this.breakT);
      for (let i = 0; i < this.copsOn; i++) {
        const c = this.cops[i], s = i ? -1 : 1, x = lp(this.copX(i), s * 9.6, k), dance = sm(1.8, 2.4, T - this.breakT);
        c.group.visible = true; c.shield.visible = dance < 1; c.shield.position.set(0, lp(2.75, 1.6, k), 0.85);
        c.group.position.set(x, Math.abs(Math.sin(T * 8 + i)) * 0.18 * dance, ZC + 0.85 - 2.5 * k);
        c.group.rotation.set(0, Math.PI + s * 1.2 * (1 - dance) + dance * Math.sin(T * 2.2 + i) * 1.1, 0);
        c.pose(copPose(0.8 * (1 - dance) + 0.5 * dance, 0, T * 8 + i * 2, (1 - k), dance * (0.55 + 0.35 * Math.sin(T * 4 + i)), 0, 0));
        c.smile.visible = dance > 0;
        if (dance > 0 && Math.random() < 0.06) this.fx.swoon(x, 4.4, ZC + 0.85 - 2.5 * k);
        this.blob.add(x, ZC + 0.85 - 2.5 * k, 2);
      }
      return;
    }
    if (st === 'break') { // the wall is down: the cops on duty walk off to the sides, shields up
      const boom = T - this.breakT;
      if (boom > 3) return;
      for (let i = 0; i < this.copsOn; i++) {
        const c = this.cops[i], s = i ? -1 : 1, k = Math.max(0, boom - 0.3);
        c.group.visible = true; c.shield.visible = true;
        c.group.position.set(lp(this.copX(i), s * 16, sm(0, 3, k)), 0, ZC + 0.85); c.group.rotation.set(0, Math.PI + s * 1.2 * sm(0, 0.4, k), 0);
        c.pose(copPose(0.8, 0, T * 7 + s, 1, 0, 0, 0));
        this.blob.add(c.group.position.x, c.group.position.z, 2);
      }
      return;
    }
    if (st === 'lose') {
      const a = T - this.loseT, k = sm(0, 1.5, a), drag = sm(2, 4.5, a);
      const px = this.off[0], pz = this.off[1] - 3 * drag;
      this.cops.forEach((c, i) => {
        const s = i ? 1 : -1;
        c.group.visible = true; c.shield.visible = false;
        c.group.position.set(lp(s * 7, px + s * 1.4, k), 0, lp(Z0 + 5, pz - 0.2, k));
        c.group.rotation.set(0, lp(Math.PI, Math.PI + s * 1.2, sm(1, 1.6, a)), 0);
        // grenade: they take him away; love: they walk off arm in arm with him
        c.pose(copPose((1 - sm(1.3, 1.5, a)) + drag * 0.8, 0, T * 6 + s, 0, 0, sm(1.2, 1.8, a), love ? 0 : drag));
        if (love && a > 1.5 && Math.random() < 0.2) this.fx.swoon(c.group.position.x, 4.4, c.group.position.z);
        this.blob.add(c.group.position.x, c.group.position.z, 2);
      });
      return;
    }
    if (st === 'start' || this.act === 4) return;
    for (let i = 0; i < this.copsOn; i++) {
      const c = this.cops[i], e = T - this.copEnter[i];
      if (e < -0.6) continue;
      c.group.visible = true;
      c.shield.visible = true;
      const w = love ? sm(0, 0.15, T - this.warm[i]) * (1 - sm(0.9, 1.2, T - this.warm[i])) : 0;
      c.shield.position.set(0, 2.75 - 0.55 * w, 0.85); c.shield.rotation.x = 0.2 * w; c.smile.visible = w > 0.3;
      if (w > 0.5 && Math.random() < 0.5) this.fx.swoon(c.group.position.x + (Math.random() - 0.5) * 0.6, 4.2, ZC + 0.6);
      // act 2: they step aside under the helicopter
      const aside = this.act === 2 ? sm(0, 1.5, T - this.heli.tIn) : this.act === 3 ? 1 - sm(0, 1.5, T - this.heli.tOut) : 0;
      const x = lp(this.copX(i), (i ? -1 : 1) * 10.5, aside), entering = e < 1.4;
      c.group.position.set(x, 0, ZC + 0.85);
      c.group.rotation.set(0, Math.PI, 0);
      const vx = entering ? 1 : Math.abs(Math.cos(T * this.copP[i].w + this.copP[i].ph));
      c.pose(copPose(0.35 + 0.5 * vx, 0, T * 6 + i * 2, 1, 0, 0, 0));
      this.blob.add(x, ZC + 0.85, 2.2);
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.aspect = w / h;
    this.camera.fov = this.aspect < 1 ? 38 : 40;
    this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, dpr);
  }

  // snapshot of the current frame for the share image
  snapshot() { this.draw(0); const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height; c.getContext('2d').drawImage(this.canvas, 0, 0); return c; }
}

const FIRE_A = [3, 1.5, 0.4, 1], FIRE_B = [0.6, 0.1, 0.02, 0];
const FORTUNE = [0x5fae4e, 0x8fd27a, 0xffc21a, 0x1d5a2a, 0x5fae4e, 0xffe27a]; // cash, gold, champagne
