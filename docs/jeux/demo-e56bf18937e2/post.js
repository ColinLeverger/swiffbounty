// Post chain: scene -> toon outline (depth edges) -> bloom -> grade/vignette/whiteout -> output.
import * as THREE from 'three';
import { EffectComposer } from '../../assets/js/vendor/three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from '../../assets/js/vendor/three/addons/postprocessing/Pass.js';
import { ShaderPass } from '../../assets/js/vendor/three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../../assets/js/vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../assets/js/vendor/three/addons/postprocessing/OutputPass.js';

class OutlineScenePass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene; this.camera = camera;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) }, uStep: { value: 1 },
        uNear: { value: 0.3 }, uFar: { value: 300 }, uInk: { value: new THREE.Color(0.02, 0.012, 0.03) }, uDebug: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tColor, tDepth; uniform vec2 uRes; uniform float uStep, uNear, uFar; uniform vec3 uInk; uniform float uDebug;
        varying vec2 vUv;
        float L(vec2 uv){ float d = texture2D(tDepth, uv).r; float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        void main(){
          vec2 px = uStep / uRes;
          float c = L(vUv);
          float l = L(vUv - vec2(px.x, 0.)), r = L(vUv + vec2(px.x, 0.)), d = L(vUv - vec2(0., px.y)), u = L(vUv + vec2(0., px.y));
          // silhouette: a neighbour much nearer than us (relative depth jump)
          float dj = max(max(c - l, c - r), max(c - d, c - u));
          // relative jump, and an absolute one so brick joints (wall -> light plane) stay clean
          float e = smoothstep(0.03, 0.06, dj / c) * smoothstep(1.4, 2.4, dj);
          e *= 1. - smoothstep(60., 140., c); // fade lines with distance (fog)
          vec4 col = texture2D(tColor, vUv);
          gl_FragColor = vec4(mix(col.rgb, uInk, e * 0.92), 1.);
          if (uDebug > .5) gl_FragColor = vec4(vec3(e), 1.) + vec4(c / 60., 0., 0., 0.);
        }`,
      depthTest: false, depthWrite: false,
    }));
  }
  setSize(w, h) {
    this.rt.setSize(w, h);
    this.quad.material.uniforms.uRes.value.set(w, h);
    this.quad.material.uniforms.uStep.value = Math.max(1, Math.round(Math.min(w, h) / 400));
  }
  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    const u = this.quad.material.uniforms;
    u.tColor.value = this.rt.texture; u.tDepth.value = this.rt.depthTexture;
    u.uNear.value = this.camera.near; u.uFar.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uWhite: { value: 0 }, uPulse: { value: 0 }, uFade: { value: 1 }, uFlash: { value: new THREE.Color(0, 0, 0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uWhite, uPulse, uFade; uniform vec3 uFlash; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c += uFlash;
      vec2 q = vUv - .5;
      c *= 1. - (.42 - uPulse * .12) * pow(length(q) * 1.3, 2.4);
      c = mix(c, vec3(1.6, 1.5, 1.35), uWhite);
      gl_FragColor = vec4(c * uFade, 1.);
    }`,
};

export function createPost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  const scenePass = new OutlineScenePass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.95);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(scenePass);
  composer.addPass(bloom);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer, bloom, grade: grade.uniforms, outline: scenePass.quad.material.uniforms,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      // bloom at half resolution is plenty and much cheaper on phones
      bloom.setSize(Math.round(w * dpr / 2), Math.round(h * dpr / 2));
    },
    render(dt) { composer.render(dt); },
  };
}
