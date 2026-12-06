// Level 2 "La campagne": a field by day. Grass with tufts and flowers, a dirt
// path to the wall and a cross road for the cops, trees, hay bales, fences, a
// barn, hills, cows and hens. Everything repeated is instanced; each animal
// is one skinned mesh. Level 2's own rules show here: a windsock and grass that
// sway with the wind, and two cows that wander across the path in front of the
// player (they can stand in the way of a low shot; nothing happens to them).
import * as THREE from 'three';
import { toon, mergeParts, M4, rig } from './toon.js?v=c5ad442da2';
import { sm, lp } from './avatar.js?v=c5ad442da2';

export const ZLANE = -11.6; // the path the wandering cows cross, between the player and the cops
export const COW_HW = 1.6, COW_H = 2.6; // a crossing cow's half width (side on) and height

let sd = 31; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
const onPath = (x, z) => Math.abs(x - Math.sin(z * 0.18) * 0.8) < 2.6 && z < 1 && z > -70 || Math.abs(z + 8.15) < 1.7 && Math.abs(x) < 40;

function ground() {
  const g = new THREE.PlaneGeometry(220, 260, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, -40);
  const m = toon({ color: 0xffffff });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vW.xz;
        float n = vn(q * .25) * .6 + vn(q * 1.3) * .4;
        vec3 grass = mix(vec3(.25, .5, .13), vec3(.42, .66, .2), n) * (.9 + .2 * hh(floor(q * 5.)));
        float px = abs(q.x - sin(q.y * .18) * .8), pz = abs(q.y + 8.15);
        float path = max(step(q.y, 1.) * step(-70., q.y) * smoothstep(2.4, 1.9, px + (vn(q * 2.) - .5) * .5), step(abs(q.x), 40.) * smoothstep(1.6, 1.1, pz + (vn(q * 2.3) - .5) * .4));
        vec3 dirt = mix(vec3(.55, .38, .22), vec3(.68, .5, .3), vn(q * 3.)) * (.88 + .2 * hh(floor(q * 7.)));
        diffuseColor.rgb = mix(grass, dirt, path);`);
  };
  m.customProgramCacheKey = () => 'field';
  return new THREE.Mesh(g, m);
}

function scenery() {
  const P = [];
  // hills behind and around
  for (const [x, z, sx, sy, c] of [[-40, 60, 34, 12, 0x3c7a2c], [20, 75, 46, 16, 0x4a8a34], [60, 50, 30, 11, 0x3f7f2e], [-75, 40, 34, 15, 0x4d8c3a], [80, -10, 30, 10, 0x467f33], [-80, -20, 30, 12, 0x3c7a2c]])
    P.push([new THREE.SphereGeometry(1, 14, 8), c, M4(x, -2, z, 0, 0, 0, sx, sy, 22)]);
  // fences along the path
  for (const s of [-1, 1]) for (let z = -28; z < -3; z += 2.4) {
    if (Math.abs(z + 8.15) < 2.2) continue;
    P.push([new THREE.BoxGeometry(0.2, 1.2, 0.2), 0x7a5230, M4(s * 5.2, 0.6, z)]);
    for (const y of [0.5, 0.95]) P.push([new THREE.BoxGeometry(0.09, 0.13, 2.4), 0x9b6c3e, M4(s * 5.2, y, z + 1.2)]);
  }
  // hay bales (round), one stacked
  for (const [x, z, y] of [[6.6, -1.6, 0], [8.2, -1.4, 0], [7.4, -1.5, 1.3], [-7.2, -1.5, 0], [10.6, -14, 0], [-10.8, -2.4, 0], [-12, -17, 0]]) {
    P.push([new THREE.CylinderGeometry(0.72, 0.72, 1.4, 14), 0xd9ad3c, M4(x, 0.72 + y, z, 0, 0, Math.PI / 2)]);
    for (const e of [-1, 1]) P.push([new THREE.CylinderGeometry(0.6, 0.6, 0.04, 14), 0xb3862a, M4(x + e * 0.71, 0.72 + y, z, 0, 0, Math.PI / 2)]);
  }
  // barn
  P.push([new THREE.BoxGeometry(6, 4.8, 6), 0x9c2418, M4(-20, 2.4, -4)]);
  for (const a of [-1, 1]) P.push([new THREE.BoxGeometry(3.9, 0.32, 6.5), 0x4a2a20, M4(-20 + a * 1.65, 5.65, -4, 0, 0, -a * 0.58)]);
  P.push([new THREE.BoxGeometry(3.4, 1, 5.9), 0x8a1f14, M4(-20, 5.2, -4)]);
  P.push([new THREE.BoxGeometry(2.4, 3, 0.1), 0xf0e6cc, M4(-20, 1.5, -7.05)]);
  P.push([new THREE.BoxGeometry(2.0, 2.6, 0.12), 0x6b1a12, M4(-20, 1.4, -7.08)]);
  return new THREE.Mesh(mergeParts(P), toon({ vertexColors: true }));
}

const TREES = [[-13, -1, 1.15], [13.5, -2, 1.25], [-17, -11, 1], [18, -12, 1.1], [-11.8, 6, 1.4], [12, 8, 1.5], [-23, 0, 1.3], [23, 2, 1.2], [-14, -24, 1], [15, -24, 1.1], [3, 17, 1.7], [-6, 19, 1.5], [26, -30, 1.3], [-27, -32, 1.2]];
function trees() {
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.4, 3, 7).translate(0, 1.5, 0), toon({ color: 0x5c3a1c }), TREES.length);
  const BLOBS = [[0, 4.3, 0, 1.7], [-1.2, 3.6, 0.2, 1.1], [1.2, 3.7, -0.2, 1.2], [0.3, 5.5, 0, 1.15]];
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), toon({ color: 0xffffff }), TREES.length * BLOBS.length);
  const c = new THREE.Color(), cols = [0x2e6b1c, 0x3b8022, 0x275a18];
  TREES.forEach(([x, z, k], i) => {
    trunk.setMatrixAt(i, M4(x, 0, z, 0, 0, 0, k, k, k));
    BLOBS.forEach(([dx, dy, dz, r], j) => { crown.setMatrixAt(i * BLOBS.length + j, M4(x + dx * k, dy * k, z + dz * k, rnd(), rnd(), 0, r * k, r * k * 0.88, r * k)); crown.setColorAt(i * BLOBS.length + j, c.set(cols[(i + j) % 3])); });
  });
  return [trunk, crown];
}

// grass bends with the wind: the blade tips lean along x (uWind, world units per unit of height)
export const WIND = { uWind: { value: 0 }, uT: { value: 0 } };
function sway(m) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, WIND);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5;
        transformed.x += position.y * position.y * (uWind * (.8 + .35 * sin(uT * 3.1 + ph)) + .08 * sin(uT * 1.7 + ph));`);
  };
  m.customProgramCacheKey = () => 'sway';
  return m;
}

// a windsock on a pole: orange and white stripes, the sock along +x from the pivot
function windsock() {
  const pole = new THREE.Mesh(mergeParts([[new THREE.CylinderGeometry(0.08, 0.1, 5.2, 6), 0xc9d1dd, M4(0, 2.6, 0)], [new THREE.SphereGeometry(0.14, 6, 4), 0xc9d1dd, M4(0, 5.25, 0)]]), toon({ vertexColors: true }));
  const P = [];
  for (let i = 0; i < 4; i++) P.push([new THREE.CylinderGeometry(0.42 - i * 0.07, 0.42 - (i + 1) * 0.07, 0.6, 10, 1, true), i % 2 ? 0xffffff : 0xff6a10, M4(0.3 + i * 0.6, 0, 0, 0, 0, Math.PI / 2)]);
  const sock = new THREE.Mesh(mergeParts(P), toon({ vertexColors: true, side: THREE.DoubleSide }));
  const pivot = new THREE.Group(); pivot.position.set(0, 5.0, 0); pivot.add(sock);
  const g = new THREE.Group(); g.add(pole, pivot); g.position.set(-11.2, 0, -2.6);
  return { g, pivot };
}

// grass tufts and flowers: instanced, scattered off the paths
function tufts() {
  const blade = (rz, ry) => [new THREE.ConeGeometry(0.06, 0.55, 3), 0xffffff, M4(0, 0.27, 0, 0, ry, rz)];
  const m = new THREE.InstancedMesh(mergeParts([blade(0, 0), blade(0.35, 1), blade(-0.35, 2), blade(0.2, 3.5)]), sway(toon({ vertexColors: true })), 420);
  const f = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), toon({ color: 0xffffff }, { rim: 0.4 }), 160);
  const c = new THREE.Color(), FL = [0xffd21f, 0xffffff, 0xff3b5c, 0xa77bff, 0xff8fc8];
  let n = 0, nf = 0;
  for (let i = 0; i < 2000 && (n < 420 || nf < 160); i++) {
    const x = (rnd() - 0.5) * 60, z = -45 + rnd() * 48;
    if (onPath(x, z) || Math.abs(x) < 13 && z > -1.2 && z < 1.2) continue;
    if (n < 420) { const s = 0.7 + rnd() * 0.8; m.setMatrixAt(n, M4(x, 0, z, 0, rnd() * 6, 0, s, s, s)); m.setColorAt(n++, c.setHSL(0.24 + rnd() * 0.06, 0.6, 0.28 + rnd() * 0.12)); }
    if (nf < 160 && rnd() < 0.45) { f.setMatrixAt(nf, M4(x + 0.3, 0.42, z + 0.2, 0, rnd() * 3, 0, 1, 0.55, 1)); f.setColorAt(nf++, c.set(FL[nf % FL.length])); }
  }
  m.count = n; f.count = nf;
  return [m, f];
}

// ---- animals: rigid parts on bones (one draw each) ----
const COW_J = [[0, 2.05, 0], [0, 2.5, 1.5], [0, 2.45, -1.65], [-0.5, 1.65, 1.05], [0.5, 1.65, 1.05], [-0.5, 1.65, -1.05], [0.5, 1.65, -1.05]];
const COW_P = [-1, 0, 0, 0, 0, 0, 0];
function cowParts(white, spot) {
  const P = [], PINK = 0xeb8c85;
  const box = (w, h, d, c, b, x, y, z, rx = 0) => P.push([new THREE.BoxGeometry(w, h, d), c, M4(x, y, z, rx), b]);
  const ball = (sx, sy, sz, c, b, x, y, z) => P.push([new THREE.SphereGeometry(1, 10, 7), c, M4(x, y, z, 0, 0, 0, sx, sy, sz), b]);
  ball(0.88, 0.85, 1.7, white, 0, 0, 2.05, 0); box(1.45, 1.3, 2.4, white, 0, 0, 2.1, 0);
  for (const [x, y, z, sx, sy, sz] of [[0.74, 2.3, 0.5, 0.12, 0.36, 0.42], [-0.74, 1.95, -0.55, 0.12, 0.4, 0.45], [0.74, 1.85, -0.85, 0.12, 0.25, 0.28], [-0.2, 2.78, 0.15, 0.35, 0.08, 0.45], [-0.74, 2.35, 0.75, 0.12, 0.22, 0.25]]) ball(sx * 1.7, sy, sz, spot, 0, x, y, z);
  ball(0.4, 0.28, 0.4, PINK, 0, 0, 1.15, -0.7);
  [3, 4, 5, 6].forEach((b) => { const j = COW_J[b]; box(0.36, 1.45, 0.38, white, b, j[0], j[1] - 0.72, j[2]); box(0.4, 0.24, 0.42, 0x1f1712, b, j[0], j[1] - 1.52, j[2]); });
  const H = COW_J[1];
  box(0.62, 0.66, 0.9, white, 1, H[0], H[1], H[2] + 0.4); ball(0.45, 0.45, 0.5, white, 1, 0, H[1] + 0.12, H[2] + 1.0); ball(0.25, 0.25, 0.28, spot, 1, 0.2, H[1] + 0.25, H[2] + 1.05);
  ball(0.37, 0.26, 0.25, PINK, 1, 0, H[1] - 0.14, H[2] + 1.45);
  for (const a of [-1, 1]) { ball(0.21, 0.09, 0.13, spot, 1, a * 0.52, H[1] + 0.32, H[2] + 0.85); box(0.1, 0.34, 0.1, 0xe6d9a6, 1, a * 0.26, H[1] + 0.62, H[2] + 0.9); ball(0.07, 0.07, 0.05, 0x080606, 1, a * 0.27, H[1] + 0.26, H[2] + 1.43); }
  const Tl = COW_J[2];
  box(0.12, 1.3, 0.12, white, 2, Tl[0], Tl[1] - 0.65, Tl[2]); ball(0.13, 0.2, 0.13, spot, 2, Tl[0], Tl[1] - 1.35, Tl[2]);
  return P;
}
const HEN_J = [[0, 0.52, 0], [0, 0.62, 0.25], [0.24, 0.55, 0], [-0.24, 0.55, 0], [0.12, 0.34, 0], [-0.12, 0.34, 0]];
const HEN_P = [-1, 0, 0, 0, 0, 0];
function henParts(col) {
  const P = [], Y = 0xf2a51a, RED = 0xe0170f;
  const box = (w, h, d, c, b, x, y, z) => P.push([new THREE.BoxGeometry(w, h, d), c, M4(x, y, z), b]);
  const ball = (sx, sy, sz, c, b, x, y, z, rx = 0) => P.push([new THREE.SphereGeometry(1, 9, 6), c, M4(x, y, z, rx, 0, 0, sx, sy, sz), b]);
  ball(0.25, 0.25, 0.36, col, 0, 0, 0.52, 0); ball(0.11, 0.25, 0.09, col, 0, 0, 0.66, -0.35, -0.7);
  for (const [b, s] of [[2, 1], [3, -1]]) ball(0.05, 0.15, 0.22, col, b, s * 0.27, 0.55, 0);
  for (const [b, s] of [[4, 1], [5, -1]]) { box(0.05, 0.34, 0.05, Y, b, s * 0.12, 0.17, 0); box(0.14, 0.04, 0.22, Y, b, s * 0.12, 0.02, 0.07); }
  const H = HEN_J[1];
  ball(0.12, 0.2, 0.12, col, 1, 0, H[1] + 0.25, H[2] + 0.1); ball(0.14, 0.14, 0.15, col, 1, 0, H[1] + 0.45, H[2] + 0.16);
  box(0.07, 0.13, 0.2, RED, 1, 0, H[1] + 0.62, H[2] + 0.16); box(0.09, 0.08, 0.15, Y, 1, 0, H[1] + 0.43, H[2] + 0.36); box(0.06, 0.12, 0.07, RED, 1, 0, H[1] + 0.34, H[2] + 0.28);
  for (const a of [-1, 1]) box(0.03, 0.05, 0.05, 0x050505, 1, a * 0.13, H[1] + 0.49, H[2] + 0.22);
  return P;
}
const COWS = [{ x: 6.8, z: -6.5, ph: 0.4, a: 1.6, c: 0 }, { x: -7.6, z: -5.2, ph: 2.3, a: 1.8, c: 1 }, { x: 11, z: -11, ph: 4.1, a: 2.2, c: 0 }, { x: -11.5, z: -12, ph: 1.2, a: 2, c: 0 }];
const HENS = [{ x: 3.4, z: -10.5, ph: 0 }, { x: -3.2, z: -6, ph: 1.7 }, { x: 4.6, z: -13, ph: 3.1 }, { x: -5, z: -11.5, ph: 4.4 }, { x: 2.4, z: -3.4, ph: 5.5 }, { x: -2.6, z: -2.6, ph: 2.6 }];

export class Country {
  constructor(scene) {
    const g = this.group = new THREE.Group(); g.visible = false; scene.add(g);
    g.add(ground(), scenery(), ...trees(), ...tufts());
    this.sock = windsock(); g.add(this.sock.g);
    this.wind = 0; this.lane = null;
    const mat = toon({ vertexColors: true }, { rim: 0.35 });
    const cowMake = [rig(cowParts(0xeeeae0, 0x141210), COW_J, COW_P, mat), rig(cowParts(0x8a4a22, 0xe8dcc4), COW_J, COW_P, mat)];
    const henMake = [0xf3efe6, 0xa8561e, 0x2a201c].map((c) => rig(henParts(c), HEN_J, HEN_P, mat));
    this.cows = COWS.map((q) => { const r = cowMake[q.c](); r.q = q; g.add(r.mesh); return r; });
    this.hens = HENS.map((q, i) => { const r = henMake[i % 3](); r.q = q; g.add(r.mesh); return r; });
  }

  // the crossing cows: on (acts 1 to 3 of level 2), rnd: the run's seeded PRNG, speed: walking speed
  setLane(on, rnd = Math.random, speed = 1.1) {
    this.lane = on ? [0, 1].map(() => ({ w: speed / 52 * (0.85 + rnd() * 0.3), ph: rnd() })) : null;
  }
  // x of crossing cow i at T and its walking direction (+1 toward +x): a slow back and forth
  // across the path, easing to a graze at each end
  laneX(i, T) {
    const l = this.lane[i], u = T * l.w + l.ph + i * 0.5, f = u - Math.floor(u), tw = f < 0.5 ? f * 2 : 2 - f * 2;
    return [lp(-13, 13, sm(0, 1, tw)), f < 0.5 ? 1 : -1, Math.min(tw, 1 - tw)];
  }

  update(T) {
    // wind: grass and windsock (the sock points downwind and droops when the wind drops)
    WIND.uWind.value = this.wind * 0.12; WIND.uT.value = T;
    const ws = Math.min(1, Math.abs(this.wind) / 2.8);
    this.sock.pivot.rotation.set(Math.sin(T * 11) * 0.12 * ws, this.wind >= 0 ? 0 : Math.PI, -(1 - ws) * 1.2 + Math.sin(T * 7.3) * 0.05);
    this.cows.forEach((c, i) => {
      const q = c.q, m = c.mesh, b = c.bones;
      if (this.lane && i < this.lane.length) { // crossing the path, side on
        const [x, dir, end] = this.laneX(i, T), walk = sm(0.02, 0.08, end);
        m.position.set(x, 0, ZLANE + i * 0.5); m.rotation.y = dir * Math.PI / 2; m.scale.setScalar(0.82);
        [0, Math.PI, Math.PI, 0].forEach((o, j) => { b[3 + j].rotation.x = Math.sin(T * 3.4 + o) * 0.35 * walk; });
        b[1].rotation.x = (1 - walk) * 0.95; b[2].rotation.z = Math.sin(T * 2.2 + q.ph) * 0.3;
        return;
      }
      const w = T * 0.22 + q.ph, v = Math.cos(w), walk = sm(0.15, 0.5, Math.abs(v));
      m.position.set(q.x + Math.sin(w * 0.7) * 0.5, 0, q.z + Math.sin(w) * q.a);
      m.rotation.y = (v > 0 ? 0 : Math.PI) + Math.sin(q.ph * 7) * 0.5; m.scale.setScalar(0.82);
      [0, Math.PI, Math.PI, 0].forEach((o, i) => { b[3 + i].rotation.x = Math.sin(T * 3.4 + o) * 0.35 * walk; });
      b[1].rotation.x = (1 - walk) * 0.95 + Math.sin(T * 5 + q.ph) * 0.05 * (1 - walk); // grazing
      b[2].rotation.z = Math.sin(T * 2.2 + q.ph) * 0.3;
    });
    this.hens.forEach((h, i) => {
      const q = h.q, w = T * (0.55 + (i % 3) * 0.09) + q.ph, v = Math.cos(w), walk = sm(0.2, 0.6, Math.abs(v)), m = h.mesh, b = h.bones;
      m.position.set(q.x + Math.sin(w) * 1.35, Math.abs(Math.sin(T * 9 + i)) * 0.05 * walk, q.z + Math.sin(w * 0.6 + i) * 0.5);
      m.rotation.y = (v > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.sin(q.ph * 3) * 0.4; m.scale.setScalar(1.25);
      b[1].rotation.x = (1 - walk) * Math.max(0, Math.sin(T * 8 + i * 2)) * 1.3; // pecking
      b[2].rotation.z = 0.1 + Math.max(0, Math.sin(T * 13 + i)) * 0.2 * walk; b[3].rotation.z = -b[2].rotation.z;
      b[4].rotation.x = Math.sin(T * 12 + i) * 0.5 * walk; b[5].rotation.x = -b[4].rotation.x;
    });
  }
}
