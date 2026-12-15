// Shared pieces of the interface layers: kinetic text and placing elements.
import { clamp, seg, ease, lerp, spring } from './engine.js';

export function node(parent, className = '', html = '', tag = 'div') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (html) element.innerHTML = html;
  parent.appendChild(element);
  return element;
}

// A line of words that appear one by one on their times: [[text, time, className?], …].
export function words(parent, list, { className = 'kt', size = 96, weight, gap = 0.26, color, align = 'center' } = {}) {
  const line = node(parent, className);
  line.style.position = 'relative';
  line.style.fontSize = `${size}px`;
  if (weight) line.style.fontWeight = weight;
  if (color) line.style.color = color;
  line.style.textAlign = align;
  // An item whose text is '\n' breaks the line.
  let html = '', fresh = true;
  for (const [text, , cls = ''] of list) {
    if (text === '\n') { html += '<br>'; fresh = true; continue; }
    if (!fresh) html += `<span class="sp" style="display:inline-block;width:${gap}em"></span>`;
    html += `<span class="wd ${cls}">${text}</span>`;
    fresh = false;
  }
  line.innerHTML = html;
  const spans = [...line.querySelectorAll('.wd')];
  return { line, spans, times: list.filter(item => item[0] !== '\n').map(item => item[1]) };
}

// Reveal: each word on its time springs up into place with a little bounce (a spring that overshoots about 17%),
// fading in and unblurring over its first moment. Payoff words in a gradient bounce a little harder.
export function reveal(set, t, { dur = 0.38, rise = 0.32, blur = 12, scaleFrom = 0.72, stiffness = 300, damping = 17 } = {}) {
  set.spans.forEach((span, index) => {
    const t0 = set.times[index] - 0.05;
    const k = spring(t, t0, { stiffness, damping });
    const fade = ease.outCubic(seg(t, t0, t0 + dur * 0.6));
    if (span.dataset.pop === undefined) span.dataset.pop = span.querySelector('.grad, .grad-g, .grad-v') ? '1.6' : '1';
    const bounce = 1 + (k - 1) * Number(span.dataset.pop);
    span.style.opacity = String(fade);
    span.style.transform = `translateY(${(1 - k) * rise}em) scale(${lerp(scaleFrom, 1, bounce)})`;
    const unblur = clamp((t - t0) / (dur * 0.45));
    span.style.filter = unblur < 1 ? `blur(${(1 - unblur) * blur}px)` : '';
  });
}

// Put an element's centre at (x, y), with extra transform.
export function place(element, x, y, extra = '') {
  element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) ${extra}`;
}

export function visible(element, on) {
  element.style.display = on ? '' : 'none';
  return on;
}

export const fmt = n => Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ');
