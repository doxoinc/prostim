// One set, one take: a small game lost in a dark sea of others, the drop that turns the sea bright, the logo that grows
// out of it, the phone it turns into, the game that stands up from the phone's glass — and the bug in it, played back.
import { THREE, materials as M, COLORS as C, backdrop, lights, shade, mixColor } from './world.js';
import * as K from './models.js';
import { hops, squash, screenStack, picture } from './kit.js';
import { beats } from './beats.js';
import { clamp, lerp, seg, ease, spring, keys, rng, noise1, smoother } from '../promo/engine.js';

export async function createActOne({ stage, clock, assets }) {
  const { w, p, scenes: S } = clock, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.5, 400);
  const T = beats(clock).one, REWIND = T.rewind;
  const sky = backdrop('#0b1112', '#050707'); scene.add(sky);
  const fog = scene.fog = new THREE.Fog('#070a0a', 30, 95);
  const { light, hemi, lamp } = lights(scene, { key: 0, at: [7, 16, 9], span: 10, size: 2.6 });
  const spot = new THREE.SpotLight('#eafffb', 0, 60, 0.2, 0.75, 1.2); spot.position.set(3, 22, 7); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0005; spot.shadow.normalBias = 0.03; scene.add(spot, spot.target);

  /* the sea: thousands of covers lying side by side; a wave turns each over to its pale back */
  const wave = { value: -1 }, dim = { value: 1 };
  const COLS = 75, ROWS = 108, count = COLS * ROWS, geometry = new K.RoundedBoxGeometry(0.93, 0.16, 0.93, 2, 0.07);
  const cell = new Float32Array(count * 2), place = new Float32Array(count * 2), tint = new Float32Array(count), random = rng(5);
  const seaMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.2 });
  seaMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uWave: wave, uDim: dim, uAtlas: { value: assets.atlas }, uPale: { value: new THREE.Color('#eaf6f3') } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 aCell; attribute vec2 aPlace; attribute float aTint; uniform float uWave; varying vec2 vCover; varying float vFace; varying float vTint;
      float turned() { return smoothstep(0.0, 1.0, clamp((uWave - length(aPlace) - aTint * 0.8) / 2.6, 0.0, 1.0)); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float turn = turned(), ang = turn * 3.14159265; mat2 rot = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)); vFace = normal.y; vTint = aTint;
      vCover = (aCell + vec2(position.x / 0.93 + 0.5, position.z / 0.93 + 0.5) * vec2(1.0, 0.62) + vec2(0.0, 0.16)) / vec2(6.0, 5.0); vCover.y = 1.0 - vCover.y;
      objectNormal.yz = rot * objectNormal.yz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.yz = rot * transformed.yz; transformed.y += sin(turn * 3.14159265) * (0.55 + aTint * 0.5);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uAtlas; uniform float uDim; uniform vec3 uPale; varying vec2 vCover; varying float vFace; varying float vTint;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 cover = texture2D(uAtlas, vCover).rgb; float grey = dot(cover, vec3(0.2126, 0.7152, 0.0722)); cover = mix(cover, vec3(grey), 0.72) * uDim * (0.55 + vTint * 0.6);
      diffuseColor.rgb = vFace > 0.5 ? cover : (vFace < -0.5 ? uPale * (0.95 + vTint * 0.07) : mix(cover * 0.3, uPale, 0.35));`);
  };
  const sea = new THREE.InstancedMesh(geometry, seaMaterial, count), at = new THREE.Object3D();
  for (let i = 0; i < count; i += 1) {
    const x = (i % COLS) - (COLS - 1) / 2, z = Math.floor(i / COLS) - ROWS + 27; const pick = Math.floor(random() * 30);
    cell.set([pick % 6, Math.floor(pick / 6)], i * 2); place.set([x, z], i * 2); tint[i] = random();
    at.position.set(x, -0.08, z); at.updateMatrix(); sea.setMatrixAt(i, at.matrix);
  }
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); geometry.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 2)); geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 1));
  sea.frustumCulled = false; sea.receiveShadow = true; scene.add(sea);

  /* the little game standing on one of them, and its hero */
  const islet = new THREE.Group(); scene.add(islet);
  { const mini = K.game(); mini.islands.forEach(({ g }, i) => { if (i !== 5) g.removeFromParent(); else { g.position.set(0, -2.05, 0); } }); mini.coins.forEach(c => c.removeFromParent()); mini.clouds.forEach((c, i) => { if (i > 1) c.removeFromParent(); else { c.position.set(i ? 1.35 : -1.3, i ? 2.0 : 1.6, i ? -0.3 : 0.4); c.scale.multiplyScalar(0.75); } }); islet.add(mini.root); islet.userData = mini.islands[5].g.userData; }
  const heroMaterial = M.porcelain.clone(); heroMaterial.emissive = new THREE.Color('#bff5ec'); heroMaterial.emissiveIntensity = 0;
  const hero = K.ball(0.5, heroMaterial); scene.add(hero);

  /* the logo, lying on the sea */
  const logo = new THREE.Group(); scene.add(logo);
  const slab = K.tile(); logo.add(slab); const D = K.letterD(); logo.add(D);

  /* the phone and its feed */
  const feed = screenStack([assets.shots.feedA, assets.shots.feedB, assets.shots.feedC, assets.shots.feedGame], assets.shots.chrome, { glow: C.mint });
  const author = picture(assets.shots.author);
  const phone = K.phone({ screen: feed.material }); scene.add(phone);
  const world = K.game(); scene.add(world.root);
  const download = K.icon('download', { size: 1.75, depth: 0.42, bevel: 0.1, material: M.graphite }), bag = K.icon('bag', { size: 1.6, depth: 0.5, bevel: 0.1, material: M.graphite });
  world.root.add(download, bag);

  /* what the fourth island breaks into */
  const [bx, by, bz, bw] = K.ISLANDS[4], shards = [], shardRoot = new THREE.Group(); shardRoot.position.set(bx, 0, bz); world.root.add(shardRoot);
  { const r = rng(11), mats = [M.mint, M.mintDeep, M.porcelain, M.porcelainSoft];
    for (let y = 0; y < 5; y += 1) for (let x = 0; x < 4; x += 1) for (let z = 0; z < 4; z += 1) {
      const inner = y > 1 && (x === 0 || x === 3 || z === 0 || z === 3) && r() > 0.25; if (inner && y > 2) continue;
      const k = 0.86 + r() * 0.12, shrink = y > 1 ? 0.8 : 1, b = K.box(bw / 4 * k * shrink, 0.27 * k, bw * 0.86 / 4 * k * shrink, 0.05, mats[y === 0 ? 0 : y === 1 ? 1 : 2 + (y % 2)], 2);
      const home = new THREE.Vector3((x - 1.5) * bw / 4 * shrink, by - 0.14 - y * 0.28, (z - 1.5) * bw * 0.86 / 4 * shrink);
      shards.push({ b, home, v: new THREE.Vector3(home.x * 2.6 + (r() - 0.5) * 2, 3.4 + r() * 3.2 - y * 0.7, home.z * 2.6 + (r() - 0.5) * 2), spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(9) });
      shardRoot.add(b);
    } }
  const bug = K.beetle(1.05); world.root.add(bug);
  const alarm = new THREE.PointLight('#ff3a48', 0, 9, 1.6); world.root.add(alarm);

  /* the button under the thumb */
  const key = new THREE.Group(); scene.add(key);
  { const body = K.plate(5.0, 1.36, 0.68, 0.4, 0.12, M.black); key.add(body); const rim = K.plate(5.2, 1.56, 0.78, 0.22, 0.08, M.graphite); rim.position.z = -0.16; key.add(rim);
    const i = K.beetle(0.5); i.position.set(-1.7, -0.04, 0.3); i.rotation.z = 0.3; key.add(i);
    const words = K.decal('Сломалось', { size: 0.66, weight: 750 }); words.position.set(0.56, 0.02, 0.215); key.add(words); key.userData = { body }; }
  const touch = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, roughness: 0.1, clearcoat: 1 })); touch.scale.z = 0.25; scene.add(touch);

  /* the recording: where the ball was, a moment apart, and the strip of time under it */
  const ghosts = Array.from({ length: 16 }, () => { const g = new THREE.Mesh(new THREE.SphereGeometry(0.36, 40, 28), new THREE.MeshPhysicalMaterial({ color: C.white, transparent: true, opacity: 0, roughness: 0.2, clearcoat: 1, depthWrite: false })); world.root.add(g); return g; });

  /* the ball's way over the islands: from one to the next, on the narrator's words */
  const top = i => new THREE.Vector3(K.ISLANDS[i][0], K.ISLANDS[i][1] + 0.36, K.ISLANDS[i][2]);
  const jump = [
    { t0: T.hops[0][0], t1: T.hops[0][1], from: new THREE.Vector3(-1.05, 8.5, 3.7), to: top(0), h: 0 },
    { t0: T.hops[1][0], t1: T.hops[1][1], from: top(0), to: top(1), h: 1.1 },
    { t0: T.hops[2][0], t1: T.hops[2][1], from: top(1), to: top(2), h: 1.1 },
    { t0: T.hops[3][0], t1: T.hops[3][1], from: top(2), to: top(3), h: 1.2 },
    { t0: T.hops[4][0], t1: T.hops[4][1], from: top(3), to: top(4), h: 1.3 }
  ];
  const hits = [{ thing: download, on: 1, at: jump[1].t1 - 0.06, v: [3.4, 5.4, -1.2], spin: [2.2, 5, -6], y: 0.9 }, { thing: bag, on: 2, at: jump[2].t1 - 0.06, v: [-3.8, 5.6, 0.6], spin: [-1.5, 4, 7], y: 0.84 }];
  // Broken time: quick at first, then it stands still; the recording runs it back.
  const crash = t => (t < T.broke ? 0 : 0.5 * (1 - Math.exp(-(t - T.broke) / 0.2)) * (1 - ease.inOutCubic(seg(t, REWIND[0], REWIND[0] + 0.3))));
  const ballTime = t => (t < REWIND[0] ? t : lerp(T.broke, jump[3].t0 - 0.15, ease.inOutCubic(seg(t, REWIND[0] + 0.25, REWIND[1]))));

  const wide = [0, 0, 0];
  const cameraAt = keys3([
    [0, [3.4, 5.6, 13.5], [0, 1.75, 0]], [w('online', 0) - 0.15, [2.7, 5.3, 13.1], [0, 1.75, 0], 'linear'], [p('online').end + 0.5, [-3, 17, 45], [0, 2.4, -6]], [T.impact - 0.85, [-2.2, 15.6, 42], [0, 2.2, -5], 'linear'],
    [T.impact + 0.05, [0, 13, 27], [0, 1.4, 0], 'inQuad'], [T.letter + 0.34, [0, 27.6, 10.4], [0, 0, 0.35]], [T.flip, [0, 27.2, 9.6], [0, 0, 0.35], 'linear'],
    [T.flip + 0.75, [0, 9.4, 31.4], [0, 8.3, 0]], [T.lie - 0.1, [0, 8.8, 30], [0, 8.15, 0], 'linear'], [T.rise + 0.35, [1.6, 15.2, 18.4], [0, 2.7, 0.35]], [w('nodown', 0), [1.2, 14.4, 17.8], [0, 2.8, 0.3], 'linear'],
    [w('broke', 0), [-2.4, 13.8, 15.4], [0, 3.3, -0.7]], [T.broke + 0.3, [-1.9, 11.2, 11.8], [-0.2, 3.6, -1.6]], [T.press + 0.1, [-1.5, 11.0, 12.0], [-0.1, 3.5, -1.4], 'linear'],
    [T.stand + 0.75, [0, 9.4, 31.4], [0, 8.3, 0]], [S.bug[1] - 0.42, [0, 8.9, 29.8], [0, 8.1, 0], 'linear'], [S.bug[1] + 0.14, [1.2, 2.6, 5.2], [1.3, 1.7, 0], 'inQuad']
  ]);

  function pose(t) {
    const day = ease.outCubic(seg(t, T.impact, T.impact + 0.7)), hush = ease.inOutCubic(seg(t, w('silence', 1) - 0.2, w('silence', 1) + 0.7));
    sky.material.uniforms.a.value.copy(mixColor('#0d1516', '#e9f8f5', day)); sky.material.uniforms.b.value.copy(mixColor('#050707', '#bfe9e1', day));
    fog.color.copy(mixColor('#070b0b', '#d3f0ea', day)); fog.near = lerp(26, 30, day); fog.far = lerp(84, 88, day);
    scene.environment = t < T.impact + 0.02 ? stage.rooms.night : stage.rooms.day; scene.environmentIntensity = lerp(lerp(0.3, 0.16, hush), 0.3, day);
    light.intensity = lerp(0.12, 2.1, day); hemi.intensity = lerp(0.03, 0.5, day);
    spot.intensity = lerp(lerp(420, 70, hush), 0, day) * lerp(0.6, 1, ease.outCubic(seg(t, 0, 0.35))); spot.castShadow = day < 1;
    dim.value = 0.9; wave.value = (t - T.impact) * 30 + ((t - T.impact) * 9) ** 2 - 0.5; if (t < T.impact) wave.value = -2;

    /* the lost game */
    const sink = ease.inCubic(seg(t, T.impact - 0.02, T.impact + 0.2)); islet.visible = sink < 1; islet.position.y = -3.4 * sink; islet.rotation.y = -0.25 + t * 0.05; islet.scale.setScalar(1);
    if (islet.userData.flag) islet.userData.flag.rotation.y = Math.sin(t * 3) * 0.2;

    /* the hero */
    const floorBall = new THREE.Vector3(0.1, 1.3, 0.35), slot = new THREE.Vector3(K.DOT.x, 0.86, 0), hit = new THREE.Vector3(0, 0.5, 0);
    const a = hops(t, [{ t0: 0.3, t1: 0.86, from: floorBall, to: floorBall, h: 0.95 }, { t0: 0.95, t1: 1.4, from: floorBall, to: floorBall, h: 0.6 }, { t0: w('look', 0) - 0.1, t1: w('look', 1) - 0.02, from: floorBall, to: floorBall, h: 0.7 }, { t0: w('look', 2) - 0.02, t1: T.impact, from: floorBall, to: hit, h: 6.4 }, { t0: T.impact + 0.05, t1: T.letter + 0.12, from: hit, to: slot, h: 2.4 }]);
    const inGame = t >= T.rise + 0.18 && t < T.stand + 0.1;
    hero.visible = t < T.flip + 0.42 || inGame; hero.scale.setScalar(1);
    if (!inGame) { hero.position.copy(a.position); squash(hero, a, 1); }
    heroMaterial.emissiveIntensity = lerp(0.12, 0, day) + 0.3 * Math.exp(-Math.abs(t - T.impact) * 9);

    /* the logo and the phone it becomes */
    const up = spring(t, T.impact + 0.12, { stiffness: 210, damping: 19 }), grow = spring(t, T.letter - 0.05, { stiffness: 260, damping: 17 }), turn = ease.inOutCubic(seg(t, T.flip, T.flip + 0.75));
    logo.visible = t > T.impact && turn < 0.5; phone.visible = turn >= 0.5; slab.scale.setScalar(Math.max(0.001, up)); D.visible = grow > 0.01; D.scale.set(1, 1, Math.max(0.02, grow)); D.position.z = 0.26 + 0.3 * grow; slab.position.z = 0;
    const stand = new THREE.Vector3(0, lerp(0.36, 6.4, turn), 0), tip = lerp(-Math.PI / 2, 0, turn);
    logo.position.copy(stand); logo.rotation.set(tip, turn * Math.PI, 0, 'YXZ'); logo.scale.set(lerp(1, 5 / 6.4 * 1.1, turn), lerp(1, 1.5, turn), 1);
    if (turn > 0 && turn < 0.5) { hero.position.copy(new THREE.Vector3(K.DOT.x, 0, 0.5).applyEuler(logo.rotation).add(stand)); }
    const lie = ease.inOutCubic(seg(t, T.lie, T.rise + 0.15)), again = ease.inOutCubic(seg(t, T.stand, T.stand + 0.5)), whirl = ease.inOutCubic(seg(t, T.spin, T.spin + 0.62)), flat = lie * (1 - again), sway = (1 - flat) * (t > T.flip + 0.7 ? 1 : 0);
    phone.position.set(0, lerp(lerp(stand.y, 0.42, lie), 6.4, again), 0); phone.rotation.set(-Math.PI / 2 * flat + Math.sin(Math.PI * Math.max(lie * (1 - lie), again * (1 - again))) * 0.2, (turn - 1) * Math.PI + sway * Math.sin(t * 1.1) * 0.1 + whirl * Math.PI * 2, 0, 'YXZ');
    phone.scale.set(lerp(6.4 / 5 / 1.1, 1, seg(turn, 0.5, 1)), lerp(0.75, 1, seg(turn, 0.5, 1)), 1);
    const press = T.swipes.map(s => ease.inOutQuart(seg(t, s, s + 0.5)));
    feed.uniforms.scroll.value = press[0] + press[1] + press[2]; feed.uniforms.water.value = ease.inOutCubic(seg(t, T.rise - 0.1, T.rise + 0.35)); feed.uniforms.time.value = t;
    phone.userData.face.material = whirl > 0.5 ? author.material : feed.material; if (author.uniforms) author.uniforms.time.value = t;

    /* the game stands up from the glass and folds back into it */
    const fold = 1 - ease.inCubic(seg(t, REWIND[1] - 0.1, REWIND[1] + 0.22)); world.root.visible = t > T.rise - 0.05 && fold > 0.001; world.root.position.set(0, 0.42 + K.PHONE.face, 0);
    const broken = t >= T.broke && crash(t) > 0.0001, tau = crash(t);
    world.islands.forEach(({ g }, i) => { const k = spring(t, T.rise + i * 0.055, { stiffness: 190, damping: 15 }) * fold; g.scale.set(lerp(0.6, 1, Math.min(1, k)), Math.max(0.001, k), lerp(0.6, 1, Math.min(1, k))); g.visible = k > 0.002 && !(i === 4 && broken); if (g.userData.flag) g.userData.flag.rotation.y = Math.sin(t * 3.4) * 0.25; });
    world.coins.forEach((c, i) => { const k = spring(t, T.rise + 0.35 + i * 0.06, { stiffness: 260, damping: 14 }) * fold, got = jump[i + 1] ? seg(t, (jump[i + 1].t0 + jump[i + 1].t1) / 2 - 0.03, (jump[i + 1].t0 + jump[i + 1].t1) / 2 + 0.2) : 0; c.scale.setScalar(Math.max(0.001, k * (1 + got * 0.5) * (1 - ease.inCubic(got)))); c.rotation.y = t * 2.6 + i; c.position.y = Math.max(K.ISLANDS[i][1], K.ISLANDS[i + 1][1]) + 1.35 + got * 0.9 + Math.sin(t * 2 + i) * 0.05; });
    world.clouds.forEach((c, i) => { const k = spring(t, T.rise + 0.3 + i * 0.07, { stiffness: 160, damping: 13 }) * fold; c.scale.setScalar(Math.max(0.001, k * [0.85, 0.7, 0.95, 0.75][i])); c.position.x = c.userData.home.x + Math.sin(t * 0.7 + i * 2) * 0.12; });
    for (const { thing, on, at: when, v, spin, y } of hits) {
      const [x, height, z] = K.ISLANDS[on], k = spring(t, T.rise + 0.3 + on * 0.08, { stiffness: 230, damping: 13 }), s = Math.max(0, t - when);
      thing.visible = s < 1.6 && k > 0.01; thing.scale.setScalar(Math.max(0.001, k)); thing.position.set(x + v[0] * s, height + y + v[1] * s - 9 * s * s, z - 0.12 + v[2] * s); thing.rotation.set(spin[0] * s, Math.sin(t * 1.6) * 0.22 * (s ? 0 : 1) + spin[1] * s, spin[2] * s);
    }
    if (inGame) {
      const q = hops(ballTime(t), jump); hero.position.copy(q.position); hero.scale.setScalar(0.72);
      if (broken) { hero.position.y -= 1.9 * tau + 9 * tau * tau * 0.4; hero.position.x += 0.35 * tau; }
      hero.position.add(world.root.position); squash(hero, q, 0.72); if (fold < 1) hero.scale.multiplyScalar(Math.max(0.001, fold));
    }
    shardRoot.visible = broken && fold > 0.5;
    if (broken) for (const { b, home, v, spin } of shards) { b.position.copy(home).addScaledVector(v, tau); b.position.y -= 7 * tau * tau; b.rotation.set(spin.x * tau, spin.y * tau, spin.z * tau); }
    const pop = spring(t, T.broke + 0.12, { stiffness: 260, damping: 13 }) * (1 - ease.inCubic(seg(t, REWIND[0], REWIND[0] + 0.25)));
    bug.visible = pop > 0.01; bug.scale.setScalar(Math.max(0.001, pop)); bug.position.set(bx + 0.05, by + 1.45 + Math.sin(t * 2.4) * 0.08, bz + 0.6); bug.rotation.set(-0.45, -0.16 + Math.sin(t * 2.1) * 0.12, Math.sin(t * 21) * 0.035);
    alarm.position.set(bx, by + 1.2, bz + 1.4); alarm.intensity = pop * (26 + 14 * Math.sin(t * 9));

    /* the thumb on «Сломалось» */
    const show = spring(t, w('press', 0) - 0.3, { stiffness: 170, damping: 17 }) * (1 - ease.inCubic(seg(t, T.press + 0.35, T.press + 0.62))), down = Math.exp(-(((t - T.press) / 0.075) ** 2));
    camera.position.set(...cameraAt(t).p); camera.position.x += noise1(t * 0.5, 3) * 0.1; camera.position.y += noise1(t * 0.45, 8) * 0.08; camera.lookAt(...cameraAt(t).l); camera.updateMatrixWorld(); const near = 0.5;
    key.visible = show > 0.005; if (key.visible) { key.position.copy(new THREE.Vector3(0, lerp(-3.4, -1.62, show) * near, -11 * near - down * 0.32).applyMatrix4(camera.matrixWorld)); key.quaternion.copy(camera.quaternion); key.rotateX(0.16 - down * 0.12); key.scale.setScalar(0.62 * near); }
    const finger = seg(t, T.press - 0.32, T.press - 0.05) * (1 - seg(t, T.press + 0.12, T.press + 0.34)); let tipAt = null;
    if (finger > 0) tipAt = [new THREE.Vector3(0.55 * near, (-1.7 - (1 - finger) * 0.5) * near, -10.6 * near - down * 0.32 + (1 - finger) * 0.7).applyMatrix4(camera.matrixWorld), finger];
    for (const s of T.swipes) { const k = seg(t, s - 0.16, s + 0.46); if (k > 0 && k < 1) tipAt = [new THREE.Vector3(0.9, lerp(-2.6, 2.1, ease.inOutCubic(seg(t, s - 0.04, s + 0.4))), K.PHONE.face + 0.2).applyMatrix4(phone.matrix.compose(phone.position, phone.quaternion, phone.scale)), Math.min(1, Math.min(k, 1 - k) * 7)]; }
    const { give } = T, thumb = seg(t, give - 0.22, give) * (1 - seg(t, give + 0.12, give + 0.3)); // the author hands the bug to the AI
    if (thumb > 0) tipAt = [new THREE.Vector3(1.42, -K.PHONE.sh * 0.462 - (1 - thumb) * 0.5, K.PHONE.face + 0.2 + (1 - thumb) * 0.6).applyMatrix4(phone.matrix.compose(phone.position, phone.quaternion, phone.scale)), thumb * 0.8];
    touch.visible = Boolean(tipAt); if (tipAt) { touch.position.copy(tipAt[0]); touch.quaternion.copy(camera.quaternion); { const s = tipAt[1] * (finger > 0 ? 0.42 : 0.74); touch.scale.set(s, s, s * 0.25); } touch.material.opacity = 0.62 * tipAt[1]; }

    /* the recording */
    const rec = ease.outCubic(seg(t, REWIND[0] - 0.05, REWIND[0] + 0.15)) * fold;
    ghosts.forEach((g, i) => { const when = lerp(jump[3].t0 - 0.1, T.broke, i / (ghosts.length - 1)); g.visible = rec > 0.01 && when > ballTime(t) - 0.02; if (g.visible) { g.position.copy(hops(when, jump).position); g.material.opacity = rec * lerp(0.16, 0.5, i / ghosts.length); } });
    const focusOn = t < T.impact ? new THREE.Vector3(0, 1.4, 0) : t < T.lie ? new THREE.Vector3(0, camera.position.y > 20 ? 0.6 : 6.5, 0.3) : t < T.stand ? new THREE.Vector3().copy(hero.position).lerp(new THREE.Vector3(0, 2.2, 0), 0.4) : new THREE.Vector3(0, 6.5, 0.3);
    return { scene, camera, focus: camera.position.distanceTo(focusOn), lens: t > T.broke + 0.1 && t < T.press + 1 ? lerp(0.2, 0.006, seg(t, w('press', 0) - 0.5, w('press', 0) - 0.25) * (1 - seg(t, T.press + 0.62, T.press + 0.98))) : t < T.impact ? lerp(0.3, 0.1, seg(t, w('online', 0), p('online').end)) : t < T.rise ? 0.12 : 0.2, lamps: [lamp, { light: spot, size: 1.2 }], look: { bloom: lerp(0.36, 0.1, day), exposure: lerp(1.1, 1.0, day), vignette: lerp(0.55, 0.16, day), wash: [1, 1, 1, 0.55 * Math.exp(-Math.max(0, t - T.impact) * 16) * (t > T.impact ? 1 : 0)] } };
  }
  // The game alone, for its cover in the feed.
  function cover() { const r = pose(T.rise + 1.05); world.root.children.forEach(o => { if (o === download || o === bag) o.visible = false; }); camera.position.set(3.2, 10.6, 17.4); camera.lookAt(0, 1.9, 0.2); return { ...r, focus: 19, lens: 0.1 }; }
  // And the moment it broke, for the recording on the author's screen.
  function broken() { const r = pose(T.broke + 0.55); key.visible = false; camera.position.set(-1.2, 10.4, 12.4); camera.lookAt(-0.1, 2.2, -0.9); return { ...r, focus: 13, lens: 0.05 }; }
  return { pose, cover, broken, T, REWIND, jump, camera };
}

// Camera keys: [time, position, target, easing].
function keys3(list) {
  const named = { linear: k => k, inQuad: k => k * k };
  const fp = list.map(([t, p, , e]) => [t, p, named[e]]), fl = list.map(([t, , l, e]) => [t, l, named[e]]);
  return t => ({ p: keys(t, fp, smoother), l: keys(t, fl, smoother) });
}
export { keys3 };
