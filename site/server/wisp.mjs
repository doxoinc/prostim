// The network of the Linux that runs in a phone's page (unkernel, src/linux.js). A browser cannot open TCP
// sockets, so the guest's connections come here over one WebSocket in the Wisp v1 protocol
// (github.com/MercuryWorkshop/wisp-protocol) and leave from the server. Only a signed-in person's page may open
// it, only to the hosts an agent needs (the AI providers, git hosts, package registries) and only on ports 22, 80
// and 443. TLS ends in the guest: for HTTPS this server sees the host name and encrypted bytes, never a key or
// a sign-in.
//
// Packets: [type u8][stream id u32 LE][payload]. CONNECT 1 (stream type u8, port u16 LE, host name), DATA 2,
// CONTINUE 3 (packets the stream may still send, u32 LE), CLOSE 4 (reason u8).
import dns from 'node:dns/promises';
import net from 'node:net';

const CONNECT = 1;
const DATA = 2;
const CONTINUE = 3;
const CLOSE = 4;
const TCP = 1;

// Close reasons.
const VOLUNTARY = 0x02;
const NETWORK = 0x03;
const INVALID = 0x41;
const UNREACHABLE = 0x42;
const TIMED_OUT = 0x43;
const REFUSED = 0x44;
const BLOCKED = 0x48;
const THROTTLED = 0x49;

// Packets a stream may send before it waits for a CONTINUE; one is sent again at half of it.
export const WISP_BUFFER = 128;
const MAX_STREAMS = 48;
const MAX_PACKET = 64 * 1024;
const CONNECT_TIMEOUT = 15000;
const IDLE_TIMEOUT = 15 * 60 * 1000;
// Above this much unsent data to the page, the guest's sockets wait.
const HIGH_WATER = 4 * 1024 * 1024;
export const WISP_PORTS = new Set([22, 80, 443]);

// Host names the guest may reach, with their subdomains.
export const WISP_HOSTS = [
  'anthropic.com', 'claude.ai', 'claude.com',
  'openai.com', 'chatgpt.com',
  'github.com', 'githubusercontent.com', 'gitlab.com', 'bitbucket.org',
  'npmjs.org', 'npmjs.com', 'yarnpkg.com', 'nodejs.org',
  'alpinelinux.org', 'debian.org', 'pypi.org', 'pythonhosted.org',
  'astral.sh', 'bun.sh', 'opencode.ai', 'fx.sh'
];

export function wispHostAllowed(host, hosts = WISP_HOSTS) {
  const name = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!name || name.length > 253 || !/^[a-z0-9.-]+$/.test(name) || net.isIP(name)) return false;
  return hosts.some(suffix => name === suffix || name.endsWith(`.${suffix}`));
}

// Addresses the server must never connect to for a guest: its own machine, the private networks, the cloud's
// metadata service and the like.
export function publicAddress(address) {
  const kind = net.isIP(address);
  if (kind === 4) {
    const [a, b] = address.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (kind === 6) {
    const lower = address.toLowerCase();
    if (lower === '::' || lower === '::1') return false;
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(lower)) return false;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return publicAddress(mapped[1]);
    return true;
  }
  return false;
}

async function resolvePublic(host) {
  const found = await dns.lookup(host, { all: true, verbatim: true });
  const usable = found.map(item => item.address).filter(publicAddress);
  if (!usable.length) throw Object.assign(new Error('no public address'), { code: 'ENOTFOUND' });
  return usable.find(address => net.isIPv4(address)) || usable[0];
}

function packet(type, id, payload) {
  const out = Buffer.alloc(5 + (payload ? payload.length : 0));
  out[0] = type;
  out.writeUInt32LE(id, 1);
  if (payload) out.set(payload, 5);
  return out;
}

const credit = count => { const out = Buffer.alloc(4); out.writeUInt32LE(count, 0); return out; };

// Serve one Wisp WebSocket. `connection` is screen.mjs's: send(), onmessage, onclose, close() and `raw`, the
// socket under it. Options are for tests: `allow(host)`, `resolve(host)`, `connect(port, address)`, `ports`.
export function serveWisp(connection, options = {}) {
  const allow = options.allow || (host => wispHostAllowed(host));
  const resolve = options.resolve || resolvePublic;
  const connect = options.connect || ((port, address) => net.connect({ port, host: address }));
  const ports = options.ports || WISP_PORTS;
  const streams = new Map();
  const raw = connection.raw;
  const stats = { streams: 0, up: 0, down: 0 };
  let closed = false;

  const send = data => { if (!closed) connection.send(data); };
  const closeStream = (id, reason) => {
    const stream = streams.get(id);
    if (!stream) return;
    streams.delete(id);
    clearTimeout(stream.timer);
    stream.socket?.destroy();
    send(packet(CLOSE, id, Buffer.from([reason])));
  };
  const backedUp = () => Boolean(raw && raw.writableLength > HIGH_WATER);
  // The page reads slowly: the guest's sockets wait until it has caught up.
  const pauseAll = () => { for (const stream of streams.values()) stream.socket?.pause(); };
  const resumeAll = () => { if (!backedUp()) for (const stream of streams.values()) stream.socket?.resume(); };
  raw?.on('drain', resumeAll);

  const touch = stream => {
    clearTimeout(stream.timer);
    stream.timer = setTimeout(() => closeStream(stream.id, TIMED_OUT), IDLE_TIMEOUT);
    stream.timer.unref?.();
  };
  // Tell the guest it may send another buffer's worth, once its earlier packets have left for the host.
  const grant = stream => {
    if (stream.received < WISP_BUFFER / 2 || stream.granting) return;
    const go = () => {
      stream.granting = false;
      if (!streams.has(stream.id)) return;
      stream.received = 0;
      send(packet(CONTINUE, stream.id, credit(WISP_BUFFER)));
    };
    if (stream.socket && stream.socket.writableLength > HIGH_WATER) {
      stream.granting = true;
      stream.socket.once('drain', go);
    } else go();
  };

  const open = async (id, port, host) => {
    const stream = { id, socket: null, queue: [], received: 0, granting: false, timer: null };
    streams.set(id, stream);
    stats.streams += 1;
    touch(stream);
    let address;
    try {
      address = await resolve(host);
    } catch {
      return closeStream(id, UNREACHABLE);
    }
    if (!streams.has(id)) return;
    const socket = connect(port, address);
    stream.socket = socket;
    socket.setNoDelay?.(true);
    const timeout = setTimeout(() => closeStream(id, TIMED_OUT), CONNECT_TIMEOUT);
    socket.once('connect', () => {
      clearTimeout(timeout);
      for (const chunk of stream.queue) socket.write(chunk);
      stream.queue = [];
      if (backedUp()) socket.pause();
    });
    socket.on('data', chunk => {
      if (!streams.has(id)) return;
      touch(stream);
      stats.down += chunk.length;
      for (let offset = 0; offset < chunk.length; offset += MAX_PACKET) send(packet(DATA, id, chunk.subarray(offset, offset + MAX_PACKET)));
      if (backedUp()) pauseAll();
    });
    socket.on('error', error => {
      clearTimeout(timeout);
      const code = error?.code;
      closeStream(id, code === 'ECONNREFUSED' ? REFUSED : code === 'ETIMEDOUT' ? TIMED_OUT : code === 'ENOTFOUND' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH' ? UNREACHABLE : NETWORK);
    });
    socket.on('close', () => { clearTimeout(timeout); if (streams.has(id)) closeStream(id, VOLUNTARY); });
  };

  connection.onmessage = message => {
    if (closed || message.length < 5) return;
    const type = message[0];
    const id = message.readUInt32LE(1);
    const payload = message.subarray(5);
    if (type === CONNECT) {
      if (id === 0 || streams.has(id)) return;
      if (payload.length < 4) { send(packet(CLOSE, id, Buffer.from([INVALID]))); return; }
      const kind = payload[0];
      const port = payload.readUInt16LE(1);
      const host = payload.subarray(3).toString('utf8');
      if (kind !== TCP) { send(packet(CLOSE, id, Buffer.from([INVALID]))); return; }
      if (streams.size >= MAX_STREAMS) { send(packet(CLOSE, id, Buffer.from([THROTTLED]))); return; }
      if (!ports.has(port) || !allow(host)) { send(packet(CLOSE, id, Buffer.from([BLOCKED]))); return; }
      open(id, port, host).catch(() => closeStream(id, NETWORK));
      return;
    }
    const stream = streams.get(id);
    if (!stream) return;
    if (type === DATA) {
      stats.up += payload.length;
      stream.received += 1;
      touch(stream);
      const chunk = Buffer.from(payload);
      if (stream.socket && !stream.socket.connecting) stream.socket.write(chunk);
      else stream.queue.push(chunk);
      grant(stream);
    } else if (type === CLOSE) {
      streams.delete(id);
      clearTimeout(stream.timer);
      stream.socket?.destroy();
    }
  };
  connection.onclose = () => {
    if (closed) return;
    closed = true;
    raw?.off('drain', resumeAll);
    for (const stream of streams.values()) { clearTimeout(stream.timer); stream.socket?.destroy(); }
    streams.clear();
    options.onclose?.(stats);
  };
  // The first packet: the buffer each stream starts with, on stream 0 (Wisp v1).
  send(packet(CONTINUE, 0, credit(WISP_BUFFER)));
  return { stats, streams };
}
