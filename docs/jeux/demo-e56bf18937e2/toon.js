// One toon scheme for everything: MeshToonMaterial with a shared 3-step ramp,
// plus an optional rim light whose colour follows the police lights.
import * as THREE from 'three';

const ramp = new THREE.DataTexture(new Uint8Array([105, 105, 180, 255]), 4, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

// Shared uniforms, written once per frame by the scene.
export const shared = {
  rimColor: { value: new THREE.Color(0.3, 0.45, 1) },
  uTime: { value: 0 },
};

export function toon(opts = {}, { rim = 0, unlitAttr = false } = {}) {
  const m = new THREE.MeshToonMaterial({ gradientMap: ramp, ...opts });
  if (rim || unlitAttr) {
    m.onBeforeCompile = (s) => {
      s.uniforms.rimColor = shared.rimColor;
      s.uniforms.rimK = { value: rim };
      if (unlitAttr) {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aUnlit;\nvarying float vUnlit;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUnlit = aUnlit;');
      }
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec3 rimColor;\nuniform float rimK;\n${unlitAttr ? 'varying float vUnlit;' : ''}`)
        .replace('#include <opaque_fragment>', `
          float rimF = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
          outgoingLight += step(0.62, rimF) * rimColor * rimK;
          ${unlitAttr ? 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * 0.95, vUnlit);' : ''}
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `toon-rim${unlitAttr ? 'u' : ''}`;
  }
  return m;
}

// Merge simple part geometries into one, with a per-part vertex colour.
export function mergeParts(parts) {
  let nv = 0, ni = 0;
  for (const [g] of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  const c = new THREE.Color();
  for (const [g0, color, matrix] of parts) {
    const g = g0.index ? g0 : g0; // keep indexed
    if (matrix) g.applyMatrix4(matrix);
    const p = g.attributes.position, n = g.attributes.normal;
    c.set(color);
    for (let i = 0; i < p.count; i++) {
      pos.set([p.getX(i), p.getY(i), p.getZ(i)], (vo + i) * 3);
      nor.set([n.getX(i), n.getY(i), n.getZ(i)], (vo + i) * 3);
      col.set([c.r, c.g, c.b], (vo + i) * 3);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
    else for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
    vo += p.count; io += g.index ? g.index.count : p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
