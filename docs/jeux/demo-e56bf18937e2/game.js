// Game: V1's state machine and rules, words as targets, beat-locked meters,
// four acts (wall, helicopter cameras, rest of the wall, boss), camera direction, and per-frame
// orchestration of the scene. Mode-specific words and looks come from theme.js.
import * as THREE from 'three';
import { RULES, STORAGE_KEY, BEAT_WINDOW } from './config.js';
import { Avatar, pose, placement, cl, sm, lp } from './avatar.js';
import { World, blobs } from './world.js';
import { Wall } from './wall.js';
import { Cop, NONE } from './cops.js';
import { Heli, ZH, CAM_W, CAM_H } from './heli.js';
import { Boss, SPOT_NAMES, SPOT_BITS } from './boss.js';
import { THEMES } from './theme.js';
import { rng, today } from './seed.js';
import { pick } from './pick.js';
import { createFx } from './fx.js';
import { createPost } from './post.js';
import { toon, mergeParts, M4 } from './toon.js';

export const Z0 = -15, ZW = -0.4, ZC = -9, TF = 1.0, GRAV = 4.2;
const SHIELD_TOP = 4.45, SHORT = 0.18, OVER = 0.94, AMP = 7.4;
const MAX_FLIGHT = 2; // shots in the air at once: more is unreadable
const PILE_MAX = 30;
const AIMING = new Set(['aimX', 'aimY', 'swing', 'wait']);
// feature-detected: navigator.vibrate does not exist on iOS
const buzz = (p) => { try { navigator.vibrate?.(p); } catch (_) { /* not allowed */ } };
const POSE = { ...NONE }; // reused every frame, no allocation
const copPose = (walk, run, ph, hold, fear, reach, back) => { POSE.walk = walk; POSE.run = run; POSE.ph = ph; POSE.hold = hold; POSE.fear = fear; POSE.reach = reach; POSE.back = back; return POSE; };
const tri = (x) => { x = ((x % 2) + 2) % 2; return x < 1 ? x : 2 - x; };
export const hitY = (g) => (g > OVER ? 19 : g < SHORT ? -1 : 0.6 + (g - SHORT) / (OVER - SHORT) * 13.2);
const gForY = (y) => SHORT + (y - 0.6) / 13.2 * (OVER - SHORT);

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
    this.balls = Array.from({ length: MAX_FLIGHT }, () => ({ on: false, t: 0, x: 0, y: 0, short: false, over: false, land: 0, checked: false, ck2: false, taps: 0, mult: 1 }));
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
    // current targets for the HUD meter (3 slots): words, cameras or the boss's objects
    this.tg = [0, 1, 2].map(() => ({ g: 0, hp: 0 }));
    this.T = 0; this.st = 'start'; this.ts = 0; this.timeScale = 1; this.slowLeft = 0;
    this.lastBeat = 0; this.shake = 0; this.flashK = 0; this.white = 0;
    this.blasts = [];
    this.seed = today(); // daily wall: the layout of a run comes from the date
    this.level = 1; this.theme = THEMES.grenade;
    this.newRound(false);
    this.st = 'start';
    this.resize();
  }

  setTheme(id) {
    this.theme = THEMES[id] || THEMES.grenade;
    this.gren.geometry = this.pile.geometry = this.geos[this.theme.projectile];
    this.trail.material.color.setRGB(...this.theme.trail);
  }
  setLevel(n) { this.level = n; this.fx.day = n === 2; this.world.setLevel(n); this.wall.uniforms.uIvy.value = n === 2 ? 1 : 0; }
  get recordKey() { return STORAGE_KEY + (this.level > 1 ? '-n' + this.level : ''); }

  // ---- round ----
  newRound(go = true) {
    // same date (and level), same run: markers, sway, cop patrols, boss spots and items. Run time restarts at 0.
    const key = 'pwsm:' + this.seed + (this.level > 1 ? ':n' + this.level : '');
    const rnd = rng(key);
    this.rngSpot = rng(key + ':spots'); this.rngItem = rng(key + ':items');
    this.T = 0;
    this.copP = [0, 1].map(() => ({ w: 0.6 + rnd() * 0.5, ph: rnd() * 6.283, amp: 4.6 + rnd() * 1.2 }));
    this.ammo = RULES.grenades; this.hp = RULES.wallHp; this.score = 0; this.combo = 0; this.shots = 0;
    this.act = 1; this.camHit = [-1, -1, -1]; this.camY = [0, 0, 0]; this.camX = [0, 0, 0]; this.blocks = 0;
    for (const b of this.balls) b.on = false;
    this.chain = 0; this.launchT = -9; this.lastHitT = 0; this.stopT = 0; this.audio.setOpen(0); this.hud.streak(0, 1);
    this.blasts.length = 0; this.shake = 0; this.winT = this.loseT = this.breakT = 0; this.wallDone = false; this.shown = false; this.phi = -0.12;
    this.tx = 0; this.ty = 0.5; this.taps = 0; this.copsOn = 0; this.copEnter = [0, 0]; this.warm = [-9, -9];
    this.white = 0; this.timeScale = 1; this.slowLeft = 0; this.nextSnd = 3; this.chopT = 0; this.hurtT = -9; this.countdown = -1;
    this.wall.reset(rnd); this.fx.clear(); this.heli.hide(); this.boss.hide(); this.audio.stopCharge();
    this.hud.msgUntil = 1e-9; this.hud.tick(1);
    this.computeTicks();
    if (go) this.set('aimX');
  }
  set(s) { this.st = s; this.ts = this.T; }
  computeTicks() { for (const w of this.wall.words) w.g = cl(gForY(w.y)); }
  inFlight() { let n = 0; for (const b of this.balls) if (b.on) n++; return n; }
  // streak multiplier from consecutive on-beat locks: x2 after 2, x3 after 4
  level_() { return this.chain >= 4 ? 3 : this.chain >= 2 ? 2 : 1; }
  halfBeats() {
    const fast = this.act === 4 ? this.boss.hp <= 50 : this.hp <= RULES.fastAt;
    return this.shots < 2 ? RULES.sweepBeats.learn : fast ? RULES.sweepBeats.fast : RULES.sweepBeats.normal;
  }
  burst(x, y, z, big) { if (this.theme.burst === 'love') this.fx.love(x, y, z, big); else this.fx.blast(x, y, z, big); }

  lock(ob) {
    const lv = this.level_();
    if (ob) { this.taps++; this.chain++; this.audio.onBeat(); this.beatFlash = 1; }
    else { this.chain = 0; this.audio.tick2(); }
    const nl = this.level_();
    if (ob) this.hud.onBeat(nl > lv ? nl : 0);
    this.hud.streak(this.chain, nl);
    this.audio.setOpen(Math.min(1, this.chain / 4));
    return ob;
  }
  tapOnBeat() { return this.lock(Math.abs(this.audio.offBeat()) <= BEAT_WINDOW); }
  tap() {
    if (this.st === 'aimX') { this.taps = 0; this.tapOnBeat(); this.y0Beat = Math.floor(this.audio.beat); this.set('aimY'); this.ty = 0; }
    else if (this.st === 'aimY') { this.tapOnBeat(); this.back = 1.2 + this.ty * 1.35; this.set('swing'); }
  }
  aim(x, y, ob = false) { // test hook: lock both meters, optionally both on the beat
    if (this.st !== 'aimX' && this.st !== 'aimY') return;
    this.taps = 0; this.lock(ob); this.lock(ob);
    this.tx = x; this.ty = y; this.back = 1.2 + y * 1.35; this.set('swing');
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
    this.ammo += RULES.boss.swat; this.score += 150;
    this.burst(it.pos.x, it.pos.y, it.pos.z, false); this.audio.swat(); buzz(15);
    this.hud.say(`DÉTRUIT ! +${RULES.boss.swat} ${this.theme.emoji}`, '', this.T, 1, 'good');
    if (this.st === 'wait' && this.inFlight() < MAX_FLIGHT) this.set('aimX');
  }

  launch() {
    this.ammo--; this.shots++;
    const b = this.balls.find((x) => !x.on);
    b.on = true; b.t = 0; b.x = this.tx; b.y = hitY(this.ty); b.short = this.ty < SHORT; b.over = this.ty > OVER;
    b.land = 0.3 + 0.55 * cl(this.ty / SHORT); b.checked = false; b.ck2 = false; b.taps = this.taps; b.mult = this.level_();
    this.audio.hammer(); this.audio.swoosh(); this.shake = Math.max(this.shake, 0.12);
    this.stopT = Math.max(this.stopT, 0.06); buzz(12); this.launchT = this.T;
    this.fx.sparks.emit(0, this.ballY, Z0, 0, 3, 4, 0.3, 0.08, 0.04, [6, 5, 3, 1], [2, 1, 0.3, 0]);
    for (let i = 0; i < 8; i++) this.fx.sparks.emit(0, this.ballY, Z0, (Math.random() - 0.5) * 6, Math.random() * 5, 3 + Math.random() * 5, 0.25, 0.07, 0.03, [6, 5, 3, 1], [2, 1, 0.3, 0]);
    this.set(this.ammo > 0 ? 'aimX' : 'wait');
  }
  ballPos(b, t, out) {
    const u = t / TF, y0 = 0.2;
    if (b.short) { const k = Math.min(1, u / b.land); return out.set(b.x * k * b.land, y0 + 3.2 * b.land * 4 * k * (1 - k), lp(Z0, lp(Z0, ZW, b.land), k)); }
    const vy = (b.y - y0 + GRAV * TF * TF) / TF;
    return out.set(b.x * u, y0 + vy * t - GRAV * t * t, lp(Z0, ZW, u));
  }

  copX(i) {
    const T = this.T, c = this.copP[i], patrol = Math.sin(T * c.w + c.ph) * c.amp;
    const k = sm(0, 1.4, T - this.copEnter[i]);
    return lp(i === 0 ? 15 : -15, patrol, k);
  }
  // a wall cop whose shield blocks shots (a block changes nothing for him)
  copReady(i) { return (this.act === 1 || this.act === 3) && i < this.copsOn && this.T - this.copEnter[i] > 1.2; }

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
    this.hp = Math.max(this.hp, RULES.heliAt - 5);
    this.camHit.fill(-1); this.heli.start(this.T);
    this.set('heli');
    this.hud.say('ALERTE ! SURVEILLANCE !', 'L’hélico descend 3 caméras', this.T, 2.6, 'blue');
    this.audio.siren(2.4);
  }
  heliDone() {
    this.act = 3; this.ammo += RULES.heliBonus; this.heli.leave(this.T + 1.6);
    this.hud.say('BIEN JOUÉ ! FINIS LE MUR !', `+${RULES.heliBonus} ${this.theme.ammo}`, this.T, 2.4, 'good');
    if (this.wall.words.every((x) => x.hp <= 0)) this.startBreak();
  }
  startBreak() {
    this.act = 4; this.refund(); this.combo = 0;
    this.hp = 0; this.score += 1000; this.ammo += RULES.breakBonus;
    this.breakT = this.T; this.blasts.length = 0;
    this.set('break');
    this.hud.say('LE MUR EXPLOSE !', '', this.T, 2.4, 'big');
    this.timeScale = 0.22; this.slowLeft = 1.1;
    this.boom(0, 4.5, -0.8, true); this.white = 1; this.audio.setOpen(1);
    this.boss.start(this.T + 0.4, this.rngSpot, this.rngItem, RULES.boss.hp);
  }
  winGame() {
    this.score += this.ammo * 400 + 2000;
    for (const x of this.balls) x.on = false;
    for (const it of this.boss.items) it.on = false;
    this.boss.end(this.T); this.audio.stopCharge(); this.audio.setOpen(1);
    this.winT = this.T; this.set('win');
    this.hud.say(this.theme.bossEnd, '', this.T, 3, 'big');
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
    if (act >= 2 && this.act < 2) { this.hp = RULES.heliAt; this.startHeli(); }
    if (act === 2) return;
    if (this.act === 2) { this.camHit.fill(this.T - 9); this.heliDone(); this.heli.hide(); }
    if (act === 4 && this.act < 4) this.startBreak();
  }

  bossEvent(type, it) {
    const T = this.T, B = RULES.boss;
    if (type === 'throw') this.audio.swoosh();
    else if (type === 'land') {
      this.ammo = Math.max(0, this.ammo - B.land); this.shake = Math.max(this.shake, 0.35); this.hurtT = T; buzz(40);
      this.fx.puff(it.to.x, it.to.y, it.to.z); this.audio.ouch();
      this.hud.say(`AÏE ! −${B.land} ${this.theme.emoji}`, 'Touche les objets en vol', T, 1.1, 'bad');
    } else if (type === 'charge') {
      this.audio.charge(6); this.countdown = -1;
      this.hud.say('SUPER ATTAQUE !', 'Touche une cible pour l’arrêter', T, 1.4, 'blue');
    } else if (type === 'steal') {
      const n = Math.min(B.steal, this.ammo); this.ammo -= n; this.shake = Math.max(this.shake, 0.4); buzz([30, 30, 60]);
      const bx = this.boss.x(T), bz = this.boss.z(T);
      for (let i = 0; i < n * 5; i++) this.fx.hearts.emit(this.off[0] + 1.5, 1, Z0 - 1.5, bx * 0.5 + (Math.random() - 0.5) * 4, 8 + Math.random() * 4, (bz - Z0) * 0.6, 1.4, 0.5, 0.2, this.theme.burst === 'love' ? [1.6, 0.12, 0.3, 1] : [0.9, 1.1, 0.4, 1], [1, 0.4, 1.2, 0]);
      this.hud.say(`IL T’ASPIRE ${n} ${n > 1 ? this.theme.ammo.toUpperCase() : this.theme.ammo1.toUpperCase()} !`, '', T, 1.8, 'bad');
    }
  }

  result(kind, p, b, w, crit) {
    const R = RULES, B = R.boss, th = this.theme;
    let msg = '', sub = '', dmg = 0, pts = 0, style = '', bossDmg = 0;
    const mult = b.mult, taps = b.taps;
    this.lastHitT = this.T;
    if (kind === 'word') {
      this.combo++;
      dmg = R.wordDamage + Math.min(R.comboMax, (this.combo - 1) * R.comboStep) + (crit ? R.critBonus : 0) + taps * R.onBeatDamage + (mult - 1) * R.streakDamage;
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
      msg = th.camHit; sub = `CAMÉRAS ${this.camHit.filter((t) => t >= 0).length}/3`; style = 'good';
    } else if (kind === 'spot') {
      this.combo++; this.stopT = Math.max(this.stopT, 0.09); buzz(30);
      bossDmg = B.spot + Math.min(B.comboMax, (this.combo - 1) * B.comboStep) + taps * R.onBeatDamage + (mult - 1) * R.streakDamage;
      pts = 500 * Math.min(this.combo, 5);
      msg = th.bossHit(SPOT_NAMES[w]); if (this.combo > 1) sub = `COMBO ×${this.combo}`;
      if (this.boss.cancel()) { this.audio.stopCharge(); pts += B.cancel; msg = `ATTAQUE ANNULÉE ! +${B.cancel}`; style = 'big'; }
    } else if (kind === 'body') {
      bossDmg = B.body; pts = 100; msg = th.bossBody; sub = 'Vise les cibles qui brillent';
    } else if (kind === 'block') {
      this.combo = 0; this.blocks++; msg = 'BLOQUÉ !'; sub = 'Le bouclier arrête tout : vise plus haut, ou attends qu’il passe'; style = 'blue';
    } else {
      this.combo = 0;
      if (kind === 'short') { msg = 'TROP COURT !'; sub = 'Monte un peu la jauge'; }
      else if (kind === 'over') { msg = 'TROP FORT !'; sub = this.act === 4 ? 'Vise ses cibles' : 'La jauge en haut, c’est par-dessus le mur'; }
      else if (kind === 'guard') { msg = 'D’ABORD LES CAMÉRAS !'; sub = 'Vise les caméras sur leurs câbles'; }
      else { msg = 'À CÔTÉ !'; sub = p.x > (this.act === 4 ? this.boss.x(this.T) : 0) ? 'Un peu à droite !' : 'Un peu à gauche !'; }
    }
    // love mode: an impact on the wall near a patrolling cop warms him up for a moment (cosmetic)
    if (th.burst === 'love' && (kind === 'word' || kind === 'wall') && this.contagion(p.x)) sub = sub || 'L’amour est contagieux 💘';
    pts = Math.round(pts * mult);
    if (mult > 1 && pts) sub = (sub ? sub + ' · ' : '') + `SÉRIE ×${mult}`;
    this.hp -= dmg; this.score += pts;
    if (bossDmg) { this.boss.hp -= bossDmg; this.boss.flash = this.T; }
    if (this.act === 4 && this.boss.hp <= 0) { this.boss.hp = 0; this.winGame(); return; }
    const allDown = this.wall.words.every((x) => x.hp <= 0);
    if (this.act === 3 && (this.hp <= 0 || allDown)) { this.startBreak(); return; }
    if (this.act === 1 && (this.hp <= RULES.heliAt || allDown)) { this.startHeli(); return; }
    this.hud.say(msg, sub, this.T, kind === 'word' || kind === 'spot' ? 1.6 : kind === 'block' ? 1.2 : 2.1, style || (kind === 'word' || kind === 'spot' || kind === 'cam' ? 'good' : kind === 'wall' || kind === 'body' ? '' : 'bad'));
    if (kind === 'cam' && this.camHit.every((t) => t >= 0)) { this.heliDone(); return; }
    // cops join at 3/4 and 1/3 of the wall: siren + silhouettes ~1 s before shields count
    const want = RULES.copsAt.filter((h) => this.hp <= h).length;
    if ((this.act === 1 || this.act === 3) && want > this.copsOn) {
      this.copEnter[this.copsOn] = this.T + 0.6; this.copsOn = want;
      this.audio.siren(2);
      this.copMsgT = this.T + 0.65;
    }
  }
  // where to aim next, after a wall hit next to a word
  hint(p) {
    const w = this.wall.nearestWord(p.x, p.y);
    if (!w) return '';
    if (Math.abs(p.y - w.y) > w.h / 2) return p.y < w.y ? 'Un peu plus haut !' : 'Un peu plus bas !';
    return p.x < -w.w / 2 ? 'Un peu à gauche !' : 'Un peu à droite !';
  }

  // the meter's targets for the current act -> this.tg (g = meter height, hp > 0 = live)
  targets() {
    const tg = this.tg, T = this.T;
    if (this.act === 2) {
      for (let i = 0; i < 3; i++) { const p = this.heli.camAt(i, T); tg[i].g = cl(gForY(p.y)); tg[i].hp = this.camHit[i] < 0 && this.heli.ready(i, T) ? 1 : 0; }
      return tg;
    }
    if (this.act === 4) {
      for (let i = 0; i < 2; i++) { this.boss.spot(i, T, this._v3); tg[i].g = cl(gForY(this._v3.y)); tg[i].hp = this.boss.on ? 1 : 0; }
      tg[2].hp = 0;
      return tg;
    }
    return this.wall.words;
  }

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
    if (this.copMsgT && T > this.copMsgT) { this.copMsgT = 0; if (AIMING.has(st)) this.hud.say('LES FLICS ARRIVENT !', 'Leurs boucliers bloquent les tirs bas', T, 2, 'blue'); }
    // ambience: animals in the countryside, rotor noise while the helicopter is around
    if (this.level === 2 && playing && T > this.nextSnd) { if (Math.random() < 0.4) this.audio.moo(); else this.audio.cluck(); this.nextSnd = T + 3 + Math.random() * 5; }
    if (this.heli.on && playing && st !== 'lose' && T - this.heli.tOut < 3 && T > this.chopT) { this.chopT = T + 0.12; this.audio.chop(); }
    // hammer: aim pose, blended from the follow-through of the last swing
    if (AIMING.has(st) || st === 'heli' || st === 'break') {
      const aimPhi = st === 'aimY' ? -0.3 - this.ty * 1.9 : st === 'aimX' ? -0.32 + Math.sin(T * 2.4) * 0.07 : -0.32;
      const f = T - this.launchT;
      if (st !== 'swing') this.phi = f < 0.8 ? lp(2.35 * Math.sin(cl(f / 0.42) * Math.PI / 2), aimPhi, sm(0.3, 0.8, f)) : lp(this.phi, aimPhi, 1 - Math.exp(-14 * dt));
    }
    if (this.act === 4 && AIMING.has(st)) {
      this.target.set(this.off[0] + 1, 0, Z0);
      this.boss.tick(dt, T, this.target, (type, it) => this.bossEvent(type, it));
      // super attack countdown, once per second
      if (this.boss.suck >= 0) { const n = Math.ceil(6 - this.boss.suck); if (n !== this.countdown && this.boss.suck > 1.4) { this.countdown = n; this.hud.say(`SUPER ATTAQUE DANS ${n}…`, 'Touche une cible pour l’arrêter', T, 1.05, 'blue'); } }
      if (this.boss.suck >= 0 && Math.random() < 0.5) { const bx = this.boss.x(T), bz = this.boss.z(T); this.fx.rings.emit(bx, 12.6, bz - 1.4, 0, 0, 0, 0.35, 5, 0.6, [1.4, 0.4, 2.4, 0.6], [2.4, 1.6, 0.4, 1]); }
    }
    if (st === 'aimX') this.tx = AMP * Math.cos(Math.PI * beat / this.halfBeats() + 1.1);
    else if (st === 'aimY') this.ty = tri((beat - this.y0Beat) / this.halfBeats());
    else if (st === 'swing') {
      // at the top of the backswing, wait for a free slot in the air
      if (e >= 0.28 && this.inFlight() >= MAX_FLIGHT) { this.ts = T - 0.28; this.phi = -this.back; }
      else if (e < 0.28) this.phi = -0.3 - (this.back - 0.3) * sm(0, 0.2, e);
      else { const k = cl((e - 0.28) / 0.16); this.phi = lp(-this.back, 0, k * k); if (k >= 1) this.launch(); }
    } else if (st === 'wait') {
      // out of ammo: the last shots land, then the cops win (a swatted item or a bonus saves the run)
      if (this.ammo > 0) this.set('aimX');
      else if (this.inFlight() === 0 && T - Math.max(this.ts, this.lastHitT) > 1.2) this.lose();
    } else if (st === 'heli') {
      if (e > 3.8) { this.set('aimX'); this.hud.say(this.theme.camGo, 'Elles filment tout', T, 2.4, 'blue'); }
    } else if (st === 'break') {
      if (e > 5.6) { this.set('aimX'); this.hud.say('LE PATRON ! VISE SON LUXE !', `+${RULES.breakBonus} ${this.theme.ammo} · touche ses objets en vol`, T, 2.8, 'big'); }
    } else if ((st === 'win' || st === 'lose') && !this.shown && e > (st === 'win' ? 5 : 4.6)) {
      this.shown = true;
      let best = 0;
      try { best = +localStorage.getItem(this.recordKey) || 0; if (this.score > best) localStorage.setItem(this.recordKey, this.score); } catch (_) { /* private mode */ }
      this.best = Math.max(best, this.score); this.newBest = this.score > best;
      this.onEnd?.(st === 'win');
    }
    // ammo gone between shots (an item landed, the super attack)
    if ((this.st === 'aimX' || this.st === 'aimY') && this.ammo <= 0) this.set('wait');
    for (const b of this.balls) if (b.on) this.fly(b, dt);
    // HUD
    const ncam = this.act === 2 ? this.camHit.filter((t) => t >= 0).length : 0;
    const label = this.act === 2 ? `CAMÉRAS ${ncam}/3` : this.act === 4 ? 'LE PATRON' : 'LE MUR';
    const bar = this.act === 2 ? 1 - ncam / 3 : this.act === 4 ? this.boss.hp / RULES.boss.hp : this.hp / RULES.wallHp;
    const tg = this.targets();
    this.hud.stats(this.ammo, bar, label, this.score, this.act === 1 || this.act === 3 ? this.wall.words : null);
    this.hud.setMeter(this.st === 'aimY', this.ty, tg);
    this.hud.setTip(this.tipText());
  }

  // one shot in the air: cops' shields (blocked), the hanging cameras, then the wall, the boss or the ground
  fly(b, dt) {
    b.t += dt;
    const T = this.T, end = b.short ? TF * b.land : b.over ? TF * 1.5 : TF, pt = this.ballPos(b, Math.min(b.t, end), this._v);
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
        if (this.camHit[i] >= 0 || !this.heli.ready(i, T)) continue;
        const c = this.heli.camAt(i, T);
        if (Math.abs(q.x - c.x) < CAM_W && Math.abs(q.y - c.y) < CAM_H) {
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
      const k = this.boss.spotAt(pt.x, pt.y, T), bz = this.boss.z(T) - 1.3;
      if (k >= 0) {
        // the object breaks into bits of its own colours, the spot moves to another object
        const o = this.boss.smash(k, T), c = SPOT_BITS[o];
        this.boom(pt.x, pt.y, bz, false);
        for (let i = 0; i < 14; i++) this.fx.debris.emit(pt.x, pt.y, bz, (Math.random() - 0.5) * 9, 2 + Math.random() * 6, -1 - Math.random() * 4, 0.2 + Math.random() * 0.15, c[i & 1]);
        this.result('spot', pt, b, o);
      }
      else if (this.boss.bodyAt(pt.x, pt.y, T)) { this.boom(pt.x, pt.y, bz, false); this.result('body', pt, b); }
      else { this.fx.puff(pt.x, pt.y, pt.z); this.audio.thud(); this.result('wide', pt, b); }
    } else {
      this.boom(pt.x, pt.y, ZW, false);
      const w = this.wall.wordAt(pt.x, pt.y);
      if (w) { const crit = Math.hypot(pt.x - this.wall.markerX(w, T, this.hp <= RULES.swayAt), pt.y - w.y) < RULES.critRadius; this.result('word', pt, b, w, crit); }
      else this.result('wall', pt, b);
    }
  }

  tipText() {
    const st = this.st, n = this.shots;
    if (this.act === 4 && (st === 'aimX' || st === 'aimY') && this.boss.items.some((it) => it.on)) return 'Touche les objets en vol : +2';
    if (this.act === 2 && (st === 'aimX' || st === 'aimY')) return 'Vise les caméras';
    if (st === 'aimX') return n === 0 ? 'Touche quand le laser passe sur un MOT' : n === 1 ? 'Vise le rond jaune : coup CRITIQUE' : 'Touche : DIRECTION';
    if (st === 'aimY') return n === 0 ? 'Touche quand le viseur est sur un mot : BOUM' : n === 1 ? 'Touche pile sur le temps : la SÉRIE monte' : 'Touche : HAUTEUR et frappe';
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
    const p = pose(st === 'heli' || st === 'break' ? 'aimX' : st, a, T, this.phi, this.off);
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
    const dmg = 1 - Math.max(0, this.hp) / 100;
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
      if (this.act === 2) { for (let i = 0; i < 3; i++) if (this.tg[i].hp > 0) { const c = this.heli.pos[i]; M.add(c.x, c.y, ZH + 0.7, big, 0, 1, pulse); } } // behind the camera: the ring frames it
      else if (this.act === 4) { for (let i = 0; i < 2; i++) { this.boss.spot(i, T, this._v3); M.add(this._v3.x, this._v3.y, this._v3.z, big, 0, 1, pulse + (this.boss.suck >= 0 ? 0.6 + 0.6 * Math.sin(T * 14) : 0)); } }
      else for (const w of this.wall.words) if (w.hp > 0) M.add(this.wall.markerX(w, T, this.hp <= RULES.swayAt), w.y, -0.62, big, 0, 1, pulse);
    }
    let nd = 0;
    if (st === 'aimX' || st === 'aimY') {
      const y = st === 'aimX' ? 7.2 : hitY(this.ty), short = st === 'aimY' && this.ty < SHORT;
      if (st === 'aimX') M.add(this.tx, 7.4, -0.66, 0.16, 2, 0.9, 0, 15);
      if (!short && y < 15) M.add(this.tx, y, -0.7, 1.5, 1, 1, this.beatFlash || 0);
      const b = this._aimBall || (this._aimBall = { x: 0, y: 0, short: false, land: 0, over: false });
      b.x = this.tx; b.y = st === 'aimX' ? 7.2 : y; b.short = short; b.land = 0.3 + 0.55 * cl(this.ty / SHORT);
      for (let i = 1; i < 12; i++) {
        const kk = i / 13; this.ballPos(b, (short ? b.land : 1) * TF * kk * (short ? 1 : 0.6), this._v);
        const sc = 0.07 + 0.02 * Math.sin(T * 8 - i);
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
