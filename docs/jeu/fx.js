// Particles and debris: one instanced draw per system, fixed-size pools,
// no allocation per frame.
import * as THREE from 'three';
import { toon } from './toon.js';

// 2x2 atlas: 0 soft glow, 1 smoke/fire puff, 2 ring, 3 spark
function atlas() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 2;
  const x = c.getContext('2d');
  let g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,255,255,.65)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // puff: cluster of soft blobs, toon-ish hard edge
  let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.28, d = r() * S * 0.18, rr = S * (0.16 + r() * 0.13), cx = S + S / 2 + Math.cos(a) * d, cy = S / 2 + Math.sin(a) * d;
    g = x.createRadialGradient(cx, cy, 0, cx, cy, rr);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rr, 0, 6.29); x.fill();
  }
  x.lineWidth = S * 0.07; x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = S * 0.06;
  x.beginPath(); x.arc(S / 2, S + S / 2, S * 0.4, 0, 6.29); x.stroke();
  x.shadowBlur = 0;
  g = x.createLinearGradient(S, 0, S * 2, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, '#fff'); g.addColorStop(1, 'rgba(255,255,255,.2)');
  x.fillStyle = g; x.fillRect(S + 8, S + S * 0.44, S - 16, S * 0.12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const VERT = /* glsl */`
  attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iVel;
  uniform float uTile, uStretch;
  varying vec2 vUv; varying vec4 vCol;
  void main(){
    vec4 mv = modelViewMatrix * vec4(iPos.xyz, 1.);
    vec2 p = position.xy;
    if (uStretch > 0.) {
      vec3 v = (modelViewMatrix * vec4(iVel.xyz, 0.)).xyz;
      vec2 d = length(v.xy) > 1e-4 ? normalize(v.xy) : vec2(1., 0.);
      float len = 1. + length(v.xy) * uStretch;
      p = vec2(p.x * len, p.y);
      p = vec2(d.x * p.x - d.y * p.y, d.y * p.x + d.x * p.y);
    } else {
      float c = cos(iVel.w), s = sin(iVel.w); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    }
    mv.xy += p * iPos.w;
    gl_Position = projectionMatrix * mv;
    float t = uTile; vUv = (uv + vec2(mod(t, 2.), 1. - floor(t / 2.))) * .5;
    vCol = iCol;
  }`;
const FRAG = /* glsl */`
  uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;
  void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(vCol.rgb * t.rgb, t.a * vCol.a); if (gl_FragColor.a < .01) discard; }`;

export class Particles {
  constructor(scene, map, max, { tile, additive = true, stretch = 0, gravity = 0, drag = 0, order = 10 }) {
    this.max = max; this.n = 0; this.gravity = gravity; this.drag = drag;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4); this.rot = new Float32Array(max); this.spin = new Float32Array(max);
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iCol', this.aCol); g.setAttribute('iVel', this.aVel);
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, uTile: { value: tile }, uStretch: { value: stretch } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }
  // c0/c1: [r,g,b,a] at birth and death (linear, may exceed 1 for bloom)
  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, spin = 0) {
    let i = this.n < this.max ? this.n++ : (Math.random() * this.max) | 0;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.s0[i] = s0; this.s1[i] = s1;
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
    this.rot[i] = Math.random() * 6.28; this.spin[i] = spin;
  }
  update(dt) {
    const P = this.aPos.array, C = this.aCol.array, V = this.aVel.array, dr = Math.exp(-this.drag * dt);
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.n--; this.copy(this.n, i); continue; }
      const k = this.age[i] / this.life[i], e = 1 - (1 - k) * (1 - k);
      this.v[i * 3 + 1] -= this.gravity * dt;
      for (let a = 0; a < 3; a++) { this.v[i * 3 + a] *= dr; this.p[i * 3 + a] += this.v[i * 3 + a] * dt; }
      this.rot[i] += this.spin[i] * dt;
      P[i * 4] = this.p[i * 3]; P[i * 4 + 1] = this.p[i * 3 + 1]; P[i * 4 + 2] = this.p[i * 3 + 2]; P[i * 4 + 3] = this.s0[i] + (this.s1[i] - this.s0[i]) * e;
      for (let a = 0; a < 4; a++) C[i * 4 + a] = this.c0[i * 4 + a] + (this.c1[i * 4 + a] - this.c0[i * 4 + a]) * k;
      V[i * 4] = this.v[i * 3]; V[i * 4 + 1] = this.v[i * 3 + 1]; V[i * 4 + 2] = this.v[i * 3 + 2]; V[i * 4 + 3] = this.rot[i];
      i++;
    }
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aVel.needsUpdate = true;
  }
  copy(from, to) {
    for (let a = 0; a < 3; a++) { this.p[to * 3 + a] = this.p[from * 3 + a]; this.v[to * 3 + a] = this.v[from * 3 + a]; }
    for (let a = 0; a < 4; a++) { this.c0[to * 4 + a] = this.c0[from * 4 + a]; this.c1[to * 4 + a] = this.c1[from * 4 + a]; }
    this.life[to] = this.life[from]; this.age[to] = this.age[from]; this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from]; this.rot[to] = this.rot[from]; this.spin[to] = this.spin[from];
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
}

// Brick chunks: instanced toon boxes with simple ground bounce.
export class Debris {
  constructor(scene, max = 160) {
    this.max = max; this.n = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon({ color: 0xffffff }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.r = new Float32Array(max * 3); this.w = new Float32Array(max * 3);
    this.s = new Float32Array(max); this.age = new Float32Array(max);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._sc = new THREE.Vector3();
    this._c = new THREE.Color();
  }
  emit(x, y, z, vx, vy, vz, size, color) {
    const i = this.n < this.max ? this.n++ : (Math.random() * this.max) | 0;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.r[i * 3] = Math.random() * 6; this.r[i * 3 + 1] = Math.random() * 6; this.r[i * 3 + 2] = 0;
    this.w[i * 3] = (Math.random() - 0.5) * 14; this.w[i * 3 + 1] = (Math.random() - 0.5) * 14; this.w[i * 3 + 2] = (Math.random() - 0.5) * 14;
    this.s[i] = size; this.age[i] = 0;
    this.mesh.setColorAt(i, this._c.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      const o = i * 3;
      if (this.p[o + 1] > this.s[i] * 0.3 || this.v[o + 1] > 0) {
        this.v[o + 1] -= 18 * dt;
        for (let a = 0; a < 3; a++) { this.p[o + a] += this.v[o + a] * dt; this.r[o + a] += this.w[o + a] * dt; }
        if (this.p[o + 1] < this.s[i] * 0.3) { this.p[o + 1] = this.s[i] * 0.3; this.v[o + 1] *= -0.3; this.v[o] *= 0.5; this.v[o + 2] *= 0.5; this.w[o] *= 0.4; this.w[o + 1] *= 0.4; this.w[o + 2] *= 0.4; if (Math.abs(this.v[o + 1]) < 1) this.v[o + 1] = 0; }
      }
      const shrink = this.age[i] > 6 ? Math.max(0, 1 - (this.age[i] - 6)) : 1;
      this._e.set(this.r[o], this.r[o + 1], this.r[o + 2]);
      this._m.compose(this._v.set(this.p[o], this.p[o + 1], this.p[o + 2]), this._q.setFromEuler(this._e), this._sc.set(this.s[i] * shrink, this.s[i] * 0.6 * shrink, this.s[i] * 0.8 * shrink));
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.n = 0; this.mesh.count = 0; }
}

export function createFx(scene) {
  const map = atlas();
  const fx = {
    fire: new Particles(scene, map, 260, { tile: 1, additive: false, drag: 2.2, gravity: -2.5, order: 12 }),
    smoke: new Particles(scene, map, 140, { tile: 1, additive: false, drag: 1.4, gravity: -1.2, order: 11 }),
    sparks: new Particles(scene, map, 300, { tile: 3, additive: true, stretch: 0.09, gravity: 14, drag: 0.6, order: 13 }),
    glow: new Particles(scene, map, 40, { tile: 0, additive: true, order: 14 }),
    rings: new Particles(scene, map, 12, { tile: 2, additive: true, order: 14 }),
    debris: new Debris(scene),
  };
  const R = Math.random;
  const FIRE0 = [2.4, 1.05, 0.12, 1], FIRE1 = [0.4, 0.05, 0.02, 0.15];
  // big = final blow; `toward` = z direction the blast throws stuff
  fx.blast = (x, y, z, big = false, toward = -1) => {
    const S = big ? 2.6 : 1;
    fx.glow.emit(x, y, z - 0.3, 0, 0, 0, 0.3 * S, 2 * S, 4.5 * S, [1.3, 0.65, 0.15, 1], [0.4, 0.1, 0.02, 0]);
    fx.rings.emit(x, y, z - 0.5, 0, 0, 0, 0.45 * (big ? 1.6 : 1), 0.6, 8 * S, [2.4, 1.8, 1.1, 1], [0.6, 0.3, 0.1, 0]);
    for (let i = 0; i < 26 * S; i++) {
      const a = R() * 6.28, b = R() * 3.14 - 1.57, sp = (3 + R() * 6) * S;
      fx.fire.emit(x + (R() - 0.5) * 0.4, y + (R() - 0.5) * 0.4, z - 0.2, Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp * 0.8 + 1, toward * Math.abs(Math.sin(a)) * sp * 0.6, 0.6 + R() * 0.5, (0.9 + R()) * S, (2.2 + R() * 1.6) * S, FIRE0, FIRE1, (R() - 0.5) * 3);
    }
    for (let i = 0; i < 14 * S; i++) {
      const a = R() * 6.28, sp = (1 + R() * 2.5) * S;
      const k = 0.03 + R() * 0.05;
      fx.smoke.emit(x + (R() - 0.5), y + (R() - 0.5), z - 0.6, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 + 1.2, toward * R() * sp, 1.4 + R() * 1.2, (1.4 + R()) * S, (3.6 + R() * 2.4) * S, [k, k * 0.85, k * 0.9, 0.95], [k * 0.7, k * 0.7, k * 0.8, 0], (R() - 0.5) * 1.2);
    }
    for (let i = 0; i < 40 * S; i++) {
      const a = R() * 6.28, b = R() * 1.5 - 0.3, sp = (7 + R() * 12) * S * 0.8;
      fx.sparks.emit(x, y, z - 0.3, Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp, toward * (2 + R() * 5), 0.35 + R() * 0.5, 0.09, 0.05, [6, 4, 1.6, 1], [3, 0.8, 0.1, 0]);
    }
    for (let i = 0; i < 18 * S; i++) {
      const a = R() * 6.28, sp = 3 + R() * 6;
      fx.debris.emit(x + (R() - 0.5) * 0.6, y + (R() - 0.5) * 0.6, z - 0.2, Math.cos(a) * sp, 2 + R() * 6, toward * (1 + R() * 5), 0.14 + R() * 0.22, R() < 0.7 ? 0x6b2f22 : 0x8a8178);
    }
  };
  fx.puff = (x, y, z) => { // small dust puff (bounce, miss on ground)
    for (let i = 0; i < 6; i++) fx.smoke.emit(x, y, z, (R() - 0.5) * 2, 0.6 + R(), (R() - 0.5) * 2, 1 + R(), 0.5, 2, [0.25, 0.22, 0.25, 0.6], [0.2, 0.2, 0.22, 0]);
  };
  fx.update = (dt) => { fx.fire.update(dt); fx.smoke.update(dt); fx.sparks.update(dt); fx.glow.update(dt); fx.rings.update(dt); fx.debris.update(dt); };
  fx.clear = () => { for (const k of ['fire', 'smoke', 'sparks', 'glow', 'rings', 'debris']) fx[k].clear(); };
  return fx;
}
