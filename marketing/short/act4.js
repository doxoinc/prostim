// The way up: the ball rolls along a ribbon that winds round and round, past those who play, hint and support — and off
// its end into the logo: the dot, the letter round it, the jump to the top.
import { THREE, materials as M, COLORS as C, backdrop, lights, shade } from './world.js';
import * as K from './models.js';
import { hops, squash, swell } from './kit.js';
import { keys3 } from './act1.js';
import { person } from './act3.js';
import { beats } from './beats.js';
import { clamp, lerp, seg, ease, spring, keys, rng, noise1 } from '../promo/engine.js';

export async function createActFour({ stage, clock }) {
  const { w, p, scenes: S } = clock, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 9 / 16, 0.5, 400);
  scene.add(backdrop('#eefaf7', '#8ed9cb', { middle: 0.1, soft: 0.8 })); scene.fog = new THREE.Fog('#c9ece5', 40, 120); scene.environment = stage.rooms.day; scene.environmentIntensity = 0.32;
  const { light, lamp } = lights(scene, { key: 2.1, at: [9, 14, 12], fill: 0.5, span: 11, size: 2.6 });
  const TURNS = 3.6, R = 3.3, H = 19;
  class Helix extends THREE.Curve { getPoint(u, o = new THREE.Vector3()) { const a = u * TURNS * Math.PI * 2, r = R * (1 - 0.16 * u); return o.set(Math.sin(a) * r, u * H + 0.25 * Math.sin(u * 40) * 0, Math.cos(a) * r); } }
  const helix = new Helix(); const up = u => new THREE.Vector3(0, 1, 0);
  const road = K.band(helix, { width: 1.7, thick: 0.24, segments: 900, up, material: M.porcelain }); scene.add(road);
  // A stripe of the brand's colour runs along its middle, under the ball.
  class Lifted extends Helix { getPoint(u, o) { const q = super.getPoint(u, o); q.y += 0.1; return q; } }
  const stripe = K.band(new Lifted(), { width: 0.62, thick: 0.09, segments: 900, up, material: M.mint }); scene.add(stripe);
  const hero = K.ball(0.5); scene.add(hero);

  // How far along it is: a stop for each word, then faster and faster.
  const along = t => keys(t, [[S.climb[0] - 0.2, 0.03, k => k], [w('play', 0), 0.112], [w('play', 0) + 0.5, 0.125], [w('hint', 0), 0.272], [w('hint', 0) + 0.5, 0.285], [w('back', 0), 0.442], [w('back', 0) + 0.55, 0.455], [w('higher', 0), 0.55], [S.climb[1] - 0.1, 0.985, ease.inOutQuad]], ease.inOutSine);
  const stations = [['play', 0.14], ['hint', 0.3], ['back', 0.47]].map(([id, u], i) => {
    const g = new THREE.Group(), q = helix.getPoint(u), out = new THREE.Vector3(q.x, 0, q.z).normalize(); g.position.copy(q).addScaledVector(out, 1.75); g.position.y += 0.15; g.rotation.y = Math.atan2(out.x, out.z); scene.add(g);
    const pad = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.8, 0.3, 64), [M.mint, M.mintLight, M.gold][i])); g.add(pad);
    const who = person([M.mint, M.teal, M.mintLight][i]); who.scale.setScalar(0.62); who.position.y = 0.15; g.add(who);
    const sign = i === 2 ? K.spark(1.7, 0.6, M.gold) : K.icon(i ? 'comment' : 'play', { size: 1.55, depth: 0.42, bevel: 0.11, material: i ? M.porcelain : M.mint }); g.add(sign);
    const little = Array.from({ length: 9 }, (_, n) => { const m = i === 2 ? K.spark(0.42, 0.15, M.gold) : K.ball(0.09 + (n % 3) * 0.03, n % 2 ? M.porcelain : M.mintDeep); g.add(m); return m; });
    return { g, who, sign, little, at: w(id, 0) - 0.02, i };
  });
  const clouds = [[-4.6, 3, 3, 1.6], [4.4, 7.5, 2.4, 1.4], [-4.8, 11.5, 1.5, 1.7], [4.8, 15.4, 2.6, 1.5], [-3.6, 19, -3, 2], [3.4, 21.5, -4, 2.4], [-5, 23, 1, 1.6]].map(([x, y, z, s]) => { const c = K.cloud(s); c.position.set(x, y, z); c.userData = { x }; scene.add(c); return c; });
  // Other games float all round: islands with trees, near and far.
  const isles = []; { const r = rng(17); for (let i = 0; i < 22; i += 1) { const pick = K.game().islands[1 + (i % 5)].g, a = i * 2.4, d = 11 + r() * 12; pick.removeFromParent(); pick.position.set(Math.sin(a) * d, i * 1.25 - 5 + r() * 2, Math.cos(a) * d); pick.rotation.y = r() * 6; pick.scale.setScalar(0.8 + r() * 1.1); scene.add(pick); isles.push({ g: pick, y: pick.position.y, r: r() * 6, a, d }); } }

  function pose(t) {
    const u = along(t), q = helix.getPoint(u), leap = Math.max(0, t - S.climb[1] + 0.12); hero.position.copy(q); hero.position.y += 0.64 + leap * 26; squash(hero, { stretch: clamp(leap * 3, 0, 0.35) }, 1);
    const drawn = clamp(u + 0.2 + 0.1 * seg(t, w('higher', 0), S.climb[1])); for (const b of [road, stripe]) b.geometry.setDrawRange(0, Math.floor(b.userData.count / b.userData.per * drawn) * b.userData.per);
    for (const { g, who, sign, little, at, i } of stations) {
      const k = spring(t, at - 0.32, { stiffness: 190, damping: 14 }), s = Math.max(0, t - at), hop = s ? Math.abs(Math.sin(s * 6)) * Math.exp(-s * 1.5) : 0; g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); who.position.y = 0.15 + hop * 0.5;
      who.userData.hands.forEach(h => { h.position.set(h.userData.side * 0.92, 0.9 + 1.9 * ease.outCubic(seg(t, at, at + 0.25)) + 0.12 * Math.sin(t * 12 + h.userData.side), 0.15); });
      const pop = spring(t, at - 0.02, { stiffness: 260, damping: 12 }); sign.scale.setScalar(Math.max(0.001, pop)); sign.position.set(0, 2.75 + 0.1 * Math.sin(t * 2.6 + i), 0.1); sign.rotation.y = (1 - clamp(pop)) * 3 + 0.3 * Math.sin(t * 2);
      little.forEach((m, n) => { const a = n / 9 * Math.PI * 2 + i, r = 2.6 * ease.outCubic(seg(s, 0, 0.7)); m.visible = s > 0 && s < 0.95; m.position.set(Math.cos(a) * r, 2.75 + Math.sin(a) * r - s * s * 0.9, 0.3); m.rotation.y = s * 8; m.scale.setScalar(Math.max(0.001, 1 - seg(s, 0.45, 0.95))); });
    }
    clouds.forEach((c, i) => { c.position.x = c.userData.x + Math.sin(t * 0.5 + i) * 0.3; });
    // Those between the lens and the ball step aside.
    for (const i of isles) { i.g.position.y = i.y + Math.sin(t * 0.8 + i.r) * 0.25; const turn = u * TURNS * Math.PI * 2 + 0.2, away = Math.cos(i.a - turn); i.g.visible = away < 0.45; }
    // The camera winds up with the ball, a little behind it, and lets the last turn run away upward.
    const a = u * TURNS * Math.PI * 2 + 0.2 + 0.08 * Math.sin(t * 0.8), far = keys(t, [[S.climb[0], 19], [w('play', 0), 21], [w('higher', 0), 22], [S.climb[1], 27]], ease.inOutSine), rise = keys(t, [[S.climb[0], 1.8], [w('higher', 0), 2.4], [S.climb[1] - 0.35, -1.5], [S.climb[1] + 0.1, -3]], ease.inOutSine);
    camera.position.set(Math.sin(a) * far, q.y + rise + 1.2, Math.cos(a) * far); camera.position.y += noise1(t * 0.5, 25) * 0.1; camera.lookAt(0, q.y + 2.1 + seg(t, w('higher', 3), S.climb[1]) * 1.4, 0); camera.updateMatrixWorld();
    light.position.set(Math.sin(a + 0.6) * 15, q.y + 14, Math.cos(a + 0.6) * 15); light.target.position.set(0, q.y, 0);
    return { scene, camera, focus: camera.position.distanceTo(hero.position), lens: 0.13, lamps: [lamp], look: { bloom: 0.12, exposure: 1.0, vignette: 0.16 } };
  }
  return { pose };
}

export async function createActFive({ stage, clock }) {
  const { w, p, scenes: S, DURATION } = clock, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.5, 400);
  const T = beats(clock).five;
  scene.add(backdrop('#f3fbf9', '#cdeee7', { middle: 0, soft: 0.9 })); scene.environment = stage.rooms.day; scene.environmentIntensity = 0.32;
  const { light, lamp } = lights(scene, { key: 2.75, at: [-5, 12, 14], fill: 0.62, span: 12, size: 2.6, tint: '#ffffff' });
  const back = shade(new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshPhysicalMaterial({ color: '#e6f4f3', roughness: 0.7 }))); back.position.z = -0.62; scene.add(back);
  const logo = new THREE.Group(); scene.add(logo); const slab = K.tile(M.mint, 0.8); slab.position.z = -0.12; logo.add(slab); const D = K.letterD(); logo.add(D); const dot = K.ball(0.5); logo.add(dot);
  // The gloss that crosses the tile, as on the site while it loads.
  const gloss = new THREE.Mesh(K.plate(6.36, 6.36, 1.7, 0, 0, null).geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { x: { value: -9 } }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float x; varying vec3 p; void main(){ float d = p.x + p.y * 0.4 - x; float g = exp(-d * d * 1.6) * 0.5 + exp(-(d - 1.2) * (d - 1.2) * 18.0) * 0.22; gl_FragColor = vec4(vec3(0.75, 1.0, 0.95) * g, 1.0); }' })); gloss.position.z = 0.9; logo.add(gloss);
  const ripple = swell(3.4); ripple.position.set(K.DOT.x, 0, 0.34); logo.add(ripple);
  const word = [...'dotop'].map(c => { const m = K.letters(c, { size: 2.2, depth: 0.42, bevel: 0.07, weight: 800, material: M.teal }); scene.add(m); return m; });
  { const gap = 0.0; let x = 0; const widths = word.map(m => m.userData.width), all = widths.reduce((a, b) => a + b, 0) + gap * 4; x = -all / 2; word.forEach((m, i) => { m.userData.x = x + widths[i] / 2; x += widths[i] + gap; }); }
  const slot = new THREE.Vector3(K.DOT.x, 0, 0.62), top = new THREE.Vector3(K.DOT.x, K.DOT.top, 0.5);
  const jumps = [{ t0: T.land - 0.42, t1: T.land, from: new THREE.Vector3(K.DOT.x, 11, 0.62), to: slot, h: 0 }, { t0: T.land + 0.05, t1: T.land + 0.42, from: slot, to: slot, h: 0.9 }, { t0: T.jump, t1: T.land2, from: slot, to: top, h: 2.1 }, { t0: T.land2 + 0.03, t1: T.land2 + 0.3, from: top, to: top, h: 0.42 }, { t0: w('show', 0) - 0.12, t1: w('show', 0) + 0.22, from: top, to: top, h: 0.6 }, { t0: w('show', 2) - 0.12, t1: w('show', 2) + 0.26, from: top, to: top, h: 0.75 }, { t0: T.home, t1: T.home + 0.44, from: top, to: slot, h: 1.5 }];
  const cameraAt = keys3([[T.in - 0.1, [-1.7, 1.5, 14.6], [-0.8, 1.15, 0]], [T.letter, [-1.3, 1.2, 15.6], [-0.6, 1.0, 0], 'linear'], [T.jump + 0.1, [1.4, 0.8, 21], [0, 0.6, 0]], [T.name - 0.38, [1.1, 0.9, 21.4], [0, 0.7, 0], 'linear'], [T.name + 0.3, [0, -0.3, 29.4], [0, 0.15, 0]], [DURATION, [0, 0, 27.8], [0, 0.12, 0], 'linear']]);
  function pose(t) {
    const lift = ease.inOutCubic(seg(t, T.name - 0.38, T.name + 0.2)), grow = spring(t, T.letter, { stiffness: 170, damping: 15 });
    logo.position.y = lerp(0, 1.55, lift); const q = hops(t, jumps); dot.position.copy(q.position); squash(dot, q, 1); if (t >= T.jump && t < T.land2) dot.position.z += Math.sin(seg(t, T.jump, T.land2) * Math.PI) * 0.9; if (t >= T.home && t < T.home + 0.44) dot.position.z += Math.sin(seg(t, T.home, T.home + 0.44) * Math.PI) * 0.9;
    D.visible = grow > 0.01; D.position.z = lerp(-0.2, 0.54, grow); D.scale.set(1, 1, Math.max(0.05, grow));
    const press = 0.035 * (Math.exp(-(((t - T.land - 0.03) / 0.06) ** 2)) + Math.exp(-(((t - T.land2 - 0.03) / 0.06) ** 2)) + Math.exp(-(((t - T.home - 0.47) / 0.06) ** 2))); logo.scale.setScalar((1 - press) * lerp(1, 0.82, lift));
    ripple.userData.set(seg(t, T.land + 0.02, T.land + 0.85));
    word.forEach((m, i) => { const k = spring(t, T.name + i * 0.055, { stiffness: 210, damping: 14 }); m.visible = k > 0.01; m.position.set(m.userData.x, lerp(-9.5, -2.75, k), 0.1); m.rotation.set((1 - k) * 1.2, 0, 0); });
    gloss.material.uniforms.x.value = lerp(-6.5, 7, ease.inOutSine(Math.max(seg(t, T.name + 0.25, T.name + 1.25), 0))) + (t > T.home + 0.35 ? lerp(-13.5, 0, seg(t, T.home + 0.35, T.home + 1.1)) : 0); gloss.visible = true;
    const c = cameraAt(t); camera.position.set(...c.p); camera.position.x += noise1(t * 0.45, 31) * 0.12; camera.position.y += noise1(t * 0.4, 32) * 0.1; camera.lookAt(...c.l); camera.updateMatrixWorld();
    return { scene, camera, focus: camera.position.distanceTo(new THREE.Vector3(-0.5, 0.6, 0.6)), lens: 0.1, lamps: [lamp], look: { bloom: 0.1, exposure: 1.0, vignette: 0.14 } };
  }
  return { pose, T };
}
