// The artist's avatar: V1's mesh, skeleton, IK and poses, ported to Three.js.
// V1 math is kept as-is (column-major 4x4 arrays) so the poses match exactly;
// the result feeds a THREE.SkinnedMesh whose bones carry V1's world matrices.
import * as THREE from 'three';
import { toon, mergeParts, M4 } from './toon.js';

// ---- V1 matrix helpers (column-major, like GL) ----
export const mul = (...m) => m.reduce((a, b) => { const r = Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3]; return r; });
export const Tm = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const Sm = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export const Rx = (a) => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
export const Ry = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
export const Rz = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const about = (p, m) => mul(Tm(...p), m, Tm(-p[0], -p[1], -p[2]));
export const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const sm = (a, b, t) => { const x = cl((t - a) / (b - a)); return x * x * (3 - 2 * x); };
export const lp = (a, b, k) => a + (b - a) * k;
export const mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const mulv = (a, k) => a.map((v) => v * k);
export const nrm = (a) => mulv(a, 1 / (Math.hypot(...a) || 1));
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function align(a, b) { a = nrm(a); b = nrm(b); const v = crs(a, b), c = dt(a, b), k = 1 / (1 + Math.max(c, -0.999)); return [c + v[0] * v[0] * k, v[2] + v[0] * v[1] * k, -v[1] + v[0] * v[2] * k, 0, -v[2] + v[0] * v[1] * k, c + v[1] * v[1] * k, v[0] + v[1] * v[2] * k, 0, v[1] + v[0] * v[2] * k, -v[0] + v[1] * v[2] * k, c + v[2] * v[2] * k, 0, 0, 0, 0, 1]; }
export const xf = (m, q) => [0, 1, 2].map((i) => m[i] * q[0] + m[4 + i] * q[1] + m[8 + i] * q[2] + m[12 + i]);
const bone = (rest, now, R) => mul(Tm(...now), R, Tm(-rest[0], -rest[1], -rest[2]));
export function ik(root, target, a, b, pole) { const d = sub(target, root); const l = cl(Math.hypot(...d), Math.abs(a - b) + 0.02, a + b - 0.004), n = nrm(d), x = (a * a - b * b + l * l) / (2 * l), h = Math.sqrt(Math.max(0, a * a - x * x)), pp = nrm(sub(pole, mulv(n, dt(pole, n)))); const mid = add(add(root, mulv(n, x)), mulv(pp, h)); return [mid, add(root, mulv(n, l))]; }

// ---- V1 rig ----
const SH = (s) => [s * 0.53, 2.75, 0], EL = (s) => [s * 0.83, 1.96, 0], GR = (s) => [s * 0.9, 1.39, 0.06];
const L1 = Math.hypot(0.3, 0.79), L2 = Math.hypot(0.07, 0.57, 0.06);
const dirA = (s, sw, out) => nrm([s * out, -Math.cos(sw), Math.sin(sw)]);
const hang = (s, sw, bend, out = 0.26) => { const e = add(SH(s), mulv(dirA(s, sw, out), L1)); return { h: add(e, mulv(dirA(s, sw + bend, out * 0.25), L2)), pole: sub(e, SH(s)) }; };

function skeleton(p) {
  const root = mul(Tm(p.x || 0, 0.02, p.z), Ry(p.yaw));
  const pelvis = mul(root, Tm(p.hx, p.hy - 1.55, p.hz), about([0, 1.55, 0], mul(Ry(p.pY), Rz(p.pR))));
  const chest = mul(pelvis, about([0, 1.8, 0], mul(Ry(p.cY - p.pY), Rz(-p.pR * 1.5), Rx(p.lean))));
  const head = mul(chest, about([0, 3.04, 0], mul(Ry(p.hY - p.cY * 0.7), Rx(p.hP - p.lean * 0.5))));
  const M = [pelvis, chest, head];
  [-1, 1].forEach((s, i) => { const a = p.arm[i], [e, h] = ik(SH(s), a.h, L1, L2, a.pole); M.push(mul(chest, bone(SH(s), SH(s), align(sub(EL(s), SH(s)), sub(e, SH(s))))), mul(chest, bone(EL(s), e, align(sub(GR(s), EL(s)), sub(h, e))))); });
  [-1, 1].forEach((s, i) => {
    const f = p.ft[i], hipR = [s * 0.25, 1.55, 0], knR = [s * 0.29, 0.9, 0.02], anR = [s * 0.33, 0.22, 0.01];
    const hip = xf(pelvis, hipR), an = xf(root, [f[0], f[1], f[2]]), fw = nrm(sub(xf(root, [s * 0.06, 0, 1]), xf(root, [0, 0, 0]))), [kn, a2] = ik(hip, an, Math.hypot(0.04, 0.65, 0.02), Math.hypot(0.04, 0.68, 0.01), fw);
    const Y = Ry(p.yaw);
    M.push(bone(hipR, hip, mul(align(xf(Y, sub(knR, hipR)), sub(kn, hip)), Y)), bone(knR, kn, mul(align(xf(Y, sub(anR, knR)), sub(a2, kn)), Y)), bone(anR, a2, mul(Y, Rx(-f[3]))));
  });
  return { M, chest, root };
}

const base = () => ({ x: 0, z: 0, yaw: -Math.PI / 2, hy: 1.46, hz: 0, hx: 0, pY: 0, pR: 0, lean: 0.3, cY: 0, hP: 0.3, hY: 0, ft: [[-0.44, 0.22, 0.04, 0], [0.44, 0.22, 0.04, 0]], arm: [hang(-1, 0, 0.3), hang(1, 0, 0.3)], mace: null, mouth: 0, angry: 1 });
function golf(f) {
  const p = base(), d0 = [0, -0.925, 0.38], dir = (a) => [Math.sin(a), d0[1] * Math.cos(a), d0[2] * Math.cos(a)], hd = dir(f), G = add([0, 2.72, 0.14], mulv(dir(f * 0.8), 0.98));
  p.mace = { G, hd, chest: 1 };
  [-1, 1].forEach((s, i) => { p.arm[i] = { h: add(add(G, mulv(hd, s < 0 ? -0.04 : 0.2)), [s * 0.08, 0, 0]), pole: [s, -0.55, -0.35] }; });
  p.cY = f * 0.22; p.pY = f * 0.12; p.lean = 0.3 - 0.14 * Math.abs(Math.sin(f * 0.7)); p.hx = f * 0.06; p.hP = 0.3 - 0.3 * cl(f / 1.6); p.hY = 1.15 * cl(f / 1.2);
  if (f > 1) p.ft[0] = [-0.44, 0.22 + 0.12 * cl(f - 1), 0.04, -0.5 * cl(f - 1)];
  return p;
}

// Where the avatar stands so the hammer head meets the grenade (V1's `off`).
export function placement(Z0) {
  const s = skeleton(golf(0)), p = golf(0), q = xf(s.chest, add(p.mace.G, mulv(p.mace.hd, 1.62)));
  return { off: [-q[0], Z0 - q[2]], ballY: q[1] };
}

// Pose for the current game state (V1 `pose()`), `a` = time since win/lose.
export function pose(st, a, T, phi, off) {
  if (st === 'win') {
    const p = base(), k = sm(0, 0.7, a), see = sm(1, 2, a);
    p.x = off[0]; p.z = off[1] - 0.8 * sm(0, 1, a); p.yaw = -Math.PI / 2 * (1 - k); p.angry = 0; p.hy = 1.42; p.lean = -0.2 * see; p.hP = -0.15 * see; p.mouth = 0.6 * see; p.ft = [[-0.38, 0.22, -0.2, 0], [0.38, 0.22, 0.18, 0]];
    p.arm = [{ h: [-0.9, 1.6, 0.2], pole: [-1, -0.5, -0.5] }, { h: mix3(hang(1, 0, 0.3).h, [0.1, 3.72, 0.88], see), pole: [1, -0.5, -0.1] }];
    p.mace = { G: [1.4, 0.22, 0.5], hd: nrm([0.4, 0, 1]), chest: 0 };
    return p;
  }
  if (st === 'lose') {
    const p = base(), k = sm(0, 0.6, a), grab = sm(1.5, 2, a), d = sm(2, 4.5, a);
    p.x = off[0]; p.z = off[1] - 3 * d; p.yaw = -Math.PI / 2 * (1 - k); p.hy = lp(1.46, 1.4, k); p.lean = 0.35 * (1 - grab) - 0.1 * grab; p.hP = 0.4 * (1 - grab) + 0.1; p.mouth = 0.3 + 0.4 * grab * Math.abs(Math.sin(T * 7)); p.angry = 1 - k * (1 - grab);
    p.arm = [0, 1].map((i) => { const s = i ? 1 : -1; return { h: mix3(hang(s, 0.1, 0.3).h, [s * 1.25, 2.2, -0.45], grab), pole: [s * 0.6, -1, -0.5] }; });
    p.ft = [[-0.38, 0.22, 0.05 + 0.3 * Math.max(0, Math.sin(T * 6)) * d, 0], [0.38, 0.22, 0.05 + 0.3 * Math.max(0, -Math.sin(T * 6)) * d, 0]];
    p.mace = { G: [1.5, 0.22, 0.9], hd: nrm([0.4, 0, 1]), chest: 0 };
    return p;
  }
  const p = golf(phi); p.x = off[0]; p.z = off[1];
  p.mouth = st === 'swing' || (st === 'flight' && a < 0.5) ? 0.8 : 0;
  return p;
}

// ---- Three.js side ----
function decode(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset);
  const nv = dv.getUint32(0, true), ni = dv.getUint32(4, true);
  const vb = new DataView(bytes.buffer, bytes.byteOffset + 8, nv * 16);
  const ib = new Uint16Array(bytes.buffer.slice(bytes.byteOffset + 8 + nv * 16, bytes.byteOffset + 8 + nv * 16 + ni * 2));
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), unlit = new Float32Array(nv);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  const c = new THREE.Color();
  for (let i = 0; i < nv; i++) {
    const o = i * 16;
    pos[i * 3] = dv.getInt16(8 + o, true) * 0.001; pos[i * 3 + 1] = dv.getInt16(8 + o + 2, true) * 0.001; pos[i * 3 + 2] = dv.getInt16(8 + o + 4, true) * 0.001;
    const b2 = vb.getUint8(o + 6), w = vb.getUint8(o + 7) / 255;
    for (let k = 0; k < 3; k++) nor[i * 3 + k] = Math.max(vb.getInt8(o + 8 + k) / 127, -1);
    si[i * 4] = vb.getUint8(o + 11); si[i * 4 + 1] = b2; sw[i * 4] = w; sw[i * 4 + 1] = 1 - w;
    c.setRGB(vb.getUint8(o + 12) / 255, vb.getUint8(o + 13) / 255, vb.getUint8(o + 14) / 255, THREE.SRGBColorSpace);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    unlit[i] = vb.getUint8(o + 15) < 128 ? 1 : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aUnlit', new THREE.BufferAttribute(unlit, 1));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(ib, 1));
  return g;
}

function hammerGeometry() {
  const wood = 0x8a5527, steel = 0x6d7686, steelHi = 0x9aa3b4, grip = 0x1a1616;
  return mergeParts([
    [new THREE.CylinderGeometry(0.06, 0.07, 1.95, 7), wood, M4(0, -0.68, 0)],
    [new THREE.CylinderGeometry(0.085, 0.085, 0.32, 7), grip, M4(0, 0.12, 0)],
    [new THREE.BoxGeometry(0.46, 0.42, 0.8), steel, M4(0, -1.62, 0)],
    [new THREE.CylinderGeometry(0.27, 0.27, 0.1, 8), steelHi, M4(0, -1.62, 0.45, Math.PI / 2)],
    [new THREE.CylinderGeometry(0.27, 0.27, 0.1, 8), steelHi, M4(0, -1.62, -0.45, Math.PI / 2)],
  ]);
}

export class Avatar {
  constructor(bytes, scene) {
    const geo = decode(bytes);
    this.bones = Array.from({ length: 13 }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
    const skel = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    const mat = toon({ vertexColors: true }, { rim: 0.55, unlitAttr: true });
    this.mesh = new THREE.SkinnedMesh(geo, mat);
    this.mesh.bind(skel, new THREE.Matrix4());
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // mouth, teeth, tongue, two brows: one instanced draw
    this.face = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon({ color: 0xffffff }), 6);
    this.face.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const fc = [0x170204, 0x170204, 0xf7efdb, 0xb33a30, 0x120a06, 0x120a06];
    fc.forEach((c, i) => this.face.setColorAt(i, new THREE.Color(c)));
    this.face.frustumCulled = false;
    scene.add(this.face);
    this.hammer = new THREE.Mesh(hammerGeometry(), toon({ vertexColors: true }, { rim: 0.4 }));
    this.hammer.matrixAutoUpdate = false;
    scene.add(this.hammer);
    this._m = new THREE.Matrix4();
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  update(p) {
    const sk = skeleton(p);
    for (let i = 0; i < 13; i++) this.bones[i].matrixWorld.fromArray(sk.M[i]);
    // face pieces (V1 `face()`), in head space
    const H = sk.M[2];
    let n = 0;
    const face = (x, y, z, sx, sy, sz, rz = 0) => {
      const a = 0.2269, q = [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
      this._m.fromArray(mul(H, Tm(q[0] * 0.0038, 3.53 + q[1] * 0.0038, 0.03 + q[2] * 0.0038), Ry(a), Rz(rz), Sm(sx * 0.0038, sy * 0.0038, sz * 0.0038)));
      this.face.setMatrixAt(n++, this._m);
    };
    const skip = () => this.face.setMatrixAt(n++, this._zero);
    const mo = cl(p.mouth);
    if (mo > 0.1) { const hh = 6 + 21 * mo; face(0, -52 - hh * 0.4, 106.5, 25, hh, 11); face(0, -52 - hh * 0.4, 105.5, 35, hh * 0.62, 11); face(0, -53, 112.5, 22, 4.6, 2); if (mo > 0.45) face(0, -52 - hh * 0.76, 112.5, 16, hh * 0.24, 2); else skip(); }
    else { skip(); skip(); skip(); skip(); }
    if (p.angry > 0.3) for (const s of [-1, 1]) face(s * 38, 70, 108, 44, 8, 6, s * 0.34 * p.angry);
    else { skip(); skip(); }
    this.face.instanceMatrix.needsUpdate = true;
    // sledgehammer (V1 mace frame)
    if (p.mace) {
      const { G, hd, chest } = p.mace, y = mulv(hd, -1);
      let X = chest ? [0, 0, 1] : [1, 0, 0];
      let xx = sub(X, mulv(y, dt(X, y)));
      if (Math.hypot(...xx) < 0.2) xx = sub([0, 1, 0], mulv(y, dt([0, 1, 0], y)));
      xx = nrm(xx);
      const z = crs(xx, y);
      this.hammer.matrix.fromArray(mul(chest ? sk.chest : sk.root, [...xx, 0, ...y, 0, ...z, 0, ...G, 1]));
      this.hammer.matrixWorldNeedsUpdate = true;
    }
    return sk;
  }
}
