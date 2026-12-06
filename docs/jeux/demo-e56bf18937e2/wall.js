// The wall: instanced bricks carrying the graffiti words (the targets),
// a painted damage layer (fissures, soot), light behind the holes, markers.
import * as THREE from 'three';
import { toon } from './toon.js?v=c5ad442da2';

export const WALL = { cols: 25, rows: 24, bw: 1.04, bh: 0.62, x0: -12.5, depth: 0.7 };
const GX0 = 6.6, GW = 13.2, GY0 = 3.9, GH = 8.4; // graffiti canvas area in wall space
const DX0 = 13, DW = 26, DH = 15.2; // damage canvas area

export const WORDS = [
  { text: 'CAPITALISME', y: 10.75, size: 1.55, color: '#f4efe6', rot: -0.025 },
  { text: 'AUTORITARISME', y: 8.25, size: 1.45, color: '#f9e93b', rot: 0.02 },
  { text: 'RÉPRESSION!!!', y: 5.55, size: 1.85, color: '#ff3b1f', rot: -0.03 },
];

function graffiti() {
  const W = 2048, H = Math.round(W * GH / GW), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'), k = W / GW;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  for (const w of WORDS) {
    const fs = w.size * k, cy = (GY0 + GH - w.y) * k;
    x.save(); x.translate(W / 2, cy); x.rotate(w.rot);
    x.font = `400 ${fs}px "Alfa Slab One", Impact, "Arial Black", sans-serif`;
    let tw = x.measureText(w.text).width; const maxW = W * 0.94;
    const sx = tw > maxW ? maxW / tw : 1; tw *= sx;
    x.scale(sx, 1);
    // spray halo, fat outline, fill, highlight, drips
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = fs * 0.12;
    x.lineWidth = fs * 0.2; x.strokeStyle = '#0a0608'; x.strokeText(w.text, 0, 0);
    x.shadowBlur = 0;
    x.fillStyle = w.color; x.fillText(w.text, 0, 0);
    x.globalAlpha = 0.35; x.fillStyle = '#fff'; x.fillText(w.text, -fs * 0.03, -fs * 0.04); x.globalAlpha = 1;
    x.fillStyle = w.color;
    for (let i = 0; i < 12; i++) { const px = -tw / 2 / sx + ((i * 0.618 + 0.13) % 1) * tw / sx, len = fs * (0.12 + ((i * 37) % 10) / 22); x.fillRect(px, fs * 0.3, fs * 0.05, len); x.beginPath(); x.arc(px + fs * 0.025, fs * 0.3 + len, fs * 0.04, 0, 6.3); x.fill(); }
    x.restore();
    w.w = tw / k; w.h = w.size * 0.95; // world-space size of the word box
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Wall {
  constructor(scene) {
    this.scene = scene;
    const { cols, rows, bw, bh, x0, depth } = WALL;
    this.bricks = [];
    let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
      const x = x0 + i * bw + (r % 2 ? bw / 2 : 0), y = 0.32 + r * bh;
      this.bricks.push({ x, y, r1: rnd(), r2: rnd(), r3: rnd(), n: 0, gone: -1 });
    }
    this.gTex = graffiti();
    this.dCanvas = document.createElement('canvas'); this.dCanvas.width = 1024; this.dCanvas.height = Math.round(1024 * DH / DW);
    this.dctx = this.dCanvas.getContext('2d');
    this.dTex = new THREE.CanvasTexture(this.dCanvas); this.dTex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.BoxGeometry(bw - 0.012, bh - 0.012, depth);
    const rest = new Float32Array(this.bricks.length * 3);
    this.bricks.forEach((b, i) => rest.set([b.x, b.y, b.r1], i * 3));
    geo.setAttribute('aRest', new THREE.InstancedBufferAttribute(rest, 3));
    const mat = toon({ color: 0xffffff });
    const u = { gTex: { value: this.gTex }, dTex: { value: this.dTex }, uGlow: { value: 0 }, uIvy: { value: 0 } };
    this.uniforms = u;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aRest; varying vec3 vWall; varying float vFront; varying vec2 vLoc;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = vec3(aRest.xy + position.xy, aRest.z); vFront = step(position.z, -0.3); vLoc = position.xy;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D gTex, dTex; uniform float uGlow, uIvy; varying vec3 vWall; varying float vFront; varying vec2 vLoc;
          float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 q = vWall.xy;
          float grain = .82 + .3 * h21(floor(q * 6.)) * h21(floor(q * 1.7) + vWall.z);
          vec3 brick = mix(vec3(.42, .17, .12), vec3(.58, .3, .2), vWall.z) * grain;
          // edge bevel: lighter top edge, darker bottom on the front face
          // mortar joints drawn in the shader (filtered), not as geometry gaps
          float ed = min(${(bw / 2).toFixed(3)} - abs(vLoc.x), ${(bh / 2).toFixed(3)} - abs(vLoc.y));
          float fw = fwidth(ed) * 1.2;
          brick = mix(vec3(.19, .15, .14), brick, smoothstep(.035, .035 + fw, ed));
          brick *= .82 + .18 * smoothstep(.0, .12, ed); // soft bevel
          diffuseColor.rgb = brick;
          vec2 gu = vec2((${GX0.toFixed(2)} - q.x) / ${GW.toFixed(2)}, (q.y - ${GY0.toFixed(2)}) / ${GH.toFixed(2)});
          vec4 g = vec4(0.);
          if (vFront > .5 && gu.x > 0. && gu.x < 1. && gu.y > 0. && gu.y < 1.) g = texture2D(gTex, gu);
          diffuseColor.rgb = mix(diffuseColor.rgb, g.rgb, g.a);
          if (uIvy > .5) { // level 2: ivy climbs from the ground, hangs from the top, covers the sides
            float reach = max(max(smoothstep(11., 13.2, q.y), smoothstep(2.6, .6, q.y)), smoothstep(6.2, 9.5, abs(q.x)));
            float n = vn(q * .7) * .65 + vn(q * 2.1) * .35;
            vec2 lc = q * vec2(3.2, 4.); vec2 id = floor(lc), f = fract(lc) - .5;
            float r = h21(id), leaf = smoothstep(.5, .36, length((f + (vec2(h21(id + 3.), r) - .5) * .4) * vec2(1., 1.35)));
            float ivy = step(.62 - reach * .5, n) * max(leaf, step(.75, n)) * vFront;
            vec3 green = mix(vec3(.13, .33, .08), vec3(.3, .58, .15), r) * (.75 + .35 * leaf);
            if (r > .985) green = vec3(1., .55, .75);
            diffuseColor.rgb = mix(diffuseColor.rgb, green, ivy);
          }
          vec2 du = vec2((${DX0.toFixed(2)} - q.x) / ${DW.toFixed(2)}, q.y / ${DH.toFixed(2)});
          vec4 d = texture2D(dTex, du);
          diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb, d.a * mix(.55, 1., vFront));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += g.rgb * g.a * .07;`);
    };
    mat.customProgramCacheKey = () => 'bricks';
    this.mesh = new THREE.InstancedMesh(geo, mat, this.bricks.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // warm light behind the wall, seen through holes and mortar gaps
    // mortar backing: dark, except where bricks are gone (hole mask) -> warm light
    this.mCanvas = document.createElement('canvas'); this.mCanvas.width = 260; this.mCanvas.height = 152;
    this.mctx = this.mCanvas.getContext('2d');
    this.mTex = new THREE.CanvasTexture(this.mCanvas);
    this.glowColor = new THREE.Color();
    this.backing = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), new THREE.ShaderMaterial({
      uniforms: { mask: { value: this.mTex }, uGlow: { value: this.glowColor }, uOpen: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D mask; uniform vec3 uGlow; uniform float uOpen; varying vec2 vUv;
        void main(){ float m = max(texture2D(mask, vUv).r, uOpen); float hot = 1. - smoothstep(.0, .55, length((vUv - vec2(.5, .42)) * vec2(1., .8))); vec3 c = mix(vec3(.035, .025, .03), uGlow * (.55 + .9 * hot) * (.7 + .3 * m), m); gl_FragColor = vec4(c, 1.); }`,
    }));
    this.backing.position.set(0, DH / 2, 0.37); this.backing.rotation.y = Math.PI;
    scene.add(this.backing);
    this.backLight = new THREE.PointLight(0xffb35a, 0, 30, 1.6);
    this.backLight.position.set(0, 5, -2.5);
    scene.add(this.backLight);
    // back side of the wall (dark), so the top edge reads from high cameras
    this.cap = new THREE.Mesh(new THREE.BoxGeometry(WALL.cols * bw + 1, 0.3, depth + 0.1), toon({ color: 0x3a2a2a }));
    this.cap.position.set(0, 0.32 + rows * bh - 0.12, 0);
    scene.add(this.cap);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this.markers = new Markers(scene);
    this.reset();
  }

  // rnd: the run's seeded PRNG (marker positions and sway phases)
  reset(rnd = Math.random) {
    this.rnd = rnd;
    for (const b of this.bricks) { b.n = 0; b.gone = -1; }
    this.dctx.clearRect(0, 0, this.dCanvas.width, this.dCanvas.height);
    this.dTex.needsUpdate = true;
    this.mctx.fillStyle = '#000'; this.mctx.fillRect(0, 0, this.mCanvas.width, this.mCanvas.height); this.mTex.needsUpdate = true;
    this.cap.visible = true;
    this.words = WORDS.map((w, i) => ({ ...w, i, hp: 1, hits: 0, mx: 0, ph: rnd() * 6.283 }));
    this.words.forEach((w) => this.newMarker(w));
    this.layout(0, false, 0);
  }

  newMarker(w) { w.mx = (this.rnd() - 0.5) * Math.max(0, w.w - 2.4); }
  markerX(w, T, sway) { return w.mx + (sway ? Math.sin(T * 1.1 + w.ph) * Math.min(1.4, w.w / 2 - 1.2 - Math.abs(w.mx) + 1.4) : 0); }

  // world point -> wall-space word hit test
  wordAt(x, y, pad = 0.45) {
    for (const w of this.words) if (w.hp > 0 && Math.abs(x) < w.w / 2 + pad && Math.abs(y - w.y) < w.h / 2 + pad) return w;
    return null;
  }
  nearestWord(x, y) {
    let best = null, bd = 1e9;
    for (const w of this.words) if (w.hp > 0) { const d = Math.hypot(Math.max(0, Math.abs(x) - w.w / 2), y - w.y); if (d < bd) { bd = d; best = w; } }
    return best;
  }

  // knock bricks loose around a hit; returns bricks that just fell
  crater(x, y, r, k, T, fx) {
    for (const b of this.bricks) {
      const d = Math.hypot(b.x - x, (b.y - y) * 1.15);
      if (d < r + b.r1 * 0.35) {
        b.n += d < r * 0.6 ? k : 1;
        if (b.n >= 2 && b.gone < 0) { b.gone = T; this.hole(b); if (fx) for (let i = 0; i < 2; i++) fx.debris.emit(b.x, b.y, -0.4, (b.x - x) * 2 + (Math.random() - 0.5) * 3, 2 + Math.random() * 4, -2 - Math.random() * 4, 0.18 + Math.random() * 0.15, 0x7a3426); }
      }
    }
    this.paintCrack(x, y, r);
  }

  hole(b) {
    const S = this.mCanvas.width / DW, c = this.mctx;
    c.fillStyle = '#fff'; c.fillRect((DX0 - b.x - WALL.bw / 2) * S, (DH - b.y - WALL.bh / 2) * S, WALL.bw * S, WALL.bh * S);
    this.mTex.needsUpdate = true;
  }

  // chunky fissures + soot on the damage layer
  paintCrack(x, y, r) {
    const c = this.dctx, S = this.dCanvas.width / DW, px = (DX0 - x) * S, py = (DH - y) * S;
    let g = c.createRadialGradient(px, py, 0, px, py, r * 1.9 * S);
    g.addColorStop(0, 'rgba(8,5,6,.92)'); g.addColorStop(0.5, 'rgba(12,8,8,.55)'); g.addColorStop(1, 'rgba(12,8,8,0)');
    c.fillStyle = g; c.beginPath(); c.arc(px, py, r * 1.9 * S, 0, 6.3); c.fill();
    // chipped crater: irregular dark polygon with a light rim
    const poly0 = (rad, col, off) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, rr = rad * S * (0.65 + Math.random() * 0.5); c.lineTo(px + off + Math.cos(a) * rr, py + off + Math.sin(a) * rr); } c.closePath(); c.fill(); };
    poly0(r * 0.62, 'rgba(200,160,130,.5)', 2); poly0(r * 0.55, 'rgba(14,8,8,.96)', 0);
    const arms = 4 + (Math.random() * 2 | 0);
    for (let a = 0; a < arms; a++) {
      let an = a / arms * 6.283 + Math.random() * 0.8, cx = px + Math.cos(an) * r * 0.4 * S, cy = py + Math.sin(an) * r * 0.4 * S, w = (0.22 + r * 0.1) * S;
      const pts = [[cx, cy]];
      const steps = 3 + (Math.random() * 3 | 0);
      for (let j = 0; j < steps; j++) { an += (Math.random() - 0.5) * 0.7; const l = (0.35 + Math.random() * 0.35) * S * r; cx += Math.cos(an) * l; cy += Math.sin(an) * l; pts.push([cx, cy]); }
      // tapered polygon: dark body, light lip on one side (chipped edge)
      const poly = (off, wid, col) => {
        c.fillStyle = col; c.beginPath();
        const L = [], R = [];
        for (let j = 0; j < pts.length; j++) {
          const p = pts[j], q = pts[Math.min(j + 1, pts.length - 1)], o = pts[Math.max(j - 1, 0)];
          const dx = q[0] - o[0], dy = q[1] - o[1], dl = Math.hypot(dx, dy) || 1, t = wid * (1 - j / pts.length) + 1;
          L.push([p[0] - dy / dl * t + off, p[1] + dx / dl * t + off]); R.push([p[0] + dy / dl * t + off, p[1] - dx / dl * t + off]);
        }
        c.moveTo(L[0][0], L[0][1]); for (const p of L) c.lineTo(p[0], p[1]); for (let j = R.length - 1; j >= 0; j--) c.lineTo(R[j][0], R[j][1]); c.closePath(); c.fill();
      };
      poly(2.5, w * 0.8, 'rgba(205,165,135,.55)');
      poly(0, w * 0.62, 'rgba(12,7,7,1)');
    }
    this.dTex.needsUpdate = true;
  }

  // word fully destroyed: scorch it and knock out a chunk of its bricks
  smashWord(w, T, fx) {
    for (const b of this.bricks) if (b.gone < 0 && Math.abs(b.x) < w.w / 2 + 0.2 && Math.abs(b.y - w.y) < w.h / 2 + 0.2 && Math.random() < 0.55) { b.n = 2; b.gone = T + Math.random() * 0.25; this.hole(b); }
    const c = this.dctx, S = this.dCanvas.width / DW;
    c.fillStyle = 'rgba(10,6,6,.5)';
    c.fillRect((DX0 - w.w / 2) * S, (DH - w.y - w.h / 2) * S, w.w * S, w.h * S);
    for (let i = 0; i < 4; i++) this.paintCrack((Math.random() - 0.5) * w.w, w.y + (Math.random() - 0.5) * w.h, 0.8);
    if (fx) for (let i = 0; i < 5; i++) fx.blast((Math.random() - 0.5) * w.w, w.y + (Math.random() - 0.5) * 0.6, -0.5, false);
  }

  // per frame: brick transforms (rest, loose, falling, exploding)
  layout(T, won, boom) {
    const m = this._m;
    let i = 0;
    for (const b of this.bricks) {
      let x = b.x, y = b.y, z = 0, rx = 0, rz = 0, s = 1;
      if (won && Math.hypot(b.x, b.y - 3.5) < 7 + b.r1 * 2) {
        const v = (10 - Math.hypot(b.x, b.y - 3.5)) * 1.3 + b.r1 * 4;
        x += b.x * (0.6 + b.r2 * 0.6) * boom * 1.6; z = v * boom * (b.r2 > 0.7 ? -0.9 : 1); y = b.y + ((b.y - 2.5) * 1.2 + b.r3 * 4) * boom - 6 * boom * boom;
        if (y < 0.2) { const ww = Math.min(boom, 1.5); y = 0.2 + b.r3 * 0.3; x = b.x * (1.5 + b.r2); z = b.r2 > 0.7 ? -1 - b.r1 * 4 : 1 + v * 0.5 * ww; } else { rx = boom * (b.r2 - 0.5) * 9; rz = boom * (b.r3 - 0.5) * 9; }
      } else if (won) { // the rest of the wall crumbles from the middle outward into a low rubble line
        const a = Math.max(0, boom - 0.15 - (Math.hypot(b.x, b.y - 3.5) - 7) * 0.07 - b.r2 * 0.3);
        y = b.y - 9 * a * a; z = -(0.4 + b.r1 * 2.5) * Math.min(a, 1); x += (b.r2 - 0.5) * 1.5 * Math.min(a, 1);
        rx = a * 5 * (b.r3 - 0.5); rz = a * 3 * (b.r1 - 0.5);
        if (y < 0.2 + b.r3 * 0.5) { y = 0.2 + b.r3 * 0.5; z = -0.6 - b.r1 * 2.6; x = b.x + (b.r2 - 0.5) * 1.5; rx = b.r2 * 2; rz = b.r3 - 0.5; }
      } else if (b.gone >= 0 && T >= b.gone) {
        const a = T - b.gone;
        z = -(0.4 + b.r1 * 2.2) * Math.min(a, 1); y = b.y - 8 * a * a; x += (b.r2 - 0.5) * 2 * Math.min(a, 1); rx = a * 4 * (b.r3 - 0.5);
        if (y < 0.2) { y = 0.15 + b.r3 * 0.3; z = -0.5 - b.r1 * 1.6; x = b.x + (b.r2 - 0.5) * 2; rx = b.r2 * 3; rz = b.r3; }
      } else if (b.n) { z = (b.r1 - 0.3) * 0.28; rz = (b.r2 - 0.5) * 0.14; rx = (b.r3 - 0.5) * 0.12; }
      this._e.set(rx, 0, rz);
      m.compose(this._p.set(x, y, z), this._q.setFromEuler(this._e), this._s);
      this.mesh.setMatrixAt(i++, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cap.visible = !won;
  }
}

// Glowing bullseyes on the live words + the aim reticle: one shader, instanced.
class Markers {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(8 * 4), 4).setUsage(THREE.DynamicDrawUsage); // x,y,size,kind
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(8 * 4), 4).setUsage(THREE.DynamicDrawUsage); // z, alpha, sizeY, pulse
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */`
        attribute vec4 iA, iB; varying vec2 vUv; varying float vKind, vAlpha, vPulse; uniform float uTime;
        void main(){
          vec2 p = position.xy * vec2(iA.z, iB.z);
          vUv = uv * 2. - 1.; vKind = iA.w; vAlpha = iB.y; vPulse = iB.w;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.x - p.x, iA.y + p.y, iB.x, 1.);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying float vKind, vAlpha, vPulse;
        void main(){
          float r = length(vUv);
          vec3 col; float a = 0.;
          if (vKind < .5) { // weak spot: black-outlined gold bullseye, glowing
            float ring = smoothstep(.03, 0., abs(r - .8) - .065);
            float ink = smoothstep(.03, 0., abs(r - .8) - .14) + smoothstep(.12, .09, r);
            float dot = smoothstep(.07, .05, r);
            float inner = 0.;
            vec3 gold = vec3(1., .72, .05) * (1.25 + vPulse * 1.2);
            col = mix(vec3(.01), gold, clamp(ring + inner + dot, 0., 1.));
            a = clamp(ink + ring + dot, 0., 1.);
            float halo = smoothstep(1., .75, r) * .18 * (1. + vPulse);
            col += gold * halo * (1. - a); a = max(a, halo);
          } else if (vKind < 1.5) { // aim reticle: cyan cross + ring
            float ring = smoothstep(.04, 0., abs(r - .62) - .06);
            float cross = (step(abs(vUv.x), .07) + step(abs(vUv.y), .07)) * step(.3, r) * step(r, .98);
            float ink = smoothstep(.04, 0., abs(r - .62) - .13) + (step(abs(vUv.x), .14) + step(abs(vUv.y), .14)) * step(.24, r) * step(r, 1.);
            vec3 cy = vec3(.2, 1., 1.15) * 1.5;
            col = mix(vec3(.0, .02, .03), cy, clamp(ring + cross, 0., 1.));
            a = clamp(ink, 0., 1.) * .95;
          } else { // spread ring: where an off-beat throw may land (thin, dashed)
            float ring = smoothstep(.05, 0., abs(r - .9) - .025) * step(.25, fract(atan(vUv.y, vUv.x) * 3.8197));
            float ink = smoothstep(.05, 0., abs(r - .9) - .06);
            col = mix(vec3(.0, .02, .03), vec3(.2, 1., 1.15) * (1.2 + vPulse), ring);
            a = max(ink * .6, ring);
          }
          if (a < .01) discard;
          gl_FragColor = vec4(col, a * vAlpha);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.n = 0;
  }
  begin() { this.n = 0; }
  add(x, y, z, size, kind, alpha = 1, pulse = 0, sy = size) {
    if (this.n >= 8) return;
    const A = this.a.array, B = this.b.array, i = this.n++;
    A[i * 4] = x; A[i * 4 + 1] = y; A[i * 4 + 2] = size; A[i * 4 + 3] = kind;
    B[i * 4] = z; B[i * 4 + 1] = alpha; B[i * 4 + 2] = sy; B[i * 4 + 3] = pulse;
  }
  end() { this.geo.instanceCount = this.n; this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.visible = this.n > 0; }
}
