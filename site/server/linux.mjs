// The files of the Linux that runs in a phone's page (src/linux.js), all from this server, so the page needs no
// other site: unkernel's browser SDK and kernel (npm `unkernel`: the SDK is MIT, the kernel GPL-2.0), a distro
// image, and xterm.js for the terminal. The distro image is not in the npm package: it is downloaded once from
// unkernel's GitHub release of the same version, checked against the size and SHA-256 below, and kept in
// DATA_DIR. The page reads it lazily, with Range requests, so a boot fetches only the blocks it touches.
//
// Every unkernel URL carries the version (/vendor/unkernel/<version>/…), so it is cached for good; a new version
// of the package is a new address. Claude Code and Codex are not here: the person's Linux downloads them from
// Anthropic and OpenAI itself, through the Wisp network (wisp.mjs).
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { brotliCompress, gzip, constants as zlibConstants } from 'node:zlib';

export const UNKERNEL_VERSION = '0.3.0-261202-b033dc7';
// The release's distros.json, for this version.
export const DISTROS = {
  debian: { size: 77791232, sha256: '3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450' },
  alpine: { size: 4046848, sha256: '2826402c876e22d1ac0fa07d9324eb66273234aaaf8e81b8b8521db517e3c395' }
};
export const DEFAULT_DISTRO = 'debian';
const RELEASE = `https://github.com/pithings/unkernel/releases/download/v${UNKERNEL_VERSION}`;
// A Range answer is at most this long: the SDK asks for what it needs and comes back for more.
const RANGE_LIMIT = 8 * 1024 * 1024;
const FOREVER = 'public, max-age=31536000, immutable';

const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);
const types = { '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.erofs': 'application/octet-stream' };

function encodingFor(request) {
  const accepted = String(request.headers['accept-encoding'] || '');
  return /\bbr\b/.test(accepted) ? 'br' : /\bgzip\b/.test(accepted) ? 'gzip' : '';
}

// `root` is the site's folder (node_modules is under it), `dataDir` where downloaded images are kept. `fetch` and
// `release` are for tests.
export function createLinuxFiles({ root, dataDir, fetch = globalThis.fetch, release = RELEASE, distros = DISTROS, version = UNKERNEL_VERSION }) {
  const dist = path.join(root, 'node_modules', 'unkernel', 'dist');
  const xterm = path.join(root, 'node_modules', '@xterm');
  const imageDir = path.join(dataDir, 'unkernel', version);
  // Compressed copies of the SDK, the kernel and xterm, made once, off the request's way.
  const packed = new Map();
  const downloads = new Map();

  const packedCopy = (file, encoding) => {
    const key = `${file}|${encoding}`;
    if (!packed.has(key)) {
      const work = readFile(file).then(raw => encoding === 'br'
        ? brotli(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 9, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        : gzipAsync(raw, { level: 9 }));
      work.catch(() => packed.delete(key));
      packed.set(key, work);
    }
    return packed.get(key);
  };

  // One of the SDK's or xterm's files: compressed, cached for good when the address has the version.
  async function sendFile(request, response, file, cache) {
    let info;
    try { info = await stat(file); } catch { info = null; }
    if (!info?.isFile()) { response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return response.end('Файл не найден'); }
    const type = types[path.extname(file)] || 'application/octet-stream';
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const headers = { 'Content-Type': type, 'Cache-Control': cache, ETag: etag, Vary: 'Accept-Encoding', 'Cross-Origin-Resource-Policy': 'same-origin' };
    if (request.headers['if-none-match'] === etag) { response.writeHead(304, headers); return response.end(); }
    const encoding = encodingFor(request);
    if (encoding) {
      const body = await packedCopy(file, encoding).catch(() => null);
      if (body) {
        response.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': body.length });
        return response.end(request.method === 'HEAD' ? undefined : body);
      }
    }
    response.writeHead(200, { ...headers, 'Content-Length': info.size });
    if (request.method === 'HEAD') return response.end();
    await pipeline(createReadStream(file), response).catch(() => response.destroy());
  }

  // The image on this server's disk, downloaded and checked the first time it is asked for. Several pages asking
  // at once share one download.
  async function distroFile(name) {
    const known = distros[name];
    const file = path.join(imageDir, `${name}.erofs`);
    const info = await stat(file).catch(() => null);
    if (info?.size === known.size) return file;
    if (!downloads.has(name)) {
      const work = (async () => {
        await mkdir(imageDir, { recursive: true });
        const partial = `${file}.part`;
        const answer = await fetch(`${release}/${name}.erofs`, { redirect: 'follow' });
        if (!answer.ok || !answer.body) throw new Error(`download ${name}: HTTP ${answer.status}`);
        const hash = createHash('sha256');
        let size = 0;
        const counted = Readable.fromWeb(answer.body).on('data', chunk => { hash.update(chunk); size += chunk.length; });
        try {
          await pipeline(counted, createWriteStream(partial));
          if (size !== known.size || hash.digest('hex') !== known.sha256) throw new Error(`download ${name}: the image does not match the release (${size} bytes)`);
          await rename(partial, file);
        } catch (error) {
          await rm(partial, { force: true });
          throw error;
        }
        console.log(`linux: образ ${name} ${version} скачан (${(size / 1048576).toFixed(1)} МБ)`);
        return file;
      })();
      downloads.set(name, work);
      work.finally(() => downloads.delete(name)).catch(() => {});
    }
    return downloads.get(name);
  }

  async function sendDistro(request, response, name) {
    let file;
    try { file = await distroFile(name); } catch (error) {
      console.error('linux:', error.message);
      response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' });
      return response.end('Образ Linux пока не загрузился на сервер');
    }
    const total = distros[name].size;
    const headers = { 'Content-Type': types['.erofs'], 'Cache-Control': FOREVER, 'Accept-Ranges': 'bytes', ETag: `"${distros[name].sha256.slice(0, 16)}"`, 'Cross-Origin-Resource-Policy': 'same-origin' };
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(request.headers.range || '').trim());
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
      const asked = range[1] && range[2] ? Math.min(total - 1, Number(range[2])) : total - 1;
      if (start >= total || start > asked) { response.writeHead(416, { ...headers, 'Content-Range': `bytes */${total}` }); return response.end(); }
      const end = Math.min(asked, start + RANGE_LIMIT - 1);
      response.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': end - start + 1 });
      if (request.method === 'HEAD') return response.end();
      return pipeline(createReadStream(file, { start, end }), response).catch(() => response.destroy());
    }
    response.writeHead(200, { ...headers, 'Content-Length': total });
    if (request.method === 'HEAD') return response.end();
    return pipeline(createReadStream(file), response).catch(() => response.destroy());
  }

  return {
    version,
    // What the page needs to start: where the SDK and the image are.
    info(distro = DEFAULT_DISTRO) {
      const name = distros[distro] ? distro : DEFAULT_DISTRO;
      return { version, sdk: `/vendor/unkernel/${version}/web.mjs`, distro: name, image: `/vendor/unkernel/${version}/${name}.erofs`, wisp: '/wisp/', terminal: { module: '/vendor/xterm/xterm.mjs', fit: '/vendor/xterm/addon-fit.mjs', css: '/vendor/xterm/xterm.css' } };
    },
    // Fetch the default image ahead, so the first person does not wait for the server's download.
    warm(name = DEFAULT_DISTRO) { return distroFile(name); },
    // Answer a /vendor/unkernel/… or /vendor/xterm/… request; false when the path is not one of them.
    handle(request, response, pathname) {
      if (pathname.startsWith('/vendor/xterm/')) {
        const files = { 'xterm.mjs': ['xterm', 'lib', 'xterm.mjs'], 'xterm.css': ['xterm', 'css', 'xterm.css'], 'addon-fit.mjs': ['addon-fit', 'lib', 'addon-fit.mjs'] };
        const parts = files[pathname.slice('/vendor/xterm/'.length)];
        if (!parts) return false;
        return sendFile(request, response, path.join(xterm, ...parts), 'public, max-age=86400');
      }
      const match = /^\/vendor\/unkernel\/([\w.-]+)\/(web\.mjs|_chunks\/[\w-]+\.mjs|unkernel\.wasm|([a-z]+)\.erofs)$/.exec(pathname);
      if (!match || match[1] !== version) return false;
      if (match[3]) return distros[match[3]] ? sendDistro(request, response, match[3]) : false;
      return sendFile(request, response, path.join(dist, match[2]), FOREVER);
    }
  };
}
