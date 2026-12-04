# Three.js r187 (npm `three@0.187.0`), vendored

- `three.module.min.js`: `build/three.module.js` bundled with `three.core.js` and minified
  by esbuild 0.25 (`esbuild build/three.module.js --bundle --format=esm --minify --legal-comments=inline`).
  No code change.
- `addons/`: unmodified copies of `examples/jsm/postprocessing/{EffectComposer,RenderPass,ShaderPass,MaskPass,Pass,UnrealBloomPass,OutputPass}.js`
  and `examples/jsm/shaders/{CopyShader,LuminosityHighPassShader,OutputShader}.js`.
- The pages that use it resolve the bare `three` specifier with an import map.
- License: MIT, see `LICENSE`.

To upgrade, repeat the two steps from the new npm tarball and bump the version here.
