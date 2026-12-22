// Day again. The update flies out to everybody's phones, they turn over one after another to the new version, and the
// one who found the bug gets their spark.
import { THREE, materials as M, COLORS as C, backdrop, lights, shade } from './world.js';
import * as K from './models.js';
import { swell } from './kit.js';
import { updateCube } from './act2.js';
import { keys3 } from './act1.js';
import { beats } from './beats.js';
import { clamp, lerp, seg, ease, spring, rng, noise1 } from '../promo/engine.js';

// The person who helped: a round head like the logo's dot, a body and two hands.
export function person(shirt = M.mint) {
  const g = new THREE.Group(), body = shade(new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 0.62, 16, 48), shirt)); body.position.y = 0.92; g.add(body);
  const head = K.ball(0.56, M.porcelain); head.position.y = 2.2; g.add(head);
  for (const x of [-0.19, 0.19]) { const eye = K.ball(0.062, M.black); eye.position.set(x, 0.05, 0.525); eye.scale.set(1, 1.35, 0.6); head.add(eye); }
  const hands = [-1, 1].map(side => { const h = K.ball(0.21, M.porcelain); h.userData.side = side; g.add(h); return h; });
  const feet = [-1, 1].map(side => { const f = K.ball(0.25, M.teal); f.position.set(side * 0.3, 0.14, 0.12); f.scale.set(1, 0.62, 1.25); g.add(f); return f; });
  g.userData = { body, head, hands, feet }; return g;
}

export async function createActThree({ stage, clock, assets }) {
  const { w, p, scenes: S } = clock, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.5, 400);
  const T = beats(clock).three;
  scene.add(backdrop('#eefaf7', '#bfe9e1')); scene.fog = new THREE.Fog('#d6f1eb', 40, 120); scene.environment = stage.rooms.day; scene.environmentIntensity = 0.32;
  const { light, lamp } = lights(scene, { key: 2.1, at: [8, 16, 18], fill: 0.5, span: 17, size: 2.8 });

  /* everybody's phones: one side has the broken game, the other the mended one */
  const face = (picture, version, fresh) => {
    const c = document.createElement('canvas'); c.width = 472; c.height = 1032; const g = c.getContext('2d');
    g.filter = fresh ? 'none' : 'grayscale(.85) brightness(.62)'; const h = 1032, wide = h * picture.width / picture.height; g.drawImage(picture, (472 - wide) / 2, 0, wide, h); g.filter = 'none';
    const shade = g.createLinearGradient(0, 560, 0, 1032); shade.addColorStop(0, 'rgba(4,20,17,0)'); shade.addColorStop(1, fresh ? 'rgba(4,33,28,.72)' : 'rgba(8,10,10,.86)'); g.fillStyle = shade; g.fillRect(0, 0, 472, 1032);
    g.fillStyle = fresh ? '#5fcdbc' : '#59646a'; g.beginPath(); g.roundRect(40, 850, 392, 116, 58); g.fill(); g.fillStyle = fresh ? '#04211c' : '#cfd6d9'; g.font = '750 54px Inter'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(fresh ? 'Играть' : 'Сломано', 236, 909);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 74px Inter'; g.letterSpacing = '-3px'; g.fillText('Острова', 40, 778); g.font = '650 40px Inter'; g.letterSpacing = '0px'; g.fillStyle = fresh ? '#a9f2e6' : '#9aa5a9'; g.fillText(`версия ${version}`, 42, 700);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return new THREE.MeshBasicMaterial({ map: t });
  };
  const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const old = face(await picture('assets/bug-game.jpg'), '1.0', false), fresh = face(await picture('assets/cover-game.jpg'), '1.1', true);
  const P = K.PHONE, body = K.plate(P.w, P.h, P.r, 0.5, 0.13, M.metal).geometry, front = K.plate(P.sw, P.sh, P.sr, 0, 0, null).geometry, dark = K.plate(P.w - 0.1, P.h - 0.1, P.r - 0.05, 0.02, 0.008, M.black).geometry;
  { const uv = front.attributes.uv, pos = front.attributes.position; for (let i = 0; i < uv.count; i += 1) uv.setXY(i, pos.getX(i) / P.sw + 0.5, pos.getY(i) / P.sh + 0.5); }
  const wall = new THREE.Group(); scene.add(wall); const phones = [], random = rng(9), tick = K.icon('check', { size: 1.5, depth: 0.3, bevel: 0.08, material: M.porcelain }).geometry, coinShape = new THREE.CylinderGeometry(1.05, 1.05, 0.34, 48);
  for (let row = -2; row <= 2; row += 1) for (let col = -3; col <= 3; col += 1) {
    const g = new THREE.Group(), turn = new THREE.Group(); g.add(turn); turn.add(new THREE.Mesh(body, M.metal));
    for (const [side, material] of [[1, old], [-1, fresh]]) { const f = new THREE.Group(); f.rotation.y = side > 0 ? 0 : Math.PI; const d = new THREE.Mesh(dark, M.black); d.position.z = 0.246; const s = new THREE.Mesh(front, material); s.position.z = 0.268; f.add(d, s); turn.add(f); }
    const badge = new THREE.Group(), disc = new THREE.Mesh(coinShape, M.mintDeep); disc.rotation.x = Math.PI / 2; const mark = new THREE.Mesh(tick, M.porcelain); mark.position.z = 0.26; mark.scale.setScalar(0.86); badge.add(disc, mark); badge.position.set(P.w / 2 - 0.35, P.h / 2 - 0.35, 0.55); g.add(badge);
    const angle = col * 0.105, x = Math.sin(angle) * 58, z = -(1 - Math.cos(angle)) * 58, y = row * 12.4 + (col % 2 ? 3.4 : 0); g.position.set(x, y, z); g.rotation.y = -angle * 0.9; shade(g); wall.add(g);
    phones.push({ g, turn, badge, far: Math.hypot(x * 0.8, y * 0.55), r: random(), home: g.position.clone() });
  }

  /* the update, and what it bursts into */
  const cube = updateCube(); scene.add(cube);
  const bits = phones.map((phone, i) => { const b = K.box(0.72, 0.72, 0.72, 0.15, i % 3 ? M.mint : M.porcelain, 4); scene.add(b); return { b, phone, side: (random() - 0.5) * 7, spin: random() * 9 }; });
  const ring = swell(22); scene.add(ring);

  /* the one who helped, on a stand below */
  const stand = new THREE.Group(); stand.position.set(0, -46, 14); scene.add(stand);
  const step = (r, h, y, m) => { const s = shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.04, h, 96), m)); s.position.y = y; stand.add(s); return s; };
  step(3.3, 0.5, -0.75, M.mint); step(2.55, 0.5, -0.25, M.porcelain); step(1.7, 0.02, 0.01, M.mintLight);
  const floor = shade(new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 0.2, 96), new THREE.MeshPhysicalMaterial({ color: '#d5efe9', roughness: 0.6 }))); floor.position.y = -1.1; stand.add(floor);
  const hero = person(); stand.add(hero); const friends = [person(M.mintLight), person(M.porcelainSoft)]; friends.forEach((f, i) => { f.position.set(i ? 2.95 : -2.95, -1, i ? -4.4 : -3.6); f.rotation.y = i ? -0.4 : 0.4; f.scale.setScalar(0.92); stand.add(f); });
  const name = K.letters('@mira', { size: 0.5, weight: 750, depth: 0.14, bevel: 0.025, material: M.teal }); name.position.set(0, -0.2, 2.66); name.rotation.x = -0.05; stand.add(name);
  const prize = K.spark(3.0, 1.0, M.gold); stand.add(prize); const plus = K.letters('+50', { size: 1.15, depth: 0.3, bevel: 0.05, material: M.gold }); stand.add(plus);
  const rays = Array.from({ length: 34 }, () => { const s = K.spark(0.34 + random() * 0.36, 0.14, random() > 0.35 ? M.gold : M.goldLight); stand.add(s); const a = random() * Math.PI * 2, u = 2.4 + random() * 4.4; return { s, v: new THREE.Vector3(Math.cos(a) * u * 0.62, 3.5 + random() * 5.5, Math.sin(a) * u * 0.6 + 0.8), spin: random() * 8 - 4, late: random() * 0.1 }; });

  const L = -46, cameraAt = keys3([[T.in - 0.1, [0.6, 1.9, 20], [0, 1.5, 0]], [T.leap, [0.3, 1.7, 20.8], [0, 1.6, 0], 'linear'], [T.burst + 0.05, [0, 1.0, 26], [0, 1.9, 0]], [T.wave + 1.0, [-2.6, 1.5, 58], [0, 2.4, 0]], [T.down, [-1.8, 1.2, 56], [0, 2.2, 0], 'linear'], [T.down + 0.85, [1.9, L + 4.9, 38.5], [0, L + 3.9, 14]], [T.spark - 0.1, [1.2, L + 4.7, 37.6], [0, L + 3.9, 14], 'linear'], [S.ship[1] + 0.2, [-1.1, L + 4.5, 36], [0, L + 4.0, 14], 'linear']]);

  function pose(t) {
    const leap = seg(t, T.leap, T.burst), out = t - T.burst;
    cube.visible = out < 0.03; const squeeze = -0.26 * Math.exp(-(((t - T.leap + 0.04) / 0.07) ** 2));
    cube.position.set(0, 0.2 + Math.sin(leap * Math.PI) * 2.5, lerp(4.6, 3.0, leap)); cube.rotation.set(0.34 + leap * 3.2, -0.5 + (t - T.in) * 0.8 + leap * 4.4, 0); const s = spring(t, T.in - 0.12, { stiffness: 200, damping: 14 }) * lerp(1, 1.25, leap); cube.scale.set(s * (1 - squeeze * 0.6), s * (1 + squeeze), s * (1 - squeeze * 0.6));
    for (const { b, phone, side, spin } of bits) { const k = ease.inOutQuad(seg(out, 0, 0.42 + phone.far * 0.017)); b.visible = out > 0 && k < 1; b.position.set(lerp(0, phone.home.x, k) + Math.sin(k * Math.PI) * side, lerp(0.2, phone.home.y, k) + Math.sin(k * Math.PI) * 2.5, lerp(3, phone.home.z + 0.5, k) + Math.sin(k * Math.PI) * 9); b.rotation.set(spin * k, spin * k * 1.3, 0); b.scale.setScalar(Math.max(0.001, lerp(1.1, 0.9, k))); }
    ring.userData.set(seg(out, 0, 0.75)); ring.position.set(0, 0.4, 3);
    const low = seg(t, T.down + 0.5, T.down + 0.9); wall.visible = low < 1;
    for (const { g, turn, badge, far, r, home } of phones) {
      const at = T.wave + far * 0.026 + r * 0.05, k = spring(t, at, { stiffness: 90, damping: 11.5 }), came = spring(t, T.in - 0.35 + far * 0.012, { stiffness: 80, damping: 14 });
      turn.rotation.y = k * Math.PI + Math.sin(t * 1.1 + r * 6) * 0.05; g.position.set(home.x, home.y + Math.sin(t * 0.9 + r * 6) * 0.22, home.z - (1 - came) * 26 + Math.sin(clamp(k) * Math.PI) * 2.6); badge.scale.setScalar(Math.max(0.001, spring(t, at + 0.26, { stiffness: 300, damping: 13 })));
    }

    const got = Math.max(0, t - T.spark), joy = t > T.spark ? Math.abs(Math.sin(got * 6.2)) * Math.exp(-got * 1.1) : 0, look = ease.inOutCubic(seg(t, w('helper', 1), T.spark - 0.1)), dent = -0.18 * Math.exp(-(((t - T.spark - 0.04) / 0.07) ** 2));
    stand.visible = t > T.down - 0.2; hero.position.y = joy * 0.75; hero.scale.set(1 - dent * 0.5, 1 + dent, 1 - dent * 0.5); hero.userData.head.rotation.x = -0.35 * look + 0.1 * joy; hero.userData.head.position.y = 2.2 + 0.05 * Math.sin(t * 5);
    hero.userData.hands.forEach(h => { const side = h.userData.side; h.position.set(side * lerp(0.86, 0.98, look), lerp(0.85, 2.95, look) + 0.12 * Math.sin(t * 9 + side), 0.18); });
    friends.forEach((f, i) => { const jump = t > T.spark ? Math.abs(Math.sin((got - i * 0.12) * 5.4)) * 0.6 * Math.exp(-got * 0.6) : 0; f.position.y = -1 + jump; f.userData.hands.forEach(h => { h.position.set(h.userData.side * 0.92, 0.9 + (t > T.spark ? 1.5 * ease.outCubic(seg(got, 0.05, 0.3)) + 0.15 * Math.sin(t * 16 + h.userData.side * 2) : 0), 0.12); }); });
    const come = ease.inQuad(seg(t, T.spark - 0.5, T.spark)); prize.visible = t > T.spark - 0.5; prize.position.set(0, lerp(15, 4.15, come) + (t > T.spark ? 0.28 * Math.sin(got * 9) * Math.exp(-got * 2.2) + joy * 0.7 : 0), 0.35); prize.rotation.set(0, (1 - come) * 6 + (t > T.spark ? 0.6 * Math.sin(got * 2.6) : 0), 0); prize.scale.setScalar(1 + 0.3 * Math.exp(-got * 7) * (t > T.spark ? 1 : 0));
    const k = spring(t, T.spark + 0.16, { stiffness: 230, damping: 12 }); plus.visible = k > 0.01; plus.position.set(1.72, 3.05 + 0.08 * Math.sin(t * 2.6), 0.9); plus.rotation.set(0, -0.12 + 0.1 * Math.sin(t * 2), 0.07); plus.scale.setScalar(Math.max(0.001, k * 0.8));
    for (const { s: r, v, spin, late } of rays) { const a = got - late; r.visible = t > T.spark && a > 0 && a < 1.9; r.position.set(v.x * a, 3.9 + v.y * a - 5.2 * a * a, 0.3 + v.z * a); r.rotation.set(spin * a, spin * a * 1.4, spin * a); r.scale.setScalar(Math.max(0.001, 1 - seg(a, 1.1, 1.9))); }

    light.target.position.set(0, low > 0 ? L + 2 : 0, low > 0 ? 14 : 0); light.position.set(8, (low > 0 ? L : 0) + 16, low > 0 ? 28 : 18); Object.assign(light.shadow.camera, low > 0 ? { left: -9, right: 9, top: 9, bottom: -9 } : { left: -22, right: 22, top: 22, bottom: -22 }); light.shadow.camera.updateProjectionMatrix();
    const c = cameraAt(t); camera.position.set(...c.p); camera.position.x += noise1(t * 0.5, 14) * 0.14; camera.position.y += noise1(t * 0.4, 15) * 0.1; camera.lookAt(...c.l); camera.updateMatrixWorld();
    const sharp = t < T.down + 0.4 ? new THREE.Vector3(0, 0.6, t < T.burst ? 4 : 0) : new THREE.Vector3(0, L + 3, 14.4);
    return { scene, camera, focus: camera.position.distanceTo(sharp), lens: t < T.down ? 0.2 : 0.3, lamps: [lamp], look: { bloom: 0.12, exposure: 1.0, vignette: 0.16 } };
  }
  return { pose, T };
}
