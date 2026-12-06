// The street: sky, buildings, wet road with light reflections, lamps,
// police van, props, rain, lights. Static geometry is merged (few draws).
import * as THREE from 'three';
import { toon, mergeParts, M4, shared } from './toon.js?v=c5ad442da2';
import { Country } from './country.js?v=c5ad442da2';
import { sm, lp } from './avatar.js?v=c5ad442da2';

let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;

function sky() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uDay: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`
      varying vec3 vP; uniform float uTime, uDay;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec3 d = normalize(vP); float y = d.y;
        vec3 c;
        if (uDay < .5) {
          c = mix(vec3(.13, .07, .2), vec3(.025, .03, .08), smoothstep(0., .55, y));
          c += vec3(.45, .16, .12) * exp(-max(y, 0.) * 9.) * .55; // city glow on the horizon
          // stars: one per sky cell at most, twinkling, fading into the city glow
          vec2 sp = vec2(atan(d.x, d.z) * 60., y * 70.); vec2 id = floor(sp), f = fract(sp) - .5;
          float r = h(id), tw = .6 + .4 * sin(uTime * (1.5 + r * 3.) + r * 40.);
          c += vec3(.95, .95, 1.1) * step(.93, r) * smoothstep(.09, .0, length(f + (vec2(h(id + 7.), h(id + 3.)) - .5) * .6)) * tw * 1.6 * smoothstep(.08, .3, y);
          // moon with a soft halo and two craters
          vec3 md = normalize(vec3(-.35, .42, 1.)); float mm = dot(d, md);
          vec3 mx = normalize(cross(md, vec3(0., 1., 0.))), my = cross(mx, md); vec2 mq = vec2(dot(d, mx), dot(d, my)) / .028;
          float disk = smoothstep(.9993, .9996, mm), crater = smoothstep(.32, .26, length(mq - vec2(.3, .2))) + smoothstep(.2, .15, length(mq + vec2(.35, .1)));
          c += vec3(1.1, 1., .85) * disk * (2.2 - crater * .7) + vec3(.25, .25, .4) * pow(max(mm, 0.), 90.) * .5;
        } else {
          c = mix(vec3(.72, .86, .98), vec3(.26, .55, .92), smoothstep(0., .5, y));
          vec3 sd = normalize(vec3(-.45, .5, 1.)); float sm_ = dot(d, sd);
          c += vec3(1.4, 1.3, 1.) * smoothstep(.9988, .9993, sm_) * 1.5 + vec3(.5, .45, .3) * pow(max(sm_, 0.), 40.) * .6;
          // clouds: flat toon puffs drifting slowly
          vec2 cp = d.xz / max(y, .06) * 1.4 + vec2(uTime * .02, 0.);
          float cl = vn(cp) * .6 + vn(cp * 2.3) * .3 + vn(cp * 5.) * .1;
          float k = smoothstep(.55, .6, cl) * smoothstep(.02, .15, y);
          c = mix(c, mix(vec3(.82, .86, .93), vec3(1.), smoothstep(.6, .75, cl)) * 1.08, k);
        }
        gl_FragColor = vec4(c, 1.);
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(250, 24, 12), m);
  s.renderOrder = -1;
  return s;
}

function buildings() {
  const P = [];
  for (const s of [-1, 1]) for (let z = -140; z < 70;) {
    const d = 5 + rnd() * 5, nearWall = z + d > -14 && z < 12;
    const h = nearWall ? 17 + rnd() * 8 : 8 + rnd() * 18, w = 7 + rnd() * 4, off = (nearWall ? 12.6 : 8.2) + rnd() * 0.8;
    const k = rnd();
    const col = new THREE.Color().setHSL(0.66 + k * 0.12, 0.25 + k * 0.15, 0.1 + rnd() * 0.08);
    P.push([new THREE.BoxGeometry(w, h, d), col, M4(s * (off + w / 2), h / 2, z + d / 2)]);
    // roof ledge
    P.push([new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), col.clone().multiplyScalar(0.6), M4(s * (off + w / 2), h + 0.2, z + d / 2)]);
    z += d + 0.4 + rnd();
  }
  // skyline behind the wall
  for (let i = 0; i < 14; i++) {
    const w = 6 + rnd() * 8, h = 16 + rnd() * 26, x = -42 + i * 6.5 + rnd() * 2, z = 16 + rnd() * 25;
    P.push([new THREE.BoxGeometry(w, h, 6), new THREE.Color().setHSL(0.7, 0.3, 0.07 + rnd() * 0.05), M4(x, h / 2, z)]);
  }
  const g = mergeParts(P);
  const m = toon({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; varying vec3 vN; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (abs(vN.y) < .5 && vW.y > 1.2) {
          vec2 uv = vec2(abs(vN.x) > .5 ? vW.z : vW.x, vW.y);
          vec2 id = floor(uv / vec2(1.3, 1.7)), f = fract(uv / vec2(1.3, 1.7));
          if (f.x > .22 && f.x < .78 && f.y > .25 && f.y < .8) {
            float r = hh(id + floor(vW.x * .1) * 17.);
            if (r > .8) totalEmissiveRadiance += r > .965 ? vec3(.25, .55, 1.1) : r > .93 ? vec3(1.2, .35, .5) : vec3(1.3, .78, .35);
            else diffuseColor.rgb *= .45;
          }
        }`);
  };
  m.customProgramCacheKey = () => 'bld';
  return new THREE.Mesh(g, m);
}

function road() {
  const g = new THREE.PlaneGeometry(80, 260, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, -60);
  const m = toon({ color: 0x2a2838 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float k = hh(floor(vW.xz * 4.));
        diffuseColor.rgb *= .85 + .25 * k;
        float side = abs(vW.x);
        if (side > 6.2) diffuseColor.rgb = vec3(.2, .19, .24) * (.9 + .2 * hh(floor(vW.xz * vec2(1., 1.))));
        if (abs(side - 6.2) < .14) diffuseColor.rgb = vec3(.45, .44, .48);
        if (side < .12 && fract(vW.z / 4.) < .5) diffuseColor.rgb = vec3(.95, .78, .2);
        if (abs(side - 5.6) < .08) diffuseColor.rgb = vec3(.75);
        // puddles: darker, glossy-looking
        float pd = smoothstep(.55, .62, vn(vW.xz * .35 + 3.));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .05, .09), pd * .75);`);
  };
  m.customProgramCacheKey = () => 'road';
  return new THREE.Mesh(g, m);
}

function curbs() {
  const P = [];
  for (const s of [-1, 1]) P.push([new THREE.BoxGeometry(8, 0.22, 230), 0x26252e, M4(s * 10.2, 0.1, -55)]);
  return new THREE.Mesh(mergeParts(P), toon({ vertexColors: true }));
}

// lamp posts (merged) + heads (emissive) at fixed spots
const LAMPS = [[-6.9, -36], [6.9, -26], [-6.9, -16], [6.9, -6], [-6.9, -54], [6.9, -46]];
function lamps() {
  const P = [], H = [];
  for (const [x, z] of LAMPS) {
    const s = Math.sign(x);
    P.push([new THREE.CylinderGeometry(0.1, 0.14, 6.2, 6), 0x1a1c24, M4(x, 3.1, z)]);
    P.push([new THREE.BoxGeometry(1.5, 0.12, 0.16), 0x1a1c24, M4(x - s * 0.7, 6.1, z)]);
    H.push([new THREE.BoxGeometry(0.62, 0.16, 0.4), 0xffffff, M4(x - s * 1.25, 5.98, z)]);
  }
  const poles = new THREE.Mesh(mergeParts(P), toon({ vertexColors: true }));
  const heads = new THREE.Mesh(mergeParts(H), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 1.3) }));
  return [poles, heads];
}

function signs() {
  const cols = [0xf04a23, 0xffc50a, 0x6a8435, 0x46c7ff, 0xff3d8b];
  const n = 18, m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  const c = new THREE.Color();
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1, z = -100 + i * 5.6 + rnd() * 2, near = z > -14;
    const x = s * (near ? 12.5 : 8.15), y = 3 + rnd() * 4.5, h = 0.6 + rnd() * 1.6, w = 1 + rnd() * 2;
    m.setMatrixAt(i, M4(x, y, z, 0, 0, 0, 0.14, h, w));
    const base = cols[i % cols.length];
    c.set(base).multiplyScalar(2.2); m.setColorAt(i, c);
    out.push([x - s * 0.4, y, z, base]);
  }
  return [m, out];
}

function van() {
  const P = [];
  const BODY = 0xb9c2d0, BLUE = 0x1f3c8a, GLASS = 0x0d1526, TIRE = 0x0a0a0d;
  P.push([new THREE.BoxGeometry(2.6, 2.4, 6.2), BODY, M4(0, 1.75, 0)]);
  P.push([new THREE.BoxGeometry(2.62, 0.45, 6.22), BLUE, M4(0, 1.45, 0)]);
  P.push([new THREE.BoxGeometry(2.4, 1.0, 1.6), BODY, M4(0, 1.2, -3.7)]);
  P.push([new THREE.BoxGeometry(2.3, 0.9, 0.08), GLASS, M4(0, 2.35, -3.12, -0.35)]);
  P.push([new THREE.BoxGeometry(2.64, 0.7, 2.2), GLASS, M4(0, 2.35, -1.6)]);
  P.push([new THREE.BoxGeometry(1.8, 0.18, 0.4), 0x222222, M4(0, 3.05, -1.9)]);
  for (const x of [-1.2, 1.2]) for (const z of [-3.2, 2]) P.push([new THREE.CylinderGeometry(0.5, 0.5, 0.4, 10), TIRE, M4(x, 0.5, z, 0, 0, Math.PI / 2)]);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeParts(P), toon({ vertexColors: true })));
  // light bar: two emissive blocks driven per frame
  const red = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.36), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
  const blue = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.36), new THREE.MeshBasicMaterial({ color: 0x0000ff }));
  red.position.set(0.45, 3.22, -1.9); blue.position.set(-0.45, 3.22, -1.9);
  g.add(red, blue);
  return { g, red, blue };
}

function props() {
  const P = [];
  // Vauban barriers near the wall (the street is closed)
  for (const [x, z, r] of [[9.3, -3.5, 0.2], [-10.2, -9, -0.25], [8.6, -11, 0.1]]) {
    const m = M4(x, 0, z, 0, r);
    for (const dx of [-1.2, 1.2]) P.push([new THREE.BoxGeometry(0.08, 1.4, 0.08), 0xc9ccd4, new THREE.Matrix4().multiplyMatrices(m, M4(dx, 0.7, 0))]);
    P.push([new THREE.BoxGeometry(2.5, 0.08, 0.08), 0xc9ccd4, new THREE.Matrix4().multiplyMatrices(m, M4(0, 1.36, 0))]);
    P.push([new THREE.BoxGeometry(2.5, 0.08, 0.08), 0xc9ccd4, new THREE.Matrix4().multiplyMatrices(m, M4(0, 0.35, 0))]);
    for (let i = -5; i <= 5; i++) P.push([new THREE.BoxGeometry(0.035, 1, 0.035), 0xb4b8c2, new THREE.Matrix4().multiplyMatrices(m, M4(i * 0.22, 0.85, 0))]);
    for (const dx of [-1.2, 1.2]) P.push([new THREE.BoxGeometry(0.5, 0.06, 0.25), 0x9a9ea8, new THREE.Matrix4().multiplyMatrices(m, M4(dx, 0.03, 0))]);
  }
  // cones
  for (const [x, z] of [[5.3, -2.2], [-5.6, -4], [4.6, -20], [-4.9, -13.5]]) {
    P.push([new THREE.ConeGeometry(0.32, 0.95, 8), 0xff5a1f, M4(x, 0.5, z)]);
    P.push([new THREE.CylinderGeometry(0.2, 0.25, 0.14, 8), 0xffffff, M4(x, 0.55, z)]);
    P.push([new THREE.BoxGeometry(0.75, 0.08, 0.75), 0x1b1b1b, M4(x, 0.04, z)]);
  }
  // burning barrel
  P.push([new THREE.CylinderGeometry(0.55, 0.55, 1.4, 10), 0x37503a, M4(8.4, 0.7, -7)]);
  P.push([new THREE.TorusGeometry(0.56, 0.05, 4, 12), 0x24301f, M4(8.4, 1.0, -7, Math.PI / 2)]);
  // bins + trash bags
  P.push([new THREE.BoxGeometry(1.2, 1.3, 1), 0x2f6b46, M4(-9.6, 0.65, -21)]);
  P.push([new THREE.DodecahedronGeometry(0.45), 0x101014, M4(-8.8, 0.35, -20, 0.3, 0.5, 0)]);
  P.push([new THREE.DodecahedronGeometry(0.38), 0x101014, M4(-9.2, 0.3, -19.3, 0.6, 0.1, 0)]);
  return new THREE.Mesh(mergeParts(P), toon({ vertexColors: true }));
}

// Rain: streaks animated entirely in the vertex shader (1 draw, no CPU).
function rain(n = 520) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(0.025, 0.6);
  g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) seed.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uCenter: { value: new THREE.Vector3() }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec4 iSeed; uniform float uTime, uAlpha; uniform vec3 uCenter; varying float vA; varying vec2 vUv;
      void main(){
        float sp = 13. + iSeed.w * 6.;
        vec3 p = uCenter + vec3((iSeed.x - .5) * 28., 14. - mod(uTime * sp + iSeed.y * 14., 14.), (iSeed.z - .3) * 34.);
        p.x += (14. - p.y) * .06;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        mv.xy += position.xy * vec2(1., 1.6);
        gl_Position = projectionMatrix * mv; vUv = uv; vA = uAlpha * (.35 + iSeed.w * .4);
      }`,
    fragmentShader: 'varying float vA; varying vec2 vUv; void main(){ gl_FragColor = vec4(vec3(.55, .65, .95) * 1.4, vA * (1. - abs(vUv.x * 2. - 1.)) * vUv.y); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20;
  return mesh;
}

// Splash rings on the road, shader-animated.
function splashes(n = 90) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2);
  g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
  const seed = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) seed.set([rnd(), rnd(), rnd()], i * 3);
  g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 3));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */`
      attribute vec3 iSeed; uniform float uTime; varying vec2 vUv; varying float vK;
      void main(){
        float t = fract(uTime * (1.3 + iSeed.z) + iSeed.x * 7.), cyc = floor(uTime * (1.3 + iSeed.z) + iSeed.x * 7.);
        vec2 c = vec2((fract(iSeed.x * 13.7 + cyc * .31) - .5) * 12., -22. + fract(iSeed.y * 9.1 + cyc * .17) * 22.);
        vK = t; vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * (.1 + t * .45) + vec3(c.x, .03, c.y), 1.);
      }`,
    fragmentShader: 'varying vec2 vUv; varying float vK; void main(){ float r = length(vUv * 2. - 1.); float a = smoothstep(.12, 0., abs(r - .8)) * (1. - vK); gl_FragColor = vec4(vec3(.6, .7, 1.) * .9, a * .7); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 19;
  return mesh;
}

// Wet-road reflections: vertical streaks under each light, stretched toward
// the camera. iA: x, z, width, length; iC: rgb, channel (0 static, 1 red, 2 blue, 3 fire, 4 flash)
function reflections(list) {
  const n = list.length + 1;
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
  const A = new Float32Array(n * 4), C = new Float32Array(n * 4);
  list.forEach((r, i) => { A.set([r[0], r[1], r[2], r[3]], i * 4); const c = new THREE.Color(r[4]); C.set([c.r, c.g, c.b, r[5] || 0], i * 4); });
  A.set([0, -1, 2.5, 9], (n - 1) * 4); C.set([1, 0.6, 0.25, 4], (n - 1) * 4);
  const aA = new THREE.InstancedBufferAttribute(A, 4); aA.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', aA); g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 4));
  g.instanceCount = n;
  const u = { uCam: { value: new THREE.Vector3() }, uRed: { value: 0 }, uBlue: { value: 0 }, uFire: { value: 1 }, uFlash: { value: 0 } };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */`
      attribute vec4 iA, iC; uniform vec3 uCam; uniform float uRed, uBlue, uFire, uFlash; varying vec2 vUv; varying vec3 vCol;
      void main(){
        vec2 o = iA.xy; vec2 d = normalize(uCam.xz - o); vec2 sd = vec2(d.y, -d.x);
        vec2 p = o + sd * position.x * iA.z + d * (position.y + .5) * iA.w;
        float ch = iC.w, k = 1.;
        if (ch > .5 && ch < 1.5) k = uRed; else if (ch > 1.5 && ch < 2.5) k = uBlue; else if (ch > 2.5 && ch < 3.5) k = uFire; else if (ch > 3.5) k = uFlash;
        vCol = iC.rgb * k; vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x, .02, p.y, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying vec3 vCol;
      void main(){
        float across = 1. - abs(vUv.x * 2. - 1.); across *= across;
        float along = smoothstep(0., .15, vUv.y) * (1. - vUv.y);
        float ripple = .75 + .25 * sin(vUv.y * 60.);
        gl_FragColor = vec4(vCol * across * along * ripple, 1.);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2;
  return { mesh, u, flashAttr: aA, flashIndex: n - 1 };
}

// Soft dark blobs under characters.
export function blobs(scene, n = 5) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), n);
  m.renderOrder = 1; m.count = 0; m.frustumCulled = false;
  scene.add(m);
  const mat = new THREE.Matrix4();
  return {
    begin() { m.count = 0; },
    add(x, z, s) { if (m.count >= n) return; mat.makeScale(s, 1, s * 0.8).setPosition(x, 0.03, z); m.setMatrixAt(m.count++, mat); },
    end() { m.instanceMatrix.needsUpdate = true; },
  };
}

// A police car that comes down the street now and then, lights on, turns at the
// wall and drives off. Same body as the van's light bar idea, smaller.
function car() {
  const P = [];
  const W = 0xf2f3f7, BLUE = 0x1f3c8a, GLASS = 0x0d1526, TIRE = 0x0a0a0d;
  P.push([new THREE.BoxGeometry(2.1, 0.8, 4.6), W, M4(0, 0.85, 0)]);
  P.push([new THREE.BoxGeometry(1.9, 0.7, 2.3), W, M4(0, 1.55, 0.2)]);
  P.push([new THREE.BoxGeometry(1.92, 0.5, 2.0), GLASS, M4(0, 1.6, 0.2)]);
  P.push([new THREE.BoxGeometry(2.12, 0.25, 4.62), BLUE, M4(0, 0.85, 0)]);
  P.push([new THREE.BoxGeometry(1.6, 0.18, 0.1), 0xfff2b0, M4(0, 0.95, 2.31)]);
  for (const x of [-1, 1]) for (const z of [-1.5, 1.5]) P.push([new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), TIRE, M4(x, 0.42, z, 0, 0, Math.PI / 2)]);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeParts(P), toon({ vertexColors: true }, { rim: 0.5 })));
  const red = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.32), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
  const blue = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.32), new THREE.MeshBasicMaterial({ color: 0x0000ff }));
  red.position.set(0.4, 2.0, 0.2); blue.position.set(-0.4, 2.0, 0.2);
  g.add(red, blue);
  return { g, red, blue };
}
const CAR_PERIOD = 16;

export class World {
  constructor(scene) {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0x1c1430, 0.0105);
    this.sky = sky(); scene.add(this.sky);
    // everything that belongs to the city (level 1); the countryside has its own group
    const city = this.city = new THREE.Group(); scene.add(city);
    city.add(buildings());
    city.add(road());
    city.add(curbs());
    const [poles, heads] = lamps(); city.add(poles, heads);
    const [sg, signList] = signs(); city.add(sg);
    this.van = van(); this.van.g.position.set(-9.2, 0, -3.6); this.van.g.rotation.y = 0.32; city.add(this.van.g);
    city.add(props());
    this.rain = rain(); city.add(this.rain);
    city.add(splashes());
    this.country = new Country(scene);
    this.car = car(); scene.add(this.car.g);
    this.carState = { I: 0, x: 0, z: -80, vz: 0, on: false };
    this.level = 1;

    // lights
    this.hemi = new THREE.HemisphereLight(0x8a86d8, 0x2a1c26, 1.25); scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0xa6b4ff, 1.1); this.moon.position.set(-8, 20, -14); scene.add(this.moon);
    this.wallSpot = new THREE.SpotLight(0xffd9a8, 30, 40, 0.7, 0.9, 1.2);
    this.wallSpot.position.set(0.5, 0.6, -10); this.wallSpot.target.position.set(0, 8.5, 0);
    scene.add(this.wallSpot, this.wallSpot.target);
    this.lamp = new THREE.PointLight(0xffa860, 40, 22, 1.5); this.lamp.position.set(5.6, 5.6, -6); scene.add(this.lamp);
    this.lamp2 = new THREE.PointLight(0xffa860, 30, 20, 1.5); this.lamp2.position.set(-5.6, 5.6, -16); scene.add(this.lamp2);
    this.red = new THREE.PointLight(0xff1020, 0, 30, 1.3); this.red.position.set(-8.2, 3.6, -5); scene.add(this.red);
    this.blue = new THREE.PointLight(0x1a48ff, 0, 30, 1.3); this.blue.position.set(-9.6, 3.6, -3); scene.add(this.blue);
    this.fire = new THREE.PointLight(0xff7a2a, 25, 14, 1.4); this.fire.position.set(8.4, 2.2, -7); scene.add(this.fire);
    this.flash = new THREE.PointLight(0xffaa55, 0, 40, 1.2); scene.add(this.flash);
    // the passing car's lights
    this.carRed = new THREE.PointLight(0xff1020, 0, 26, 1.3); scene.add(this.carRed);
    this.carBlue = new THREE.PointLight(0x1a48ff, 0, 26, 1.3); scene.add(this.carBlue);

    const refl = [];
    for (const [x, z] of LAMPS) refl.push([x - Math.sign(x) * 1.25, z, 1.1, 10, 0xff9a40]);
    for (const [x, y, z, c] of signList) if (z > -60) refl.push([x * 0.9, z, 0.7, 6 + y, c]);
    refl.push([-8.6, -4.2, 1.4, 9, 0xff1020, 1], [-9.6, -2.6, 1.4, 9, 0x2050ff, 2], [8.4, -7, 1.3, 7, 0xff7a2a, 3]);
    this.refl = reflections(refl); city.add(this.refl.mesh);
    this.setLevel(1);
  }

  // level 1: the city at night; level 2: the countryside by day (same lights, other settings)
  setLevel(n) {
    const day = n === 2;
    this.level = n;
    this.city.visible = !day; this.country.group.visible = day;
    this.sky.material.uniforms.uDay.value = day ? 1 : 0;
    this.scene.fog.color.set(day ? 0xb9d6ee : 0x1c1430); this.scene.fog.density = day ? 0.0055 : 0.0105;
    this.hemi.color.set(day ? 0xd8ecff : 0x8a86d8); this.hemi.groundColor.set(day ? 0x6b8a3a : 0x2a1c26); this.hemi.intensity = day ? 1.9 : 1.25;
    this.moon.color.set(day ? 0xfff0d0 : 0xa6b4ff); this.moon.intensity = day ? 2.6 : 1.1; this.moon.position.set(day ? 12 : -8, day ? 30 : 20, -14);
    this.wallSpot.intensity = day ? 0 : 30;
    this.lamp.intensity = day ? 0 : 40; this.lamp2.intensity = day ? 0 : 30;
  }

  // the passing police car: lights strength I (0-1), position and speed toward the camera
  drive(T) {
    const c = this.carState, k = Math.floor((T + 9) / CAR_PERIOD), u = T + 9 - k * CAR_PERIOD, side = k % 2 ? 1 : -1;
    const turn = sm(4.3, 5.8, u), z = u < 5.8 ? lp(-80, -5, sm(0, 4, u)) : lp(-5, -80, sm(5.8, 9.5, u));
    const dt = T - (c.t ?? T); c.t = T;
    c.vz = dt > 0 ? (z - c.z) / dt : 0; // + = toward the wall, away from the camera
    c.x = side * lp(6.8, 3.6, turn); c.z = z;
    c.yaw = -side * Math.PI * turn;
    c.I = sm(0, 2, u) * (1 - sm(8, 9.5, u)); c.on = u < 9.5;
    return c;
  }

  // police lights: alternate on the beat (red on even beats, blue on odd)
  update(T, beat, cam, dt, flashPos, flashK, policeOn) {
    shared.uTime.value = T;
    const day = this.level === 2;
    if (day) { policeOn = 0; this.country.update(T, dt); }
    const ph = beat - Math.floor(beat), even = (Math.floor(beat) & 1) === 0;
    const pulse = Math.exp(-ph * 5);
    const r = policeOn * (even ? 0.25 + pulse : 0.08), b = policeOn * (even ? 0.08 : 0.25 + pulse);
    this.red.intensity = 24 * r; this.blue.intensity = 60 * b;
    // the passing car: its own red/blue, alternating fast, lighting the street
    const c = this.drive(T), on = Math.sin(T * 9) >= 0, li = c.I * (day ? 0.35 : 1);
    this.car.g.visible = c.on; this.car.g.position.set(c.x, 0, c.z); this.car.g.rotation.y = c.yaw;
    this.carRed.position.set(c.x + 0.4, 2.6, c.z); this.carBlue.position.set(c.x - 0.4, 2.6, c.z);
    this.carRed.intensity = li * (on ? 40 : 4); this.carBlue.intensity = li * (on ? 6 : 70);
    this.car.red.material.color.setRGB(on ? 3 * c.I + 0.2 : 0.2, 0.03, 0.03); this.car.blue.material.color.setRGB(0.03, 0.06, on ? 0.2 : 3.5 * c.I + 0.2);
    this.van.red.material.color.setRGB(3 * r + 0.15, 0.05, 0.05);
    this.van.blue.material.color.setRGB(0.05, 0.1, 3.5 * b + 0.15);
    shared.rimColor.value.setRGB(0.25 + r * 0.9, 0.3, 0.6 + b * 0.8);
    const fl = 0.85 + 0.15 * Math.sin(T * 17) * Math.sin(T * 7.3);
    this.fire.intensity = day ? 0 : 25 * fl;
    const u = this.refl.u; u.uRed.value = r * 1.6; u.uBlue.value = b * 1.8; u.uFire.value = fl; u.uCam.value.copy(cam.position);
    this.flash.intensity = flashK * 22; this.flash.position.copy(flashPos); this.flash.position.z -= 2;
    u.uFlash.value = flashK * 2;
    const A = this.refl.flashAttr.array, i = this.refl.flashIndex * 4;
    A[i] = flashPos.x; A[i + 1] = Math.min(flashPos.z - 1, -1.5); this.refl.flashAttr.needsUpdate = true;
    this.rain.material.uniforms.uCenter.value.set(cam.position.x * 0.5, 0, Math.min(cam.position.z, -10));
    return c;
  }
}
