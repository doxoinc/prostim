// The AI's workshop: dark steel and platinum. A star reads the code line by line, finds the broken one, turns it over,
// packs everything into an update — and it turns out to have been a phone all along; the computer may go.
import { THREE, materials as M, COLORS as C, backdrop, lights, shade } from './world.js';
import * as K from './models.js';
import { picture } from './kit.js';
import { keys3 } from './act1.js';
import { beats } from './beats.js';
import { clamp, lerp, seg, ease, spring, rng, noise1 } from '../promo/engine.js';

export async function createActTwo({ stage, clock, assets }) {
  const { w, p, scenes: S } = clock, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.5, 400);
  const T = beats(clock).two;
  scene.add(backdrop('#232b36', '#080a0d', { middle: 0.15, soft: 0.7 })); scene.environment = stage.rooms.steel; scene.environmentIntensity = 0.85;
  const { light, lamp } = lights(scene, { key: 2.1, at: [6, 13, 12], sky: '#cdd9ea', ground: '#1c4a43', fill: 0.35, span: 11, size: 2.4, tint: '#eef3ff' });
  const glow = new THREE.PointLight('#8fe5d9', 0, 16, 1.5); scene.add(glow);

  /* bands of brushed steel far behind, with the brand's light in one of them */
  const curve = pts => new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)));
  const front = () => new THREE.Vector3(0, 0.35, 1), bands = [
    K.band(curve([[-14, -5, -12], [-6, -1, -11], [0, 1.8, -10], [5, 7, -11], [13, 9, -13]]), { width: 3.4, thick: 0.24, up: front, material: M.steel }),
    K.band(curve([[-13, 9, -9], [-5, 7.4, -8.5], [1, 9.2, -8], [6, 13, -9], [12, 14, -10]]), { width: 1.7, thick: 0.18, up: front, material: M.platinum }),
    K.band(curve([[-12, -9, -7], [-4, -7.6, -6.4], [2, -8.4, -6], [7, -5.2, -6.5], [13, -4, -8]]), { width: 1.2, thick: 0.16, up: front, material: M.mint })];
  bands.forEach(b => { b.castShadow = false; scene.add(b); });

  /* the star */
  const star = new THREE.Group(); scene.add(star);
  star.add(K.spark(4.3, 1.5, M.platinum));
  const small = [[1.5, 1.05, 0.62], [-1.4, -1.0, 0.44]].map(([x, y, s]) => { const m = K.spark(s * 2.4, s * 0.8, M.platinum); m.position.set(x, y, 0.1); star.add(m); return m; });

  /* the code: bars for the lines, a real line where the bug is */
  const code = new THREE.Group(); scene.add(code);
  const tone = { k: M.mint, a: M.silver, b: M.slate, c: M.graphite, w: M.porcelain };
  const LINES = [[0, 'k1.3 a2.1'], [0.6, 'b1.7 a0.9 k0.8'], [0.6, 'a2.5 b1.1'], [1.2, 'k0.9 b1.5 a1.2'], [1.2, 'bug'], [1.2, 'a1.8 k1.1'], [0.6, 'b1.1 a2.2 b0.7'], [0.6, 'k1.5 a1.3'], [0, 'b2.6'], [0, 'k0.8 b1.2 a1.8']];
  const bars = [], ROW = 0.74, TOP = 3.1, random = rng(21);
  LINES.forEach(([indent, text], row) => {
    const number = K.decal(String(38 + row), { size: 0.36, weight: 500, color: '#7d8a9c', font: '"JetBrains Mono", monospace' }); number.position.set(-3.55, TOP - row * ROW, 0.1); code.add(number); bars.push({ number, row });
    if (text === 'bug') return; let x = -2.95 + indent;
    for (const word of text.split(' ')) { const length = Number(word.slice(1)), b = K.box(length, 0.4, 0.3, 0.14, tone[word[0]], 4); b.position.set(x + length / 2, TOP - row * ROW, 0); code.add(b); bars.push({ b, row, home: b.position.clone(), length }); x += length + 0.2; }
  });
  const slab = new THREE.Group(); slab.position.set(0.25, TOP - 4 * ROW, 0.1); code.add(slab);
  const mono = '"JetBrains Mono", monospace', bad = new THREE.MeshPhysicalMaterial({ color: '#a51f2b', roughness: 0.35, clearcoat: 0.7, emissive: '#ff2f40', emissiveIntensity: 0 }), good = new THREE.MeshPhysicalMaterial({ color: '#2e9c8b', roughness: 0.35, clearcoat: 0.7, emissive: '#39c9b2', emissiveIntensity: 0.12 });
  { const a = K.plate(6.5, 0.92, 0.3, 0.17, 0.05, bad); a.position.z = 0.09; slab.add(a); const b = K.plate(6.5, 0.92, 0.3, 0.17, 0.05, good); b.position.z = -0.09; slab.add(b);
    const one = K.decal('− island.body.remove()', { size: 0.42, weight: 700, font: mono, color: '#ffe9ea' }); one.position.z = 0.182; slab.add(one);
    const two = K.decal('+ island.body.hold(ball)', { size: 0.42, weight: 700, font: mono, color: '#ffffff' }); two.position.z = -0.182; two.rotation.x = Math.PI; slab.add(two); }
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color('#9ff5e8').multiplyScalar(5), transparent: true, depthWrite: false })); scene.add(scan);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float k; varying vec2 v; void main(){ float side = smoothstep(0.0, 0.12, v.x) * smoothstep(1.0, 0.88, v.x); gl_FragColor = vec4(vec3(0.35, 0.9, 0.8) * pow(1.0 - v.y, 2.4) * side * k, 1.0); }' })); scene.add(sheet);

  /* the update */
  const cube = updateCube(); scene.add(cube);
  const slots = []; for (let z = 0; z < 3; z += 1) for (let y = 0; y < 3; y += 1) for (let x = 0; x < 3; x += 1) slots.push(new THREE.Vector3((x - 1) * 0.66, (y - 1) * 0.66, (z - 1) * 0.66));

  /* the phone and the laptop */
  const screen = picture(assets.shots.task, assets.shots.done), phone = K.phone({ screen: screen.material, back: '#aab6c4', frame: M.platinum }); scene.add(phone);
  const editor = document.createElement('canvas'); editor.width = 1360; editor.height = 850; { const g = editor.getContext('2d'); g.fillStyle = '#12161c'; g.fillRect(0, 0, 1360, 850); g.fillStyle = '#1b212a'; g.fillRect(0, 0, 260, 850); g.fillRect(0, 0, 1360, 54); ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(34 + i * 30, 27, 9, 0, 7); g.fill(); }); const r = rng(3); for (let i = 0; i < 22; i += 1) { let x = 310 + Math.floor(r() * 4) * 38; for (let n = 0; n < 2 + r() * 3; n += 1) { const l = 60 + r() * 190; g.fillStyle = ['#5fcdbc', '#8b98a8', '#cfd8e3', '#56657a'][Math.floor(r() * 4)]; g.beginPath(); g.roundRect(x, 92 + i * 34, l, 13, 6); g.fill(); x += l + 18; } } for (let i = 0; i < 14; i += 1) { g.fillStyle = '#39434f'; g.beginPath(); g.roundRect(28, 92 + i * 36, 90 + r() * 120, 12, 6); g.fill(); } }
  const glass = new THREE.CanvasTexture(editor); glass.colorSpace = THREE.SRGBColorSpace; const laptop = K.laptop(new THREE.MeshBasicMaterial({ map: glass, color: new THREE.Color(1.5, 1.5, 1.5) })); laptop.scale.setScalar(1.3); scene.add(laptop);

  const cameraAt = keys3([[T.in - 0.1, [0, 0.8, 9], [0, 0.4, 0]], [T.in + 0.55, [0.6, 1.0, 23.5], [0, 1.6, 0]], [w('finds', 0) - 0.2, [1.6, 1.4, 22.4], [0, 1.5, 0], 'linear'], [T.found + 0.1, [2.4, 0.9, 21.2], [0.1, 1.3, 0]], [T.pack - 0.05, [1.9, 0.7, 20.4], [0.1, 1.3, 0], 'linear'], [T.cube + 0.3, [-1.6, 2.6, 19.5], [0, 1.9, 0]], [T.phone, [-1.2, 2.4, 19.8], [0, 1.9, 0], 'linear'], [T.inside + 0.3, [0, 2.4, 28.6], [0, 2.4, 0]], [T.laptop + 0.5, [0.4, 2.6, 29.4], [0, 2.4, 0]], [S.ai[1] + 0.2, [0, 2.4, 27.6], [0, 2.3, 0]]]);

  function pose(t) {
    const found = spring(t, T.found + 0.1, { stiffness: 200, damping: 15 }), born = spring(t, T.in + 0.05, { stiffness: 120, damping: 14 }), packed = ease.inOutCubic(seg(t, T.pack, T.cube)), gone = ease.inBack(seg(t, T.inside - 0.28, T.inside + 0.1), 1.2), up = spring(t, T.phone, { stiffness: 78, damping: 14 });
    // The star comes in turning, then reads the code riding its own ray, then shines behind what it has packed.
    const line = lerp(TOP + 0.9, TOP - 4 * ROW, ease.inOutQuad(seg(t, ...T.scan)));
    const aside = ease.inOutCubic(seg(t, w('ai', 1) - 0.08, w('ai', 2) + 0.2)), over = ease.inOutCubic(seg(t, T.pack, T.pack + 0.6));
    star.position.set(lerp(lerp(0, 2.35, aside), 0, over), lerp(lerp(1.0, line + 1.5 * found, aside), 1.3, over) + Math.sin(t * 1.7) * 0.09, lerp(lerp(0, 1.7, aside), -1.5, over)); star.rotation.set(Math.sin(t * 0.9) * 0.12, (1 - ease.outCubic(seg(t, T.in, T.in + 1.3))) * 7 + Math.sin(t * 1.3) * 0.32, 0.06 * Math.sin(t * 1.1)); star.scale.setScalar(Math.max(0.001, born * lerp(lerp(1.18, 0.42, aside), 1.15, over) * (1 - ease.inCubic(seg(t, T.inside - 0.3, T.inside + 0.05))))); small.forEach((m, i) => { m.scale.setScalar(0.85 + 0.2 * Math.sin(t * 4 + i * 2.4)); });
    glow.position.copy(star.position).add(new THREE.Vector3(0, 0, 2.4)); glow.intensity = 14 * born * (1 - gone);

    const scanning = seg(t, T.scan[0], T.scan[0] + 0.12) * (1 - seg(t, T.found + 0.02, T.found + 0.2));
    const hit = spring(t, T.found, { stiffness: 260, damping: 13 }), turn = spring(t, T.fix, { stiffness: 150, damping: 14 });
    code.rotation.set(-0.05, lerp(-0.34, 0.12, seg(t, w('finds', 0), T.pack)), 0); code.position.set(0, 0.1, 0); code.visible = packed < 1 || t < T.cube + 0.05;
    for (const { b, number, row, home, length } of bars) {
      const k = spring(t, w('ai', 1) - 0.3 + row * 0.055, { stiffness: 170, damping: 17 }), near = Math.exp(-(((TOP - row * ROW - line) / 0.42) ** 2)) * scanning;
      if (number) { number.material.opacity = k * (1 - packed) * (row === 4 ? 1 : 0.75); number.scale.setScalar(1); continue; }
      const i = bars.filter(q => q.b).findIndex(q => q.b === b), slot = slots[i % slots.length], late = ease.inOutCubic(seg(t, T.pack + (i % 9) * 0.022, T.cube - 0.12 + (i % 9) * 0.012));
      const back = -0.7 * hit * (1 - packed);
      b.position.set(lerp(home.x - (1 - k) * 5, slot.x, late), lerp(home.y, slot.y + 1.3, late) + Math.sin(late * Math.PI) * (0.6 + (i % 5) * 0.28), lerp(back + near * 0.28, slot.z, late) + Math.sin(late * Math.PI) * 2.2);
      b.rotation.set(late * Math.PI * (1 + (i % 2)), late * Math.PI * 2, late * Math.PI); b.scale.set(lerp(Math.max(0.001, Math.min(1.05, k)), 0.6 / length, late), lerp(1, 1.5, late), lerp(1, 2, late)); b.visible = k > 0.01 && t < T.cube + 0.06;
    }
    const shown = spring(t, w('ai', 1) - 0.3 + 4 * 0.055, { stiffness: 170, damping: 17 }), away = ease.inCubic(seg(t, T.pack + 0.05, T.cube - 0.06));
    slab.visible = shown > 0.01 && away < 1; slab.position.set(lerp(-0.1 - (1 - shown) * 5, 0, away), lerp(TOP - 4 * ROW, 1.3, away), 0.1 + hit * 1.5 * (1 - away)); slab.scale.setScalar(Math.max(0.001, lerp(0.76, 0.8, hit) * (1 - away * 0.9))); slab.rotation.x = -turn * Math.PI + away * 2;
    slab.position.x += Math.sin(t * 60) * 0.05 * Math.exp(-Math.max(0, t - T.found) * 9) * (t > T.found ? 1 : 0);
    const alert = clamp(hit) * (1 - seg(t, T.fix, T.fix + 0.2)); bad.emissiveIntensity = 0.05 + 0.4 * alert * (0.75 + 0.25 * Math.sin(t * 12)); bad.color.set('#4a5563').lerp(new THREE.Color('#a51f2b'), clamp(hit * 1.4)); good.emissiveIntensity = 0.1 + 0.5 * Math.exp(-Math.max(0, t - T.fix - 0.2) * 4) * (t > T.fix ? 1 : 0);
    scan.visible = sheet.visible = scanning > 0.01; scan.position.set(0, line, 0.75); scan.material.opacity = scanning; scan.rotation.y = sheet.rotation.y = code.rotation.y; sheet.position.set(0, line + 0.8, 0.74); sheet.material.uniforms.k.value = 0.5 * scanning;

    const k = spring(t, T.cube - 0.06, { stiffness: 280, damping: 13 }), drop = ease.inOutCubic(seg(t, T.inside - 0.42, T.inside + 0.08));
    cube.visible = k > 0.01 && gone < 1; cube.position.set(0, lerp(1.3, 0.6, drop) + Math.sin(t * 1.8) * 0.07 * (1 - drop), lerp(0, 0.4, drop)); cube.scale.setScalar(Math.max(0.001, lerp(0.7, 1, k) * (1 - clamp(gone)))); cube.rotation.set(0.32 - 0.1 * drop, -0.6 + (t - T.cube) * 0.7 + drop * 2.2, 0);

    phone.visible = up > 0.001; phone.position.set(0, lerp(-17, 0.2, up), -1.6 + 1.6 * seg(t, T.inside - 0.3, T.inside + 0.3)); phone.rotation.set(-0.05, lerp(1.1, 0, up) + Math.sin(t * 1.2) * 0.1 - 0.05, 0); const beside = ease.inOutCubic(seg(t, T.laptop - 0.3, T.laptop + 0.35)) * (1 - ease.inOutCubic(seg(t, T.shut + 0.42, T.shut + 0.95))); phone.position.x = 1.7 * beside; phone.position.z += 1.2 * beside; phone.rotation.y -= 0.22 * beside;
    phone.scale.setScalar((1 - 0.12 * beside) * (1 + 0.03 * Math.exp(-(((t - T.inside - 0.1) / 0.09) ** 2))));
    screen.uniforms.mixed.value = ease.inOutCubic(seg(t, T.inside + 0.02, T.inside + 0.22)); screen.uniforms.dim.value = lerp(1, 1.3, up) + 0.8 * Math.exp(-(((t - T.inside - 0.08) / 0.1) ** 2));

    const come = spring(t, T.laptop - 0.3, { stiffness: 90, damping: 15 }), shut = ease.inQuad(seg(t, T.shut, T.shut + 0.26)), fall = Math.max(0, t - T.shut - 0.34);
    laptop.visible = come > 0.002; laptop.position.set(lerp(-14, -1.25, come) + fall * 0.6, 0.1 - 17 * fall * fall, -3.4 - fall * 3); laptop.rotation.set(0.12 + fall * 1.1, 0.2 * (1 - come) + 0.3, -fall * 1.5); laptop.userData.hinge.rotation.x = lerp(-0.2, Math.PI / 2, shut);
    laptop.position.y -= 0.12 * Math.exp(-(((t - T.shut - 0.29) / 0.05) ** 2));

    const c = cameraAt(t); camera.position.set(...c.p); camera.position.x += noise1(t * 0.5, 4) * 0.12; camera.position.y += noise1(t * 0.4, 5) * 0.1; camera.lookAt(...c.l); camera.updateMatrixWorld();
    return { scene, camera, focus: camera.position.distanceTo(new THREE.Vector3(0, 1, t < T.phone ? 0.8 : 0.4)), lens: 0.16, lamps: [lamp], look: { bloom: 0.34, exposure: 1.12, vignette: 0.42 } };
  }
  return { pose, T };
}

// The update as a thing: a rounded cube with a band round it, its number and a tick.
export function updateCube() {
  const g = new THREE.Group(); g.add(K.box(2.1, 2.1, 2.1, 0.36, M.mint, 8));
  for (const [rx, ry] of [[0, 0], [0, Math.PI / 2], [0, Math.PI], [0, -Math.PI / 2]]) {
    const side = new THREE.Group(); side.rotation.set(rx, ry, 0); const pad = K.plate(1.5, 1.5, 0.34, 0.1, 0.03, M.porcelain); pad.position.z = 1.05; side.add(pad);
    if (ry === 0 || ry === Math.PI) { const n = K.decal('1.1', { size: 0.86, weight: 850, color: '#0b4a40', spacing: -0.05 }); n.position.set(0.02, 0, 1.108); side.add(n); } else { const c = K.icon('check', { size: 1.1, depth: 0.12, bevel: 0.03, material: M.mintDeep }); c.position.z = 1.12; side.add(c); }
    g.add(side);
  }
  const lid = K.plate(1.5, 1.5, 0.34, 0.1, 0.03, M.porcelain); lid.rotation.x = -Math.PI / 2; lid.position.y = 1.05; g.add(lid); const s = K.icon('arrow', { size: 1.0, depth: 0.12, bevel: 0.03, material: M.mintDeep }); s.rotation.x = -Math.PI / 2; s.position.y = 1.12; g.add(s);
  return g;
}
