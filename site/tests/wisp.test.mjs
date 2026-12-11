import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicAddress, serveWisp, WISP_BUFFER, wispHostAllowed } from '../server/wisp.mjs';

// The network of the Linux in a phone's page: a Wisp v1 proxy that only a signed-in person's page may open, and
// only to the hosts and ports an agent needs.
const root = fileURLToPath(new URL('../', import.meta.url));

const packet = (type, id, payload = Buffer.alloc(0)) => { const out = Buffer.alloc(5 + payload.length); out[0] = type; out.writeUInt32LE(id, 1); out.set(payload, 5); return out; };
const connectPacket = (id, port, host, kind = 1) => { const head = Buffer.alloc(3); head[0] = kind; head.writeUInt16LE(port, 1); return packet(1, id, Buffer.concat([head, Buffer.from(host)])); };
const parse = buffer => ({ type: buffer[0], id: buffer.readUInt32LE(1), payload: buffer.subarray(5) });

// screen.mjs's connection as far as the proxy uses it, with what it sent kept.
function fakeConnection() {
  const sent = [];
  const waiting = [];
  const connection = {
    sent,
    raw: null,
    send(data) { sent.push(parse(Buffer.from(data))); waiting.splice(0).forEach(resolve => resolve()); },
    async next(match, label) {
      for (let tries = 0; tries < 100; tries += 1) {
        const found = sent.find(match);
        if (found) return found;
        await new Promise(resolve => { waiting.push(resolve); setTimeout(resolve, 50); });
      }
      throw new Error(`timed out: ${label}`);
    }
  };
  return connection;
}

test('only the hosts an agent needs, and never the server\'s own networks', () => {
  for (const host of ['api.anthropic.com', 'downloads.claude.ai', 'claude.com', 'chatgpt.com', 'auth.openai.com', 'github.com', 'objects.githubusercontent.com', 'registry.npmjs.org', 'dl-cdn.alpinelinux.org', 'files.pythonhosted.org', 'API.Anthropic.com.']) assert.ok(wispHostAllowed(host), host);
  for (const host of ['example.com', 'anthropic.com.evil.example', 'evilanthropic.com', 'localhost', '127.0.0.1', '169.254.169.254', '', 'a b.com']) assert.equal(wispHostAllowed(host), false, host);
  for (const address of ['8.8.8.8', '104.18.0.1', '2606:4700::1']) assert.ok(publicAddress(address), address);
  for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'not-an-ip']) assert.equal(publicAddress(address), false, address);
});

test('a stream: the first buffer, data both ways, more room as it is used, the close', async () => {
  // A socket the proxy destroys may reset the server's end: that is expected, not a failure.
  const echo = net.createServer(socket => { socket.on('error', () => {}); socket.pipe(socket); });
  echo.listen(0, '127.0.0.1');
  await once(echo, 'listening');
  const port = echo.address().port;
  const connection = fakeConnection();
  const asked = [];
  const proxy = serveWisp(connection, { allow: host => host === 'api.example.test', resolve: async host => { asked.push(host); return '127.0.0.1'; }, ports: new Set([port]) });
  try {
    assert.deepEqual(connection.sent[0], { type: 3, id: 0, payload: Buffer.from([WISP_BUFFER, 0, 0, 0]) }, 'the buffer each stream starts with, on stream 0');

    // Data may come right after CONNECT, before the socket is open.
    connection.onmessage(connectPacket(7, port, 'api.example.test'));
    connection.onmessage(packet(2, 7, Buffer.from('привет')));
    const back = await connection.next(item => item.type === 2 && item.id === 7, 'echo');
    assert.equal(back.payload.toString(), 'привет');
    assert.deepEqual(asked, ['api.example.test']);

    // Half a buffer used: the proxy gives the stream a full one again.
    for (let index = 1; index < WISP_BUFFER / 2; index += 1) connection.onmessage(packet(2, 7, Buffer.from('x')));
    const more = await connection.next(item => item.type === 3 && item.id === 7, 'continue');
    assert.equal(more.payload.readUInt32LE(0), WISP_BUFFER);

    // The guest closes its stream: the socket goes.
    connection.onmessage(packet(4, 7, Buffer.from([2])));
    assert.equal(proxy.streams.size, 0);

    // The host closes: the guest hears a voluntary close.
    const closing = net.createServer(socket => { socket.on('error', () => {}); socket.end('пока'); });
    closing.listen(0, '127.0.0.1');
    await once(closing, 'listening');
    const closingPort = closing.address().port;
    const second = serveWisp(connection, { allow: () => true, resolve: async () => '127.0.0.1', ports: new Set([closingPort]) });
    connection.onmessage(connectPacket(9, closingPort, 'api.example.test'));
    const bye = await connection.next(item => item.type === 4 && item.id === 9, 'close');
    assert.equal(bye.payload[0], 0x02);
    assert.equal(second.streams.size, 0);
    closing.close();
  } finally {
    connection.onclose?.();
    echo.close();
  }
});

test('refused: other hosts, other ports, UDP, a host with no public address', async () => {
  const connection = fakeConnection();
  serveWisp(connection, { resolve: async () => { throw new Error('private only'); } });
  connection.onmessage(connectPacket(1, 443, 'example.com'));
  connection.onmessage(connectPacket(2, 8080, 'api.anthropic.com'));
  connection.onmessage(connectPacket(3, 53, 'api.anthropic.com', 2));
  connection.onmessage(connectPacket(4, 443, 'api.anthropic.com'));
  const reason = async id => (await connection.next(item => item.type === 4 && item.id === id, `close ${id}`)).payload[0];
  assert.equal(await reason(1), 0x48, 'a host off the list is blocked');
  assert.equal(await reason(2), 0x48, 'a port off the list is blocked');
  assert.equal(await reason(3), 0x41, 'UDP is not carried');
  assert.equal(await reason(4), 0x42, 'a name without a public address is unreachable');
  connection.onclose?.();
});

test('the server opens the network only with the person\'s key from /api/linux, under /api/', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-wisp-'));
  const port = 6250 + Math.floor(Math.random() * 40); // apart from codex (5980–6019) and set-password (6200–6239)
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '', LINUX_WARM: '0', LINUX_NET_PING_MS: '300' }, stdio: 'ignore' });
  const upgrade = (target, headers = {}) => [`GET ${target} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`), '', ''].join('\r\n');
  // A page that keeps its network open and never answers: the frames the server sends it, and how it was closed.
  const keep = target => new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1');
    const page = { opcodes: [], code: null, closed: new Promise(done => socket.on('close', done)) };
    let data = Buffer.alloc(0);
    let open = false;
    socket.on('data', chunk => {
      data = Buffer.concat([data, chunk]);
      if (!open) { const end = data.indexOf('\r\n\r\n'); if (end < 0) return; open = true; data = data.subarray(end + 4); resolve(page); }
      while (data.length >= 2 && (data[1] & 0x7f) < 126 && data.length >= 2 + (data[1] & 0x7f)) {
        const opcode = data[0] & 0x0f;
        if (opcode === 8) page.code = data.readUInt16BE(2);
        page.opcodes.push(opcode);
        data = data.subarray(2 + (data[1] & 0x7f));
      }
    });
    socket.on('error', () => {});
    socket.write(upgrade(target));
  });
  // The status line of a WebSocket handshake, and the first message if it was accepted.
  const handshake = (target, headers = {}) => new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1');
    let data = Buffer.alloc(0);
    socket.on('data', chunk => {
      data = Buffer.concat([data, chunk]);
      const end = data.indexOf('\r\n\r\n');
      if (end < 0) return;
      const status = Number(/^HTTP\/1\.1 (\d+)/.exec(data.toString('latin1'))?.[1]);
      const rest = data.subarray(end + 4);
      if (status !== 101 || rest.length >= 2 + 9) { socket.destroy(); resolve({ status, first: status === 101 ? rest.subarray(2, 2 + 9) : null }); }
    });
    socket.on('error', reject);
    socket.write([`GET ${target} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`), '', ''].join('\r\n'));
  });
  try {
    for (let tries = 0; ; tries += 1) {
      try { if ((await fetch(`${base}/healthz`)).ok) break; } catch {}
      if (tries > 150) throw new Error('server did not start');
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.equal((await handshake('/api/linux/net')).status, 403, 'no key');
    const answer = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: 'linuxer', name: 'Линукс', password: 'secret12' }) });
    assert.equal(answer.status, 200);
    const cookie = answer.headers.get('set-cookie').split(';')[0];
    assert.equal((await handshake('/api/linux/net', { Cookie: cookie, Origin: base })).status, 403, 'the cookie alone is not the key');
    const info = await (await fetch(`${base}/api/linux`, { headers: { Cookie: cookie } })).json();
    assert.match(info.net, /^\/api\/linux\/net\?key=/, 'under /api/, where CloudFront passes everything');
    const key = new URL(info.net, base).searchParams.get('key');
    const [id, until, sign] = key.split('.');
    assert.equal((await handshake(`/api/linux/net?key=${id}.${until}.${sign.replace(/^./, sign[0] === 'A' ? 'B' : 'A')}`)).status, 403, 'a key with another signature');
    assert.equal((await handshake(`/api/linux/net?key=${id}.${(Date.now() + 99 * 86400000).toString(36)}.${sign}`)).status, 403, 'a longer life is not signed');
    assert.equal((await handshake(info.net, { Origin: 'https://evil.example' })).status, 403, 'another site with the key');
    assert.equal((await handshake(info.net, { Origin: 'null' })).status, 101, 'a worker of the page may say «null»');
    const opened = await handshake(info.net, { Origin: base });
    assert.equal(opened.status, 101);
    assert.deepEqual([...opened.first], [3, 0, 0, 0, 0, WISP_BUFFER, 0, 0, 0], 'Wisp v1: the first buffer on stream 0');
    // Safari closed a page without closing its socket: a newer page replaces the oldest instead of being refused.
    await new Promise(done => setTimeout(done, 200));
    const pages = [await keep(info.net), await keep(info.net), await keep(info.net)];
    const newest = await keep(info.net);
    await Promise.race([pages[0].closed, new Promise(done => setTimeout(done, 2000))]);
    assert.equal(pages[0].code, 1008, 'the oldest page made room');
    assert.equal(pages[1].code, null);
    // The server pings; a page that answers nothing for six pings is closed.
    await Promise.race([newest.closed, new Promise(done => setTimeout(done, 5000))]);
    assert.ok(newest.opcodes.includes(9), 'pinged');
    assert.equal(newest.code, 1001, 'closed when silent');
  } finally {
    server.kill();
  }
});
