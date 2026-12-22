// The site's code the way a browser likes it. The sources stay as they are written (src/, two megabytes with the
// comments); when the server starts they are put together into a few small files with their contents in the name:
// /assets/app-<hash>.js, a part per lazily loaded module, /assets/styles-<hash>.css. A name never changes its
// contents, so browsers and the CDN keep such a file for a year, and a visit costs one small page and the data.
// Until the files are ready (a second or two) and wherever esbuild is missing, the page is served from src/.
//
// A page opened before a deploy may ask for a part it has not loaded yet: the files of earlier versions are kept in
// `keepDir` for two weeks.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const packBr = promisify(brotliCompress);
const packGz = promisify(gzip);
const KEEP_MS = 14 * 864e5;
const NAME = /^[\w-]+-[A-Z0-9]{8}\.(?:js|css)$/;
const types = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const pack = async (raw, quality = 10) => {
  const [br, gz] = await Promise.all([
    packBr(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }),
    packGz(raw, { level: 9 })
  ]);
  return { raw, br, gzip: gz };
};

export async function bundle(srcDir) {
  const { build } = await import('esbuild');
  const result = await build({
    absWorkingDir: srcDir,
    entryPoints: { app: 'app.js', styles: 'styles.css' },
    bundle: true, splitting: true, format: 'esm', minify: true, write: false, metafile: true, legalComments: 'none', charset: 'utf8', target: 'esnext',
    outdir: path.join(srcDir, '__assets'), publicPath: '/assets', entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]',
    // «/looks/…» and «/vendor/…» are addresses of the site, not files of this computer: the page loads them itself.
    plugins: [{ name: 'site-addresses', setup: ({ onResolve }) => onResolve({ filter: /^(\/|https:)/ }, args => (args.kind === 'entry-point' ? null : { path: args.path, external: true })) }],
    logLevel: 'silent'
  });
  const files = new Map(result.outputFiles.map(file => [path.basename(file.path), Buffer.from(file.contents)]));
  const outputs = Object.entries(result.metafile.outputs).map(([name, info]) => ({ ...info, name: path.basename(name) }));
  const entry = name => outputs.find(item => item.entryPoint === name)?.name || '';
  const app = outputs.find(item => item.entryPoint === 'app.js');
  // What app.js cannot start without: its shared parts, one after another.
  const needed = [];
  const follow = item => { for (const link of item?.imports || []) { const name = path.basename(link.path); if (link.kind !== 'import-statement' || link.external || needed.includes(name)) continue; needed.push(name); follow(outputs.find(output => output.name === name)); } };
  follow(app);
  return { files, app: app.name, styles: entry('styles.css'), english: entry('i18n-en.js'), needed };
}

export function createAssets({ srcDir, keepDir, log = () => {} }) {
  const files = new Map();
  let page = null;

  // The small scripts of the head go into the page itself; its Content-Security-Policy names them by their hash.
  async function pageOf(built) {
    const [html, start, isolate, first] = await Promise.all(['index.html', 'start.js', 'isolate.js', 'start.css'].map(name => readFile(path.join(srcDir, name), 'utf8')));
    const { transform } = await import('esbuild');
    const { code } = await transform(`${isolate}\nself.dotopEnglish=${JSON.stringify(`/assets/${built.english}`)};\n${start}`, { minify: true, target: 'es2019' });
    const inline = code.trim().replace(/<\/script/gi, '<\\/script');
    const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`index.html has no ${from}`); return text.replace(from, () => to); };
    let text = swap(html, '<script src="/isolate.js"></script>', `<script>${inline}</script>`);
    text = swap(text, '    <script src="/start.js"></script>\n', '');
    const { code: outline } = await transform(first, { loader: 'css', minify: true });
    // The outline comes with the page; the full styles stand below it (index.html), so it is drawn without them.
    text = swap(text, '<link rel="stylesheet" href="/start.css">', `<style>${outline.trim()}</style>\n    <link rel="preload" as="style" href="/assets/${built.styles}">\n    ${[built.app, ...built.needed].map(name => `<link rel="modulepreload" href="/assets/${name}">`).join('\n    ')}`);
    text = swap(text, '<link rel="stylesheet" href="/styles.css">', `<link rel="stylesheet" href="/assets/${built.styles}">`);
    text = swap(text, '<script type="module" src="/app.js"></script>', `<script type="module" src="/assets/${built.app}"></script>`);
    const packed = await pack(Buffer.from(text));
    return { ...packed, tag: createHash('sha256').update(text).digest('base64url').slice(0, 16), scriptHash: `'sha256-${createHash('sha256').update(inline).digest('base64')}'` };
  }

  async function keep() {
    if (!keepDir) return;
    await mkdir(keepDir, { recursive: true });
    const now = new Date();
    for (const [name, file] of files) {
      const target = path.join(keepDir, name);
      await stat(target).then(() => utimes(target, now, now), () => writeFile(target, file.raw));
    }
    for (const name of await readdir(keepDir)) {
      const info = await stat(path.join(keepDir, name)).catch(() => null);
      if (NAME.test(name) && !files.has(name) && info && Date.now() - info.mtimeMs > KEEP_MS) await unlink(path.join(keepDir, name)).catch(() => {});
    }
  }

  const ready = (async () => {
    try {
      const at = Date.now();
      const built = await bundle(srcDir);
      for (const [name, raw] of built.files) files.set(name, { ...(await pack(raw)), type: types[path.extname(name)] });
      const made = await pageOf(built);
      // The service worker keeps this version's files, by name (src/sw.js), instead of the sources'.
      const list = names => JSON.stringify(names.map(name => `/assets/${name}`));
      const worker = (await readFile(path.join(srcDir, 'sw.js'), 'utf8'))
        .replace(/^const SHELL = .*$/m, () => `const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/badge-96.png'];`)
        .replace(/^const ASSETS = .*$/m, () => `const ASSETS = ${list([...built.files.keys()])};`)
        .replace(/^const ASSETS_FIRST = .*$/m, () => `const ASSETS_FIRST = ${list([built.styles, built.app, ...built.needed])};`);
      page = { ...made, worker: { ...(await pack(Buffer.from(worker))), tag: createHash('sha256').update(worker).digest('base64url').slice(0, 16) } };
      log(`Страница собрана за ${Date.now() - at} мс: ${Math.round(files.get(built.app).br.length / 1024)} КБ кода, ${Math.round(files.get(built.styles).br.length / 1024)} КБ стилей`);
      (await import('esbuild')).stop();
      await keep().catch(error => log(`Прошлые версии страницы не сохранены: ${error.message}`));
      return true;
    } catch (error) {
      page = null;
      log(`Страница отдаётся из исходников: ${error.message}`);
      return false;
    }
  })();

  return {
    ready,
    page: () => page,
    async file(name) {
      if (files.has(name)) return files.get(name);
      if (!NAME.test(name) || !keepDir) return null;
      const raw = await readFile(path.join(keepDir, name)).catch(() => null);
      return raw && { ...(await pack(raw, 5)), type: types[path.extname(name)] };
    }
  };
}
