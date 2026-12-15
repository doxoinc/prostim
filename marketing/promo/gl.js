// The promo's 3D world (three.js on the GPU): scenes 1–3.
//   1 · three real covers float out of the dark, one per word, and go grey on «НИКТО»;
//   2 · the camera flies back as thousands of covers flip in around them; the wall gives way and every card falls,
//       tumbling, onto a growing mountain («на свалку»); your card floats up out of it, a glowing front eats it and its
//       pixels come off as dust, the dust swirls into one drop, and the drop falls into a sea of dots («капля в море»);
//   3b · at the top, giant monoliths with a light above them; the drop pushes one and it does not move.
// Everything is a function of t: update(t) poses the world, render() draws it through bloom and depth of field.
// The fall and the beats of scene 2 are planned in story.js, which the sound reads too.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, seg, ease, spring, rng, noise1 } from './engine.js';
import { w, wEnd, SCENES } from './timeline.js';
import { CW, CH, SX, HEAP_Y, SEA_Y, MINE_HOVER, MINE_START, BEATS, fallPlan, fallPose } from './story.js';

// Value noise and the burn field: where on the card (uv) the glowing front arrives, 0 (top) … ~1 (bottom middle).
// The card's fragment shader and the dust's vertex shader use the same field, so every speck leaves the card
// exactly when the front passes it.
const burnGlsl = /* glsl */`
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; } return s; }
  float burnField(vec2 uv) { return (1.0 - uv.y) * 0.66 + (0.5 - abs(uv.x - 0.5)) * 0.16 + (fbm(uv * vec2(3.2, 5.0)) - 0.5) * 0.42 + 0.12; }
`;
const BURN_FROM = -0.14, BURN_TO = 1.12;

const cardVertex = /* glsl */`
  attribute vec2 aCell;
  attribute vec4 aLook;
  uniform vec2 uGrid;
  varying vec2 vUv;
  varying vec2 vCellUv;
  varying vec4 vLook;
  varying float vDepth;
  void main() {
    vUv = uv;
    vCellUv = vec2((aCell.x + uv.x) / uGrid.x, 1.0 - (aCell.y + 1.0 - uv.y) / uGrid.y);
    vLook = aLook;
    vec4 local = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
    #endif
    vec4 mv = modelViewMatrix * local;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const cardFragment = /* glsl */`
  uniform sampler2D uMap;
  uniform vec2 uSize;
  uniform float uRadius;
  uniform vec3 uFog;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uDim;
  uniform float uGrey;
  uniform vec3 uGlowColor;
  uniform float uBurn;
  uniform float uBurnOn;
  varying vec2 vUv;
  varying vec2 vCellUv;
  varying vec4 vLook;
  varying float vDepth;
  ${burnGlsl}
  float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float d = sdRound(p, uSize * 0.5, uRadius);
    float aa = max(fwidth(d), 1e-4);
    float a = 1.0 - smoothstep(-aa, aa, d);
    if (a * vLook.z < 0.02) discard;
    vec3 c = texture2D(uMap, vCellUv).rgb;
    float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, vec3(g) * 0.9, clamp(vLook.x + uGrey, 0.0, 1.0));
    c *= vLook.y * uDim;
    float edge = smoothstep(-0.035, 0.0, d);
    c += edge * 0.16 * vLook.y * uDim;
    c += vLook.w * uGlowColor * (edge * 1.6 + 0.08);
    #ifdef BURN
      // The glowing front: gone behind it, a thin white-hot line on it, brand pink → orange just inside.
      float left = burnField(vUv) - uBurn;
      if (uBurnOn > 0.5 && left < 0.0) discard;
      float band = (1.0 - smoothstep(0.0, 0.06, left)) * uBurnOn;
      float line = (1.0 - smoothstep(0.0, 0.012, left)) * uBurnOn;
      vec3 hot = mix(vec3(2.4, 0.42, 0.95), vec3(2.6, 1.15, 0.32), smoothstep(0.0, 0.06, left));
      c = mix(c, c * 0.5, band) + hot * band * band * 0.75 + vec3(1.7, 1.3, 1.15) * line;
    #endif
    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    c = mix(c, uFog, fog);
    gl_FragColor = vec4(c, a * vLook.z);
  }`;

function cardMaterial(map, grid = [1, 1], transparent = false, defines = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map }, uGrid: { value: new THREE.Vector2(...grid) }, uSize: { value: new THREE.Vector2(CW, CH) },
      uRadius: { value: 0.075 }, uFog: { value: new THREE.Color(0x060607) }, uFogNear: { value: 30 }, uFogFar: { value: 120 },
      uDim: { value: 1 }, uGrey: { value: 0 }, uGlowColor: { value: new THREE.Color(2.4, 1.1, 0.55) },
      uBurn: { value: BURN_FROM }, uBurnOn: { value: 0 }
    },
    defines,
    vertexShader: cardVertex, fragmentShader: cardFragment, transparent, depthWrite: !transparent, side: THREE.DoubleSide
  });
}

function cardMesh(material, count) {
  const geometry = new THREE.PlaneGeometry(CW, CH);
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(1), 4));
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

function radialTexture(stops) {
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d'), grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, color]) => grd.addColorStop(at, color));
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const glowTexture = () => radialTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,.55)'], [0.45, 'rgba(255,255,255,.12)'], [1, 'rgba(255,255,255,0)']]);

// Soft round points; additive, so dense places glow and the bloom catches the hot ones.
const softPoint = /* glsl */`
  varying vec3 vColor; varying float vAlpha;
  void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(vColor, smoothstep(0.5, 0.12, d) * vAlpha); }`;
function pointsOf(attributes, uniforms, vertexShader, fragmentShader = softPoint) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, array, size] of attributes) geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false;
  return points;
}

export async function createWorld({ canvas, W, H, atlas, atlasGrid, heroImages, kadrImage }) {
  const TALL = H > W;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060607);
  const camera = new THREE.PerspectiveCamera(TALL ? 50 : 34, W / H, 0.1, 600);
  const pmrem = new THREE.PMREMGenerator(renderer);
  // A dark studio for reflections: black all round, one wide soft light above and a warm strip far behind,
  // so the giants are obsidian with bright top edges, not mirrors of a white room.
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.BackSide })));
  const softbox = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.93, 0.82).multiplyScalar(3.2), side: THREE.DoubleSide }));
  softbox.position.set(0, 40, -8); softbox.rotation.x = Math.PI / 2;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(90, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.3).multiplyScalar(1.4), side: THREE.DoubleSide }));
  strip.position.set(0, 12, -45);
  envScene.add(softbox, strip);
  const envMap = pmrem.fromScene(envScene, 0.02).texture;

  const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  const bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.0006, maxblur: 0.008 });
  composer.addPass(bokeh);
  const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.6, 0.55, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const tex = image => { const t = new THREE.Texture(image); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const atlasTexture = tex(atlas);
  atlasTexture.generateMipmaps = true;
  atlasTexture.minFilter = THREE.LinearMipmapLinearFilter;
  // Pixels per world unit at distance 1, for points sized in world units.
  const pxPerUnit = () => H / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);

  // Fit a w×h box at distance: the camera distance that shows it whole in this format.
  const vfov = () => THREE.MathUtils.degToRad(camera.fov);
  const fit = (width, height) => Math.max(height / 2 / Math.tan(vfov() / 2), width / 2 / (Math.tan(vfov() / 2) * camera.aspect));

  /* ---------- Group A: covers, wall, mountain, sea ---------- */
  const groupA = new THREE.Group();
  scene.add(groupA);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const HOVER = V(MINE_HOVER.x, MINE_HOVER.y, MINE_HOVER.z);
  const LIFT_FROM = V(MINE_START.x, MINE_START.y, MINE_START.z);
  const DROP_LOCAL = V(0, -CH / 2 - 0.42, 0.25);           // where the drop gathers: just under the card
  const DROP_AT = HOVER.clone().add(DROP_LOCAL);
  const SPLASH = V(DROP_AT.x, SEA_Y, DROP_AT.z);

  // Heroes: game, site, app.
  const heroes = heroImages.map((image, index) => {
    const mesh = cardMesh(cardMaterial(tex(image)), 1);
    mesh.userData.x = (index - 1) * SX;
    groupA.add(mesh);
    return mesh;
  });
  const heroWords = [w('игры'), w('сайты'), w('приложения')];

  // The wall: every cell but the heroes' three, then the heroes; story.js plans each card's fall.
  const allCards = fallPlan();
  const wall = cardMesh(cardMaterial(atlasTexture, atlasGrid), allCards.length);
  const cellAttr = wall.geometry.getAttribute('aCell');
  const lookAttr = wall.geometry.getAttribute('aLook');
  const total = atlasGrid[0] * atlasGrid[1];
  allCards.forEach((cell, index) => {
    const pick = cell.hero !== undefined ? cell.hero : Math.floor(cell.pick * total);
    cellAttr.setXY(index, pick % atlasGrid[0], Math.floor(pick / atlasGrid[0]));
    cell.hide = BEATS.seaMorph[0] - 0.25 + cell.jitter * 0.8;   // when it turns into a dot of the sea
  });
  cellAttr.needsUpdate = true;
  groupA.add(wall);

  // How hard the ground is being hit around a moment (0…1), for the camera's tremor.
  const impacts = (() => {
    const step = 1 / 60, n = Math.ceil(6 / step), counts = new Float32Array(n), out = new Float32Array(n);
    for (const cell of allCards) { const i = Math.round((cell.land - BEATS.fall) / step); if (i >= 0 && i < n) counts[i] += Math.min(1, -cell.vImpact / 55); }
    let acc = 0, max = 0;
    for (let i = 0; i < n; i += 1) { acc = acc * Math.exp(-step / 0.15) + counts[i]; out[i] = acc; max = Math.max(max, acc); }
    return t => { const i = Math.floor((t - BEATS.fall) / step); return i >= 0 && i < n ? out[i] / max : 0; };
  })();

  // A dim warm pool of light on the ground under the mountain, so it stands somewhere.
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(120, 64), new THREE.MeshBasicMaterial({
    map: radialTexture([[0, 'rgba(255,220,190,1)'], [0.3, 'rgba(255,200,160,.4)'], [1, 'rgba(255,200,160,0)']]),
    color: new THREE.Color(0.075, 0.062, 0.056), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, HEAP_Y - 0.05, 1);
  groupA.add(pool);

  // Dust kicked up where cards land: two soft puffs each, rising and spreading, gone in a second and a half.
  const landDust = (() => {
    const per = 2, count = allCards.length * per, at = new Float32Array(count * 3), kick = new Float32Array(count * 4), r = rng(91);
    allCards.forEach((cell, index) => {
      for (let k = 0; k < per; k += 1) {
        const j = index * per + k, angle = r() * Math.PI * 2, speed = 0.8 + r() * 1.6;
        at.set([cell.rest.x + Math.cos(angle) * 0.3, cell.rest.y + 0.05, cell.rest.z + Math.sin(angle) * 0.3], j * 3);
        kick.set([cell.land, Math.cos(angle) * speed, Math.sin(angle) * speed, 0.5 + r()], j * 4);
      }
    });
    return pointsOf([['position', at, 3], ['aKick', kick, 4]], { uTime: { value: 0 }, uOn: { value: 1 }, uPx: { value: 1 } }, /* glsl */`
      attribute vec4 aKick; uniform float uTime; uniform float uOn; uniform float uPx; varying vec3 vColor; varying float vAlpha;
      void main() {
        float age = uTime - aKick.x;
        if (age < 0.0 || age > 1.6) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
        vec3 p = position + vec3(aKick.y, 0.0, aKick.z) * (1.0 - exp(-age * 3.0)) * 0.55 + vec3(0.0, 1.0, 0.0) * (1.0 - exp(-age * 1.8)) * 0.6 * aKick.w;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.35 + age * 0.55) * uPx / -mv.z;
        vColor = vec3(1.0, 0.88, 0.76);
        vAlpha = (1.0 - age / 1.6) * smoothstep(0.0, 0.08, age) * 0.07 * uOn;
      }`);
  })();
  groupA.add(landDust);

  // Your card: «Кадр», floated up out of the mountain on «ты», then eaten by the glowing front.
  const mine = cardMesh(cardMaterial(tex(kadrImage), [1, 1], false, { BURN: '' }), 1);
  groupA.add(mine);
  const kadrTexture = mine.material.uniforms.uMap.value;

  // The card as dust: one speck per pixel of a 140×224 grid. A speck is hidden until the front reaches its spot,
  // then it lifts off hot (brand pink/orange), cools to its own colour while a soft flow carries it, and finally
  // spirals down into the drop.
  const specks = (() => {
    const cols = 140, rows = 224, count = cols * rows, uvs = new Float32Array(count * 2), seeds = new Float32Array(count * 4), pos = new Float32Array(count * 3), r = rng(77);
    for (let y = 0; y < rows; y += 1) for (let x = 0; x < cols; x += 1) {
      const i = y * cols + x;
      uvs.set([(x + 0.5) / cols, (y + 0.5) / rows], i * 2);
      seeds.set([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1, r()], i * 4);
    }
    return pointsOf([['position', pos, 3], ['aUv', uvs, 2], ['aSeed', seeds, 4]], {
      uMap: { value: kadrTexture }, uBurn: { value: BURN_FROM }, uSpeed: { value: 1 }, uPull: { value: 0 }, uDrop: { value: DROP_LOCAL.clone() },
      uPx: { value: 1 }, uSize: { value: 0.0105 }, uAlpha: { value: 1 }
    }, /* glsl */`
      attribute vec2 aUv; attribute vec4 aSeed;
      uniform sampler2D uMap; uniform float uBurn; uniform float uSpeed; uniform float uPull; uniform vec3 uDrop;
      uniform float uPx; uniform float uSize; uniform float uAlpha;
      varying vec3 vColor; varying float vAlpha;
      ${burnGlsl}
      vec3 flow(vec3 p) {
        return vec3(sin(p.y * 1.7 + p.z * 0.9 + 1.7), sin(p.z * 1.3 + p.x * 1.5 + 0.3), sin(p.x * 1.2 + p.y * 0.8 + 2.1)) * vec3(0.9, 0.7, 0.55) + vec3(0.22, 0.32, 0.05);
      }
      void main() {
        float age = (uBurn - burnField(aUv)) / uSpeed;   // seconds since the front passed this speck
        if (age < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
        vec3 p = vec3((aUv.x - 0.5) * ${CW.toFixed(3)}, (aUv.y - 0.5) * ${CH.toFixed(3)}, 0.0);
        // Lifted off the card (toward us and up), then carried by the flow, slowing in the air.
        vec3 v = vec3(aSeed.x * 0.45, 0.5 + aSeed.y * 0.35, 0.6 + aSeed.z * 0.4);
        float dt = min(age, 2.2) / 8.0;
        for (int k = 0; k < 8; k++) { v += flow(p * 1.7 + aSeed.w * 3.0) * 0.85 * dt; v *= exp(-1.1 * dt); p += v * dt; }
        // Into the drop: each speck in its turn, along a spiral that closes on the drop.
        float pk = clamp((uPull - aSeed.w * 0.3) / 0.7, 0.0, 1.0);
        pk = pk * pk * (3.0 - 2.0 * pk) * smoothstep(0.0, 0.35, age);
        vec3 rel = p - uDrop;
        float turn = pk * (2.6 + aSeed.x * 0.8);
        float cs = cos(turn), sn = sin(turn);
        rel = vec3(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs, rel.z) * (1.0 - pk);
        p = uDrop + rel;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float heat = exp(-age * 2.6);
        gl_PointSize = uSize * (1.0 + heat * 0.7) * (1.0 - pk * 0.45) * uPx / -mv.z;
        vec3 own = texture2D(uMap, aUv).rgb * 0.95;
        vec3 ember = mix(vec3(1.0, 0.24, 0.45), vec3(1.0, 0.62, 0.22), aSeed.w) * 1.9;
        vColor = mix(mix(own, ember, heat * 0.9), vec3(1.0, 0.5, 0.4) * 1.3, pk);
        vAlpha = smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.82, 1.0, pk)) * uAlpha;
      }`);
  })();
  groupA.add(specks);

  // The sea: a plane of dots. The mountain's cards turn into some of them.
  const sea = (() => {
    const nx = 260, nz = 170, step = 0.5, count = nx * nz;
    const positions = new Float32Array(count * 3), starts = new Float32Array(count * 3), seeds = new Float32Array(count * 2);
    const r = rng(5);
    for (let iz = 0; iz < nz; iz += 1) for (let ix = 0; ix < nx; ix += 1) {
      const i = iz * nx + ix;
      const x = (ix - nx / 2) * step + (r() - 0.5) * 0.18, z = (iz - nz / 2) * step - 18 + (r() - 0.5) * 0.18;
      positions.set([x, SEA_Y, z], i * 3);
      starts.set([x, SEA_Y - 0.01, z], i * 3);
      seeds.set([r(), 0], i * 2);
    }
    // The cards of the mountain become dots near the middle of the sea.
    const order = [...Array(count).keys()].filter(i => Math.abs(positions[i * 3]) < 26 && Math.abs(positions[i * 3 + 2]) < 16).sort((a, b) => seeds[a * 2] - seeds[b * 2]);
    allCards.forEach((cell, index) => {
      const i = order[index];
      if (i === undefined) return;
      starts.set([cell.rest.x, cell.rest.y + 0.1, cell.rest.z], i * 3);
      seeds[i * 2 + 1] = 1;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));
    const material = new THREE.ShaderMaterial({
      uniforms: { uMorph: { value: 0 }, uIn: { value: 0 }, uTime: { value: 0 }, uRipple: { value: new THREE.Vector4(SPLASH.x, SEA_Y, SPLASH.z, -100) }, uSize: { value: 3.2 } },
      vertexShader: /* glsl */`
        attribute vec3 aStart; attribute vec2 aSeed;
        uniform float uMorph; uniform float uIn; uniform float uTime; uniform vec4 uRipple; uniform float uSize;
        varying float vAlpha; varying float vWarm;
        void main() {
          float k = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - aSeed.x * 0.25, 0.0, 1.0));
          vec3 p = mix(aStart, position, k);
          float wave = 0.16 * sin(p.x * 0.32 + uTime * 0.7) * cos(p.z * 0.27 + uTime * 0.55);
          // The splash: three slow rings, wide and long-lived, and a dip where the drop went in.
          float rt = uTime - uRipple.w;
          float r = length(p.xz - uRipple.xz);
          float ring = 0.0;
          if (rt > 0.0) {
            for (int n = 0; n < 3; n++) {
              float tn = rt - float(n) * 0.34;
              if (tn > 0.0) ring += (0.95 - float(n) * 0.28) * exp(-pow(r - tn * 4.4, 2.0) / 0.9) * exp(-tn * 0.5);
            }
            ring -= 0.7 * exp(-r * r / 0.8) * exp(-rt * 3.0) * (1.0 - exp(-rt * 30.0));
          }
          p.y += (wave + ring) * k;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * (40.0 / -mv.z) * (1.0 + max(ring, 0.0) * 1.2);
          float isCard = aSeed.y;
          vAlpha = mix(uIn, 1.0, isCard * step(0.001, uMorph)) * (0.35 + 0.65 * aSeed.x) * smoothstep(140.0, 30.0, -mv.z);
          vWarm = max(ring, 0.0);
        }`,
      fragmentShader: /* glsl */`
        varying float vAlpha; varying float vWarm;
        void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
          vec3 col = mix(vec3(0.62, 0.7, 0.86), vec3(1.0, 0.62, 0.48), clamp(vWarm * 1.4, 0.0, 1.0));
          gl_FragColor = vec4(col * (0.8 + vWarm * 2.0), smoothstep(0.5, 0.1, d) * vAlpha); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
  })();
  groupA.add(sea);

  // The splash's crown: droplets thrown up and out where the drop goes in, falling back under gravity.
  const crown = (() => {
    const n = 64, pos = new Float32Array(n * 3), vel = new Float32Array(n * 4), r = rng(19);
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * Math.PI * 2 + r() * 0.2, out = 0.9 + r() * 1.6;
      vel.set([Math.cos(angle) * out, 2.6 + r() * 3.4, Math.sin(angle) * out, r()], i * 4);
    }
    return pointsOf([['position', pos, 3], ['aVel', vel, 4]], { uAt: { value: SPLASH.clone() }, uAge: { value: -1 }, uPx: { value: 1 } }, /* glsl */`
      attribute vec4 aVel; uniform vec3 uAt; uniform float uAge; uniform float uPx; varying vec3 vColor; varying float vAlpha;
      void main() {
        float s = uAge;
        vec3 p = uAt + vec3(aVel.x * s, aVel.y * s - 9.0 * s * s, aVel.z * s);
        if (s < 0.0 || s > 1.4 || p.y < uAt.y - 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.05 + aVel.w * 0.04) * uPx / -mv.z;
        vColor = mix(vec3(1.0, 0.36, 0.48), vec3(1.0, 0.66, 0.3), aVel.w) * 2.6;
        vAlpha = 1.0 - s / 1.4;
      }`);
  })();
  groupA.add(crown);

  // The drop (and later the dot that pushes a giant): an HDR sphere with a halo for the bloom.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(1, 0.48, 0.36), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  const dotCore = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.5, 0.4).multiplyScalar(7), toneMapped: false }));
  const dot = new THREE.Group();
  dot.add(dotCore, halo);
  const dotLight = new THREE.PointLight(0xff6a50, 0, 18, 1.6);
  dot.add(dotLight);
  scene.add(dot);

  /* ---------- Group B: the giants ---------- */
  const groupB = new THREE.Group();
  scene.add(groupB);
  const monolithMaterial = new THREE.MeshPhysicalMaterial({ color: 0x0d0e11, metalness: 0.55, roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.3, envMap, envMapIntensity: 0.85 });
  const giants = [
    { x: 0, z: 0, w: 8, d: 8, h: 62 },
    { x: -12.5, z: -7, w: 7, d: 7, h: 50 },
    { x: 12.5, z: -5, w: 7.5, d: 7.5, h: 56 },
    { x: -24, z: -18, w: 7, d: 7, h: 42 },
    { x: 24, z: -17, w: 7, d: 7, h: 46 },
    { x: -6, z: -28, w: 7, d: 7, h: 74 },
    { x: 9, z: -34, w: 8, d: 8, h: 68 },
    { x: -36, z: -34, w: 7, d: 7, h: 38 },
    { x: 37, z: -36, w: 7, d: 7, h: 40 }
  ].map(spec => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(spec.w, spec.h, spec.d, 6, 0.45), monolithMaterial);
    mesh.position.set(spec.x, spec.h / 2, spec.z);
    groupB.add(mesh);
    return { ...spec, mesh };
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x040405, metalness: 0.1, roughness: 0.9, envMap, envMapIntensity: 0.05 }));
  ground.rotation.x = -Math.PI / 2;
  groupB.add(ground);
  // The light above the giants: a bright haze high up, and a sun-like key from above.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 8; skyCanvas.height = 512;
  { const g = skyCanvas.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 512); grd.addColorStop(0, '#fff6e6'); grd.addColorStop(0.22, '#ffd9a8'); grd.addColorStop(0.5, '#b0714a'); grd.addColorStop(0.78, '#2a1d1c'); grd.addColorStop(1, '#0b0a0c'); g.fillStyle = grd; g.fillRect(0, 0, 8, 512); }
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  // Fog-free, a little brighter than white at the top, so the light blooms round the giants' edges.
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1400, 420), new THREE.MeshBasicMaterial({ map: skyTexture, color: new THREE.Color(1.35, 1.3, 1.25), fog: false, transparent: true }));
  sky.position.set(0, 150, -260);
  groupB.add(sky);
  const key = new THREE.DirectionalLight(0xffe7c7, 3.2);
  key.position.set(-10, 120, -40);
  groupB.add(key);
  const rim = new THREE.DirectionalLight(0xffb27a, 2.2);
  rim.position.set(30, 60, -80);
  groupB.add(rim);
  const fill = new THREE.HemisphereLight(0x5a5f78, 0x050506, 0.5);
  groupB.add(fill);
  const giantsFog = new THREE.FogExp2(0x1a1410, 0.0065);

  /* ---------- Posing ---------- */
  const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), scale = new THREE.Vector3(), position = new THREE.Vector3(), euler = new THREE.Euler();
  const look = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const state = { dot: new THREE.Vector3(), dotVisible: false, active: true, labels: {} };

  function setInstance(mesh, index, pos, rot, s) {
    quat.setFromEuler(rot);
    scale.set(s, s, s);
    matrix.compose(pos, quat, scale);
    mesh.setMatrixAt(index, matrix);
  }
  const setLook = (mesh, index, grey, bright, alpha, glow) => mesh.geometry.getAttribute('aLook').setXYZW(index, grey, bright, alpha, glow);

  function pose(t) {
    const A = t < SCENES.shelves[0] + 0.3;
    const B = t >= SCENES.giants[0] - 0.05 && t < SCENES.dotop[0] + 0.4;
    groupA.visible = A;
    groupB.visible = B;
    scene.fog = B ? giantsFog : null;
    state.active = A || B;
    state.dotVisible = false;
    bokeh.enabled = false;
    camera.up.set(0, 1, 0);
    if (A) poseA(t);
    if (B) poseB(t);
    dot.visible = state.dotVisible;
  }

  function poseA(t) {
    const tNobody = w('НИКТО'), tSofta = w('Софта'), tSotni = w('Сотни');
    const B = BEATS;

    // The drop first: the camera follows it down.
    const grow = ease.outCubic(seg(t, B.pull[0] + 0.15, B.pull[1] + 0.05));
    const fallDur = B.splash - B.drop, fallS = clamp(t - B.drop, 0, fallDur);
    const accel = 2 * (DROP_AT.y - SEA_Y - 0.05) / (fallDur * fallDur);
    let dropY = DROP_AT.y - 0.5 * accel * fallS * fallS;
    dropY += 0.12 * Math.sin(Math.PI * seg(t, B.drop - 0.2, B.drop));     // anticipation: a little rise before it goes
    const impact = t - B.splash;
    const dropPos = V(DROP_AT.x, impact > 0 ? SEA_Y + 0.05 : dropY, DROP_AT.z);

    // Camera. Heroes → back over the wall → down with the falling cards to the mountain → in to your card →
    // a slow pull back while it dissolves → down with the drop to the water → up over the sea.
    const d1 = fit(SX * 3 + (TALL ? 0.35 : 0.9), CH + (TALL ? 4.2 : 1.6));
    const push = 1.1 - 0.1 * ease.outCubic(seg(t, 0, tNobody));
    const kick = 0.12 * ease.outExpo(seg(t, tNobody, tNobody + 0.5));
    const heroDist = d1 * (push + kick);
    const back = ease.inOutCubic(seg(t, tSofta - 0.1, tSotni + 0.1));
    const wallDist = lerp(heroDist, TALL ? 62 : 40, back);
    const drift = noise1(t * 0.35, 3) * 0.25;
    camPos.set(drift + Math.sin(t * 0.4) * 0.15, lerp(0, 2.2, back), wallDist);
    look.set(0, lerp(TALL ? -0.1 : -0.22, 1.5, back), 0);
    let roll = lerp(0, -0.05, back);
    // Down with the fall: the look leads, the camera lags behind it like a crane.
    const lookDown = ease.inOutSine(seg(t, B.fall + 0.1, B.fall + 2.9));
    const craneDown = ease.inOutSine(seg(t, B.fall + 0.35, B.fall + 3.4));
    if (lookDown > 0) {
      look.lerp(V(0, HEAP_Y + 3.5, 0), lookDown);
      camPos.lerp(V(0, HEAP_Y + (TALL ? 19 : 15), TALL ? 60 : 46), craneDown);
      roll = lerp(roll, 0.015, craneDown);
    }
    // In to your card as it floats up.
    const near = ease.inOutCubic(seg(t, B.lift[0] - 0.15, B.lift[1] - 0.05));
    const close = V(HOVER.x + 0.25, HOVER.y + 0.3, HOVER.z + (TALL ? 6.6 : 4.8));
    if (near > 0) {
      camPos.lerp(close, near);
      look.lerp(V(HOVER.x, HOVER.y - 0.1, HOVER.z), near);
      roll = lerp(roll, 0, near);
    }
    // While it dissolves: drift back and down a little, so the dust and the drop below stay in the frame.
    const easeBack = ease.inOutSine(seg(t, B.dissolve[0] - 0.1, B.drop));
    if (easeBack > 0) {
      camPos.add(V(0.35, -0.15, TALL ? 1.6 : 1.3).multiplyScalar(easeBack));
      look.lerp(V(DROP_AT.x, lerp(HOVER.y - 0.1, DROP_AT.y + 0.35, ease.inOutSine(seg(t, B.pull[0], B.drop))), DROP_AT.z), easeBack);
    }
    // Down with the drop: the camera sinks to just above the water and keeps the drop in its sights.
    const follow = ease.inOutCubic(seg(t, B.drop - 0.12, B.splash + 0.1));
    if (follow > 0) {
      camPos.lerp(V(DROP_AT.x + 0.5, SEA_Y + (TALL ? 3.2 : 2.5), DROP_AT.z + (TALL ? 8.6 : 7.2)), follow);
      look.lerp(V(dropPos.x, Math.max(dropPos.y, SEA_Y + 0.4), dropPos.z), clamp(follow * 1.3));
    }
    // Then up, slowly, over the sea: thousands of dots, the rings spreading through them.
    const rise = ease.inOutCubic(seg(t, B.rise[0], B.rise[1]));
    if (rise > 0) {
      camPos.lerp(V(0, SEA_Y + 15, SPLASH.z + 26), rise);
      look.lerp(V(0, SEA_Y + 1, -12), rise);
    }
    // A tremor while the mountain is landing.
    const tremor = impacts(t) * 0.09 * (1 - near);
    camPos.x += noise1(t * 23, 7) * tremor;
    camPos.y += noise1(t * 29, 8) * tremor;
    camera.position.copy(camPos);
    camera.lookAt(look);
    camera.rotateZ(roll);
    const px = pxPerUnit();

    // Heroes: one per word, then grey on «НИКТО»; at «Софта» they become three of many.
    heroes.forEach((mesh, index) => {
      const at = heroWords[index] - 0.28;
      const k = spring(t, at, { stiffness: 110, damping: 15 });
      const visible = t >= at && t < tSofta + 0.25;
      mesh.visible = visible;
      if (!visible) return;
      const side = index - 1;
      position.set(mesh.userData.x + side * (1 - k) * 0.8, -0.35 * (1 - k), -3 * (1 - k));
      euler.set(0.12 * (1 - k), -side * 0.65 * (1 - k) + side * -0.06, 0);
      setInstance(mesh, 0, position, euler, 0.92 + 0.08 * k);
      mesh.instanceMatrix.needsUpdate = true;
      const grey = ease.inOutCubic(seg(t, tNobody - 0.12, tNobody + 0.25)) * (1 - ease.inOutCubic(seg(t, tSofta, tSofta + 0.6)));
      setLook(mesh, 0, grey * 0.95, 1 - grey * 0.62, clamp(k * 1.6), 0);
      mesh.geometry.getAttribute('aLook').needsUpdate = true;
    });

    // The wall, the fall, the mountain.
    const flight = {};
    allCards.forEach((cell, index) => {
      let s = 1, grey = 0, bright = 1;
      if (cell.hero !== undefined) {
        if (t < tSofta + 0.25) s = 0; // the hero meshes are shown instead
      } else {
        const k = spring(t, cell.appear, { stiffness: 140, damping: 17 });
        s = t < cell.appear ? 0 : 0.2 + 0.8 * clamp(k, 0, 1.2);
      }
      if (t < cell.release) {
        position.set(cell.start.x, cell.start.y, cell.start.z);
        const flip = cell.hero !== undefined ? 0 : (1 - clamp(spring(t, cell.appear, { stiffness: 140, damping: 17 }))) * 1.6;
        // A shiver just before it lets go.
        const shiver = Math.max(0, 1 - (cell.release - t) / 0.25) * 0.05 * Math.sin(t * 70 + index);
        euler.set(shiver, flip, shiver * 0.6);
      } else {
        fallPose(cell, t, flight);
        position.set(flight.x, flight.y, flight.z);
        euler.set(flight.rx, flight.ry, flight.rz);
        // Colour drains on the way down; on the ground they are grey junk, lit only in the middle.
        const u = clamp((t - cell.release) / cell.T);
        const down = ease.outCubic(clamp(flight.landed / 0.7));
        grey = 0.3 * u + 0.45 * down;
        bright = lerp(1, lerp(0.55, 0.2 + 0.55 * cell.spot, down), ease.inOutQuad(u));
      }
      // The mountain melts into the sea.
      if (t > cell.hide) s *= 1 - ease.inCubic(seg(t, cell.hide, cell.hide + 0.35));
      setInstance(wall, index, position, euler, s);
      setLook(wall, index, grey, bright, 1, 0);
    });
    wall.instanceMatrix.needsUpdate = true;
    lookAttr.needsUpdate = true;
    wall.material.uniforms.uFogNear.value = 35;
    wall.material.uniforms.uFogFar.value = TALL ? 140 : 110;
    // Up close on your card the mountain sinks back into the dark.
    wall.material.uniforms.uDim.value = 1 - near * 0.55;
    pool.material.opacity = (1 - ease.inOutCubic(seg(t, B.seaMorph[0], B.seaMorph[1]))) * ease.inOutSine(seg(t, B.fall + 0.6, B.fall + 2.4));
    pool.visible = pool.material.opacity > 0.001;
    landDust.visible = t > B.fall && t < B.seaMorph[1];
    landDust.material.uniforms.uTime.value = t;
    landDust.material.uniforms.uPx.value = px;
    landDust.material.uniforms.uOn.value = 1 - near * 0.7;

    // Your card: floats up out of the mountain with a little overshoot, turns to face us, warms up;
    // then the glowing front eats it from the top down.
    const liftK = spring(t, B.lift[0], { stiffness: 38, damping: 8.5 });
    const turnK = spring(t, B.lift[0] + 0.05, { stiffness: 55, damping: 9 });
    const burn = seg(t, B.dissolve[0], B.dissolve[1]);
    mine.visible = t > B.lift[0] && t < B.dissolve[1] + 0.05;
    if (mine.visible) {
      const settled = t >= B.dissolve[0];
      position.lerpVectors(LIFT_FROM, HOVER, settled ? 1 : liftK);
      position.y += Math.sin((t - B.lift[0]) * 1.7) * 0.035 * clamp(liftK) * (1 - seg(t, B.dissolve[0] - 0.4, B.dissolve[0]));
      euler.set(settled ? 0 : lerp(-Math.PI / 2, 0, turnK), 0, settled ? 0 : (1 - turnK) * 0.9);
      setInstance(mine, 0, position, euler, 1);
      mine.instanceMatrix.needsUpdate = true;
      const lifted = clamp(liftK);
      setLook(mine, 0, 0.65 * (1 - clamp(liftK * 1.3)), lerp(0.35, 1.0, lifted), 1, lifted * 0.28);
      mine.geometry.getAttribute('aLook').needsUpdate = true;
      mine.material.uniforms.uBurnOn.value = t >= B.dissolve[0] ? 1 : 0;
      mine.material.uniforms.uBurn.value = lerp(BURN_FROM, BURN_TO, burn);
    }
    specks.visible = t > B.dissolve[0] && t < B.splash;
    if (specks.visible) {
      specks.position.copy(HOVER);
      specks.rotation.set(0, 0, 0);
      const u = specks.material.uniforms;
      u.uBurn.value = lerp(BURN_FROM, BURN_TO, burn) + Math.max(0, t - B.dissolve[1]) * (BURN_TO - BURN_FROM) / (B.dissolve[1] - B.dissolve[0]);
      u.uSpeed.value = (BURN_TO - BURN_FROM) / (B.dissolve[1] - B.dissolve[0]);
      u.uPull.value = seg(t, B.pull[0], B.pull[1]);
      u.uPx.value = px;
      u.uAlpha.value = 0.5 * (1 - ease.inQuad(seg(t, B.drop, B.drop + 0.3)));
    }

    // The sea forms under it all.
    sea.visible = t > B.seaMorph[0] - 0.1;
    sea.material.uniforms.uMorph.value = ease.inOutCubic(seg(t, B.seaMorph[0], B.seaMorph[1]));
    sea.material.uniforms.uIn.value = ease.outCubic(seg(t, B.drop - 0.3, B.splash + 0.6));
    sea.material.uniforms.uTime.value = t;
    sea.material.uniforms.uRipple.value.w = B.splash;
    crown.visible = impact > 0 && impact < 1.4;
    crown.material.uniforms.uAge.value = impact;
    crown.material.uniforms.uPx.value = px;

    // The drop: gathers under the card as the dust spirals in (with a wobble when it is whole), stretches as it
    // falls, flattens on the water, flashes once and is gone among the dots.
    state.dotVisible = grow > 0 && impact < 0.9;
    if (state.dotVisible) {
      dot.position.copy(dropPos);
      const wob = t > B.pull[1] ? Math.exp(-(t - B.pull[1]) * 5) * Math.sin((t - B.pull[1]) * 24) * 0.22 : 0;
      const stretch = 1 + 0.5 * fallS / fallDur * (impact > 0 ? 0 : 1);
      const base = 0.62 * (0.35 + 0.65 * grow);
      let sy = base * (stretch + wob), sxz = base / Math.sqrt(stretch) * (1 - wob * 0.5);
      if (impact > 0) { const f = ease.outCubic(clamp(impact / 0.2)); sy = base * lerp(0.6, 0.05, f); sxz = base * lerp(1.3, 1.9, f); }
      dotCore.scale.set(sxz, sy, sxz);
      dotCore.visible = impact < 0.2;
      dotCore.material.color.setRGB(1, 0.5, 0.4).multiplyScalar(2.4);
      const flash = impact > 0 ? 1 + 2.4 * (1 - Math.exp(-impact * 7)) : 1;
      halo.scale.setScalar(base * 1.5 * flash);
      halo.material.opacity = 0.42 * grow * (impact > 0 ? Math.exp(-impact * 3.2) : 1);
      dotLight.intensity = 0;
    }
  }

  function poseB(t) {
    const tProd = w('продукты'), tIh = w('Их', 19), tNe = w('не', 19.5), tEnd = SCENES.dotop[0];
    // Rising from the ground up the giants to the light, then down to the foot of the middle one.
    const up = ease.inOutCubic(seg(t, SCENES.giants[0], tProd + 0.6));
    const along = ease.inOutSine(seg(t, tProd, tIh - 0.5));
    const base = ease.inOutCubic(seg(t, tIh - 0.85, tIh - 0.05));
    const zBack = TALL ? 96 : 74;
    camPos.set(-3 + along * 5, lerp(1.2, 4, up) + along * 3, lerp(zBack + 10, zBack, up) - along * 6);
    look.set(along * 2, lerp(8, 36, up) + along * 6, -14);
    // At the foot: low, looking up the face of the middle giant; the drop is tiny next to it.
    const front = giants[0].d / 2;
    const baseCam = new THREE.Vector3(TALL ? 2.2 : 4.2, 1.0, front + (TALL ? 9.5 : 7.5));
    const baseLook = new THREE.Vector3(TALL ? 0.6 : 1.4, TALL ? 4.4 : 3.0, front - 1);
    camPos.lerp(baseCam, base);
    look.lerp(baseLook, base);
    const hit = tNe + 0.06;
    const shake = t > hit ? Math.exp(-(t - hit) * 6) * 0.16 : 0;
    camPos.x += noise1(t * 28, 1) * shake;
    camPos.y += noise1(t * 31, 2) * shake;
    const dark = ease.inOutCubic(seg(t, wEnd('сдвинуть') - 0.1, tEnd + 0.05));
    camera.position.copy(camPos);
    camera.lookAt(look);
    key.intensity = 3.2 * (1 - dark);
    rim.intensity = 2.2 * (1 - dark);
    fill.intensity = 0.5 * (1 - dark);
    monolithMaterial.envMapIntensity = 0.85 * (1 - dark * 0.92);
    sky.material.opacity = 1 - dark;
    bokeh.enabled = base > 0;
    bokeh.uniforms.focus.value = camPos.distanceTo(new THREE.Vector3(0.9, 1.2, front + 0.6));
    bokeh.uniforms.aperture.value = 0.00055 * base * (1 - dark);
    bokeh.uniforms.maxblur.value = 0.006;

    // The drop: in from the left at ground level, a push at the foot, a bounce back.
    const come = ease.inOutCubic(seg(t, tIh - 0.55, hit));
    const away = ease.outCubic(seg(t, hit, hit + 0.6));
    const contact = new THREE.Vector3(0.9, 1.0, front + 0.14);
    const from = new THREE.Vector3(-3.5, 1.6, front + 4.5);
    const rest = new THREE.Vector3(1.0, 1.15, front + 1.5);
    const dotOn = t > tIh - 0.55;
    state.dotVisible = dotOn && t < tEnd - 0.02;
    if (dotOn) {
      dot.position.lerpVectors(from, contact, come);
      if (t > hit) dot.position.lerpVectors(contact, rest, away);
      dot.position.y += Math.sin(t * 2.2) * 0.03 * away;
      const squash = t > hit ? Math.exp(-(t - hit) * 9) * Math.cos((t - hit) * 30) * 0.35 : 0;
      dotCore.scale.set(0.62 * (1 - squash), 0.62 * (1 + squash * 0.6), 0.62 * (1 + squash));
      dotCore.material.color.setRGB(1, 0.45, 0.36).multiplyScalar(1.9);
      // A softer core than in the sea: up close a very hot one blooms into a blocky square.
      halo.scale.setScalar(1.1);
      halo.material.opacity = 0.55;
      dotLight.intensity = 0;
    }
    // Focus on the drop once it is there, so it reads sharp against the soft face of the giant.
    if (dotOn) bokeh.uniforms.focus.value = lerp(bokeh.uniforms.focus.value, camPos.distanceTo(dot.position), ease.inOutCubic(seg(t, hit - 0.3, hit + 0.2)));
    // Where the price tags go: the tops of three giants, on screen.
    state.labels.tops = [giants[0], giants[2], giants[1]].map(gi => new THREE.Vector3(gi.x, gi.h + 2.5, gi.z));
  }

  function project(vector) {
    const v = vector.clone().project(camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, z: v.z, visible: v.z < 1 };
  }

  return {
    camera, state, scene,
    update(t) { pose(t); },
    render() { if (state.active) composer.render(); else { renderer.setClearColor(0x060607); renderer.clear(); } },
    project,
    dotScreen() { return project(dot.position); },
    heroScreen(index, dy = 0) { const mesh = heroes[index]; return project(new THREE.Vector3(mesh.userData.x, -CH / 2 - 0.22 + dy, 0)); }
  };
}
