// Compressed game traffic (Dec 2026): permessage-deflate on the game server's sockets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect as connectTcp } from 'node:net';
import { constants, createInflateRaw, deflateRawSync } from 'node:zlib';
import { startGameServer } from '../server/GameServer.mjs';
import { acceptWebSocket, frame, negotiateDeflate, parseFrame } from '../server/WebSocket.mjs';

const BROWSER_OFFER = 'permessage-deflate; client_max_window_bits';
const TAIL = Buffer.from([0, 0, 0xff, 0xff]);

/** A masked client frame. @param {Buffer} payload @param {number} first the frame's first byte */
function clientFrame(payload, first) {
  const mask = Buffer.from([9, 8, 7, 6]);
  const length = payload.length < 126 ? Buffer.from([0x80 | payload.length]) : Buffer.from([0x80 | 126, payload.length >> 8, payload.length & 0xff]);
  return Buffer.concat([Buffer.from([first]), length, mask, Buffer.from(payload.map((byte, i) => byte ^ mask[i & 3]))]);
}
/** Compressed as a browser does it, without the flush tail. @param {string} text */
const pack = text => { const data = deflateRawSync(text, { finishFlush: constants.Z_SYNC_FLUSH }); return data.subarray(0, data.length - TAIL.length); };

/** A bare client that sees frames as they are on the wire. @param {number} port @param {string | null} offer */
async function rawClient(port, offer) {
  const socket = connectTcp(port, '127.0.0.1');
  /** @type {{ opcode: number, compressed: boolean, payload: Buffer }[]} */ const frames = [];
  let buffer = Buffer.alloc(0), head = '', wireBytes = 0;
  const waiting = [];
  const wake = () => waiting.splice(0).forEach(check => check());
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    if (!head) {
      const end = buffer.indexOf('\r\n\r\n'); if (end < 0) return;
      head = buffer.subarray(0, end).toString(); buffer = buffer.subarray(end + 4);
    }
    while (buffer.length >= 2) {
      const short = buffer[1] & 0x7f, start = short === 126 ? 4 : 2;
      if (buffer.length < start) break;
      const length = short === 126 ? buffer.readUInt16BE(2) : short;
      if (buffer.length < start + length) break;
      frames.push({ opcode: buffer[0] & 0x0f, compressed: (buffer[0] & 0x40) !== 0, payload: Buffer.from(buffer.subarray(start, start + length)) });
      wireBytes += start + length; buffer = buffer.subarray(start + length);
    }
    wake();
  });
  let ended = false;
  socket.on('error', () => {}); socket.on('close', () => { ended = true; wake(); });
  /** @param {() => boolean} done */
  const until = (done, timeoutMs = 4000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
    const check = () => { if (done()) { clearTimeout(timer); resolve(undefined); } else waiting.push(check); };
    check();
  });
  socket.write(`GET /play HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${offer ? `Sec-WebSocket-Extensions: ${offer}\r\n` : ''}\r\n`);
  await until(() => head !== '');
  const inflater = createInflateRaw();
  return {
    socket, frames, head, until, ended: () => ended, wireBytes: () => wireBytes,
    /** Unpacks a frame with the memory of those before it, as a browser does. @param {{ compressed: boolean, payload: Buffer }} part */
    async read(part) {
      if (!part.compressed) return part.payload.toString();
      const pieces = [], collect = (/** @type {Buffer} */ piece) => pieces.push(piece);
      inflater.on('data', collect); inflater.write(Buffer.concat([part.payload, TAIL]));
      await new Promise(resolve => inflater.flush(constants.Z_SYNC_FLUSH, () => resolve(undefined)));
      inflater.off('data', collect);
      return Buffer.concat(pieces).toString();
    },
    code: () => frames.find(part => part.opcode === 8)?.payload.readUInt16BE(0),
  };
}

/** A bare socket server, handing each connection to the test. */
async function sockets(t, options = {}) {
  const accepted = [], http = createServer();
  http.on('upgrade', (request, socket) => accepted.push(acceptWebSocket(request, socket, options)));
  await new Promise(resolve => http.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => new Promise(resolve => { for (const connection of accepted) connection?.drop(); http.close(resolve); }));
  return { port: /** @type {any} */ (http.address()).port, accepted };
}

test('compression is agreed only for offers the server can keep', () => {
  assert.deepEqual(negotiateDeflate(BROWSER_OFFER), { reply: 'permessage-deflate; client_no_context_takeover', keepContext: true });
  assert.equal(negotiateDeflate('permessage-deflate; server_no_context_takeover')?.keepContext, false);
  assert.match(negotiateDeflate('permessage-deflate; server_no_context_takeover')?.reply ?? '', /server_no_context_takeover/);
  for (const offer of [undefined, '', 'x-webkit-deflate-frame', 'permessage-deflate; server_max_window_bits=10', 'permessage-deflate; surprise', 'permessage-deflate; client_max_window_bits; client_max_window_bits']) assert.equal(negotiateDeflate(offer), null, String(offer));
  assert.ok(negotiateDeflate('permessage-deflate; server_max_window_bits=10, permessage-deflate'), 'a later offer can still suit');
});

test('messages arrive whole and in order, large ones compressed and small ones plain', async t => {
  const { port, accepted } = await sockets(t), client = await rawClient(port, BROWSER_OFFER);
  assert.match(client.head, /Sec-WebSocket-Extensions: permessage-deflate; client_no_context_takeover/);
  const sent = [];
  for (let i = 0; i < 40; i++) sent.push(i % 3 === 0 ? `small ${i}` : JSON.stringify({ i, text: 'crème brûlée 🚀 '.repeat(60 + i) }));
  for (const text of sent) accepted[0].send(text);
  await client.until(() => client.frames.length === sent.length);
  const read = []; for (const part of client.frames) read.push(await client.read(part));
  assert.deepEqual(read, sent);
  assert.deepEqual(client.frames.map(part => part.compressed), sent.map(text => !text.startsWith('small')));
});

test('a client that asks for no shared memory can read each message alone', async t => {
  const { port, accepted } = await sockets(t), client = await rawClient(port, 'permessage-deflate; server_no_context_takeover');
  const text = 'the same long message '.repeat(40);
  accepted[0].send(text); accepted[0].send(text);
  await client.until(() => client.frames.length === 2);
  assert.deepEqual(client.frames[1].payload, client.frames[0].payload, 'the second does not refer back to the first');
  assert.equal(await client.read(client.frames[0]), text);
});

test('closing sends what was waiting first; losing the socket midway is quiet', async t => {
  const { port, accepted } = await sockets(t), client = await rawClient(port, BROWSER_OFFER);
  let closes = 0; accepted[0].on('close', () => closes++);
  const text = 'last words '.repeat(100);
  accepted[0].send(text); accepted[0].send('bye'); accepted[0].close(4000, 'done'); accepted[0].send('too late');
  assert.equal(accepted[0].open, false); assert.equal(closes, 1);
  await client.until(client.ended);
  assert.equal(await client.read(client.frames[0]), text); assert.equal(client.frames[1].payload.toString(), 'bye');
  assert.equal(client.code(), 4000); assert.equal(client.frames.length, 3); assert.equal(closes, 1);

  const gone = await rawClient(port, BROWSER_OFFER), connection = accepted[1];
  const closed = new Promise(resolve => connection.on('close', resolve));
  for (let i = 0; i < 20; i++) connection.send(text);
  gone.socket.destroy();
  assert.equal(await closed, 1006); assert.equal(connection.deflater, null, 'the compressor is freed'); connection.send(text);
});

test('compressed client messages are read, and bad ones close the connection', async t => {
  const { port, accepted } = await sockets(t, { maxMessageBytes: 4096 });
  const open = async (/** @type {string | null} */ offer = BROWSER_OFFER) => { const client = await rawClient(port, offer); return { client, connection: accepted.at(-1) }; };
  const { client, connection } = await open(), inbox = []; connection.on('message', text => inbox.push(text));
  const input = JSON.stringify({ t: 'input', seq: 1, input: { forward: true } }), packed = pack(input);
  client.socket.write(clientFrame(packed, 0xc1)); client.socket.write(clientFrame(Buffer.from('plain'), 0x81));
  client.socket.write(clientFrame(packed.subarray(0, 9), 0x41)); client.socket.write(clientFrame(packed.subarray(9), 0x80)); // In two fragments.
  client.socket.write(clientFrame(Buffer.from('ping'), 0x89));
  await client.until(() => client.frames.some(part => part.opcode === 0xa));
  assert.deepEqual(inbox, [input, 'plain', input]);

  const bomb = pack('A'.repeat(3_000_000)); assert.ok(bomb.length < 4096, 'small enough to be let in');
  for (const [name, bytes, code, offer] of /** @type {const} */ ([
    ['unpacks past the limit', clientFrame(bomb, 0xc1), 1009, BROWSER_OFFER],
    ['is not compressed data', clientFrame(Buffer.from([0xff, 0xff, 0xff, 0xff]), 0xc1), 1007, BROWSER_OFFER],
    ['marks a ping compressed', clientFrame(packed, 0xc9), 1002, BROWSER_OFFER],
    ['uses compression nobody agreed', clientFrame(packed, 0xc1), 1002, null],
    ['uses an unknown flag', clientFrame(packed, 0xa1), 1002, BROWSER_OFFER],
  ])) {
    const bad = await open(offer), heard = []; bad.connection.on('message', text => heard.push(text));
    bad.client.socket.write(bytes); await bad.client.until(bad.client.ended);
    assert.equal(bad.client.code(), code, name); assert.deepEqual(heard, [], name);
  }
});

test('a real match is at least four times smaller, and COMPRESS=0 or an old client gets plain messages', async t => {
  t.mock.method(console, 'log', () => {});
  const fly = async (/** @type {string | null} */ offer, compress = true) => {
    const server = await startGameServer({ port: 0, host: '127.0.0.1', log: () => {}, compress });
    t.after(() => server.close());
    const client = await rawClient(server.port, offer);
    client.socket.write(clientFrame(Buffer.from(JSON.stringify({ t: 'hello', protocol: 2, name: 'Ana' })), 0x81));
    await client.until(() => client.frames.length >= 45, 30000);
    let plainBytes = 0; const snapshots = [];
    for (const part of [...client.frames]) { const text = await client.read(part); plainBytes += text.length; const message = JSON.parse(text); if (message.t === 'snapshot') snapshots.push(message.tick); }
    assert.deepEqual(snapshots, [...snapshots].sort((a, b) => a - b), 'in order'); assert.ok(snapshots.length > 30);
    const compressed = client.frames.some(part => part.compressed), ratio = plainBytes / client.wireBytes();
    client.socket.destroy(); return { compressed, ratio, head: client.head };
  };
  const [on, off, old] = await Promise.all([fly(BROWSER_OFFER), fly(BROWSER_OFFER, false), fly(null)]);
  assert.equal(on.compressed, true); assert.ok(on.ratio > 4, `${on.ratio.toFixed(1)} times smaller`);
  for (const plain of [off, old]) { assert.equal(plain.compressed, false); assert.doesNotMatch(plain.head, /Extensions/i); }
});

test('server frames carry the compressed mark only when asked', () => {
  assert.equal(frame(1, Buffer.from('x'))[0], 0x81); assert.equal(frame(1, Buffer.from('x'), true)[0], 0xc1);
  assert.equal(parseFrame(clientFrame(Buffer.from('x'), 0xc1), 10).compressed, true);
});
