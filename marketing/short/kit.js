// Small shared parts: how a ball hops, what a phone shows, captions.
import { THREE } from './world.js';
import { clamp, lerp, seg, ease } from '../promo/engine.js';

// A ball that rests, hops and lands: [{ t0, t1, from, to, h }]. Gives where it is and how it is squeezed.
export function hops(t, list) {
  const position = new THREE.Vector3(); let stretch = 0;
  let last = null; for (const hop of list) if (t >= hop.t0) last = hop;
  if (!last) { position.copy(list[0].from); const wait = list[0].t0 - t; if (wait < 0.12) stretch = -0.22 * (1 - wait / 0.12); return { position, stretch, air: 0 }; }
  const next = list[list.indexOf(last) + 1], k = clamp((t - last.t0) / (last.t1 - last.t0));
  if (k < 1) {
    position.lerpVectors(last.from, last.to, k);
    if (last.h > 0) position.y = lerp(last.from.y, last.to.y, k) + last.h * 4 * k * (1 - k); else position.y = lerp(last.from.y, last.to.y, k * k);
    const speed = last.h > 0 ? Math.abs(1 - 2 * k) : k; stretch = 0.2 * speed;
    return { position, stretch, air: 1 };
  }
  position.copy(last.to); const since = t - last.t1; stretch = -0.36 * Math.exp(-since * 11) * Math.cos(since * 26);
  if (next && next.t0 - t < 0.1) stretch = lerp(stretch, -0.24, 1 - (next.t0 - t) / 0.1);
  return { position, stretch, air: 0 };
}
export function squash(mesh, { stretch }, size = 1, r = 0.5) {
  const y = 1 + stretch, x = 1 / Math.sqrt(y); mesh.scale.set(size * x, size * y, size * x); mesh.position.y += stretch < 0 ? r * size * stretch : 0;
}

const SCREEN = { vertex: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }' };
// The feed: pictures one under another moved by `scroll`, the bars that stay, and the bright water the game stands in.
export function screenStack(maps, chrome, { glow = '#5fcdbc' } = {}) {
  const uniforms = { a: { value: maps[0] }, b: { value: maps[1] }, c: { value: maps[2] }, d: { value: maps[3] }, chrome: { value: chrome }, scroll: { value: 0 }, water: { value: 0 }, time: { value: 0 }, glow: { value: new THREE.Color(glow) } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: SCREEN.vertex, fragmentShader: /* glsl */`
    uniform sampler2D a, b, c, d, chrome; uniform float scroll, water, time; uniform vec3 glow; varying vec2 v;
    void main() {
      float y = (1.0 - v.y) + scroll, n = floor(y); vec2 q = vec2(v.x, 1.0 - fract(y));
      vec3 p = n < 0.5 ? texture2D(a, q).rgb : n < 1.5 ? texture2D(b, q).rgb : n < 2.5 ? texture2D(c, q).rgb : texture2D(d, q).rgb;
      vec4 bar = texture2D(chrome, v); p = mix(p, bar.rgb, bar.a);
      float r = length((v - vec2(0.5, 0.5)) * vec2(1.0, 2.18));
      vec3 sea = glow * (0.82 + 0.1 * sin(r * 16.0 - time * 2.4)) * (1.06 - 0.2 * r);
      gl_FragColor = vec4(mix(p, sea, water), 1.0);
    }` });
  return { material, uniforms };
}
// One picture on the glass; a second one can come up over it with `mixed`, `lift` slides it from below.
export function picture(map, next = map) {
  const uniforms = { a: { value: map }, b: { value: next }, mixed: { value: 0 }, dim: { value: 1 }, time: { value: 0 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: SCREEN.vertex, fragmentShader: 'uniform sampler2D a, b; uniform float mixed, dim; varying vec2 v; void main(){ gl_FragColor = vec4(mix(texture2D(a, v).rgb, texture2D(b, v).rgb, mixed) * dim, 1.0); }' });
  return { material, uniforms };
}
// A swell of light that runs out from a landing: one broad soft ring, `k` from 0 to 1.
export function swell(size, color = '#ffffff') {
  const uniforms = { k: { value: 0 }, power: { value: 1 }, tone: { value: new THREE.Color(color) } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size * 2), new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: SCREEN.vertex, fragmentShader: 'uniform float k, power; uniform vec3 tone; varying vec2 v; void main(){ float r = length(v - 0.5) * 2.0, at = 1.0 - (1.0 - k) * (1.0 - k), w = 0.05 + 0.16 * k, d = (r - at * 0.8) / w; gl_FragColor = vec4(tone, exp(-d * d) * (1.0 - k) * power * smoothstep(1.0, 0.9, r)); }' }));
  mesh.userData.set = k => { mesh.visible = k > 0 && k < 1; uniforms.k.value = k; }; mesh.userData.power = uniforms.power; return mesh;
}

/* Captions: every word of a line comes up out of its own edge, letter after letter, and leaves the same way. */
export function captions(root, list) {
  const lines = list.map(({ rows, from, to, y = 262, size = 124, color = '#fff', weight = 800, veil }) => {
    const cloth = veil && document.createElement('div'); if (cloth) { cloth.className = 'veil'; cloth.style.background = `linear-gradient(${veil} 0%, ${veil} 34%, transparent 100%)`; root.append(cloth); }
    const element = document.createElement('div'); element.className = 'line'; Object.assign(element.style, { top: `${y}px`, fontSize: `${size}px`, color, fontWeight: weight }); const parts = [];
    rows.forEach((row, r) => { if (r) element.append(document.createElement('br')); row.forEach(([text, at, style], i) => {
      if (i) { const sp = document.createElement('span'); sp.className = 'sp'; element.append(sp); }
      const box = document.createElement('span'); box.className = 'c'; if (style) Object.assign(box.style, style);
      [...text].forEach((letter, n) => { const g = document.createElement('span'); g.className = 'g'; g.textContent = letter; box.append(g); parts.push({ g, at: at + n * 0.016 }); });
      element.append(box); }); });
    root.append(element);
    // A headline that is too wide for a phone's edges gets smaller as a whole.
    element.style.width = 'max-content'; const wide = element.offsetWidth; element.style.width = ''; if (wide > 936) element.style.fontSize = `${size * 936 / wide}px`;
    return { element, parts, from, to, cloth };
  });
  return t => { for (const { element, parts, from, to, cloth } of lines) {
    if (cloth) { const k = ease.inOutQuad(seg(t, from - 0.35, from + 0.15)) * (1 - ease.inOutQuad(seg(t, to, to + 0.4))); cloth.style.display = k > 0 ? '' : 'none'; cloth.style.opacity = k; }
    const on = t > from - 0.1 && t < to + 0.45; element.style.display = on ? '' : 'none'; if (!on) continue;
    parts.forEach(({ g, at }, i) => { const k = ease.outExpo(seg(t, at - 0.08, at + 0.5)), out = ease.inCubic(seg(t, to + i * 0.004, to + 0.19 + i * 0.004)); g.style.transform = `translateY(${(1 - k) * 118 - out * 122}%) rotate(${(1 - k) * 7}deg)`; });
  } };
}
