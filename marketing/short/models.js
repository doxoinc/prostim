// Everything in the film is modelled here by code: the logo, the phone, the laptop, the little game, letters and icons.
import { THREE, materials as M, COLORS as C, shade } from './world.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ---------- from a drawing to a solid ---------- */
// Draws in a canvas, walks round what was painted (marching squares) and returns shapes with their holes, so letters of
// any alphabet and icons drawn with a thick pen become solid things. 1 unit = `unit` pixels, the middle at 0, 0.
function contours(draw, w, h, unit) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round';
  draw(g, w, h);
  const data = g.getImageData(0, 0, w, h).data;
  const a = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(y * w + x) * 4 + 3] / 255);
  const next = new Map(), link = (p, q) => next.set(p[2], { p, q });
  for (let y = -1; y < h; y += 1) for (let x = -1; x < w; x += 1) {
    const tl = a(x, y), tr = a(x + 1, y), br = a(x + 1, y + 1), bl = a(x, y + 1);
    const code = (tl > 0.5 ? 8 : 0) | (tr > 0.5 ? 4 : 0) | (br > 0.5 ? 2 : 0) | (bl > 0.5 ? 1 : 0);
    if (!code || code === 15) continue;
    // A point is known by the side of the square it lies on, so the ends of two pieces always meet.
    const k = (p, q) => (0.5 - p) / (q - p), n = (i, j, side) => ((j + 2) * (w + 4) + i + 2) * 2 + side;
    const T = () => [x + k(tl, tr), y, n(x, y, 0)], R = () => [x + 1, y + k(tr, br), n(x + 1, y, 1)], B = () => [x + k(bl, br), y + 1, n(x, y + 1, 0)], L = () => [x, y + k(tl, bl), n(x, y, 1)];
    // Paint stays on one side of the way.
    ({ 1: () => link(B(), L()), 2: () => link(R(), B()), 3: () => link(R(), L()), 4: () => link(T(), R()), 5: () => { link(T(), L()); link(B(), R()); }, 6: () => link(T(), B()), 7: () => link(T(), L()), 8: () => link(L(), T()), 9: () => link(B(), T()), 10: () => { link(L(), B()); link(R(), T()); }, 11: () => link(R(), T()), 12: () => link(L(), R()), 13: () => link(B(), R()), 14: () => link(L(), B()) })[code]();
  }
  const loops = [];
  while (next.size) {
    const [first, start] = next.entries().next().value;
    const loop = []; let step = start, at = first;
    while (step) { next.delete(at); loop.push(step.p); at = step.q[2]; step = next.get(at); }
    if (loop.length > 8) loops.push(loop);
  }
  const area = loop => loop.reduce((s, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]; return s + x * v - u * y; }, 0) / 2;
  // Fewer points where the line is straight.
  const slim = loop => {
    const keep = new Uint8Array(loop.length); const run = (i, j) => { let far = 0, at = -1; const [x1, y1] = loop[i], [x2, y2] = loop[j % loop.length]; const l = Math.hypot(x2 - x1, y2 - y1) || 1e-9; for (let n = i + 1; n < j; n += 1) { const [x, y] = loop[n]; const d = l < 1e-6 ? Math.hypot(x - x1, y - y1) : Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / l; if (d > far) { far = d; at = n; } } if (far > 0.16) { keep[at] = 1; run(i, at); run(at, j); } };
    const half = Math.floor(loop.length / 2); keep[0] = keep[half] = 1; run(0, half); run(half, loop.length);
    return loop.filter((_, i) => keep[i]);
  };
  const flat = loops.map(loop => ({ area: area(loop), points: slim(loop).map(([x, y]) => new THREE.Vector2((x + 0.5 - w / 2) / unit, (h / 2 - y - 0.5) / unit)) }));
  const inside = (p, poly) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) if ((poly[i].y > p.y) !== (poly[j].y > p.y) && p.x < (poly[j].x - poly[i].x) * (p.y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) hit = !hit; return hit; };
  const outer = Math.sign(flat.reduce((big, f) => (Math.abs(f.area) > Math.abs(big.area) ? f : big), flat[0]).area);
  const shapes = flat.filter(f => Math.sign(f.area) === outer).sort((p, q) => Math.abs(p.area) - Math.abs(q.area)).map(f => ({ points: f.points, shape: new THREE.Shape(f.points) }));
  for (const hole of flat.filter(f => Math.sign(f.area) !== outer)) shapes.find(s => inside(hole.points[0], s.points))?.shape.holes.push(new THREE.Path(hole.points));
  return shapes.map(s => s.shape);
}

export function solid(shapes, { depth = 0.3, bevel = 0.06, steps = 5, crease = 0.7 } = {}) {
  const geometry = new THREE.ExtrudeGeometry(shapes, { depth: Math.max(0.001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: steps, curveSegments: 40 });
  geometry.translate(0, 0, -(depth - bevel * 2) / 2);
  return toCreasedNormals(geometry, crease);
}

const FONT = 'Inter, system-ui, sans-serif';
export function letters(text, { size = 1, weight = 850, depth = 0.24, bevel = 0.035, spacing = -0.045, material = M.porcelain } = {}) {
  const px = 220, unit = px / size, probe = document.createElement('canvas').getContext('2d');
  probe.font = `${weight} ${px}px ${FONT}`; probe.letterSpacing = `${spacing * px}px`;
  const w = Math.ceil(probe.measureText(text).width + px * 0.5), h = Math.ceil(px * 1.5);
  const shapes = contours(g => { g.font = `${weight} ${px}px ${FONT}`; g.letterSpacing = `${spacing * px}px`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(text, w / 2 - spacing * px / 2, h / 2 + px * 0.36); }, w, h, unit);
  const mesh = new THREE.Mesh(solid(shapes, { depth, bevel }), material);
  mesh.userData.width = (w - px * 0.5) / unit;
  return shade(mesh);
}

// Words printed on a thing: a flat sheet with the text on it, `size` high.
export function decal(text, { size = 0.5, weight = 700, color = '#ffffff', font = FONT, spacing = -0.03, glow = 1 } = {}) {
  const px = 160, probe = document.createElement('canvas').getContext('2d'); probe.font = `${weight} ${px}px ${font}`; probe.letterSpacing = `${spacing * px}px`;
  const canvas = document.createElement('canvas'); canvas.width = Math.ceil(probe.measureText(text).width + px * 0.3); canvas.height = Math.ceil(px * 1.5); const g = canvas.getContext('2d');
  g.font = probe.font; g.letterSpacing = probe.letterSpacing; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, px * 0.15, canvas.height * 0.52);
  const map = new THREE.CanvasTexture(canvas); map.anisotropy = 16; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(canvas.width / px * size, canvas.height / px * size), new THREE.MeshBasicMaterial({ alphaMap: map, color: new THREE.Color(color).multiplyScalar(glow), transparent: true, depthWrite: false }));
  // The sheet holds light paint on nothing: its brightness is how much of it is there.
  mesh.material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).a;'); };
  mesh.userData.width = canvas.width / px * size; return mesh;
}

// Icons on a 24 × 24 sheet, `size` units wide when solid.
const sheet = (paint, { size = 1, depth = 0.26, bevel = 0.06, material = M.porcelain } = {}) => {
  const px = 480, shapes = contours(g => { g.scale(px / 24, px / 24); paint(g); }, px, px, px / size);
  return shade(new THREE.Mesh(solid(shapes, { depth, bevel }), material));
};
const pen = (d, width) => g => { g.lineWidth = width; g.stroke(new Path2D(d)); };
const fill = d => g => { const path = new Path2D(d); g.fill(path); };
const both = (...list) => g => list.forEach(f => f(g));
const cut = f => g => { g.globalCompositeOperation = 'destination-out'; f(g); g.globalCompositeOperation = 'source-over'; };
export const ICONS = {
  play: both(fill('M8 5.2v13.6L19 12z'), pen('M8 5.2v13.6L19 12z', 2.6)),
  download: pen('M12 3.6v11M7.2 10.4 12 15.2l4.8-4.8M4.6 20.2h14.8', 2.9),
  bag: both(fill('M4.6 8h14.8l1.2 13H3.4z'), pen('M4.6 8h14.8l1.2 13H3.4z', 1.8), pen('M8.2 9V6.6a3.8 3.8 0 0 1 7.6 0V9', 1.9), cut(pen('M8.2 11.6a3.8 3.8 0 0 0 7.6 0', 1.5))),
  comment: both(fill('M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9.6L5 20.6V17z'), pen('M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9.6L5 20.6V17z', 2), cut(both(pen('M8 9h8', 1.6), pen('M8 12.6h5', 1.6)))),
  spark: fill('M12 1.6c.95 7 3.4 9.45 10.4 10.4-7 .95-9.45 3.4-10.4 10.4C11.05 15.4 8.6 12.95 1.6 12 8.6 11.05 11.05 8.6 12 1.6z'),
  check: pen('M4.6 12.8 9.8 18 19.6 6.8', 3.6),
  bug: both(fill('M8 10a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0z'), pen('M8 10a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0z', 1.4), pen('M8 13H3.8M20.2 13H16M9.2 6.6 7 4.2M14.8 6.6 17 4.2M8.3 16.8 5 19.4M15.7 16.8l3.3 2.6', 1.7), cut(pen('M12 9.5v9', 1.1))),
  heart: both(fill('M12 20s-7.4-4.6-7.4-10A4.2 4.2 0 0 1 12 7.2 4.2 4.2 0 0 1 19.4 10c0 5.4-7.4 10-7.4 10z'), pen('M12 20s-7.4-4.6-7.4-10A4.2 4.2 0 0 1 12 7.2 4.2 4.2 0 0 1 19.4 10c0 5.4-7.4 10-7.4 10z', 1.6)),
  bolt: both(fill('M13.4 2.4 5 13.6h6l-1.2 8L18.6 10h-6.2z'), pen('M13.4 2.4 5 13.6h6l-1.2 8L18.6 10h-6.2z', 1.4)),
  arrow: pen('M12 20V4.6M5.6 11 12 4.6 18.4 11', 3.4)
};
export const icon = (name, options) => sheet(ICONS[name], options);

// A spark with four points, full in the middle and thin at the tips, like a drop of metal.
export function spark(size = 1, depth = 0.3, material = M.gold) {
  const around = 256, out = 28, position = [], index = [], n = 0.62;
  for (const side of [1, -1]) { const base = position.length / 3;
    for (let i = 0; i <= out; i += 1) for (let j = 0; j < around; j += 1) { const a = j / around * Math.PI * 2, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), r = size / 2 * (c ** n + s ** n) ** (-1 / n), k = i / out, full = Math.pow(1 - k ** 1.7, 0.72); position.push(r * k * Math.cos(a), r * k * Math.sin(a), side * depth / 2 * full); }
    for (let i = 0; i < out; i += 1) for (let j = 0; j < around; j += 1) { const a = base + i * around + j, b = base + i * around + (j + 1) % around, c = a + around, d = b + around; if (side > 0) index.push(a, c, b, b, c, d); else index.push(a, b, c, b, d, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals(); return shade(new THREE.Mesh(g, material));
}

/* ---------- a bug, with legs ---------- */
export function beetle(s = 1) {
  const g = new THREE.Group(), dark = M.black, add = (mesh, x, y, z, sx = 1, sy = 1, sz = 1) => { mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); g.add(shade(mesh)); return mesh; };
  add(ball(0.5, M.red), 0, -0.1, 0, 0.92, 1.12, 0.72); add(ball(0.27, dark), 0, 0.5, 0.02, 1.15, 0.85, 0.9);
  const seam = add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.022, 10, 64), dark), 0, -0.1, 0, 0.72, 1.125, 1); seam.rotation.y = Math.PI / 2;
  for (const [x, y] of [[-0.22, 0.1], [0.22, 0.1], [-0.25, -0.3], [0.25, -0.3]]) add(ball(0.085, dark), x, y, 0.27, 1, 1, 0.5);
  for (const x of [-0.12, 0.12]) { add(ball(0.05, M.porcelain), x, 0.56, 0.24); const feeler = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.68, 0.05), new THREE.Vector3(x * 1.6, 0.9, 0.05), new THREE.Vector3(x * 3.2, 0.97, 0.05)), 16, 0.028, 10), dark); g.add(shade(feeler)); add(ball(0.05, dark), x * 3.2, 0.97, 0.05); }
  g.userData.legs = [];
  for (const side of [-1, 1]) for (const [i, y] of [[0, 0.2], [1, -0.12], [2, -0.42]]) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(side * 0.24, 0.12 - i * 0.05, 0), new THREE.Vector3(side * 0.4, 0.2 - i * 0.2, -0.02));
    const leg = new THREE.Group(); leg.position.set(side * 0.38, y, 0); leg.add(shade(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.042, 10), dark))); const foot = ball(0.052, dark); foot.position.copy(curve.v2); leg.add(foot); g.add(leg); g.userData.legs.push(leg);
  }
  g.scale.setScalar(s); const root = new THREE.Group(); root.add(g); root.userData = g.userData; return root;
}

/* ---------- simple bodies ---------- */
export const box = (w, h, d, r, material, segments = 5) => shade(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)), material));
export const ball = (r = 0.5, material = M.porcelain) => shade(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), material));
export function plate(w, h, r, depth, bevel, material) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2, k = r * 0.56 * 0.92;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.bezierCurveTo(x - r + k, -y, x, -y + r - k, x, -y + r); s.lineTo(x, y - r); s.bezierCurveTo(x, y - r + k, x - r + k, y, x - r, y); s.lineTo(-x + r, y); s.bezierCurveTo(-x + r - k, y, -x, y - r + k, -x, y - r); s.lineTo(-x, -y + r); s.bezierCurveTo(-x, -y + r - k, -x + r - k, -y, -x + r, -y);
  return depth ? shade(new THREE.Mesh(solid(s, { depth, bevel, steps: 6 }), material)) : new THREE.Mesh(new THREE.ShapeGeometry(s, 40), material);
}

/* ---------- the logo, 1/10 of its drawing ---------- */
const D = 'M19.2 14.75H36.2A17.25 17.25 0 0 1 36.2 49.25H18.2A4.25 4.25 0 0 1 18.2 40.75H36.2A8.75 8.75 0 0 0 36.2 23.25H19.6C17.7 23.25 16.9 22.55 15.6 21.75C13.7 20.5 11.8 19.5 10.3 18.3C9.6 17.75 9.3 17.3 9.3 16.7C9.3 15.9 9.8 15.45 10.6 15.35C13.3 15 16.3 14.75 19.2 14.75Z';
export const DOT = { x: (22.2 - 32) / 10, y: 0, r: 0.5, top: 2.225 };
export function letterD(material = M.porcelain, depth = 0.62) {
  const px = 1280, shapes = contours(g => { g.scale(px / 64, px / 64); g.fill(new Path2D(D)); }, px, px, px / 6.4);
  return shade(new THREE.Mesh(solid(shapes, { depth, bevel: 0.24, steps: 10, crease: 1.1 }), material));
}
export const tile = (material = M.mint, depth = 0.7) => plate(6.4, 6.4, 1.72, depth, 0.16, material);

/* ---------- the phone: 5 × 10.6, its glass at z = PHONE.face ---------- */
export const PHONE = { w: 5, h: 10.6, r: 0.86, depth: 0.52, face: 0.278, sw: 4.72, sh: 10.32, sr: 0.72 };
export function phone({ screen = null, back = '#dfeeea', frame = M.metal } = {}) {
  const g = new THREE.Group(), P = PHONE;
  g.add(plate(P.w, P.h, P.r, P.depth, 0.13, frame));
  const glass = plate(P.w - 0.1, P.h - 0.1, P.r - 0.05, 0.02, 0.008, M.black); glass.position.z = P.depth / 2 - 0.004; g.add(glass);
  const rear = plate(P.w - 0.12, P.h - 0.12, P.r - 0.06, 0.03, 0.012, new THREE.MeshPhysicalMaterial({ color: back, roughness: 0.42, clearcoat: 0.3 })); rear.position.z = -P.depth / 2; g.add(rear);
  const shape = plate(P.sw, P.sh, P.sr, 0, 0, null).geometry, uv = shape.attributes.uv, pos = shape.attributes.position;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, pos.getX(i) / P.sw + 0.5, pos.getY(i) / P.sh + 0.5);
  const face = new THREE.Mesh(shape, screen || new THREE.MeshBasicMaterial({ color: '#0c0e0d' })); face.position.z = P.face; g.add(face);
  const sheen = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({ color: '#000000', transparent: true, opacity: 0.06, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false })); sheen.position.z = P.face + 0.006; g.add(sheen);
  const island = plate(1.32, 0.4, 0.2, 0, 0, new THREE.MeshBasicMaterial({ color: '#000' })); island.position.set(0, P.sh / 2 - 0.42, P.face + 0.004); g.add(island);
  const button = (x, y, h) => { const b = box(0.09, h, 0.2, 0.04, frame, 3); b.position.set(x, y, 0); g.add(b); };
  button(P.w / 2 + 0.015, 1.7, 1.25); button(-P.w / 2 - 0.015, 2.75, 0.42); button(-P.w / 2 - 0.015, 1.9, 0.8); button(-P.w / 2 - 0.015, 0.95, 0.8);
  // The cameras on the back.
  const bump = plate(2.15, 2.15, 0.62, 0.16, 0.06, frame); bump.position.set(1.22, 3.95, -P.depth / 2 - 0.07); g.add(bump);
  for (const [x, y] of [[0.75, 4.42], [0.75, 3.48], [1.68, 3.95]]) {
    const ring = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 0.14, 48), M.metal)); ring.rotation.x = Math.PI / 2; ring.position.set(x, y, -P.depth / 2 - 0.2); g.add(ring);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.15, 48), M.black); lens.rotation.x = Math.PI / 2; lens.position.set(x, y, -P.depth / 2 - 0.204); g.add(lens);
  }
  g.userData = { face, sheen, island };
  return shade(g);
}

/* ---------- the laptop, opened by `hinge` ---------- */
export function laptop(screen) {
  const g = new THREE.Group(), base = box(7.4, 0.26, 5, 0.12, M.steel, 4); g.add(base);
  const pad = box(2.5, 0.02, 1.5, 0.01, M.metal, 2); pad.position.set(0, 0.13, 1.45); g.add(pad);
  const keys = new THREE.InstancedMesh(new RoundedBoxGeometry(0.4, 0.09, 0.38, 2, 0.04), M.black, 14 * 5), at = new THREE.Object3D(); let n = 0;
  for (let r = 0; r < 5; r += 1) for (let c = 0; c < 14; c += 1) { at.position.set((c - 6.5) * 0.47, 0.15, -1.75 + r * 0.46); at.updateMatrix(); keys.setMatrixAt(n, at.matrix); n += 1; }
  keys.castShadow = keys.receiveShadow = true; g.add(keys);
  const hinge = new THREE.Group(); hinge.position.set(0, 0.12, -2.42); g.add(hinge);
  const lid = box(7.4, 4.9, 0.16, 0.07, M.steel, 4); lid.position.y = 2.45; hinge.add(lid);
  const glass = box(7.1, 4.6, 0.02, 0.009, M.black, 2); glass.position.set(0, 2.45, 0.085); hinge.add(glass);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 4.25), screen); picture.position.set(0, 2.45, 0.1); hinge.add(picture);
  g.userData = { hinge, picture };
  return shade(g);
}

/* ---------- the little game: islands that stand on the phone's glass ---------- */
export const ISLANDS = [[-1.05, 0.7, 3.7, 1.75], [0.95, 1.05, 2.35, 1.5], [-0.75, 1.5, 0.95, 1.55], [0.95, 1.9, -0.45, 1.5], [-0.65, 2.35, -1.95, 1.5], [0.7, 2.85, -3.5, 1.9]];
const leaf = [M.mintDeep, M.teal, M.mintLight];
function tree(kind = 0, s = 1) {
  const g = new THREE.Group(), trunk = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.3, 12), M.gold)); trunk.position.y = 0.15; g.add(trunk);
  if (kind === 0) [[0.3, 0.42], [0.24, 0.66], [0.17, 0.88]].forEach(([r, y], i) => { const c = shade(new THREE.Mesh(new THREE.ConeGeometry(r, 0.36, 28), i % 2 ? M.teal : M.mintDeep)); c.position.y = y; g.add(c); });
  else [[0, 0.5, 0.25], [0.15, 0.42, 0.17], [-0.14, 0.44, 0.16]].forEach(([x, y, r]) => { const c = ball(r, leaf[kind]); c.position.set(x, y, x * 0.5); g.add(c); });
  g.scale.setScalar(s); return g;
}
export function cloud(s = 1) { const g = new THREE.Group(); [[0, 0, 0.36], [0.38, -0.06, 0.26], [-0.36, -0.07, 0.24], [0.14, 0.17, 0.26], [0.66, -0.12, 0.15], [-0.6, -0.13, 0.14]].forEach(([x, y, r]) => { const b = ball(r, M.porcelainSoft); b.position.set(x, y, 0); g.add(b); }); g.scale.setScalar(s); return g; }
export function coin(r = 0.24) {
  const g = new THREE.Group(), disc = shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.07, 48), M.gold)); disc.rotation.x = Math.PI / 2; g.add(disc);
  const rim = shade(new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 14, 48), M.gold)); g.add(rim);
  const s = spark(r * 1.7, 0.2, M.goldLight); g.add(s); return g;
}
export function game() {
  const root = new THREE.Group(), islands = [], coins = [], clouds = [];
  ISLANDS.forEach(([x, y, z, w], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    // Each island is a stack: grass, porcelain earth and a stepped foot that goes down into the glass.
    const top = box(w, 0.26, w * 0.86, 0.12, i % 2 ? M.mintLight : M.mint); top.position.y = y - 0.13; g.add(top);
    const lip = box(w * 0.94, 0.12, w * 0.8, 0.055, M.mintDeep); lip.position.y = y - 0.3; g.add(lip);
    const body = box(w * 0.86, 0.42, w * 0.72, 0.13, M.porcelain); body.position.y = y - 0.54; g.add(body);
    let h = y - 0.72, k = 0.6; while (h > 0.02) { const step = Math.min(0.5, h), b = box(w * k, step + 0.03, w * k * 0.84, 0.1, M.porcelainSoft); b.position.y = h - step / 2; g.add(b); h -= step; k = Math.max(0.3, k - 0.13); }
    const put = (thing, dx, dz, ry = 0) => { thing.position.set(dx * w, y, dz * w); thing.rotation.y = ry; g.add(thing); return thing; };
    if (i === 0) { put(tree(0, 0.95), -0.36, -0.28); put(tree(1, 0.8), 0.36, -0.3); }
    if (i === 1) { put(tree(2, 0.75), 0.36, -0.28); }
    if (i === 2) { put(tree(0, 0.8), -0.38, -0.26); put(tree(0, 0.55), -0.25, -0.34); }
    if (i === 3) { put(tree(1, 0.85), 0.37, -0.26); }
    if (i === 5) {
      put(tree(0, 1), -0.38, -0.26); put(tree(2, 0.7), 0.39, -0.3);
      const pole = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 12), M.metal)); put(pole, 0.2, -0.2); pole.position.y = y + 0.75;
      const flag = icon('play', { size: 0.95, depth: 0.09, bevel: 0.03, material: M.mint }); put(flag, 0.2, -0.2); flag.position.set(0.2 * w + 0.3, y + 1.25, -0.2 * w); g.userData.flag = flag;
    }
    root.add(g); islands.push({ g, x, y, z, w });
  });
  // Coins hang over the gaps, on the way of the ball.
  for (let i = 0; i < ISLANDS.length - 1; i += 1) { const [a, b] = [ISLANDS[i], ISLANDS[i + 1]]; const c = coin(0.23); c.position.set((a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 1.35, (a[2] + b[2]) / 2); root.add(c); coins.push(c); }
  for (const [x, y, z, s] of [[-2.0, 2.5, 1.9, 0.85], [2.15, 2.9, 0.9, 0.7], [-2.05, 3.7, -2.4, 0.95], [2.1, 4.3, -3.2, 0.75]]) { const c = cloud(s); c.position.set(x, y, z); c.userData.home = c.position.clone(); root.add(c); clouds.push(c); }
  return { root, islands, coins, clouds };
}

/* ---------- a wide band along a curve, with round ends ---------- */
export function band(curve, { width = 0.9, thick = 0.1, segments = 400, up = null, material = M.mint } = {}) {
  const position = [], uv = [], index = [], ring = 12, p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments; curve.getPointAt(u, p); curve.getTangentAt(u, t); n.copy(up ? up(u, p) : new THREE.Vector3(0, 1, 0)); side.crossVectors(t, n).normalize(); n.crossVectors(side, t).normalize();
    const end = Math.min(u, 1 - u) * curve.getLength() / (width / 2), k = end < 1 ? Math.sqrt(Math.max(0, 1 - (1 - end) ** 2)) : 1;
    for (let j = 0; j < ring; j += 1) {
      const a = (j / ring) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sx = Math.sign(c) * Math.abs(c) ** 0.35 * width / 2 * k, sy = Math.sign(s) * Math.abs(s) ** 0.8 * thick / 2;
      position.push(p.x + side.x * sx + n.x * sy, p.y + side.y * sx + n.y * sy, p.z + side.z * sx + n.z * sy); uv.push(u, j / ring);
      if (i < segments) { const a0 = i * ring + j, a1 = i * ring + (j + 1) % ring; index.push(a0, a1, a0 + ring, a1, a1 + ring, a0 + ring); }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(index); geometry.computeVertexNormals();
  const mesh = shade(new THREE.Mesh(geometry, material)); mesh.userData.count = index.length; mesh.userData.per = ring * 6;
  return mesh;
}
export { mergeGeometries, RoundedBoxGeometry };
