import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLinuxFiles, DISTROS, UNKERNEL_VERSION } from '../server/linux.mjs';

// The Linux of a phone's page (src/linux.js): its SDK, kernel, image and terminal come from this server
// (server/linux.mjs); the image is downloaded once from unkernel's release and checked before it is served.
const root = fileURLToPath(new URL('../', import.meta.url));

// The files a server serves, on a port of its own, with a stand-in for GitHub.
async function filesServer({ image, sha256 = createHash('sha256').update(image).digest('hex'), delay = 0 } = {}) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-linux-'));
  const asked = [];
  const fakeFetch = async url => {
    asked.push(url);
    await new Promise(resolve => setTimeout(resolve, delay));
    return new Response(image);
  };
  const files = createLinuxFiles({ root, dataDir, fetch: fakeFetch, release: 'https://release.example', distros: { tiny: { size: image.length, sha256 } }, version: 'v-test' });
  const server = http.createServer(async (request, response) => {
    const handled = files.handle(request, response, new URL(request.url, 'http://x').pathname);
    if (handled === false) { response.writeHead(404); response.end(); return; }
    await handled;
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return { files, asked, dataDir, base, close: () => server.close() };
}

test('the SDK in node_modules is the version whose images are pinned', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'node_modules/unkernel/package.json'), 'utf8'));
  assert.equal(pkg.version, UNKERNEL_VERSION, 'a new unkernel needs the sizes and SHA-256 of its release\'s distros.json in server/linux.mjs');
  for (const [name, distro] of Object.entries(DISTROS)) {
    assert.ok(distro.size > 1024 * 1024, name);
    assert.match(distro.sha256, /^[0-9a-f]{64}$/, name);
  }
});

test('the image: downloaded once for everyone, then served in ranges', async () => {
  const image = Buffer.from(Array.from({ length: 300 * 1024 }, (_, index) => index % 251));
  const site = await filesServer({ image, delay: 100 });
  try {
    const url = `${site.base}/vendor/unkernel/v-test/tiny.erofs`;
    // Three pages at once share one download.
    const answers = await Promise.all([0, 1, 2].map(() => fetch(url, { headers: { Range: 'bytes=0-9' } })));
    assert.equal(site.asked.length, 1);
    assert.equal(site.asked[0], 'https://release.example/tiny.erofs');
    for (const answer of answers) {
      assert.equal(answer.status, 206);
      assert.equal(answer.headers.get('content-range'), `bytes 0-9/${image.length}`);
      assert.deepEqual(Buffer.from(await answer.arrayBuffer()), image.subarray(0, 10));
    }
    const middle = await fetch(url, { headers: { Range: 'bytes=1000-1999' } });
    assert.deepEqual(Buffer.from(await middle.arrayBuffer()), image.subarray(1000, 2000));
    assert.match(middle.headers.get('cache-control'), /immutable/);
    const tail = await fetch(url, { headers: { Range: 'bytes=-16' } });
    assert.deepEqual(Buffer.from(await tail.arrayBuffer()), image.subarray(image.length - 16));
    assert.equal((await fetch(url, { headers: { Range: `bytes=${image.length}-` } })).status, 416);
    const whole = await fetch(url);
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('accept-ranges'), 'bytes');
    assert.deepEqual(Buffer.from(await whole.arrayBuffer()), image);
    assert.equal(site.asked.length, 1, 'kept on the server\'s disk');
    // Another version or another image is not here.
    assert.equal((await fetch(`${site.base}/vendor/unkernel/v-other/tiny.erofs`)).status, 404);
    assert.equal((await fetch(`${site.base}/vendor/unkernel/v-test/other.erofs`)).status, 404);
    assert.deepEqual(site.files.info('tiny'), { version: 'v-test', sdk: '/vendor/unkernel/v-test/web.mjs', distro: 'tiny', image: '/vendor/unkernel/v-test/tiny.erofs', wisp: '/wisp/', terminal: { module: '/vendor/xterm/xterm.mjs', fit: '/vendor/xterm/addon-fit.mjs', css: '/vendor/xterm/xterm.css' } });
    assert.equal(site.files.info('../etc').distro, 'debian', 'an unknown distro is the default one');
  } finally {
    site.close();
  }
});

test('an image that does not match the release is refused and not kept', async () => {
  const site = await filesServer({ image: Buffer.from('not the image'), sha256: '0'.repeat(64) });
  const errors = console.error;
  console.error = () => {};
  try {
    const answer = await fetch(`${site.base}/vendor/unkernel/v-test/tiny.erofs`);
    assert.equal(answer.status, 503);
    assert.deepEqual(await readdir(path.join(site.dataDir, 'unkernel', 'v-test')), [], 'no file, no partial file');
  } finally {
    console.error = errors;
    site.close();
  }
});

test('the SDK, the kernel and the terminal: from node_modules, with the right types', async () => {
  const site = await filesServer({ image: Buffer.from('x') });
  try {
    const sdk = await fetch(`${site.base}/vendor/unkernel/v-test/web.mjs`, { headers: { 'Accept-Encoding': 'br' } });
    assert.equal(sdk.status, 200);
    assert.match(sdk.headers.get('content-type'), /^text\/javascript/);
    assert.equal(sdk.headers.get('content-encoding'), 'br');
    assert.match(await sdk.text(), /export \{/, 'fetch() unpacks it');
    const chunk = await fetch(`${site.base}/vendor/unkernel/v-test/_chunks/core.mjs`, { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(chunk.status, 200);
    await chunk.arrayBuffer();
    // The kernel compiles while it downloads only with this type.
    const kernel = await fetch(`${site.base}/vendor/unkernel/v-test/unkernel.wasm`, { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(kernel.status, 200);
    assert.equal(kernel.headers.get('content-type'), 'application/wasm');
    for (const name of ['xterm.mjs', 'addon-fit.mjs', 'xterm.css']) {
      const answer = await fetch(`${site.base}/vendor/xterm/${name}`, { headers: { 'Accept-Encoding': 'identity' } });
      assert.equal(answer.status, 200, name);
      await answer.arrayBuffer();
    }
    for (const bad of ['/vendor/unkernel/v-test/../package.json', '/vendor/unkernel/v-test/cli.mjs', '/vendor/xterm/package.json', '/vendor/unkernel/v-test/virgl.wasm']) {
      assert.equal((await fetch(`${site.base}${bad}`)).status, 404, bad);
    }
  } finally {
    site.close();
  }
});

test('the site lets the page compile WebAssembly and start the SDK\'s worker; /api/linux needs an account', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-linux-site-'));
  const port = 6050 + Math.floor(Math.random() * 40);
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '' }, stdio: 'ignore' });
  try {
    for (let tries = 0; ; tries += 1) {
      try { if ((await fetch(`${base}/healthz`)).ok) break; } catch {}
      if (tries > 150) throw new Error('server did not start');
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    const page = await fetch(`${base}/`);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval';/);
    assert.match(csp, /worker-src 'self' blob:;/);
    assert.doesNotMatch(csp, /'unsafe-eval'/, 'only WebAssembly, not eval');
    // CloudFront keeps a page's stored headers on «304»: a new policy has to change the page's tag.
    assert.ok(page.headers.get('etag').endsWith(`-${createHash('sha256').update(csp).digest('base64url').slice(0, 8)}"`), 'the policy is part of the ETag');
    await page.arrayBuffer();
    assert.equal((await fetch(`${base}/api/linux`)).status, 401);
    const sdk = await fetch(`${base}/vendor/unkernel/${UNKERNEL_VERSION}/web.mjs`, { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(sdk.status, 200);
    await sdk.arrayBuffer();
    assert.equal((await fetch(`${base}/vendor/unkernel/0.0.0/web.mjs`)).status, 404);
  } finally {
    server.kill();
  }
});
