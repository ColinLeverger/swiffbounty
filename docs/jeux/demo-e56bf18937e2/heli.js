// Act 2: a police helicopter hovers over the wall and lowers 3 surveillance
// cameras on cables (level 1), or 3 surveillance drones zip in front of the wall
// (level 2: smaller, faster, seeded zigzag patterns). Visuals and the targets'
// positions; the rules live in game.js. The targets are objects, never people.
import * as THREE from 'three';
import { toon, mergeParts, M4 } from './toon.js?v=c5ad442da2';
import { sm, lp } from './avatar.js?v=c5ad442da2';

export const ZH = -1.2; // plane of the hanging cameras, just in front of the wall
const HPOS = [[-4.4, 5.4], [0.3, 3.4], [4.4, 6.6]]; // camera centre x, y once the cables are down
const CAM_W = 1.5, CAM_H = 1.25; // half extents of a camera's hit box (a drone's is scaled by its size)
const HOVER = new THREE.Vector3(0, 12.9, -2.6);

function policeDecal() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#ff6a10'; x.fillRect(0, 0, 256, 64);
  x.font = '400 46px "Alfa Slab One", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#fff'; x.lineWidth = 6; x.strokeStyle = '#1a1030'; x.strokeText('POLICE', 128, 34); x.fillText('POLICE', 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function body() {
  const BLUE = 0x16245e, DARK = 0x262a36, METAL = 0x8a8f9c, GLASS = 0x5fc6ff;
  return mergeParts([
    [new THREE.SphereGeometry(1, 16, 10), BLUE, M4(0, 0, 0, 0, 0, 0, 2.3, 1.2, 1.25)],
    [new THREE.SphereGeometry(1, 14, 8), GLASS, M4(-1.3, 0.15, 0, 0, 0, 0, 1.15, 0.85, 1.18)],
    [new THREE.CylinderGeometry(0.22, 0.4, 3.6, 8), BLUE, M4(3.4, 0.35, 0, 0, 0, Math.PI / 2 + 0.08)],
    [new THREE.BoxGeometry(0.6, 1.4, 0.16), BLUE, M4(5.1, 0.95, 0, 0, 0, -0.3)],
    [new THREE.BoxGeometry(0.3, 0.5, 0.3), DARK, M4(0.2, 1.3, 0)],
    [new THREE.BoxGeometry(2.4, 0.2, 2.5), 0xf2f2f6, M4(0.1, -0.35, 0, 0, 0, 0, 1, 1, 1.02)],
    ...[-1, 1].flatMap((z) => [
      [new THREE.BoxGeometry(3.8, 0.14, 0.16), DARK, M4(0, -1.55, z * 0.95)],
      [new THREE.BoxGeometry(0.12, 0.7, 0.12), DARK, M4(-0.9, -1.2, z * 0.85)],
      [new THREE.BoxGeometry(0.12, 0.7, 0.12), DARK, M4(0.9, -1.2, z * 0.85)],
    ]),
    [new THREE.CylinderGeometry(0.25, 0.3, 0.3, 8), METAL, M4(-1.6, -0.95, 0)],
  ]);
}

// a surveillance drone, ~2.4 units across: body, 4 arms and rotors, a lens toward the street (-z)
function droneGeometry() {
  const BODY = 0x2b2f3a, ARM = 0x4a505e, ROTOR = 0x9aa3b4, GLASS = 0x1b2a44;
  return mergeParts([
    [new THREE.BoxGeometry(1.1, 0.42, 1.1), BODY],
    [new THREE.SphereGeometry(0.3, 10, 7), GLASS, M4(0, -0.18, -0.5)],
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [
      [new THREE.BoxGeometry(0.14, 0.1, 1.2), ARM, M4(a * 0.45, 0.05, b * 0.45, 0, a * b * Math.PI / 4)],
      [new THREE.CylinderGeometry(0.46, 0.46, 0.04, 12), ROTOR, M4(a * 0.85, 0.2, b * 0.85)],
    ]),
  ]);
}

// a CCTV camera, ~2.6 units long, lens toward the street (-z); the red light is a separate mesh
function cameraGeometry() {
  const BODY = 0xb9bdc6, DARK = 0x23262e, GLASS = 0x1b2a44;
  return mergeParts([
    [new THREE.BoxGeometry(1.5, 1.2, 2.4), BODY, M4(0, 0, 0)],
    [new THREE.BoxGeometry(1.8, 0.14, 2.8), DARK, M4(0, 0.68, -0.15)], // sun hood
    [new THREE.CylinderGeometry(0.46, 0.5, 0.32, 14), DARK, M4(0, 0, -1.34, Math.PI / 2)],
    [new THREE.CylinderGeometry(0.34, 0.34, 0.06, 14), GLASS, M4(0, 0, -1.52, Math.PI / 2)],
    [new THREE.BoxGeometry(0.3, 0.6, 0.3), DARK, M4(0, 1.0, 0.4)], // mount where the cable clips on
  ]);
}

export class Heli {
  constructor(scene) {
    this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g);
    const mat = toon({ vertexColors: true }, { rim: 0.6 });
    this.body = new THREE.Mesh(body(), mat); this.g.add(this.body);
    this.decal = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.52), new THREE.MeshBasicMaterial({ map: policeDecal() }));
    this.decal.position.set(0.3, -0.1, -1.27); this.decal.rotation.y = Math.PI; this.g.add(this.decal);
    const blade = (len, w) => mergeParts([[new THREE.BoxGeometry(len, 0.07, w), 0x34363e], [new THREE.BoxGeometry(w, 0.07, len), 0x34363e]]);
    this.rotor = new THREE.Mesh(blade(8.4, 0.34), mat); this.rotor.position.set(0.2, 1.6, 0); this.g.add(this.rotor);
    this.tail = new THREE.Mesh(blade(1.6, 0.12), mat); this.tail.position.set(5.25, 1, -0.22); this.tail.rotation.x = Math.PI / 2; this.g.add(this.tail);
    // searchlight: an additive cone toward the street
    const cone = new THREE.ConeGeometry(2.6, 14, 18, 1, true); cone.translate(0, -7, 0);
    this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.33, 0.25), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.beam.position.set(-1.6, -0.95, 0); this.beam.renderOrder = 21; this.g.add(this.beam);
    // cables: one instanced draw, unit cylinder stretched per cable
    const rg = new THREE.CylinderGeometry(0.04, 0.04, 1, 5); rg.translate(0, 0.5, 0);
    this.ropes = new THREE.InstancedMesh(rg, toon({ color: 0x2a2c33 }), 3); this.ropes.frustumCulled = false; scene.add(this.ropes);
    // cameras and their lights: one instanced draw each
    this.geos = { cam: cameraGeometry(), drone: droneGeometry() };
    this.cams = new THREE.InstancedMesh(this.geos.cam, toon({ vertexColors: true }, { rim: 0.8 }), 3); this.cams.frustumCulled = false; scene.add(this.cams);
    this.leds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 3); this.leds.frustumCulled = false; scene.add(this.leds);
    this.tIn = -1e9; this.tOut = 1e9; this.on = false;
    this._v = new THREE.Vector3(); this._h = new THREE.Vector3(); this._a = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
    this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._one = new THREE.Vector3(1, 1, 1); this._c = new THREE.Color();
    this.pos = [0, 1, 2].map(() => ({ x: 0, y: 0 }));
    this.setDrones(false);
  }

  // drones (level 2) or cameras on cables (level 1). rnd: the run's seeded PRNG (zigzag
  // phases and rates), speed: pattern speed, size: drone scale (its hit box scales too)
  setDrones(on, rnd = Math.random, speed = 1, size = 0.75) {
    this.drones = on; this.cams.geometry = on ? this.geos.drone : this.geos.cam;
    this.size = on ? size : 1; this.hw = CAM_W * this.size; this.hh = CAM_H * this.size;
    this.zz = [0, 1, 2].map(() => ({ fx: (0.55 + rnd() * 0.35) * speed, fy: (1.1 + rnd() * 0.6) * speed, px: rnd() * 2, py: rnd() * 6.283, ax: 1.6 + rnd() * 0.9 }));
  }

  start(T) { this.tIn = T; this.tOut = 1e9; this.on = true; }
  leave(T) { this.tOut = Math.min(this.tOut, T); }
  hide() { this.on = false; this.g.visible = false; this.ropes.visible = false; this.cams.visible = false; this.leds.visible = false; }

  // helicopter position at time T (out: Vector3)
  where(T, out) {
    const k = sm(0, 2.4, T - this.tIn), o = sm(0, 3.5, T - this.tOut);
    return out.set(lp(30, 0, k) + Math.sin(T * 0.7) * 0.7 - 45 * o * o, HOVER.y + Math.sin(T * 1.3) * 0.25 + 8 * o, HOVER.z);
  }
  // centre of hanging camera i (still on its cable) -> this.pos[i]
  camAt(i, T) {
    const h = this.where(T, this._v), a = T - this.tIn, k = sm(1.8 + i * 0.35, 3.8 + i * 0.35, a);
    const p = this.pos[i];
    if (this.drones) {
      // zigzag: a triangle wave across (sharp turns), a quicker bob up and down; they drop in from the sky
      const z = this.zz[i], u = T * z.fx + z.px, tw = 2 * Math.abs(2 * (u - Math.floor(u + 0.5))) - 1;
      p.x = lp(HPOS[i][0] * 2.2, HPOS[i][0] + tw * z.ax, k) - 45 * sm(0, 3.5, T - this.tOut) ** 2;
      p.y = lp(17, HPOS[i][1] + Math.sin(T * z.fy * 2.2 + z.py) * 0.8, k) + 8 * sm(0, 3.5, T - this.tOut);
      return p;
    }
    p.x = h.x + HPOS[i][0] + Math.sin(T * 1.2 + i * 2.1) * 0.75 * k;
    p.y = lp(h.y - 3.2, HPOS[i][1], k) + Math.sin(T * 2.1 + i) * 0.12;
    return p;
  }
  ready(i, T) { return T - this.tIn > 3.9 + i * 0.35; }

  // hit: per-camera time it was smashed (-1 = still live), hitY/hitX where; love: mode amour
  // grenade: the camera drops off its cable and breaks on the ground; amour: it stays,
  // tilted down, its red light turned into a pink heart glow, then goes dark
  update(T, dt, hit, hitY, hitX, love, fx, blob) {
    if (!this.on) { this.cams.visible = this.leds.visible = false; return; }
    const h = this.where(T, this._h);
    const gone = T - this.tOut > 3.6;
    this.g.visible = !gone && !this.drones;
    this.g.position.copy(h);
    this.g.rotation.set(0.04 * Math.sin(T * 3), 0, -0.08 + 0.05 * Math.sin(T * 0.9) + 0.25 * sm(0, 1.5, T - this.tOut) - 0.18 * (1 - sm(0, 2.4, T - this.tIn)));
    this.rotor.rotation.y = T * 23; this.tail.rotation.y = T * 31;
    let nr = 0, nc = 0;
    for (let i = 0; i < 3; i++) {
      let x, y, tilt = 0, roll = Math.sin(T * 1.2 + i * 2.1) * 0.08, cable = true, led = 0;
      const live = hit[i] < 0, t = live ? 0 : T - hit[i];
      if (live) { const p = this.camAt(i, T); x = p.x; y = p.y; led = 0.5 + 0.5 * (Math.sin(T * 6 + i) > 0 ? 1 : 0); }
      else if (love) {
        // charmed: it keeps hanging (it follows the helicopter), looks down, light goes pink then dark
        const p = this.camAt(i, T); x = p.x; y = p.y; tilt = 0.7 * sm(0, 0.4, t); led = -1 + sm(1.5, 2.5, t);
        if (t < 1.5 && Math.random() < 0.25) fx.swoon(x, y + 0.8, ZH - 1);
      } else {
        // smashed: falls off its cable, lies broken on the ground, then is gone with the helicopter
        cable = false;
        x = hitX[i]; y = Math.max(0.6, hitY[i] - 7 * t * t); tilt = Math.min(1.4, t * 3); roll = t * 2;
        if (gone) continue;
      }
      if (gone && love) continue;
      if (this.drones && live) roll += Math.sin(T * 9 + i) * 0.12;
      this._m.compose(this._p.set(x, y, ZH), this._q.setFromEuler(this._e.set(tilt, Math.sin(T * 0.8 + i) * 0.35 * (live && !this.drones ? 1 : 0), roll)), this._s.setScalar(this.size));
      this.cams.setMatrixAt(nc, this._m);
      // red light on top front of the body; amour after a hit: pink, then off
      if (this.drones) this._s.set(0, 0.32 * this.size, -0.55 * this.size); else this._s.set(0.45, 0.45, -1.0);
      this._s.applyQuaternion(this._q).add(this._p);
      this._m.compose(this._s, this._q, this._one); this.leds.setMatrixAt(nc, this._m);
      if (led >= 0) this.leds.setColorAt(nc, this._c.setRGB(3 * led + 0.15, 0.05, 0.05));
      else this.leds.setColorAt(nc, this._c.setRGB(3.2 * -led, 0.6 * -led, 1.6 * -led));
      nc++;
      if (!cable || this.drones) { blob.add(x, ZH, 1.6 * this.size); continue; }
      // cable: from the skid to the camera's mount
      this._a.set(h.x + HPOS[i][0] * 0.25, h.y - 1.5, h.z + 0.3);
      this._s.set(x, y + 1.25, ZH).sub(this._a);
      const len = this._s.length();
      this._q.setFromUnitVectors(this._up, this._s.normalize());
      this._m.compose(this._a, this._q, this._v.set(1, len, 1)); this.ropes.setMatrixAt(nr++, this._m);
    }
    this.cams.count = this.leds.count = nc; this.cams.visible = this.leds.visible = nc > 0;
    this.cams.instanceMatrix.needsUpdate = this.leds.instanceMatrix.needsUpdate = true;
    if (this.leds.instanceColor) this.leds.instanceColor.needsUpdate = true;
    this.ropes.count = nr; this.ropes.visible = nr > 0; this.ropes.instanceMatrix.needsUpdate = true;
  }
}
