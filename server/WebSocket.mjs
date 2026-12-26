// A minimal WebSocket server connection (RFC 6455) on Node's http upgrade, so
// the game server needs no dependencies. Text and control frames only; client
// frames must be masked, as browsers always do. Messages are compressed when the
// client offers it (permessage-deflate, RFC 7692), as every current browser does.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { constants, createDeflateRaw, inflateRawSync } from 'node:zlib';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
/** Shorter messages are sent as they are: compressing them saves next to nothing. */
const COMPRESS_FROM_BYTES = 256;
/** Snapshots repeat most of the one before, so the compressor remembers the last 8 KB sent.
 * Measured on real matches: 7 to 9 times smaller, for about 96 KB of memory a player. */
const DEFLATE = Object.freeze({ level: 6, windowBits: 13, memLevel: 7 });
/** What a sync flush ends with; the extension leaves it off the wire. */
const FLUSH_TAIL = Buffer.from([0x00, 0x00, 0xff, 0xff]);
/** Each client message stands alone, so the server keeps no memory of them. */
const DEFLATE_REPLY = 'permessage-deflate; client_no_context_takeover';
const DEFLATE_PARAMETERS = new Set(['client_max_window_bits', 'client_no_context_takeover', 'server_no_context_takeover']);

/** Whether one of the client's offers is one this server can keep. An offer that limits the
 * server's window is passed over (the client then gets plain messages); browsers send none.
 * @param {string | undefined} header Sec-WebSocket-Extensions
 * @returns {{ reply: string, keepContext: boolean } | null} */
export function negotiateDeflate(header) {
  for (const offer of (header ?? '').split(',')) {
    const [name, ...parameters] = offer.split(';').map(part => part.trim().toLowerCase());
    if (name !== 'permessage-deflate') continue;
    const names = parameters.map(parameter => parameter.split('=')[0].trim());
    if (!names.every(parameter => DEFLATE_PARAMETERS.has(parameter)) || new Set(names).size !== names.length) continue;
    const keepContext = !names.includes('server_no_context_takeover');
    return { reply: keepContext ? DEFLATE_REPLY : `${DEFLATE_REPLY}; server_no_context_takeover`, keepContext };
  }
  return null;
}

/** Completes the handshake. Returns null (and rejects) for a bad upgrade request. */
export function acceptWebSocket(request, socket, { maxMessageBytes = 65536, compress = true } = {}) {
  const key = request.headers['sec-websocket-key'];
  if (request.headers.upgrade?.toLowerCase() !== 'websocket' || typeof key !== 'string' || request.headers['sec-websocket-version'] !== '13') {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  const deflate = compress ? negotiateDeflate(request.headers['sec-websocket-extensions']) : null;
  const extensions = deflate ? `Sec-WebSocket-Extensions: ${deflate.reply}\r\n` : '';
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${extensions}\r\n`);
  socket.setNoDelay(true);
  return new WebSocketConnection(socket, maxMessageBytes, deflate);
}

/** Emits 'message' (string) and 'close' (code). */
export class WebSocketConnection extends EventEmitter {
  /** @param {any} socket @param {number} maxMessageBytes @param {{ keepContext: boolean } | null} [deflate] the agreed compression */
  constructor(socket, maxMessageBytes, deflate = null) {
    super();
    this.socket = socket; this.maxMessageBytes = maxMessageBytes; this.deflate = deflate;
    this.buffer = Buffer.alloc(0); this.fragments = []; this.compressed = false; this.closed = false;
    /** The compressor, made for the first message worth compressing. @type {import('node:zlib').DeflateRaw | null} */ this.deflater = null;
    /** Messages waiting their turn while one is compressed off the main thread. @type {Buffer[]} */ this.outbox = [];
    /** Compressed pieces of the message being sent. @type {Buffer[]} */ this.pieces = [];
    /** Ends the socket once the outbox is empty. @type {(() => void) | null} */ this.hangUp = null;
    socket.on('data', chunk => this.receive(chunk));
    const lost = () => { this.hangUp = null; this.finish(1006); };
    socket.on('close', lost);
    socket.on('error', lost);
  }

  get open() { return !this.closed; }

  /** Messages always arrive in the order they were sent. @param {string} text */
  send(text) {
    if (this.closed) return;
    const payload = Buffer.from(text);
    if (!this.outbox.length && !this.worthCompressing(payload)) { this.socket.write(frame(0x1, payload)); return; }
    this.outbox.push(payload);
    if (this.outbox.length === 1) this.sendNext();
  }

  /** @param {Buffer} payload */
  worthCompressing(payload) { return this.deflate !== null && payload.length >= COMPRESS_FROM_BYTES; }

  /** Sends the outbox's messages up to and including the next one that needs compressing. */
  sendNext() {
    while (this.outbox.length && !this.worthCompressing(this.outbox[0])) this.socket.write(frame(0x1, /** @type {Buffer} */ (this.outbox.shift())));
    if (!this.outbox.length) { this.hangUp?.(); return; }
    const deflater = this.deflater ??= this.createDeflater();
    this.pieces = [];
    deflater.write(this.outbox[0]);
    deflater.flush(constants.Z_SYNC_FLUSH, () => {
      if (this.deflater !== deflater) return; // The connection went away meanwhile.
      const data = Buffer.concat(this.pieces);
      this.outbox.shift();
      this.socket.write(frame(0x1, data.subarray(0, data.length - FLUSH_TAIL.length), true));
      if (!this.deflate?.keepContext) deflater.reset();
      this.sendNext();
    });
  }

  createDeflater() {
    const deflater = createDeflateRaw(DEFLATE);
    deflater.on('data', piece => this.pieces.push(piece));
    deflater.on('error', () => { this.finish(1011); this.drop(); });
    return deflater;
  }

  /** Frees the compressor and the socket. */
  drop() {
    const { deflater } = this;
    this.deflater = null; this.outbox = []; this.pieces = []; this.hangUp = null;
    deflater?.close(); this.socket.destroy();
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const payload = Buffer.alloc(2 + Buffer.byteLength(reason)); payload.writeUInt16BE(code, 0); payload.write(reason, 2);
    const hangUp = () => { this.socket.write(frame(0x8, payload)); this.socket.end(); this.drop(); };
    if (this.outbox.length) this.hangUp = hangUp; else hangUp(); // Whatever was sent before goes out first.
    this.finish(code);
  }

  finish(code) {
    if (!this.hangUp) this.drop();
    if (this.closed) return;
    this.closed = true; this.emit('close', code);
  }

  receive(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (!this.closed) {
      const parsed = parseFrame(this.buffer, this.maxMessageBytes);
      if (parsed === null) return;
      if (parsed.error) { this.close(parsed.error, 'protocol'); return; }
      this.buffer = this.buffer.subarray(parsed.length);
      this.handle(parsed);
    }
  }

  handle({ fin, opcode, payload, compressed }) {
    // Only the first frame of a message may be marked compressed, and only once that is agreed.
    if (compressed && (!this.deflate || (opcode !== 0x1 && opcode !== 0x2))) { this.close(1002, 'compression'); return; }
    if (opcode === 0x8) { this.close(1000); return; }
    if (opcode === 0x9) { this.socket.write(frame(0xA, payload)); return; }
    if (opcode === 0xA) return;
    if (opcode === 0x2) { this.close(1003, 'text only'); return; }
    if (opcode === 0x1 || opcode === 0x0) {
      if (opcode === 0x1) this.compressed = compressed;
      this.fragments.push(payload);
      const size = this.fragments.reduce((total, part) => total + part.length, 0);
      if (size > this.maxMessageBytes) { this.close(1009, 'too large'); return; }
      if (!fin) return;
      const message = Buffer.concat(this.fragments); this.fragments = [];
      const data = this.compressed ? this.inflate(message) : message;
      if (data) this.emit('message', data.toString('utf8'));
      return;
    }
    this.close(1002, 'opcode');
  }

  /** The message as the client wrote it, or null (and closes) if it is broken or unpacks past the limit. @param {Buffer} data */
  inflate(data) {
    try {
      return inflateRawSync(Buffer.concat([data, FLUSH_TAIL]), { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: this.maxMessageBytes, chunkSize: Math.min(4096, this.maxMessageBytes) });
    } catch (error) {
      const tooLarge = /** @type {any} */ (error).code === 'ERR_BUFFER_TOO_LARGE';
      this.close(tooLarge ? 1009 : 1007, tooLarge ? 'too large' : 'bad data');
      return null;
    }
  }
}

/** One frame from the front of `buffer`: null if incomplete, {error} if invalid. */
export function parseFrame(buffer, maxBytes) {
  if (buffer.length < 2) return null;
  const fin = (buffer[0] & 0x80) !== 0, opcode = buffer[0] & 0x0f, masked = (buffer[1] & 0x80) !== 0;
  const compressed = (buffer[0] & 0x40) !== 0;
  let length = buffer[1] & 0x7f, offset = 2;
  if (!masked || (buffer[0] & 0x30) !== 0) return { error: 1002 };
  if (length === 126) { if (buffer.length < 4) return null; length = buffer.readUInt16BE(2); offset = 4; }
  else if (length === 127) { if (buffer.length < 10) return null; const big = buffer.readBigUInt64BE(2); if (big > BigInt(maxBytes)) return { error: 1009 }; length = Number(big); offset = 10; }
  if (length > maxBytes) return { error: 1009 };
  if (buffer.length < offset + 4 + length) return null;
  const mask = buffer.subarray(offset, offset + 4), payload = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length));
  for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
  return { fin, opcode, payload, compressed, length: offset + 4 + length };
}

/** An unmasked server frame. */
export function frame(opcode, payload, compressed = false) {
  const length = payload.length, first = 0x80 | (compressed ? 0x40 : 0) | opcode;
  const header = length < 126 ? Buffer.from([first, length])
    : length < 65536 ? Buffer.from([first, 126, length >> 8, length & 0xff])
      : Buffer.concat([Buffer.from([first, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(length)); return b; })()]);
  return Buffer.concat([header, payload]);
}
