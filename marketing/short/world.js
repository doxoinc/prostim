// The studio everything is filmed in: one renderer that builds each frame from many passes. Every pass moves the clock a
// little (motion blur), the camera across its lens (depth of field) and by less than a pixel (smooth edges), and the lamp
// over its softbox (soft shadows); their average is a picture without any of the usual real-time tricks.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { lerp } from '../promo/engine.js';

export const COLORS = { mint: '#5fcdbc', mintLight: '#8fe5d9', mintDeep: '#2e9c8b', teal: '#0b4a40', ink: '#04211c', white: '#f8fcfb', graphite: '#1b2124', night: '#0a0d0d', steel: '#8b98a8', platinum: '#dfe5ec', gold: '#f2c55c', red: '#ff4b57' };
const C = COLORS;

export function createStage({ canvas, W, H }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;

  const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
  const sum = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
  const add = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, k: { value: 1 } }, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float k; varying vec2 v; void main(){ gl_FragColor = vec4(min(texture2D(map, v).rgb, vec3(24.0)) * k, k); }'
  }));

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }));
  composer.addPass(new TexturePass(sum.texture));
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.7, 0.98);
  composer.addPass(bloom);
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, exposure: { value: 1 }, vignette: { value: 0.3 }, seed: { value: 0 }, grain: { value: 0.012 }, wash: { value: new THREE.Vector4(1, 1, 1, 0) } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // The Khronos neutral curve: bright things roll off to white, and the brand mint stays the brand mint.
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform float exposure, vignette, seed, grain; uniform vec4 wash; varying vec2 v;
      vec3 neutral(vec3 c) { float s = 0.8 - 0.04, d = 0.15; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < s) return c; float n = 1.0 - (1.0 - s) * (1.0 - s) / (p + 1.0 - 2.0 * s); c *= n / p; float g = 1.0 - 1.0 / (d * (p - n) + 1.0); return mix(c, vec3(n), g); }
      float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19 + seed); return fract((p.x + p.y) * p.x); }
      void main() {
        vec3 c = texture2D(tDiffuse, v).rgb * exposure;
        vec2 q = (v - 0.5) * vec2(0.9, 1.0); c *= 1.0 - vignette * smoothstep(0.18, 0.72, dot(q, q) * 1.9);
        c = neutral(c);
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c = mix(c, wash.rgb, wash.a);
        c += (hash(gl_FragCoord.xy) - 0.5) * grain * 2.0;
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  composer.addPass(finish);

  // Low-discrepancy points for the passes: every one lands where the others have not been.
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  const disc = (u, v) => { const r = Math.sqrt(u), a = v * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a)]; };
  const right = new THREE.Vector3(), up = new THREE.Vector3(), forward = new THREE.Vector3(), home = new THREE.Vector3(), focus = new THREE.Vector3();

  // shot(t) → { scene, camera, focus?: distance, lens?: radius, look?: { bloom, exposure, vignette }, lamps?: [{ light, size }] }
  function render(t, shot, { passes = 16, shutter = 0.5 / 60 } = {}) {
    renderer.autoClear = true;
    renderer.setRenderTarget(sum); renderer.setClearColor(0x000000, 0); renderer.clear();
    let look = {};
    for (let n = 0; n < passes; n += 1) {
      const view = shot(t + ((n + 0.5) / passes - 0.5) * shutter, n);
      const { scene, camera } = view;
      look = view.look || look;
      camera.updateMatrixWorld();
      home.copy(camera.position);
      camera.matrixWorld.extractBasis(right, up, forward);
      const [px, py] = [halton(n + 1, 2) - 0.5, halton(n + 1, 3) - 0.5];
      const [lx, ly] = passes > 1 ? disc(halton(n + 1, 5), halton(n + 1, 7)) : [0, 0];
      const radius = view.lens || 0, distance = view.focus || 10;
      camera.position.addScaledVector(right, lx * radius).addScaledVector(up, ly * radius);
      // Shift the picture back so that whatever stands at the focus distance does not move at all.
      const scale = H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance);
      camera.aspect = W / H;
      camera.setViewOffset(W, H, px + lx * radius * -scale, py + ly * radius * scale, W, H);
      const lamps = view.lamps || [];
      const [sx, sy] = passes > 1 ? disc(halton(n + 1, 11), halton(n + 1, 13)) : [0, 0];
      const saved = lamps.map(({ light, size }) => { const p = light.position.clone(); light.position.x += sx * size; light.position.z += sy * size; light.position.y += (sx + sy) * size * 0.3; return p; });
      renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1);
      renderer.render(scene, camera);
      lamps.forEach(({ light }, i) => light.position.copy(saved[i]));
      camera.position.copy(home); camera.clearViewOffset();
      renderer.autoClear = false;
      add.material.uniforms.k.value = 1 / passes;
      renderer.setRenderTarget(sum); add.render(renderer);
      renderer.autoClear = true;
    }
    bloom.strength = look.bloom ?? 0.3;
    finish.uniforms.exposure.value = look.exposure ?? 1;
    finish.uniforms.vignette.value = look.vignette ?? 0.3;
    finish.uniforms.seed.value = (Math.round(t * 60) % 97) * 0.131;
    const wash = look.wash; finish.uniforms.wash.value.set(...(wash || [1, 1, 1, 0]));
    renderer.setRenderTarget(null);
    composer.render();
  }

  /* What shines in the porcelain: a room with a big softbox above, a strip on each side and a low warm window. */
  const pmrem = new THREE.PMREMGenerator(renderer);
  function room({ wall, floor, boxes }) {
    const scene = new THREE.Scene();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(wall) }, b: { value: new THREE.Color(floor) } }, vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 a, b; varying vec3 p; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-0.35, 0.5, p.y)), 1.0); }' }));
    scene.add(shell);
    for (const [x, y, z, w, h, power, tint = '#ffffff'] of boxes) {
      const box = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
      box.position.set(x, y, z); box.lookAt(0, 0, 0); scene.add(box);
    }
    return pmrem.fromScene(scene, 0.02).texture;
  }
  const rooms = {
    day: room({ wall: '#cfeee8', floor: '#6fcfbf', boxes: [[0, 14, 4, 12, 9, 7], [-13, 5, 5, 4, 12, 4.5], [13, 6, 2, 3, 13, 3.5], [0, 3, 15, 14, 2, 1.6], [4, 7, -14, 9, 4, 2.4]] }),
    night: room({ wall: '#101617', floor: '#040606', boxes: [[0, 14, 2, 9, 5, 7, '#eafffb'], [-13, 4, 4, 1.6, 13, 7, '#8fe5d9'], [13, 6, 0, 1.2, 14, 6, '#ffffff'], [2, 5, -14, 12, 2.4, 3, '#5fcdbc']] }),
    steel: room({ wall: '#1a1f27', floor: '#07090c', boxes: [[0, 14, 2, 10, 4, 8, '#f2f6ff'], [-13, 4, 5, 1.8, 14, 8, '#cdd8e8'], [13, 5, 3, 1.4, 14, 8, '#ffffff'], [0, -8, 11, 16, 1.6, 2.2, '#5fcdbc'], [0, 6, -14, 12, 2, 4, '#aebccf']] })
  };
  return { renderer, render, rooms, W, H };
}

/* Materials, shared by every scene. */
const physical = (color, options = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.12, ...options });
export const materials = {
  porcelain: physical(C.white), porcelainSoft: physical('#e9f4f1', { roughness: 0.55, clearcoat: 0.15 }), mint: physical('#63c9b9', { roughness: 0.42, clearcoat: 0.35 }),
  mintLight: physical(C.mintLight, { roughness: 0.5, clearcoat: 0.2 }), mintDeep: physical(C.mintDeep, { roughness: 0.45, clearcoat: 0.3 }), teal: physical(C.teal, { roughness: 0.36 }),
  graphite: physical('#3a464b', { metalness: 0.2, roughness: 0.34, clearcoat: 0.6 }), black: physical('#070909', { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }),
  metal: physical('#c9d2d6', { metalness: 1, roughness: 0.24, clearcoat: 0.2 }), platinum: physical(C.platinum, { metalness: 1, roughness: 0.16, clearcoat: 0.6 }), steel: physical(C.steel, { metalness: 0.9, roughness: 0.32 }),
  gold: physical('#ffca55', { metalness: 0.2, roughness: 0.28, clearcoat: 0.8, emissive: '#ff9d00', emissiveIntensity: 0.16 }), goldLight: physical('#ffe39a', { metalness: 0.2, roughness: 0.25, clearcoat: 0.9, emissive: '#a86a10', emissiveIntensity: 0.3 }),
  silver: physical('#cfd8e2', { metalness: 0.35, roughness: 0.3 }), slate: physical('#66758a', { metalness: 0.35, roughness: 0.34 }), red: physical(C.red, { roughness: 0.4, emissive: '#7a0d18', emissiveIntensity: 0.5 })
};

/* A sky and a floor in one: a sphere of two colours round the scene. */
export function backdrop(top, bottom, { middle = 0.02, soft = 0.55 } = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(bottom) }, m: { value: middle }, s: { value: soft } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 a, b; uniform float m, s; varying vec3 p; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(m - s, m + s, p.y)), 1.0); }'
  }));
  mesh.renderOrder = -10; mesh.frustumCulled = false;
  return mesh;
}

// The lamp with the shadows, a fill and a little light from the floor.
export function lights(scene, { key = 2.6, at = [5, 12, 7], sky = '#ffffff', ground = C.mint, fill = 0.7, span = 9, size = 2.2, tint = '#fff7ec' } = {}) {
  const light = new THREE.DirectionalLight(tint, key);
  light.position.set(...at); light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -0.0004; light.shadow.normalBias = 0.03; light.shadow.radius = 2.5;
  Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 60 });
  scene.add(light, light.target);
  const hemi = new THREE.HemisphereLight(sky, ground, fill);
  scene.add(hemi);
  return { light, hemi, lamp: { light, size } };
}

export const shade = (root, cast = true, receive = true) => { root.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } }); return root; };
export const mixColor = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
export { THREE, lerp };
