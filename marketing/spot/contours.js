// Draws in a canvas, walks round what was painted (marching squares) and returns shapes with their holes, so letters of
// any alphabet and icons drawn with a thick pen become solid things. 1 unit = `unit` pixels, the middle at 0, 0.
export function contours(draw, w, h, unit) {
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
  return loops.map(loop => slim(loop).map(([x, y]) => [+((x + 0.5 - w / 2) / unit).toFixed(5), +((h / 2 - y - 0.5) / unit).toFixed(5)]));
}
