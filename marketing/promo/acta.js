// Interface and type over the 3D of scenes 1–3: the heroes' labels and «НИКТО», the counter, «капля в море»,
// the three panels (crowded store, a stale collection, a recommender that misses) and the giants' price tags.
import { icon } from '../../site/src/icons.js';
import { clamp, lerp, seg, ease, spring, noise1, rng } from './engine.js';
import { w, wEnd, SCENES } from './timeline.js';
import { BEATS } from './story.js';
import { node, words, reveal, place, visible, fmt } from './kit.js';

const CSS = `
  .a-label { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 10px; white-space: nowrap; }
  .a-label b { display: flex; align-items: center; gap: 12px; font-size: 38px; font-weight: 800; letter-spacing: -0.03em; }
  .a-label b svg.i { font-size: 34px; stroke-width: 2.2; opacity: .9; }
  .a-label small { display: flex; align-items: center; gap: 9px; font-size: 26px; font-weight: 650; color: #ff8a8a; letter-spacing: -0.01em; }
  .a-label small svg.i { font-size: 26px; }
  .tall .a-label b { font-size: 34px; }
  .a-nobody { position: absolute; left: 0; top: 0; text-align: center; white-space: nowrap; }
  .a-nobody .big { font-size: 300px; font-weight: 900; letter-spacing: -0.065em; line-height: .8; color: #fff; text-shadow: 0 30px 120px rgba(0,0,0,.8); }
  .a-nobody .sub { margin-top: 34px; font-size: 72px; font-weight: 800; letter-spacing: -0.03em; color: #fff; text-shadow: 0 10px 50px rgba(0,0,0,.9); }
  .a-nobody::before { content: ''; position: absolute; left: 50%; top: 50%; width: 1300px; height: 640px; transform: translate(-50%, -50%); background: radial-gradient(closest-side, rgba(0,0,0,.62), transparent); z-index: -1; }
  .a-head { position: absolute; left: 0; top: 0; text-align: center; white-space: nowrap; }
  .a-head .kt { position: relative; letter-spacing: -0.05em; line-height: 1.02; text-shadow: 0 10px 60px rgba(0,0,0,.85), 0 2px 12px rgba(0,0,0,.6); }
  .a-head .grad { background: var(--brand); -webkit-background-clip: text; background-clip: text; color: transparent; text-shadow: none; filter: drop-shadow(0 8px 40px rgba(0,0,0,.8)); }
  .a-head.scrim::before { content: ''; position: absolute; left: 50%; top: 50%; width: 150%; height: 190%; transform: translate(-50%, -50%); background: radial-gradient(closest-side, rgba(0,0,0,.55), transparent); z-index: -1; }
  .tall .a-nobody .big { font-size: 236px; }
  .a-counter { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 26px 56px 30px; border-radius: 40px; background: rgba(8, 8, 10, .62); border: 1.5px solid rgba(255,255,255,.1); backdrop-filter: blur(22px); }
  .a-counter small { font-size: 28px; font-weight: 650; color: rgba(255,255,255,.62); letter-spacing: .02em; text-transform: uppercase; }
  .a-counter b { font-size: 120px; font-weight: 850; letter-spacing: -0.05em; font-variant-numeric: tabular-nums; line-height: 1; }
  .a-sea { position: absolute; left: 0; top: 0; white-space: nowrap; }
  .a-sea .kt { position: relative; font-weight: 750; letter-spacing: -0.04em; }

  .a-panels { position: absolute; inset: 0; }
  .a-panel { position: absolute; left: 0; top: 0; width: 540px; height: 680px; border-radius: 44px; background: linear-gradient(180deg, #17181c, #0f1013); border: 1.5px solid rgba(255,255,255,.08); box-shadow: 0 40px 120px rgba(0,0,0,.6); overflow: visible; }
  .tall .a-panel { width: 900px; height: 520px; }
  .a-panel .inner { position: absolute; inset: 0; border-radius: 44px; overflow: hidden; }
  .a-panel h3 { position: absolute; left: 40px; right: 40px; bottom: 36px; font-size: 70px; font-weight: 850; letter-spacing: -0.04em; line-height: 1.02; }
  .tall .a-panel h3 { font-size: 56px; }
  .a-panel .bar { position: absolute; left: 34px; right: 34px; top: 30px; height: 64px; display: flex; align-items: center; gap: 14px; padding: 0 22px; border-radius: 22px; background: rgba(255,255,255,.06); font-size: 25px; font-weight: 700; color: rgba(255,255,255,.75); }
  .a-panel .bar svg.i { font-size: 28px; }
  .a-tile { position: absolute; left: 0; top: 0; width: 76px; height: 76px; border-radius: 20px; background-size: cover; background-position: center 30%; box-shadow: 0 6px 18px rgba(0,0,0,.5), inset 0 0 0 1px rgba(255,255,255,.08); }
  .a-list { position: absolute; left: 34px; right: 34px; top: 118px; display: flex; flex-direction: column; gap: 16px; }
  .tall .a-list { flex-direction: row; gap: 18px; }
  .a-item { display: flex; align-items: center; gap: 18px; padding: 14px; border-radius: 24px; background: rgba(255,255,255,.05); }
  .tall .a-item { flex: 1; flex-direction: column; align-items: flex-start; }
  .a-item i { width: 84px; height: 84px; border-radius: 20px; background-size: cover; background-position: center 30%; flex: none; }
  .a-item span { display: flex; flex-direction: column; gap: 6px; font-size: 26px; font-weight: 700; }
  .a-item small { font-size: 21px; font-weight: 600; color: rgba(255,255,255,.5); }
  .a-stamp { position: absolute; right: 30px; top: 130px; padding: 12px 22px; border: 4px solid #ff6b6b; border-radius: 16px; color: #ff6b6b; font-size: 30px; font-weight: 900; letter-spacing: .02em; text-transform: uppercase; }
  .tall .a-stamp { top: 26px; right: 40px; }
  .a-reel { position: absolute; left: 34px; right: 34px; top: 118px; height: 330px; border-radius: 30px; background: rgba(255,255,255,.05); overflow: hidden; }
  .tall .a-reel { height: 220px; }
  .a-reel .strip { position: absolute; left: 0; right: 0; top: 0; }
  .a-reel .row { height: 330px; display: flex; align-items: center; gap: 26px; padding: 0 30px; }
  .tall .a-reel .row { height: 220px; }
  .a-reel .row i { width: 150px; height: 150px; border-radius: 34px; background-size: cover; background-position: center 30%; flex: none; }
  .a-reel .row span { display: flex; flex-direction: column; gap: 8px; font-size: 34px; font-weight: 800; letter-spacing: -0.02em; }
  .a-reel .row small { font-size: 24px; font-weight: 600; color: rgba(255,255,255,.55); }
  .a-match { position: absolute; left: 34px; top: 470px; display: flex; align-items: center; gap: 12px; font-size: 26px; font-weight: 700; color: rgba(255,255,255,.7); }
  .tall .a-match { top: 356px; }
  .a-match em { font-style: normal; color: #ff8a8a; }
  .a-dust { position: absolute; width: 5px; height: 5px; border-radius: 50%; background: rgba(255, 236, 200, .55); }

  .a-tag { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 16px 30px 18px; border-radius: 26px; background: rgba(12, 11, 10, .66); border: 1.5px solid rgba(255, 214, 150, .28); backdrop-filter: blur(16px); white-space: nowrap; }
  .a-tag b { font-size: 46px; font-weight: 850; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; color: #ffe2b0; }
  .a-tag small { font-size: 21px; font-weight: 650; color: rgba(255, 236, 210, .6); text-transform: uppercase; letter-spacing: .06em; }
  .a-push { position: absolute; left: 0; top: 0; text-align: center; white-space: nowrap; }
`;

export async function createActA({ W, H, TALL, world, covers, ui, type, stage }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = node(ui, 'layer');
  const top = node(type, 'layer');
  const coverUrl = index => covers[index].src;
  const gl = document.getElementById('gl');

  /* Scene 1: labels under the heroes, then «НИКТО». */
  const labelSpecs = [['gamepad', 'Игры', w('игры')], ['globe', 'Сайты', w('сайты')], ['phone', 'Приложения', w('приложения')]];
  const labels = labelSpecs.map(([ic, text]) => node(root, 'a-label', `<b>${icon(ic)}${text}</b><small>${icon('eye')}0 просмотров</small>`));
  const nobody = node(top, 'a-nobody', `<div class="big">НИКТО</div><div class="sub">не находит</div>`);
  const nobodyBig = nobody.querySelector('.big'), nobodySub = nobody.querySelector('.sub');

  const youHolder = node(top, 'a-head');
  const youLine = words(youHolder, [['Ты', w('Ты')], ['создаёшь', w('создаёшь')]], { size: TALL ? 96 : 104, weight: 900 });

  /* Scene 2: a big line for every sentence, the counter, «Как капля в море». */
  const counter = node(top, 'a-counter', `<small>новых проектов</small><b>0</b>`);
  const counterNumber = counter.querySelector('b');
  const moreHolder = node(top, 'a-head scrim');
  const moreLine = words(moreHolder, [['С', w('каждым') - 0.08], ['каждым', w('каждым')], ['днём', w('днём')], ['—', w('всё')], ['\n'], ['<span class="grad">всё&nbsp;больше</span>', w('всё')]], { size: TALL ? 88 : 128, weight: 900 });
  const dumpHolder = node(top, 'a-head scrim');
  const dumpLine = words(dumpHolder, [['Сотни', w('Сотни')], ['тысяч', w('тысяч')], ...(TALL ? [['\n']] : []), ['проектов', w('проектов', 7)], ['—', w('летят')], ['\n'], ['на', w('на', 8.4)], ['<span class="grad">свалку</span>', w('свалку')]], { size: TALL ? 104 : 128, weight: 900 });
  const meltHolder = node(top, 'a-head');
  const meltLine = words(meltHolder, [['А', w('А', 9)], ['ты', w('ты', 9)], ['—', w('растворяешься')], ...(TALL ? [['\n']] : []), ['растворяешься', w('растворяешься')]], { size: TALL ? 100 : 112, weight: 900 });
  const seaHolder = node(top, 'a-head');
  const seaLine = words(seaHolder, [['Как', w('как', 10)], ['капля', w('капля')], ...(TALL ? [['\n']] : []), ['в', w('в', 11)], ['<span class="grad">море</span>', w('море')]], { size: TALL ? 112 : 128, weight: 900 });

  /* Scene 3a: three panels. */
  const panels = node(root, 'a-panels');
  const p1 = node(panels, 'a-panel'), p2 = node(panels, 'a-panel'), p3 = node(panels, 'a-panel');
  // 1. A store, crammed.
  const p1in = node(p1, 'inner', `<div class="bar">${icon('grid')}Магазин · Новое</div>`);
  node(p1, '', '<h3>Площадки<br>забиты</h3>');
  const r = rng(12);
  const tiles = Array.from({ length: TALL ? 60 : 46 }, (_, index) => {
    const tile = node(p1in, 'a-tile');
    tile.style.backgroundImage = `url(${coverUrl(Math.floor(r() * covers.length))})`;
    return { tile, at: w('Площадки') - 0.15 + index * 0.022, spin: (r() - 0.5) * 1.2, drift: (r() - 0.5) * 140 };
  });
  // 2. A collection from 2019, fading.
  const p2in = node(p2, 'inner', `<div class="bar">${icon('star')}Подборка «Лучшее 2019»</div>`);
  const list = node(p2in, 'a-list', [[6, 'Northlight', 'Обновлено в 2019'], [9, 'Flowbox', 'Обновлено в 2018'], [11, 'Pixel Forge', 'Обновлено в 2019']]
    .map(([index, title, note]) => `<div class="a-item"><i style="background-image:url(${coverUrl(index)})"></i><span>${title}<small>${note}</small></span></div>`).join(''));
  const stamp = node(p2in, 'a-stamp', 'Устарело');
  node(p2, '', '<h3>Подборки<br>устарели</h3>');
  const dusts = Array.from({ length: 26 }, () => { const d = node(p2in, 'a-dust'); return { d, x: r(), y: r(), s: 0.5 + r() * 1.4, v: 0.2 + r() * 0.6 }; });
  // 3. A recommender that spins and misses.
  const p3in = node(p3, 'inner', `<div class="bar">${icon('sparkle')}Вам может понравиться</div>`);
  const reel = node(p3in, 'a-reel');
  const reelItems = [[0, 'Небесный кит', 'Игра'], [5, 'Пульс', 'Мониторинг'], [8, 'Drift', 'Гонки'], [10, 'Палитра', 'Дизайн'], [4, 'Termy', 'Терминал'], [7, 'Commitly', 'Git']];
  const strip = node(reel, 'strip', [...reelItems, ...reelItems, ...reelItems].map(([index, title, note]) => `<div class="row"><i style="background-image:url(${coverUrl(index)})"></i><span>${title}<small>${note}</small></span></div>`).join('')
    + `<div class="row"><i style="background:#2a2b30;display:grid;place-items:center;font-size:84px;color:#ffd45a">${icon('sun')}</i><span>Фонарик Pro 3<small>Вы искали: игры про космос</small></span></div>`);
  const match = node(p3in, 'a-match', `${icon('chart')}Совпадение: <em>3%</em>`);
  node(p3, '', '<h3>Алгоритмы<br>так себе</h3>');

  /* Scene 3b: price tags on the giants, «Их не сдвинуть». */
  const tags = [['$ 10 000 000', 10e6, w('продукты')], ['$ 25 000 000', 25e6, w('многомиллионным')], ['$ 50 000 000', 50e6, w('маркетингом')]]
    .map(([, value, at]) => ({ el: node(root, 'a-tag', `<small>на рекламу</small><b>$ 0</b>`), value, at }));
  const topHolder = node(top, 'a-head');
  const topLine = words(topHolder, [['Наверху', w('наверху')], ['—', w('продукты')], ['\n'], ['многомиллионный', w('многомиллионным')], ...(TALL ? [['\n']] : []), ['<span class="grad">маркетинг</span>', w('маркетингом')]], { size: TALL ? 92 : 104, weight: 900 });
  const pushHolder = node(top, 'a-push');
  const pushLine = words(pushHolder, [['Их', w('Их', 19)], ['не', w('не', 19.5)], ['сдвинуть.', w('сдвинуть')]], { size: TALL ? 104 : 136, weight: 900 });

  const tNobody = w('НИКТО'), tSofta = w('Софта'), tSotni = w('Сотни'), tShelves = SCENES.shelves[0], tGiants = SCENES.giants[0];

  function update(t) {
    const actOn = t < SCENES.dotop[0] + 0.2;
    root.style.display = top.style.display = actOn ? '' : 'none';
    // The canvas moves with the vertical whips between the sea, the panels and the giants.
    const whip1 = seg(t, tShelves - 0.12, tShelves + 0.22), whip2 = seg(t, tGiants - 0.22, tGiants + 0.25);
    if (t < tShelves + 0.4) {
      const k = ease.inCubic(whip1);
      gl.style.transform = `translateY(${k * H * 0.55}px)`;
      gl.style.filter = k > 0 ? `blur(${k * 26}px)` : '';
      gl.style.opacity = String(1 - k);
    } else {
      const k = ease.outCubic(whip2);
      gl.style.transform = `translateY(${-(1 - k) * H * 0.45}px)`;
      gl.style.filter = k < 1 ? `blur(${(1 - k) * 26}px)` : '';
      gl.style.opacity = String(k);
    }
    if (!actOn) { gl.style.transform = ''; gl.style.filter = ''; gl.style.opacity = '1'; return; }

    // 1 · labels
    labels.forEach((label, index) => {
      const at = labelSpecs[index][2];
      const on = visible(label, t > at - 0.2 && t < tSofta + 0.3);
      if (!on) return;
      const k = ease.outCubic(seg(t, at - 0.1, at + 0.35));
      const p = world.heroScreen(index, TALL ? -0.15 : -0.05);
      const out = ease.inCubic(seg(t, tSofta - 0.1, tSofta + 0.3));
      place(label, p.x, p.y + (1 - k) * 24 + 26, `scale(${1 - out * 0.4})`);
      label.style.opacity = String(k * (1 - out));
      const small = label.querySelector('small');
      const z = ease.outCubic(seg(t, tNobody + 0.05 + index * 0.08, tNobody + 0.4 + index * 0.08));
      small.style.opacity = String(z);
      small.style.transform = `translateY(${(1 - z) * -14}px)`;
    });
    // «Ты создаёшь» over the covers, gone before «НИКТО».
    if (visible(youHolder, t < w('их') + 0.1)) {
      reveal(youLine, t, { dur: 0.4 });
      const out = ease.inCubic(seg(t, w('а', 2.5) - 0.1, w('их') + 0.1));
      place(youHolder, W / 2, H * (TALL ? 0.24 : 0.17) - out * 30);
      youHolder.style.opacity = String(1 - out);
      youHolder.style.filter = out > 0 ? `blur(${out * 14}px)` : '';
    }
    // «НИКТО»: slams in, then the camera flies back through it.
    if (visible(nobody, t > tNobody - 0.05 && t < tSofta + 0.5)) {
      const k = ease.outExpo(seg(t, tNobody - 0.04, tNobody + 0.32));
      const sub = ease.outCubic(seg(t, w('не', 3.4) - 0.02, w('находит') + 0.25));
      const through = ease.inCubic(seg(t, tSofta - 0.15, tSofta + 0.45));
      const shake = t > tNobody ? Math.exp(-(t - tNobody) * 7) * 10 : 0;
      place(nobody, W / 2 + noise1(t * 40, 4) * shake, H * (TALL ? 0.25 : 0.5) + noise1(t * 37, 5) * shake, `scale(${lerp(1.45, 1, k) * lerp(1, 4.5, through)})`);
      nobody.style.opacity = String(clamp(k * 3) * (1 - through));
      nobody.style.filter = through > 0 ? `blur(${through * 30}px)` : '';
      nobodySub.style.opacity = String(sub);
      nobodySub.style.transform = `translateY(${(1 - sub) * 30}px)`;
    }

    // 2 · the counter while the wall grows and falls
    if (visible(counter, t > tSofta + 0.6 && t < w('свалку') + 0.4)) {
      const k = ease.outCubic(seg(t, tSofta + 0.6, tSofta + 1.1));
      const out = ease.inCubic(seg(t, w('свалку') - 0.2, w('свалку') + 0.3));
      const n = 1240 + Math.pow(seg(t, tSofta + 0.7, tSotni + 1.1), 1.6) * 412000 + seg(t, tSotni + 1.1, w('свалку')) * 3800;
      counterNumber.textContent = `+${fmt(n)}`;
      place(counter, W / 2, H * (TALL ? 0.68 : 0.78) + (1 - k) * 40 - out * 60, `scale(${(0.9 + 0.1 * k) * (TALL ? 1.15 : 1)})`);
      counter.style.opacity = String(k * (1 - out));
    }
    if (visible(moreHolder, t > w('каждым') - 0.2 && t < tSotni + 0.1)) {
      reveal(moreLine, t, { dur: 0.42 });
      const out = ease.inCubic(seg(t, tSotni - 0.35, tSotni + 0.05));
      place(moreHolder, W / 2, H * (TALL ? 0.36 : 0.38) - out * 40);
      moreHolder.style.opacity = String(1 - out);
      moreHolder.style.filter = out > 0 ? `blur(${out * 16}px)` : '';
    }
    if (visible(dumpHolder, t > tSotni - 0.15 && t < BEATS.lift[0] + 0.1)) {
      reveal(dumpLine, t, { dur: 0.42 });
      const hit = w('свалку') + 0.05;
      const shake = t > hit ? Math.exp(-(t - hit) * 7) * 12 : 0;
      const out = ease.inCubic(seg(t, BEATS.lift[0] - 0.45, BEATS.lift[0] + 0.05));
      place(dumpHolder, W / 2 + noise1(t * 40, 11) * shake, H * (TALL ? 0.3 : 0.3) + noise1(t * 37, 12) * shake - out * 40);
      dumpHolder.style.opacity = String(1 - out);
      dumpHolder.style.filter = out > 0 ? `blur(${out * 16}px)` : '';
    }
    if (visible(meltHolder, t > w('А', 9) - 0.2 && t < w('как', 10) + 0.1)) {
      reveal(meltLine, t, { dur: 0.42 });
      const out = ease.inCubic(seg(t, w('как', 10) - 0.35, w('как', 10) + 0.05));
      place(meltHolder, W / 2, H * (TALL ? 0.17 : 0.13) - out * 30);
      meltHolder.style.opacity = String(1 - out);
      meltHolder.style.filter = out > 0 ? `blur(${out * 14}px)` : '';
    }
    if (visible(seaHolder, t > w('как', 10) - 0.2 && t < tShelves + 0.2)) {
      reveal(seaLine, t, { dur: 0.45, rise: 0.25, blur: 16 });
      const out = ease.inCubic(seg(t, tShelves - 0.2, tShelves + 0.15));
      place(seaHolder, W / 2, H * (TALL ? 0.72 : 0.83) + out * H * 0.3);
      seaHolder.style.opacity = String(1 - out);
      seaHolder.style.filter = out > 0 ? `blur(${out * 20}px)` : '';
    }

    // 3a · panels: in from above on the first whip, out below on the second
    if (visible(panels, t > tShelves - 0.2 && t < tGiants + 0.3)) {
      const inK = ease.outCubic(seg(t, tShelves - 0.05, tShelves + 0.4));
      const outK = ease.inCubic(seg(t, tGiants - 0.3, tGiants + 0.15));
      panels.style.transform = `translateY(${(-(1 - inK) * 0.5 + outK * 0.6) * H}px)`;
      panels.style.filter = inK < 1 || outK > 0 ? `blur(${((1 - inK) + outK) * 24}px)` : '';
      panels.style.opacity = String(clamp(inK * 1.5) * (1 - outK));
      const pw = TALL ? 900 : 540, ph = TALL ? 520 : 680, pgap = TALL ? 40 : 44;
      const count = 1 + ease.inOutCubic(seg(t, w('подборки') - 0.4, w('подборки') + 0.05)) + ease.inOutCubic(seg(t, w('алгоритмы') - 0.4, w('алгоритмы') + 0.05));
      [[p1, w('Площадки')], [p2, w('подборки')], [p3, w('алгоритмы')]].forEach(([panel, at], index) => {
        const k = spring(t, at - 0.32, { stiffness: 150, damping: 14 });
        const offset = (index - (count - 1) / 2) * ((TALL ? ph : pw) + pgap);
        const px = TALL ? W / 2 : W / 2 + offset, py = TALL ? H / 2 + offset : H / 2;
        const lit = ease.outCubic(seg(t, at - 0.2, at + 0.2));
        const next = [w('подборки'), w('алгоритмы'), w('наверху')][index];
        const dim = ease.inOutCubic(seg(t, next - 0.25, next + 0.1));
        panel.style.opacity = String(clamp(k * 1.4) * (1 - dim * 0.55));
        panel.style.transform = `translate(${px - pw / 2}px, ${py - ph / 2 + (1 - clamp(k, 0, 1.2)) * 120}px) scale(${(0.9 + 0.1 * k) * (1 - dim * 0.05)})`;
        panel.style.filter = dim > 0 ? `saturate(${1 - dim * 0.7})` : '';
        panel.style.borderColor = `rgba(255,255,255,${0.08 + lit * (1 - dim) * 0.14})`;
      });
      // Store: tiles pour in, the grid squeezes, the extra ones spill over the edge.
      const cols = TALL ? 10 : 5, size = 76, gap = 18, x0 = TALL ? 40 : 46, y0 = 118;
      const usable = (TALL ? 520 : 680) - y0 - (TALL ? 150 : 170);
      const crowd = ease.inOutCubic(seg(t, w('Площадки'), wEnd('забиты') + 0.1));
      tiles.forEach(({ tile, at, spin, drift }, index) => {
        const k = spring(t, at, { stiffness: 210, damping: 15 });
        const row = Math.floor(index / cols), col = index % cols;
        const rowStep = lerp(size + gap, (usable - size) / Math.ceil(tiles.length / cols - 1), crowd);
        let x = x0 + col * (size + gap) * (TALL ? 0.84 : 1.0), y = y0 + row * rowStep;
        let rot = 0, alpha = clamp(k * 2);
        const spill = y > y0 + usable && crowd > 0.5;
        if (y > y0 + usable) {
          const f = seg(t, at + 0.15, at + 1.4);
          y = y0 + usable + ease.inQuad(f) * 420;
          x += drift * f;
          rot = spin * f * 3;
          alpha *= 1 - f;
        }
        tile.style.transform = `translate(${x}px, ${y - (1 - clamp(k, 0, 1.3)) * 160}px) rotate(${rot}rad) scale(${0.6 + 0.4 * clamp(k, 0, 1.15)})`;
        tile.style.opacity = String(alpha);
        tile.style.zIndex = spill ? '2' : '1';
      });
      // Collection: ages to sepia, dust settles, the stamp slams on «устарели».
      const age = ease.inOutCubic(seg(t, w('подборки'), wEnd('устарели')));
      list.style.filter = `sepia(${age * 0.85}) saturate(${1 - age * 0.45}) brightness(${1 - age * 0.3}) contrast(${1 - age * 0.15})`;
      const st = ease.outExpo(seg(t, w('устарели') + 0.05, w('устарели') + 0.3));
      stamp.style.opacity = String(clamp(st * 3));
      stamp.style.transform = `rotate(-12deg) scale(${lerp(2.2, 1, st)})`;
      dusts.forEach(({ d, x, y, s, v }) => {
        const pw = TALL ? 900 : 540, ph = TALL ? 520 : 680;
        d.style.transform = `translate(${x * pw}px, ${((y + (t - 13) * v * 0.08) % 1) * ph}px) scale(${s})`;
        d.style.opacity = String(age * 0.8);
      });
      // Recommender: the reel spins and lands on a flashlight for someone who searched space games.
      const rowH = TALL ? 220 : 330;
      const spinK = ease.outCubic(seg(t, w('алгоритмы') - 0.1, w('себе') + 0.05));
      strip.style.transform = `translateY(${-spinK * reelItems.length * 3 * rowH}px)`;
      strip.style.filter = spinK > 0 && spinK < 0.92 ? `blur(${(1 - spinK) * 10}px)` : '';
      const m = ease.outCubic(seg(t, w('себе') - 0.05, w('себе') + 0.3));
      match.style.opacity = String(m);
      match.style.transform = `translateY(${(1 - m) * 20}px)`;
    }

    // 3b · price tags on the tops, then the push
    const tops = world.state.labels.tops;
    // Where each tag wants to be (on its giant top), then pushed apart so no two overlap.
    const spots = tops ? tops.map(top => { const p = world.project(top); return { x: clamp(p.x, 200, W - 200), y: Math.max(p.y - 30, TALL ? 300 : 110), visible: p.visible }; }) : [];
    const minGap = TALL ? 330 : 360;
    for (let pass = 0; pass < 4; pass += 1) {
      const order = spots.map((s, i) => i).sort((a, b) => spots[a].x - spots[b].x);
      for (let j = 1; j < order.length; j += 1) {
        const a = spots[order[j - 1]], b = spots[order[j]];
        const lack = minGap - (b.x - a.x);
        if (lack > 0 && Math.abs(a.y - b.y) < 90) { a.x -= lack / 2; b.x += lack / 2; }
      }
      spots.forEach(s => { s.x = clamp(s.x, 200, W - 200); });
    }
    tags.forEach((tag, index) => {
      const on = visible(tag.el, Boolean(tops) && t > tag.at - 0.2 && t < w('Их', 19) + 0.1);
      if (!on) return;
      const p = spots[index];
      const k = spring(t, tag.at - 0.15, { stiffness: 160, damping: 13 });
      const out = ease.inCubic(seg(t, w('Их', 19) - 0.55, w('Их', 19) - 0.1));
      place(tag.el, p.x, p.y, `scale(${(0.6 + 0.4 * clamp(k, 0, 1.2)) * (TALL ? 0.92 : 1)})`);
      tag.el.style.opacity = String(clamp(k * 1.5) * (1 - out) * (p.visible ? 1 : 0));
      const roll = ease.outCubic(seg(t, tag.at - 0.1, tag.at + 0.7));
      tag.el.querySelector('b').textContent = `$ ${fmt(tag.value * roll)}`;
    });
    if (visible(topHolder, t > w('наверху') - 0.2 && t < w('Их', 19))) {
      reveal(topLine, t, { dur: 0.42 });
      const out = ease.inCubic(seg(t, w('Их', 19) - 0.45, w('Их', 19) - 0.05));
      place(topHolder, W / 2, H * (TALL ? 0.7 : 0.8) + out * 40);
      topHolder.style.opacity = String(1 - out);
      topHolder.style.filter = out > 0 ? `blur(${out * 14}px)` : '';
    }
    if (visible(pushHolder, t > w('Их', 19) - 0.2 && t < SCENES.dotop[0] + 0.15)) {
      reveal(pushLine, t, { dur: 0.32, rise: 0.4, blur: 14, scaleFrom: 1.25 });
      const hit = w('не', 19.5) + 0.06;
      const shake = t > hit ? Math.exp(-(t - hit) * 7) * 14 : 0;
      const out = ease.inCubic(seg(t, wEnd('сдвинуть') - 0.05, SCENES.dotop[0] + 0.1));
      place(pushHolder, W / 2 + noise1(t * 40, 8) * shake, H * (TALL ? 0.3 : 0.24) + noise1(t * 36, 9) * shake);
      pushHolder.style.opacity = String(1 - out);
      pushHolder.style.filter = out > 0 ? `blur(${out * 16}px)` : '';
    }
  }
  return { update };
}
