import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { logoRelief, logoReliefFilter, logoLive, logoPath, logoWay } from '../src/icons.js';
import { iconFiles } from '../scripts/icons.mjs';
import { cleanPostFields, cleanPage, richText, linkKind, themeVars, themeClass, inkFor, pageHtml, fontFamiliesFor } from '../src/page.js';

test('post fields keep only known values', () => {
  const fields = cleanPostFields({ stage: 'launch', platforms: ['mac', 'mac', 'amiga', 'web'], pricing: 'free', seeking: 'testers', ai: 'yes', madeWith: 'Godot, , Unity', links: ['https://github.com/a/b', 'ftp://x', 'https://github.com/a/b'], theme: { bg: '#ABCDEF', accent: 'blue', font: 'comic' } });
  assert.equal(fields.stage, '');
  assert.deepEqual(fields.platforms, ['mac', 'web']);
  assert.deepEqual(fields.seeking, [], 'a string is not a list');
  assert.equal(fields.ai, false, 'only true turns the AI badge on');
  assert.deepEqual(fields.madeWith, ['Godot', 'Unity']);
  assert.deepEqual(fields.links, ['https://github.com/a/b']);
  assert.deepEqual(fields.theme, { bg: '#abcdef', accent: '', font: 'sans' });
});

test('page blocks: styles are whitelisted, media needs an approved file', () => {
  const blocks = cleanPage([
    { type: 'text', text: 'Hi', size: 'huge', weight: 950, font: 'pixel', color: 'url(x)', align: 'center', onclick: 'x' },
    { type: 'list', items: 'one\n\ntwo' },
    { type: 'image', url: '/uploads/i-1.png' },
    { type: 'video', url: '/uploads/v-1.mp4' },
    { type: 'button', url: 'javascript:alert(1)' },
    { type: 'divider' },
    { type: 'heading', text: '   ' }
  ], block => block.url === '/uploads/v-1.mp4' ? { url: block.url, type: 'video' } : null);
  assert.deepEqual(blocks, [
    { type: 'text', text: 'Hi', font: 'pixel', align: 'center' },
    { type: 'list', items: ['one', 'two'] },
    { type: 'video', url: '/uploads/v-1.mp4' },
    { type: 'divider' }
  ]);
  assert.equal(cleanPage(Array.from({ length: 50 }, () => ({ type: 'divider' }))).length, 30);
});

test('rich text formats bold, italic and safe links, and nothing else', () => {
  assert.equal(richText('**Жирно** и _курсив_'), '<b>Жирно</b> и <i>курсив</i>');
  assert.match(richText('[Steam](https://store.steampowered.com/app/1?a=1&b=2)'), /<a href="https:\/\/store\.steampowered\.com\/app\/1\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow ugc">Steam<\/a>/);
  assert.equal(richText('[x](javascript:alert(1))'), '[x](javascript:alert(1))');
  assert.equal(richText('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.doesNotMatch(pageHtml([{ type: 'text', text: '"><script>alert(1)</script>', color: '#fff;background:red' }]), /<script|background/);
});

test('the site wears one accent, mint-turquoise, with text on it that can be read; a page with its own colours keeps them', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  const root = css.match(/^:root \{ --hot: (#\w{6}); --hot-ink: (#\w{6});[^\n]*--grad: linear-gradient\(120deg, (#\w{6}), (#\w{6}) 48%, (#\w{6})\)/m);
  assert.ok(root, 'the accent is set in one place');
  assert.equal(root[1], '#5fcdbc');
  const light = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
  for (const shade of [root[1], root[3], root[4], root[5]]) assert.ok(contrast(shade, root[2]) >= 7, `${shade} under its ink`);
  const pale = css.match(/--hot: (#\w{6}); --hot-ink: #fff; --grad: linear-gradient\(120deg, (#\w{6}), (#\w{6}) 48%, (#\w{6})\); --grad-ink: #fff/);
  for (const shade of pale.slice(1)) assert.ok(contrast(shade, '#ffffff') >= 4.5, `${shade}, the deep green of the light theme under white`);
  assert.doesNotMatch(css, /#(?:f23f5d|f4633f|ff4f63|ff2e63|ff5f3d)\b/i, 'no coral of the old gradient');
  const own = themeVars({ bg: '#101014', accent: '#c4f56f' });
  for (const name of ['hot', 'hot-wash']) assert.match(own, new RegExp(`--${name}:#c4f56f`));
  assert.match(own, /--grad:linear-gradient\(#c4f56f,#c4f56f\);--grad-ink:#141714/);
  assert.doesNotMatch(themeVars({}), /--hot|--grad/, 'a page without colours of its own takes the site\'s');
});

test('a light page has no black fills and no black text: deep green under white, soft words that still read', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  const light = hex => [1, 3, 5].map(at => parseInt((hex.length === 4 ? hex.replace(/\w/g, '$&$&') : hex).slice(at, at + 2), 16) / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
  const sets = [...css.matchAll(/color-scheme: light; (--bg: [^}]+)\}/g)].map(([, set]) => set.trim());
  assert.equal(sets.length, 4, 'the light page and the sheets over the feed, by choice and by the phone');
  assert.equal(new Set(sets).size, 1, 'the same everywhere');
  const value = name => sets[0].match(new RegExp(`--${name}: ([^;]+);`))[1];
  assert.ok(contrast(value('accent'), value('accent-ink')) >= 4.5 && light(value('accent')) > 0.1, 'chosen chips and buttons are green, not black');
  assert.ok(contrast(value('text'), value('surface')) < 14, 'text is softer than black');
  for (const name of ['text', 'muted', 'dim']) for (const under of ['surface', 'bg', 'surface-2', 'surface-3']) assert.ok(contrast(value(name), value(under)) >= 4.5, `--${name} on --${under}`);
  assert.doesNotMatch(css, /background: var\(--text\); color/, 'a filled button takes --accent, the colour of text would be black here');
  assert.match(css, /\.award::before \{[^}]*radial-gradient\(circle /, 'the light behind a medal is round');
  assert.match(css, /\.award-g0 \{ --award-glow: transparent; \}/, 'and an award not earned yet has none');
});

test('the AI world wears steel and platinum: one set of colours, read on a light and on a dark page, no violet', async () => {
  const [css, app] = await Promise.all(['styles.css', 'app.js'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
  const light = hex => [1, 3, 5].map(at => parseInt((hex.length === 4 ? hex.replace(/\w/g, '$&$&') : hex).slice(at, at + 2), 16) / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
  const sets = [...css.matchAll(/--ai: (#\w+); --ai-ink: (#\w+); --ai-tint: (#\w+); --ai-tint-ink: (#\w+); --ai-2: (#\w+); --ai-metal: linear-gradient\(120deg, (#\w+), (#\w+) 48%, (#\w+)\)/g)];
  assert.equal(new Set(sets.map(([set]) => set)).size, 2, 'a dark set and a light one, the same wherever they are repeated');
  for (const [, fill, ink, tint, tintInk, glint, ...metal] of sets) {
    const page = ink === '#fff' ? '#ffffff' : '#151917';
    for (const shade of [fill, ...metal]) assert.ok(contrast(shade, ink) >= 4.5, `${shade} under its ink`);
    assert.ok(contrast(tint, tintInk) >= 4.5 && contrast(tint, page) >= 4.5, `${tint} as an icon on a card`);
    assert.ok(contrast(glint, page) >= 4.5, `${glint}, the glint of a task that runs`);
  }
  const section = css.split('\n').filter(line => /data-section="ai"|\.(?:ai-|n-core|n-ring|lock-|linux-|agent-orb|ts-|house-ai|tip-ai|tip-pc)/.test(line)).join('\n') + app.slice(app.indexOf('  ai: [', app.indexOf('const promoRibbons')), app.indexOf('  sparks: [', app.indexOf('const promoRibbons')));
  for (const [hex] of section.matchAll(/#[0-9a-f]{6}\b/gi)) {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
    assert.ok(!(b > g + 40 && r > g + 8), `${hex} is violet`);
  }
});

test('a person\'s help and the statistics are read on a light and on a dark page: marks, letters and blank medals', async () => {
  const [css, app] = await Promise.all(['styles.css', 'app.js'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
  const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
  const mix = (a, share, b) => a.map((value, index) => value * share + b[index] * (1 - share));
  const light = color => color.map(value => value / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
  const shades = css.match(/:is\(\.contrib, \.st-page\) \{([^}]*)\}/)[1];
  const share = name => Number(shades.match(new RegExp(`--${name}: color-mix\\(in srgb, [^ ]+ (\\d+)%`))[1]) / 100;
  const mint = rgb('#5fcdbc');
  for (const [theme, hot, surface, text] of [['light', '#297468', '#eff3f1', '#25332f'], ['dark', '#5fcdbc', '#1c211e', '#f1f4ec']]) {
    const tile = mix(mint, share('hot-tile'), rgb(surface));
    assert.ok(contrast(rgb(hot), tile) >= 3, `${theme}: a mark on its tile`);
    assert.ok(contrast(mix(rgb(hot), share('hot-letters'), rgb(text)), tile) >= 4.5, `${theme}: letters on a tile`);
    assert.ok(contrast(mix(rgb(hot), share('chart'), mint), rgb(surface)) >= 3, `${theme}: a line of a chart`);
  }
  for (const [, medal] of css.matchAll(/\.award\.locked \{([^}]*--blank-hi[^}]*)\}/g)) {
    const of = name => rgb(medal.match(new RegExp(`--${name}: (#\\w{6})`))[1]);
    assert.ok(contrast(of('blank-mark-lo'), of('blank-field')) >= 2.5, 'the emblem of a medal not earned yet');
  }
  // The colour of a profile's theme never reached this page, so its fallback, plain black, painted everything.
  const page = css.slice(css.indexOf('/* «Вклад»'), css.indexOf('.pcard-actions {'));
  assert.doesNotMatch(page, /var\(--look/);
  // `.empty` is the big note of an empty list with its padding: a bar of a chart wearing it pushed the rest off the screen.
  assert.doesNotMatch(app, /class="[cs]t?-?bar\$\{[^}]*'[^']*\bempty\b/);
});

test('the logo is one drawing: the page, the tab icon and the app icons all take it from icons.js', async () => {
  const page = await readFile(new URL('../src/index.html', import.meta.url), 'utf8');
  assert.ok(page.includes(logoReliefFilter), 'the page holds the filter that logoRelief points at');
  assert.ok(page.includes(logoWay), 'and the shape that keeps the moving light inside the letter');
  assert.ok(page.includes(`id="start-logo" aria-hidden="true">${logoLive}</div>`), 'the first screen moves the same logo as the app');
  assert.match(logoRelief, /filter="url\(#logo-relief\)"/);
  assert.match(logoReliefFilter, /^<filter id="logo-relief"/);
  assert.ok(page.match(/<link rel="icon" href="([^"]+)"/)[1].includes(`d='${logoPath}'`), 'the tab icon');
  assert.equal(logoPath.match(/Z/g).length, 2, 'the D and its dot');
  // The pixels, not the files: how they are packed depends on the version of Node.
  const pixels = png => { const at = png.indexOf('IDAT'); return inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4))); };
  for (const name of ['icon-192', 'icon-512', 'icon-maskable-512', 'apple-touch-icon', 'badge-96']) {
    const [kept, drawn] = [await readFile(new URL(`../src/${name}.png`, import.meta.url)), iconFiles()[`${name}.png`]];
    assert.ok(pixels(kept).equals(pixels(drawn())), `${name}.png is out of date: run node scripts/icons.mjs`);
  }
});

test('the moving logo keeps its own class names, and stands still for those who ask for less motion', async () => {
  const [start, styles] = await Promise.all(['start.css', 'styles.css'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
  // styles.css comes after start.css: a rule there for the same bare class would repaint the tile (a dark one, once).
  for (const name of new Set([...logoLive.matchAll(/class="([^"]+)"/g)].flatMap(match => match[1].split(' ')))) {
    assert.match(start, new RegExp(`\\.${name}\\b`), `${name} has its look in start.css`);
    assert.doesNotMatch(styles, new RegExp(`(?:^|[,}]\\s*)\\.${name}\\s*[,{]`, 'm'), `${name} belongs to start.css`);
  }
  const still = start.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g, '').replace(/@media \(prefers-reduced-motion: no-preference\) \{.*\}\n/g, '');
  assert.doesNotMatch(still, /animation: lm-(?:tile|dot|run)/);
});

test('store links are recognised by domain, and colours pick readable text', () => {
  assert.equal(linkKind('https://store.steampowered.com/app/1').kind, 'steam');
  assert.equal(linkKind('https://someone.itch.io/game').kind, 'itch');
  assert.equal(linkKind('https://apps.apple.com/app/id1').label, 'App Store');
  assert.deepEqual([linkKind('https://example.org/').kind, linkKind('https://example.org/').label], ['site', 'example.org']);
  assert.equal(linkKind('javascript:alert(1)'), null);
  assert.equal(inkFor('#0f1110'), '#f4f6ef');
  assert.equal(inkFor('#ff8a3d'), '#141714', 'dark text on orange reads better than white');
  assert.match(themeVars({ bg: '#f5efe6' }), /--page-accent:#141714/, 'light pages get a dark default accent');
  for (const plain of [{}, { accent: '#f2f1ee' }]) assert.match(themeVars(plain), /--page-accent:var\(--plain, var\(--text\)\);--page-accent-ink:var\(--plain-ink, var\(--surface\)\)/, 'a page without colours of its own is seen in the light theme too');
  assert.match(themeVars({ bg: '#101014', accent: '#f2f1ee' }), /--page-accent:#f2f1ee/);
  assert.equal(themeClass({ bg: '#f5efe6', font: 'serif' }), 'pf-serif themed is-light');
  assert.deepEqual(fontFamiliesFor({ theme: { font: 'display' }, page: [{ font: 'mono' }, { font: 'sans' }] }), ['display', 'mono']);
});
