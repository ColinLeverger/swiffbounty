// Low-poly riot cops: one skinned mesh each (parts rigidly bound to bones),
// plus a riot shield with a POLICE texture. Same toon material as the rest.
import * as THREE from 'three';
import { toon, M4 } from './toon.js';

// bone ids
const B = { hips: 0, spine: 1, chest: 2, head: 3, uaL: 4, faL: 5, uaR: 6, faR: 7, thL: 8, shL: 9, thR: 10, shR: 11 };
const PARENT = [-1, 0, 1, 2, 2, 4, 2, 6, 0, 8, 0, 10];
// bind-pose joint positions (world, cop facing +z)
const JOINT = [[0, 1.95, 0], [0, 2.2, 0], [0, 2.7, 0], [0, 3.32, 0.02], [0.6, 3.15, 0], [0.66, 2.45, 0], [-0.6, 3.15, 0], [-0.66, 2.45, 0], [0.26, 1.9, 0], [0.28, 1.0, 0.02], [-0.26, 1.9, 0], [-0.28, 1.0, 0.02]];

const NAVY = 0x1d2742, ARMOR = 0x111628, PLATE = 0x2c3a63, BLACK = 0x0b0c12, HELMET = 0x162040, VISOR = 0x5fb4ff, SKIN = 0xc98d6a, STRIPE = 0xe9edf5;

function parts() {
  const P = [];
  const box = (w, h, d, color, bone, x, y, z, rx = 0, ry = 0, rz = 0) => P.push([new THREE.BoxGeometry(w, h, d), color, M4(x, y, z, rx, ry, rz), bone]);
  const geo = (g, color, bone, m) => P.push([g, color, m, bone]);
  // hips/legs
  box(0.92, 0.36, 0.56, ARMOR, B.hips, 0, 1.98, 0);
  box(0.96, 0.1, 0.6, 0x2a2a2a, B.hips, 0, 2.15, 0); // belt
  box(0.86, 0.5, 0.52, NAVY, B.spine, 0, 2.42, 0);
  box(1.08, 0.78, 0.66, ARMOR, B.chest, 0, 2.98, 0);
  box(0.86, 0.6, 0.1, PLATE, B.chest, 0, 2.95, 0.35);
  box(0.9, 0.08, 0.04, STRIPE, B.chest, 0, 3.12, 0.41);
  box(0.42, 0.26, 0.56, PLATE, B.chest, 0.62, 3.25, 0, 0, 0, -0.25);
  box(0.42, 0.26, 0.56, PLATE, B.chest, -0.62, 3.25, 0, 0, 0, 0.25);
  geo(new THREE.CylinderGeometry(0.14, 0.16, 0.2, 7), SKIN, B.head, M4(0, 3.42, 0.02));
  // helmet: dome + visor + neck guard
  geo(new THREE.SphereGeometry(0.38, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58), HELMET, B.head, M4(0, 3.7, 0));
  geo(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 10), HELMET, B.head, M4(0, 3.64, 0));
  geo(new THREE.CylinderGeometry(0.405, 0.39, 0.3, 10, 1, true, -Math.PI * 0.42, Math.PI * 0.84), VISOR, B.head, M4(0, 3.52, 0));
  box(0.62, 0.32, 0.12, ARMOR, B.head, 0, 3.45, -0.3);
  box(0.5, 0.06, 0.06, STRIPE, B.head, 0, 3.84, 0.28, -0.5);
  for (const [s, ua, fa] of [[1, B.uaL, B.faL], [-1, B.uaR, B.faR]]) {
    box(0.3, 0.72, 0.32, NAVY, ua, s * 0.63, 2.8, 0);
    box(0.33, 0.3, 0.35, PLATE, ua, s * 0.64, 2.95, 0);
    box(0.26, 0.66, 0.28, NAVY, fa, s * 0.66, 2.12, 0);
    box(0.3, 0.36, 0.32, PLATE, fa, s * 0.66, 2.2, 0);
    box(0.24, 0.24, 0.26, BLACK, fa, s * 0.66, 1.72, 0.02);
  }
  for (const [s, th, sh] of [[1, B.thL, B.shL], [-1, B.thR, B.shR]]) {
    box(0.38, 0.9, 0.42, NAVY, th, s * 0.27, 1.45, 0);
    box(0.32, 0.82, 0.36, NAVY, sh, s * 0.28, 0.6, 0.02);
    box(0.3, 0.6, 0.1, PLATE, sh, s * 0.28, 0.72, 0.21);
    box(0.3, 0.26, 0.14, PLATE, sh, s * 0.28, 1.02, 0.2);
    box(0.34, 0.24, 0.58, BLACK, sh, s * 0.28, 0.12, 0.1);
  }
  return P;
}

function buildGeometry() {
  const P = parts();
  let nv = 0, ni = 0;
  for (const [g] of P) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), idx = new Uint16Array(ni);
  let vo = 0, io = 0; const c = new THREE.Color();
  for (const [g, color, m, bone] of P) {
    g.applyMatrix4(m);
    const p = g.attributes.position, n = g.attributes.normal; c.set(color);
    for (let i = 0; i < p.count; i++) {
      const v = vo + i;
      pos[v * 3] = p.getX(i); pos[v * 3 + 1] = p.getY(i); pos[v * 3 + 2] = p.getZ(i);
      nor[v * 3] = n.getX(i); nor[v * 3 + 1] = n.getY(i); nor[v * 3 + 2] = n.getZ(i);
      col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
      si[v * 4] = bone; sw[v * 4] = 1;
    }
    for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
    vo += p.count; io += g.index.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

function shieldTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#3a5378'); g.addColorStop(1, '#1b2a44');
  x.fillStyle = g; x.fillRect(0, 0, 256, 384);
  x.fillStyle = 'rgba(160,210,255,.25)'; x.beginPath(); x.moveTo(30, 0); x.lineTo(90, 0); x.lineTo(20, 140); x.lineTo(0, 140); x.fill();
  x.strokeStyle = '#c9d3e0'; x.lineWidth = 14; x.strokeRect(7, 7, 242, 370);
  x.font = '400 64px "Alfa Slab One", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = '#05070c'; x.strokeText('POLICE', 128, 250, 220);
  x.fillStyle = '#ffffff'; x.fillText('POLICE', 128, 250, 220);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let GEO = null, MAT = null, SHIELD_GEO = null, SHIELD_MAT = null;

export class Cop {
  constructor(scene) {
    if (!GEO) {
      GEO = buildGeometry();
      MAT = toon({ vertexColors: true }, { rim: 0.9 });
      SHIELD_GEO = new THREE.BoxGeometry(2.05, 3.15, 0.08);
      const tex = shieldTexture();
      SHIELD_MAT = [toon({ color: 0x9aa6b8 }), toon({ color: 0x9aa6b8 }), toon({ color: 0x9aa6b8 }), toon({ color: 0x9aa6b8 }), toon({ map: tex, emissive: 0x223355, emissiveIntensity: 0.6 }, { rim: 0.5 }), toon({ color: 0x1c2333 })];
    }
    this.group = new THREE.Group();
    this.bones = JOINT.map(() => new THREE.Bone());
    this.bones.forEach((b, i) => {
      const p = JOINT[i], q = PARENT[i] >= 0 ? JOINT[PARENT[i]] : [0, 0, 0];
      b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (PARENT[i] >= 0) this.bones[PARENT[i]].add(b);
    });
    this.mesh = new THREE.SkinnedMesh(GEO, MAT);
    this.mesh.add(this.bones[0]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.shield = new THREE.Mesh(SHIELD_GEO, SHIELD_MAT);
    this.shield.position.set(0, 2.75, 0.85);
    this.group.add(this.shield);
    this.group.visible = false;
    scene.add(this.group);
    this.rest = this.bones.map((b) => b.position.clone());
  }

  // o: { walk, run, ph, hold, fear, reach, back }
  pose(o) {
    const b = this.bones, s = Math.sin(o.ph), amp = o.run * 0.9 + o.walk * 0.45;
    for (const x of b) x.rotation.set(0, 0, 0);
    b[B.hips].position.y = this.rest[0].y + (o.run * 0.14 + o.walk * 0.05) * Math.abs(s);
    b[B.spine].rotation.x = o.run * 0.35 - o.back * 0.25 + o.walk * 0.04;
    b[B.head].rotation.x = -o.run * 0.2 + o.back * 0.15;
    b[B.thL].rotation.x = -s * amp; b[B.thR].rotation.x = s * amp;
    b[B.shL].rotation.x = Math.max(0, s) * amp * 1.4; b[B.shR].rotation.x = Math.max(0, -s) * amp * 1.4;
    for (const [ua, fa, k] of [[B.uaL, B.faL, 1], [B.uaR, B.faR, -1]]) {
      let x = k * s * amp * 0.9, f = -0.3 - o.run * 0.9, z = -k * 0.08;
      if (o.hold) { x = x * (1 - o.hold) - 1.05 * o.hold; f = f * (1 - o.hold) - 0.9 * o.hold; z = z * (1 - o.hold) + k * 0.35 * o.hold; }
      if (o.reach) { x = x * (1 - o.reach) - 1.45 * o.reach; f = f * (1 - o.reach) - 0.15 * o.reach; z = z * (1 - o.reach) + k * 0.25 * o.reach; }
      if (o.fear) { x = x * (1 - o.fear) - 2.8 * o.fear; f = f * (1 - o.fear) - 0.5 * o.fear; z = z * (1 - o.fear) - k * 0.3 * o.fear; }
      b[ua].rotation.set(x, 0, z); b[fa].rotation.x = f;
    }
  }
}

export const NONE = { walk: 0, run: 0, ph: 0, hold: 0, fear: 0, reach: 0, back: 0 };
