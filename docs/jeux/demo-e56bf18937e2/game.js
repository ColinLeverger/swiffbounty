// Game: V1's state machine and rules, words as targets, beat-locked meters,
// camera direction, and per-frame orchestration of the scene.
import * as THREE from 'three';
import { RULES, STORAGE_KEY, BEAT_WINDOW } from './config.js';
import { Avatar, pose, placement, cl, sm, lp } from './avatar.js';
import { World, blobs } from './world.js';
import { Wall } from './wall.js';
import { Cop, NONE } from './cops.js';
import { rng, today } from './seed.js';
import { createFx } from './fx.js';
import { createPost } from './post.js';
import { toon, mergeParts, M4 } from './toon.js';

export const Z0 = -15, ZW = -0.4, ZC = -9, TF = 1.0, GRAV = 4.2;
const SHIELD_TOP = 4.45, SHORT = 0.18, OVER = 0.94, AMP = 7.4;
const MAX_FLIGHT = 2; // grenades in the air at once: more is unreadable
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
    this.fx = createFx(scene);
    this.blob = blobs(scene);
    const gg = grenadeGeometry(), gm = toon({ vertexColors: true }, { rim: 0.6 });
    // grenades on the tee and in the air: one instanced draw
    this.gren = new THREE.InstancedMesh(gg, gm, MAX_FLIGHT + 2); this.gren.frustumCulled = false; scene.add(this.gren);
    this.balls = Array.from({ length: MAX_FLIGHT }, () => ({ on: false, t: 0, x: 0, y: 0, short: false, over: false, land: 0, checked: false, taps: 0, mult: 1 }));
    this.pile = new THREE.InstancedMesh(gg, gm, RULES.grenades); scene.add(this.pile);
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.4), transparent: true, opacity: 0.8 }), 10 * MAX_FLIGHT);
    this.trail.frustumCulled = false; scene.add(this.trail);
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2, 2.2) }), 12);
    this.dots.frustumCulled = false; scene.add(this.dots);
    const pl = placement(Z0); this.off = pl.off; this.ballY = pl.ballY;
    this.post = createPost(r, scene, this.camera);
    this.camPos = new THREE.Vector3(-6, 3, Z0 - 6); this.camAt = new THREE.Vector3(0, 3, Z0 + 3);
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._e = new THREE.Euler();
    this.flashPos = new THREE.Vector3(0, 3, -1);
    this.T = 0; this.st = 'start'; this.ts = 0; this.timeScale = 1; this.slowLeft = 0;
    this.lastBeat = 0; this.shake = 0; this.flashK = 0; this.white = 0;
    this.blasts = [];
    this.seed = today(); // daily wall: the layout of a run comes from the date
    this.newRound(false);
    this.st = 'start';
    this.resize();
  }

  // ---- round ----
  newRound(go = true) {
    // same date, same run: markers, sway, cop patrols. Run time restarts at 0 so they line up.
    const rnd = rng('pwsm:' + this.seed);
    this.T = 0;
    this.copP = [0, 1].map(() => ({ w: 0.6 + rnd() * 0.5, ph: rnd() * 6.283, amp: 4.6 + rnd() * 1.2 }));
    this.ammo = RULES.grenades; this.hp = RULES.wallHp; this.score = 0; this.combo = 0; this.shots = 0;
    for (const b of this.balls) b.on = false;
    this.chain = 0; this.launchT = -9; this.lastHitT = 0; this.stopT = 0; this.audio.setOpen(0); this.hud.streak(0, 1);
    this.blasts.length = 0; this.shake = 0; this.winT = this.loseT = 0; this.shown = false; this.phi = -0.12;
    this.tx = 0; this.ty = 0.5; this.taps = 0; this.copsOn = 0; this.copEnter = [0, 0]; this.white = 0; this.timeScale = 1; this.slowLeft = 0;
    this.wall.reset(rnd); this.fx.clear();
    this.hud.msgUntil = 1e-9; this.hud.tick(1);
    this.computeTicks();
    if (go) this.set('aimX');
  }
  set(s) { this.st = s; this.ts = this.T; }
  computeTicks() { for (const w of this.wall.words) w.g = cl(gForY(w.y)); }
  inFlight() { let n = 0; for (const b of this.balls) if (b.on) n++; return n; }
  // streak multiplier from consecutive on-beat locks: x2 after 2, x3 after 4
  level() { return this.chain >= 4 ? 3 : this.chain >= 2 ? 2 : 1; }
  halfBeats() { return this.shots < 2 ? RULES.sweepBeats.learn : this.hp <= RULES.fastAt ? RULES.sweepBeats.fast : RULES.sweepBeats.normal; }

  lock(ob) {
    const lv = this.level();
    if (ob) { this.taps++; this.chain++; this.audio.onBeat(); this.beatFlash = 1; }
    else { this.chain = 0; this.audio.tick2(); }
    const nl = this.level();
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

  launch() {
    this.ammo--; this.shots++;
    const b = this.balls.find((x) => !x.on);
    b.on = true; b.t = 0; b.x = this.tx; b.y = hitY(this.ty); b.short = this.ty < SHORT; b.over = this.ty > OVER;
    b.land = 0.3 + 0.55 * cl(this.ty / SHORT); b.checked = false; b.taps = this.taps; b.mult = this.level();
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
  copReady(i) { return i < this.copsOn && this.T - this.copEnter[i] > 1.2; }

  blast(x, y, z, big) {
    this.fx.blast(x, y, z, big);
    this.audio.boom(big);
    this.shake = Math.max(this.shake, big ? 0.6 : 0.28);
    this.flashK = big ? 2.2 : 1.1; this.flashPos.set(x, Math.max(1, y), z - 1.2);
  }

  result(kind, p, b, w, crit) {
    const R = RULES;
    let msg = '', sub = '', dmg = 0, pts = 0, style = '';
    const mult = b.mult, taps = b.taps;
    this.lastHitT = this.T;
    if (kind === 'word') {
      this.combo++;
      dmg = R.wordDamage + Math.min(R.comboMax, (this.combo - 1) * R.comboStep) + (crit ? R.critBonus : 0) + taps * R.onBeatDamage + (mult - 1) * R.streakDamage;
      this.stopT = Math.max(this.stopT, 0.09); buzz(30);
      pts = 500 * this.combo + (crit ? 250 : 0);
      w.hits++;
      if (w.hits >= R.wordHits) {
        w.hp = 0; this.wall.smashWord(w, this.T, this.fx); this.audio.boom(true); buzz([40, 30, 70]);
        msg = `${w.text.replace('!!!', '')} : DÉTRUIT !`; style = 'big'; pts += 1000;
      } else {
        this.wall.crater(p.x, p.y, crit ? 1.5 : 1.2, 2, this.T, this.fx); this.wall.newMarker(w);
        msg = crit ? 'CRITIQUE !' : 'EN PLEIN DEDANS !';
      }
      if (this.combo > 1) sub = `COMBO ×${this.combo}`;
    } else if (kind === 'wall') {
      dmg = R.wallDamage; pts = 100;
      this.wall.crater(p.x, p.y, 0.9, 1, this.T, this.fx);
      msg = 'TOUCHÉ !'; sub = this.hint(p);
    } else {
      this.combo = 0;
      if (kind === 'short') { msg = 'TROP COURT !'; sub = 'Monte un peu la jauge'; }
      else if (kind === 'over') { msg = 'TROP FORT !'; sub = 'La jauge en haut, c’est par-dessus le mur'; }
      else if (kind === 'wide') { msg = 'À CÔTÉ !'; sub = p.x > 0 ? 'Un peu à droite !' : 'Un peu à gauche !'; }
      else { msg = 'BLOQUÉ PAR LES FLICS !'; sub = 'Vise plus haut, ou attends qu’ils passent'; style = 'blue'; }
    }
    pts = Math.round(pts * mult);
    if (mult > 1 && pts) sub = (sub ? sub + ' · ' : '') + `SÉRIE ×${mult}`;
    this.hp -= dmg; this.score += pts;
    const allDown = this.wall.words.every((x) => x.hp <= 0);
    if (this.hp <= 0 || allDown) {
      this.hp = 0; this.score += this.ammo * 400;
      for (const x of this.balls) x.on = false;
      this.audio.setOpen(1);
      this.hud.say('LE MUR EXPLOSE !', '', this.T, 3, 'big');
      this.winT = this.T; this.set('win');
      this.timeScale = 0.22; this.slowLeft = 1.3;
      this.blast(0, 4.5, -0.8, true); this.white = 1;
      return;
    }
    this.hud.say(msg, sub, this.T, kind === 'word' ? 1.6 : 2.1, style || (kind === 'word' ? 'good' : kind === 'wall' ? '' : 'bad'));
    // cops join at 2/3 and 1/3 of the wall: siren + silhouettes ~1 s before shields count
    const want = RULES.copsAt.filter((h) => this.hp <= h).length;
    if (want > this.copsOn) {
      this.copEnter[this.copsOn] = this.T + 0.6; this.copsOn = want;
      this.audio.siren(2);
      setTimeout(() => this.st !== 'win' && this.st !== 'lose' && this.hud.say('LES FLICS ARRIVENT !', 'Leurs boucliers bloquent les tirs bas', this.T, 2, 'blue'), 650);
    }
  }
  // where to aim next, after a wall hit next to a word
  hint(p) {
    const w = this.wall.nearestWord(p.x, p.y);
    if (!w) return '';
    if (Math.abs(p.y - w.y) > w.h / 2) return p.y < w.y ? 'Un peu plus haut !' : 'Un peu plus bas !';
    return p.x < -w.w / 2 ? 'Un peu à gauche !' : 'Un peu à droite !';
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
    if (Math.random() < 0.6) this.fx.fire.emit(8.4 + (Math.random() - 0.5) * 0.6, 1.4, -7 + (Math.random() - 0.5) * 0.6, 0, 1.5 + Math.random(), 0, 0.5 + Math.random() * 0.4, 0.5, 0.9, FIRE_A, FIRE_B, 1);
    const st = this.st;
    // hammer: aim pose, blended from the follow-through of the last swing
    if (st === 'aimX' || st === 'aimY' || st === 'wait') {
      const aimPhi = st === 'aimY' ? -0.3 - this.ty * 1.9 : st === 'aimX' ? -0.32 + Math.sin(T * 2.4) * 0.07 : -0.32;
      const f = T - this.launchT;
      this.phi = f < 0.8 ? lp(2.35 * Math.sin(cl(f / 0.42) * Math.PI / 2), aimPhi, sm(0.3, 0.8, f)) : lp(this.phi, aimPhi, 1 - Math.exp(-14 * dt));
    }
    if (st === 'aimX') this.tx = AMP * Math.cos(Math.PI * beat / this.halfBeats() + 1.1);
    else if (st === 'aimY') this.ty = tri((beat - this.y0Beat) / this.halfBeats());
    else if (st === 'swing') {
      // at the top of the backswing, wait for a free slot in the air
      if (e >= 0.28 && this.inFlight() >= MAX_FLIGHT) { this.ts = T - 0.28; this.phi = -this.back; }
      else if (e < 0.28) this.phi = -0.3 - (this.back - 0.3) * sm(0, 0.2, e);
      else { const k = cl((e - 0.28) / 0.16); this.phi = lp(-this.back, 0, k * k); if (k >= 1) this.launch(); }
    } else if (st === 'wait') {
      // out of ammo: the last shots land, then the cops win
      if (this.inFlight() === 0 && T - Math.max(this.ts, this.lastHitT) > 1.2) { this.loseT = T; this.set('lose'); this.hud.say('PLUS DE GRENADES…', '', T, 2.5, 'bad'); this.audio.siren(3); this.audio.setOpen(1); }
    } else if ((st === 'win' || st === 'lose') && !this.shown && e > (st === 'win' ? 5 : 4.6)) {
      this.shown = true;
      let best = 0;
      try { best = +localStorage.getItem(STORAGE_KEY) || 0; if (this.score > best) localStorage.setItem(STORAGE_KEY, this.score); } catch (_) { /* private mode */ }
      this.best = Math.max(best, this.score); this.newBest = this.score > best;
      this.onEnd?.(st === 'win');
    }
    for (const b of this.balls) if (b.on) this.fly(b, dt);
    // HUD
    this.hud.stats(this.ammo, this.hp, this.score, this.wall.words);
    this.hud.setMeter(st === 'aimY', this.ty, this.wall.words);
    this.hud.setTip(this.tipText());
  }

  // one shot in the air: cops' shields, then the wall (or the ground)
  fly(b, dt) {
    b.t += dt;
    const end = b.short ? TF * b.land : b.over ? TF * 1.5 : TF, pt = this.ballPos(b, Math.min(b.t, end), this._v);
    if (!b.checked && !b.short && pt.z >= ZC) {
      b.checked = true;
      const q = this.ballPos(b, TF * (ZC - Z0) / (ZW - Z0), this._v2);
      for (let i = 0; i < 2; i++) if (this.copReady(i) && Math.abs(q.x - this.copX(i)) < 1.3 && q.y < SHIELD_TOP) {
        b.on = false; this.blast(q.x, q.y, ZC - 0.5, false); this.audio.block(); this.result('block', q, b);
        return;
      }
    }
    if (b.t < end) return;
    b.on = false;
    if (b.short) { this.blast(pt.x, 0.4, pt.z, false); this.result('short', pt, b); }
    else if (b.over) { this.audio.thud(); this.result('over', pt, b); }
    else if (Math.abs(pt.x) > 12.2) { this.fx.puff(pt.x, pt.y, pt.z); this.audio.thud(); this.result('wide', pt, b); }
    else {
      this.blast(pt.x, pt.y, ZW, false);
      const w = this.wall.wordAt(pt.x, pt.y);
      if (w) { const crit = Math.hypot(pt.x - this.wall.markerX(w, this.T, this.hp <= RULES.swayAt), pt.y - w.y) < RULES.critRadius; this.result('word', pt, b, w, crit); }
      else this.result('wall', pt, b);
    }
  }

  tipText() {
    const st = this.st, n = this.shots;
    if (st === 'aimX') return n === 0 ? 'Touche quand le laser passe sur un MOT' : n === 1 ? 'Vise le rond jaune : coup CRITIQUE' : 'Touche : DIRECTION';
    if (st === 'aimY') return n === 0 ? 'Touche quand le viseur est sur un mot : BOUM' : n === 1 ? 'Touche pile sur le temps : la SÉRIE monte' : 'Touche : HAUTEUR et frappe';
    return '';
  }

  // ---- camera ----
  frame(out, at) {
    const a = this.aspect, st = this.st, T = this.T;
    if (st === 'start') { out.set(-6.5 + Math.sin(T * 0.25), 2.8, Z0 - 6.5); at.set(0.5, 3.2, Z0 + 3); return; }
    // aim framing: portrait fills the width with the words, landscape keeps the whole scene
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    let D, lookY;
    if (a < 1) { D = 7.3 / (tan * a); lookY = 6.4; D = Math.min(D, 52); out.set(-0.03 * D, lookY + 0.06 * D, -D); at.set(0.2, lookY, 0); }
    else { D = Math.max(31, 11.4 / tan); lookY = 3.7; out.set(-0.12 * D, lookY + 0.11 * D, -D); at.set(0.6, lookY, 0); }
    // a light push toward the newest shot in the air; the aim framing stays readable
    let b = null;
    for (const x of this.balls) if (x.on && (!b || x.t < b.t)) b = x;
    if (b && st !== 'win' && st !== 'lose') {
      const fl = 0.3 * sm(0.05, 0.6, b.t), fy = Math.min(b.y, 12);
      if (a < 1) this._v2.set(b.x * 0.3, Math.max(14, fy + 4), -24);
      else this._v2.set(b.x * 0.3 - 1.5, Math.max(9.5, fy + 2), -19);
      out.lerp(this._v2, fl);
      this._v2.set(b.x * 0.8, cl(fy, 3, 11), 0);
      at.lerp(this._v2, fl * 0.8);
    }
    if (st === 'win') {
      const k = sm(0, 2.5, T - this.winT);
      out.lerp(this._v2.set(-3, 4, a < 1 ? Z0 - 14 : Z0 - 9), k); at.lerp(this._v2.set(0, 4.6, -2), k);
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
    const p = pose(st, a, T, this.phi, this.off);
    if (T - this.launchT < 0.5) p.mouth = 0.8;
    const sk = this.avatar.update(p);
    this.blob.begin(); this.blob.add(p.x, p.z, 2.6);
    // grenades: on the tee, pile, flight + trail
    const aiming = st === 'aimX' || st === 'aimY' || st === 'swing' || st === 'start';
    let ng = 0, nt = 0;
    if (aiming) { this._m.makeTranslation(0, Math.max(0.24, this.ballY), Z0); this.gren.setMatrixAt(ng++, this._m); }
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
    const np = Math.min(Math.max(0, this.ammo - 1), RULES.grenades);
    for (let i = 0; i < np; i++) { this._m.makeRotationY(i * 1.7).setPosition(this.off[0] + 1.3 + (i % 5) * 0.46, 0.24, Z0 - 1.7 - ((i / 5) | 0) * 0.46); this.pile.setMatrixAt(i, this._m); }
    this.pile.count = np; this.pile.instanceMatrix.needsUpdate = true;
    // wall + markers + aim
    const won = st === 'win', boom = won ? T - this.winT : 0;
    this.wall.layout(T, won, boom);
    const dmg = 1 - this.hp / 100;
    const glow = won ? 3 * (1 - sm(1.2, 3, boom)) : 0.8 + dmg * 0.7;
    this.wall.glowColor.setRGB(1.25 * glow, 0.62 * glow, 0.16 * glow);
    this.wall.backing.material.uniforms.uOpen.value = won ? sm(0, 0.15, boom) : 0;
    this.wall.backing.visible = !won || boom < 3;
    this.wall.backLight.intensity = won ? 160 * sm(0, 0.5, boom) : dmg * 30;
    const M = this.wall.markers; M.begin();
    const showMarks = st !== 'start' && st !== 'win' && st !== 'lose';
    if (showMarks) for (const w of this.wall.words) if (w.hp > 0) M.add(this.wall.markerX(w, T, this.hp <= RULES.swayAt), w.y, -0.62, this.aspect < 1 ? 2.45 : 2.1, 0, 1, (this.beatPulse || 0));
    let nd = 0;
    if (st === 'aimX' || st === 'aimY') {
      const y = st === 'aimX' ? 7.2 : hitY(this.ty), short = st === 'aimY' && this.ty < SHORT;
      if (st === 'aimX') M.add(this.tx, 7.4, -0.66, 0.16, 2, 0.9, 0, 15);
      if (!short && y < 15) M.add(this.tx, y, -0.7, 1.5, 1, 1, this.beatFlash || 0);
      const b = { x: this.tx, y: st === 'aimX' ? 7.2 : y, short, land: 0.3 + 0.55 * cl(this.ty / SHORT), over: false };
      for (let i = 1; i < 12; i++) {
        const kk = i / 13; this.ballPos(b, (short ? b.land : 1) * TF * kk * (short ? 1 : 0.6), this._v);
        const sc = 0.07 + 0.02 * Math.sin(T * 8 - i);
        this._m.makeScale(sc, sc, sc).setPosition(this._v); this.dots.setMatrixAt(nd++, this._m);
      }
    }
    this.dots.count = nd; this.dots.instanceMatrix.needsUpdate = true;
    M.end();
    // cops
    this.drawCops(T, sk);
    this.blob.end();
    // world, fx, post
    this.world.update(T, this.audio.beat, this.camera, dtReal, this.flashPos, Math.min(1.5, this.flashK) + (won ? 2 * Math.exp(-boom * 1.2) : 0), 1);
    if (won && boom < 3) { // the climax keeps going: secondary blasts
      while (this.blasts.length < 6 && boom > this.blasts.length * 0.35) { const i = this.blasts.length; this.blasts.push(i); this.fx.blast((i % 2 ? 1 : -1) * (2 + i * 1.3), 2 + (i * 1.7) % 6, -0.5, i % 3 === 0); this.audio.boom(false); this.shake = Math.max(this.shake, 0.35); }
    }
    const g = this.post.grade;
    g.uWhite.value = Math.min(1, this.white * 1.1);
    g.uPulse.value = this.beatPulse || 0;
    g.uFlash.value.setRGB(0.06, 0.04, 0.02).multiplyScalar(Math.min(1.5, this.flashK));
    this.post.render(dtReal);
  }

  drawCops(T, sk) {
    const st = this.st;
    for (const c of this.cops) c.group.visible = false;
    if (st === 'win') {
      const boom = T - this.winT;
      if (this.copsOn === 0 && boom > 0.01) this.copsOn = 2; // they were around anyway
      this.cops.forEach((c, i) => {
        const s = i ? -1 : 1, k = Math.max(0, boom - 0.5);
        c.group.visible = true; c.shield.visible = false;
        c.group.position.set(s * (3 + k * 1.5), 0, ZC - 0.5 - k * k * 1.5 - k * 3); c.group.rotation.y = Math.PI + s * 0.3;
        c.pose(copPose(0, sm(0, 0.8, boom), T * 11 + s, 0, 1 - sm(2, 3, boom) * 0.3, 0, 0));
        this.blob.add(c.group.position.x, c.group.position.z, 2);
      });
      return;
    }
    if (st === 'lose') {
      const a = T - this.loseT, k = sm(0, 1.5, a), drag = sm(2, 4.5, a);
      const px = this.off[0], pz = this.off[1] - 3 * drag;
      this.cops.forEach((c, i) => {
        const s = i ? 1 : -1;
        c.group.visible = true; c.shield.visible = false;
        c.group.position.set(lp(s * 7, px + s * 1.4, k), 0, lp(Z0 + 5, pz - 0.2, k));
        c.group.rotation.y = lp(Math.PI, Math.PI + s * 1.2, sm(1, 1.6, a)) + Math.PI * drag * 0;
        c.pose(copPose((1 - sm(1.3, 1.5, a)) + drag * 0.8, 0, T * 6 + s, 0, 0, sm(1.2, 1.8, a), drag));
        this.blob.add(c.group.position.x, c.group.position.z, 2);
      });
      return;
    }
    if (st === 'start') return;
    for (let i = 0; i < this.copsOn; i++) {
      const c = this.cops[i], e = T - this.copEnter[i];
      if (e < -0.6) continue;
      c.group.visible = true; c.shield.visible = true;
      const x = this.copX(i), entering = e < 1.4;
      c.group.position.set(x, 0, ZC + 0.85);
      c.group.rotation.y = Math.PI;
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
