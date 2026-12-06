// The screen of a cloud computer with a card, in the browser. The computer has no open ports: when a person
// opens its screen, the page connects here over WebSocket, the server asks the computer's agent (over its
// command stream) to connect back with a one-time key, and from then on the bytes of the VNC session go between
// the two sockets unchanged. The page draws them with noVNC; the computer runs a VNC server on localhost only.
//
// A small WebSocket of our own (RFC 6455: the handshake, frames up to 16 MB, ping/pong, close) — enough for two
// sockets that only carry binary messages, without a dependency.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const FRAME_LIMIT = 16 * 1024 * 1024;

export function acceptWebSocket(request, socket, head = Buffer.alloc(0)) {
  const key = String(request.headers['sec-websocket-key'] || '');
  if (!key || String(request.headers.upgrade || '').toLowerCase() !== 'websocket') {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  const offered = String(request.headers['sec-websocket-protocol'] || '').split(',').map(item => item.trim()).filter(Boolean);
  const chosen = offered.includes('binary') ? 'binary' : offered[0] || '';
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${createHash('sha1').update(key + GUID).digest('base64')}`, ...(chosen ? [`Sec-WebSocket-Protocol: ${chosen}`] : []), '', ''].join('\r\n'));
  return wrap(socket, head);
}

export function refuseUpgrade(socket, status = 403, text = 'Forbidden') {
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function frame(opcode, payload = Buffer.alloc(0)) {
  const length = payload.length;
  const head = length < 126 ? Buffer.from([0x80 | opcode, length]) : length < 65536 ? Buffer.from([0x80 | opcode, 126, length >> 8, length & 255]) : Buffer.concat([Buffer.from([0x80 | opcode, 127]), (() => { const size = Buffer.alloc(8); size.writeBigUInt64BE(BigInt(length)); return size; })()]);
  return Buffer.concat([head, payload]);
}

function wrap(socket, head) {
  let buffer = Buffer.from(head || []);
  let parts = [];
  let closed = false;
  const connection = {
    onmessage: null,
    onclose: null,
    // The socket under it, for flow control (wisp.mjs).
    raw: socket,
    // When the other side last sent anything (a pong too): a page that vanished stops answering pings.
    heard: Date.now(),
    send(data) { if (!closed) socket.write(frame(0x2, Buffer.from(data))); },
    ping() { if (!closed) socket.write(frame(0x9)); },
    close(code = 1000, reason = '') {
      if (closed) return;
      closed = true;
      const body = Buffer.concat([Buffer.from([code >> 8, code & 255]), Buffer.from(String(reason).slice(0, 100))]);
      try { socket.end(frame(0x8, body)); } catch {}
      connection.onclose?.();
    }
  };
  const gone = () => { if (closed) return; closed = true; connection.onclose?.(); };
  const read = () => {
    while (buffer.length >= 2) {
      const fin = buffer[0] & 0x80;
      const opcode = buffer[0] & 0x0f;
      const masked = buffer[1] & 0x80;
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
      else if (length === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(FRAME_LIMIT)) { connection.close(1009, 'too big'); return; }
        length = Number(big);
        offset = 10;
      }
      const end = offset + (masked ? 4 : 0) + length;
      if (buffer.length < end) return;
      let payload = buffer.subarray(end - length, end);
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4);
        payload = Buffer.from(payload);
        for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index & 3];
      }
      buffer = buffer.subarray(end);
      if (opcode === 0x8) { connection.close(1000); return; }
      if (opcode === 0x9) { if (!closed) socket.write(frame(0xa, payload)); continue; }
      if (opcode === 0xa) continue;
      parts.push(payload);
      if (parts.reduce((sum, part) => sum + part.length, 0) > FRAME_LIMIT) { connection.close(1009, 'too big'); return; }
      if (fin) {
        const message = Buffer.concat(parts);
        parts = [];
        connection.onmessage?.(message);
      }
    }
  };
  socket.on('data', chunk => { connection.heard = Date.now(); buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk; read(); });
  socket.on('close', gone);
  socket.on('error', gone);
  socket.setNoDelay?.(true);
  if (buffer.length) setImmediate(read);
  return connection;
}

// Screens waiting for their computer, and the sessions joined. `ask(device, command)` reaches the agent and says
// whether it is online; `touch(deviceId)` keeps a computer in use from stopping as idle.
export function createScreens({ ask, touch = () => {}, timeoutMs = 20000 }) {
  const waiting = new Map();

  function openBrowser(browser, device) {
    const id = randomUUID();
    const key = randomBytes(24).toString('base64url');
    const entry = { key, browser, deviceId: device.id, early: [] };
    entry.timer = setTimeout(() => { waiting.delete(id); browser.close(1011, 'computer did not answer'); }, timeoutMs);
    waiting.set(id, entry);
    browser.onmessage = data => entry.early.push(data);
    browser.onclose = () => { clearTimeout(entry.timer); waiting.delete(id); };
    if (!ask(device, { type: 'screen', id, key })) { clearTimeout(entry.timer); waiting.delete(id); browser.close(1011, 'computer offline'); }
    return id;
  }

  function openAgent(id, key, agent) {
    const entry = waiting.get(String(id || ''));
    const given = Buffer.from(String(key || ''));
    const expected = Buffer.from(entry?.key || '');
    if (!entry || given.length !== expected.length || !timingSafeEqual(given, expected)) { agent.close(1008, 'unknown screen'); return false; }
    waiting.delete(id);
    clearTimeout(entry.timer);
    const { browser, deviceId } = entry;
    let touched = 0;
    const active = () => { if (Date.now() - touched > 30000) { touched = Date.now(); touch(deviceId); } };
    browser.onmessage = data => { active(); agent.send(data); };
    agent.onmessage = data => browser.send(data);
    browser.onclose = () => agent.close();
    agent.onclose = () => browser.close();
    for (const data of entry.early) agent.send(data);
    active();
    return true;
  }

  return { openBrowser, openAgent, waiting };
}
