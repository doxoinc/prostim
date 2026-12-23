// The logo pack for banners and ads: node pack.mjs → out/dotop-logo-pack/ (SVG and PNG) and out/dotop-logo-pack.zip.
// The mark comes from site/src/icons.js; the name is drawn as outlines (../spot/assets/shapes.json), so no font is needed.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { logoPath, logoReliefFilter } from '../../site/src/icons.js';
import { launch } from '../trailer/chrome.mjs';
const here = path => fileURLToPath(new URL(path, import.meta.url)), OUT = 'out/dotop-logo-pack/';
const loops = JSON.parse(await readFile(here('../spot/assets/shapes.json'), 'utf8')).dotop, all = loops.flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
const WHITE = '#ffffff', INK = '#0b332c', MINT = '#5fcdbc', DEEP = '#297468', f = n => +n.toFixed(2);
// The name as a path, `w` wide, its middle at (cx, cy).
const word = (w, cx, cy, fill) => { const k = w / (x1 - x0), d = loops.map(loop => `M${loop.map(([x, y]) => `${f(cx + (x - (x0 + x1) / 2) * k)} ${f(cy - (y - (y0 + y1) / 2) * k)}`).join('L')}Z`).join(''); return `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`; };
const wordHeight = w => w * (y1 - y0) / (x1 - x0);
const grad = '<linearGradient id="tile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#58c0ab"/><stop offset=".5" stop-color="#5fcdbc"/><stop offset="1" stop-color="#72dacd"/></linearGradient>';
// The tile with its mark, `s` wide, its corner at (x, y).
const tile = (x, y, s, { round = .225, flat } = {}) => `<g transform="translate(${f(x)} ${f(y)}) scale(${s / 64})"><rect width="64" height="64" rx="${f(64 * round)}" fill="url(#tile)"/><path d="${logoPath}" fill="#fff"${flat ? '' : ' filter="url(#logo-relief)"'}/></g>`;
const svg = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}" height="${f(h)}" viewBox="0 0 ${f(w)} ${f(h)}">${/#tile|#logo-relief/.test(inner) ? `<defs>${grad}${inner.includes('#logo-relief') ? logoReliefFilter : ''}</defs>` : ''}${inner}</svg>`;
// The mark without a tile, cropped to its own edges.
const mark = fill => `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="${f(1100 * 36.5 / 46.15)}" viewBox="8.3 13.75 46.15 36.5"><path d="${logoPath}" fill="${fill}"/></svg>`;
const across = (fill, plain) => { const s = 600, w = 1500, gap = 130, h = s; return plain ? (() => { const m = 560, mh = m * 34.5 / 44.15; return svg(m + 110 + w, 600, `<g transform="translate(0 ${f(300 - mh / 2)}) scale(${m / 44.15}) translate(-9.3 -14.75)"><path d="${logoPath}" fill="${fill}"/></g>${word(w, m + 110 + w / 2, 300, fill)}`); })() : svg(s + gap + w, h, tile(0, 0, s) + word(w, s + gap + w / 2, h / 2, fill)); };
const down = fill => { const s = 760, w = 1240, gap = 110, h = wordHeight(w); return svg(w, s + gap + h, tile((w - s) / 2, 0, s) + word(w, w / 2, s + gap + h / 2, fill)); };
const files = { // name: [picture, width of the PNG, background it is meant for]
  '1-tolko-logotip/dotop-ikonka': [svg(1024, 1024, tile(0, 0, 1024)), 2048],
  '1-tolko-logotip/dotop-ikonka-kvadrat': [svg(1024, 1024, tile(0, 0, 1024, { round: 0 })), 2048],
  '1-tolko-logotip/dotop-ikonka-ploskaya': [svg(1024, 1024, tile(0, 0, 1024, { flat: true })), 2048],
  '1-tolko-logotip/dotop-znak-belyj': [mark(WHITE), 2000, 'dark'],
  '1-tolko-logotip/dotop-znak-myatnyj': [mark(MINT), 2000, 'dark'],
  '1-tolko-logotip/dotop-znak-tyomnyj': [mark(INK), 2000],
  '2-logotip-s-imenem/dotop-gorizontalnyj-dlya-svetlogo-fona': [across(INK), 3000],
  '2-logotip-s-imenem/dotop-gorizontalnyj-dlya-tyomnogo-fona': [across(WHITE), 3000, 'dark'],
  '2-logotip-s-imenem/dotop-vertikalnyj-dlya-svetlogo-fona': [down(INK), 2000],
  '2-logotip-s-imenem/dotop-vertikalnyj-dlya-tyomnogo-fona': [down(WHITE), 2000, 'dark'],
  '3-odnim-cvetom/dotop-belyj': [across(WHITE, true), 3000, 'dark'],
  '3-odnim-cvetom/dotop-tyomnyj': [across(INK, true), 3000],
  '4-tolko-imya/dotop-imya-beloe': [svg(1500, wordHeight(1500), word(1500, 750, wordHeight(1500) / 2, WHITE)), 3000, 'dark'],
  '4-tolko-imya/dotop-imya-tyomnoe': [svg(1500, wordHeight(1500), word(1500, 750, wordHeight(1500) / 2, INK)), 3000]
};
await rm(here(OUT), { recursive: true, force: true });
const browser = await launch(), page = await browser.newPage(), sheet = [];
for (const [name, [picture, width, on]] of Object.entries(files)) {
  await mkdir(here(OUT + name.split('/')[0]), { recursive: true }); await writeFile(here(`${OUT}${name}.svg`), picture);
  const [w, h] = picture.match(/width="([\d.]+)" height="([\d.]+)"/).slice(1).map(Number), height = Math.round(width * h / w);
  await page.setViewport({ width, height }); await page.setContent(`<style>*{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${picture}`); await page.screenshot({ path: here(`${OUT}${name}.png`), omitBackground: true });
  sheet.push(`<figure class="${on || ''}"><div><img src="data:image/svg+xml;base64,${Buffer.from(picture).toString('base64')}"></div><figcaption>${name.split('/')[1]}</figcaption></figure>`); console.log(name, `${width}×${height}`);
}
await page.setViewport({ width: 1800, height: 1000 });
await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{background:#e4eeeb;padding:48px;font:600 19px Inter,-apple-system,sans-serif}main{display:grid;grid-template-columns:repeat(4,1fr);gap:24px}figure{background:#fff;border-radius:26px;padding:34px 26px 22px;color:#38544d}figure.dark{background:#0d1f1b;color:#a5c4bc}figure div{height:210px;display:grid;place-items:center}img{max-width:100%;max-height:210px;display:block}figcaption{margin-top:24px;text-align:center;font-size:16px;line-height:1.25;overflow-wrap:anywhere}</style><main>${sheet.join('')}</main>`);
await new Promise(done => setTimeout(done, 400)); await page.screenshot({ path: here(`${OUT}obzor.png`), fullPage: true }); await browser.close();
await writeFile(here(`${OUT}chitaj.txt`), `Логотип dotop

1-tolko-logotip     иконка с плиткой (со скруглением, квадратная, плоская без теней) и отдельно знак без фона
2-logotip-s-imenem  иконка и имя: горизонтальный и вертикальный, для светлого и тёмного фона
3-odnim-cvetom      знак и имя одним цветом: поверх фото, видео и ярких фонов
4-tolko-imya        только слово dotop

PNG вставляй в баннер, фон у них прозрачный. SVG нужен для печати и больших размеров: не теряет чёткость.
Если программа не показывает тень в dotop-ikonka.svg, бери PNG или плоскую иконку.

Цвета: мятный ${MINT}, тёмно-зелёный ${DEEP}, почти чёрный зелёный ${INK}, белый ${WHITE}
Плитка: переход от #58c0ab через ${MINT} к #72dacd, слева сверху вправо вниз

Свободное место вокруг логотипа: не меньше половины высоты иконки.
Не растягивай, не поворачивай и не добавляй внешнюю тень.
`);
await rm(here('out/dotop-logo-pack.zip'), { force: true }); execFileSync('zip', ['-qrX', 'dotop-logo-pack.zip', 'dotop-logo-pack'], { cwd: here('out/') });
