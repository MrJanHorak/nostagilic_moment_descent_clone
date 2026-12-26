// Kestrel Salvage online game server: rooms with four-letter codes, each running one
// authoritative Anarchy match (MatchRoom) at 60 steps per second, with snapshots
// to every player 20 times per second.
import { createServer } from 'node:http';
import { acceptWebSocket } from './WebSocket.mjs';
import { createRunVerifier } from './RunVerifier.mjs';
import { createHttpApi } from './HttpApi.mjs';
import { clientAddress } from './ClientAddress.mjs';
import { campaignDocuments } from '../src/js/core/levels/Campaign.js';
import { teamDocuments } from '../src/js/core/levels/TeamMissions.js';
import MatchRoom from '../src/js/net/MatchRoom.js';
import { MAX_MESSAGE_BYTES, PROTOCOL_VERSION, SNAPSHOT_EVERY, TICK_RATE, makeRoomCode, parseClientMessage } from '../src/js/net/Protocol.js';

const HELLO_TIMEOUT_MS = 5000;
/** An empty room is kept this long so a dropped player can come back to it. */
const EMPTY_ROOM_MS = 30000;
/** Most simulation steps run to catch up after a stall; the rest are skipped. */
const MAX_CATCH_UP = 10;
/** How often the server totals its load, and logs it when it is struggling. */
export const LOAD_WINDOW_MS = 10000;
/** Time spent simulating above this share of the wall clock is logged as a warning. */
const BUSY_WARNING = 0.7;
/** A gap between loop runs longer than this counts as a stall (the machine was throttled or busy). */
const STALL_MS = 50;
/** Caps that stop one person (or a script) from swamping a small server. Override
 * with the `limits` option, or MAX_ROOMS / MAX_CONNECTIONS / MAX_CONNECTIONS_PER_ADDRESS. */
export const SERVER_LIMITS = Object.freeze({
  /** Rooms open at once, waiting or playing. */
  maxRooms: 30,
  /** WebSocket connections at once. */
  maxConnections: 200,
  /** Connections from one address; 8 lets a full Anarchy room share one home network. */
  connectionsPerAddress: 8,
  /** New rooms one address may open per minute. */
  roomsPerAddressPerMinute: 6,
});
const ROOM_RATE_WINDOW_MS = 60000;

/**
 * @param {{port?: number, host?: string, log?: (line: string) => void, rules?: object, allowOrigins?: string[] | null, dataDir?: string | null, adminToken?: string | null, compress?: boolean, limits?: Partial<typeof SERVER_LIMITS>}} [options]
 * @returns {Promise<{port: number, rooms: Map<string, any>, close: () => Promise<void>}>}
 */
export async function startGameServer({ port = 8787, host = '0.0.0.0', log = line => console.log(line), rules = {}, allowOrigins = null, dataDir = null, adminToken = null, firebaseProjectId = null, firebaseApiKey = null, verifyAccount = null, verifyRuns = true, compress = true, limits = {} } = {}) {
  const limit = { ...SERVER_LIMITS, ...limits };
  /** address -> open connections */
  const perAddress = new Map();
  /** address -> times rooms were opened in the last minute */
  const roomsOpened = new Map();
  let connections = 0;
  /** code -> { room, sockets: Map<pilotId, connection>, emptySince } */
  const rooms = new Map();
  let players = 0;

  // Leaderboards and shared levels (Phase 5), stored in dataDir when given.
  const api = await createHttpApi({ dataDir, allowOrigins, adminToken, firebaseProjectId, firebaseApiKey, verifyAccount,
    // Leaderboard replays are flown in worker threads (VERIFY_RUNS=0 turns it off).
    // Only while no online match is running, so verification never takes CPU from live players.
    verifyReplay: verifyRuns ? (verifier => replay => (players > 0 ? Promise.resolve({ verified: false, reason: 'busy' }) : verifier(replay)))(createRunVerifier()) : null, missionIds: [...campaignDocuments, ...teamDocuments].map(document => document.id) });
  const http = createServer(async (request, response) => {
    if (await api.handle(request, response)) return;
    if (request.url === '/health' || request.url === '/') {
      response.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      response.end(JSON.stringify({ ok: true, game: 'kestrel-salvage', protocol: PROTOCOL_VERSION, rooms: rooms.size, players, connections, full: rooms.size >= limit.maxRooms, load: lastLoad }));
      return;
    }
    response.writeHead(404).end();
  });

  http.on('upgrade', (request, socket) => {
    if (!request.url?.startsWith('/play')) { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); return; }
    const origin = request.headers.origin;
    if (allowOrigins && origin && !allowOrigins.includes(origin)) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    const connection = acceptWebSocket(request, socket, { maxMessageBytes: MAX_MESSAGE_BYTES, compress });
    if (!connection) return;
    const address = clientAddress(request);
    connections++; perAddress.set(address, (perAddress.get(address) ?? 0) + 1);
    connection.on('close', () => {
      connections--;
      const left = (perAddress.get(address) ?? 1) - 1;
      if (left > 0) perAddress.set(address, left); else perAddress.delete(address);
    });
    if (connections > limit.maxConnections) { log(`refused ${address}: server full (${connections - 1} connections)`); fail(connection, 'server-full'); return; }
    if ((perAddress.get(address) ?? 0) > limit.connectionsPerAddress) { log(`refused ${address}: too many connections`); fail(connection, 'too-many-connections'); return; }
    welcome(connection, address);
  });

  const send = (connection, message) => connection.send(JSON.stringify(message));
  const fail = (connection, error) => { send(connection, { t: 'error', error }); connection.close(4000, error); };

  /** @param {'anarchy' | 'coop'} mode @param {string | null} map */
  function newRoom(mode = 'anarchy', map = null, waiting = false) {
    let code;
    do code = makeRoomCode(); while (rooms.has(code));
    const entry = { room: new MatchRoom({ code, rules, mode, mapId: map }), sockets: new Map(), emptySince: Date.now(), waiting, host: null };
    rooms.set(code, entry);
    log(`room ${code} opened`);
    return entry;
  }

  function roster(entry) {
    const message = { t: 'roster', players: [...entry.room.players.values()].map(({ id, name }) => ({ id, name })), host: entry.host, waiting: entry.waiting };
    for (const connection of entry.sockets.values()) send(connection, message);
  }

  /** Whether this address may open another room now (and records it if so). @param {string} address */
  function mayOpenRoom(address) {
    const now = Date.now();
    const recent = (roomsOpened.get(address) ?? []).filter(time => now - time < ROOM_RATE_WINDOW_MS);
    if (recent.length >= limit.roomsPerAddressPerMinute) { roomsOpened.set(address, recent); return false; }
    recent.push(now); roomsOpened.set(address, recent);
    if (roomsOpened.size > 10_000) for (const [key, times] of roomsOpened) if (!times.some(time => now - time < ROOM_RATE_WINDOW_MS)) roomsOpened.delete(key);
    return true;
  }

  /** @param {any} connection @param {string} address */
  function welcome(connection, address) {
    let pilotId = null, entry = null;
    const timer = setTimeout(() => { if (!pilotId) fail(connection, 'hello-timeout'); }, HELLO_TIMEOUT_MS);
    connection.on('message', text => {
      const parsed = parseClientMessage(text);
      if (!parsed.ok) { if (!pilotId) fail(connection, parsed.error); else send(connection, { t: 'error', error: parsed.error }); return; }
      const message = parsed.message;
      if (message.t === 'ping') { send(connection, { t: 'pong', time: message.time, tick: entry?.room.tick ?? 0 }); return; }
      if (message.t === 'hello') {
        if (pilotId) return;
        if (!message.room) {
          if (rooms.size >= limit.maxRooms) { log(`refused ${address}: room limit (${rooms.size})`); fail(connection, 'server-full'); return; }
          if (!mayOpenRoom(address)) { log(`refused ${address}: opening rooms too fast`); fail(connection, 'slow-down'); return; }
        }
        try { entry = message.room ? rooms.get(message.room) : newRoom(message.mode, message.map, message.lobby === true); } catch { fail(connection, 'unknown-map'); return; }
        if (!entry) { fail(connection, 'room-not-found'); return; }
        if (entry.waiting && !message.lobby) { fail(connection, 'lobby-version'); return; }
        if (entry.room.full) { fail(connection, 'room-full'); return; }
        clearTimeout(timer);
        const player = entry.room.join(message.name);
        pilotId = player.id; players++;
        if (!entry.host) entry.host = pilotId;
        entry.sockets.set(pilotId, connection); entry.emptySince = null;
        send(connection, { t: 'welcome', id: pilotId, name: player.name, room: entry.room.code, mode: entry.room.mode, map: entry.room.mapId, seed: entry.room.seed,
          tick: entry.room.tick, tickRate: TICK_RATE, snapshotEvery: SNAPSHOT_EVERY, rules: entry.room.match?.rules ?? null, waiting: entry.waiting, host: entry.host });
        log(`room ${entry.room.code}: ${player.name} joined as ${pilotId}`);
        roster(entry);
        return;
      }
      if (message.t === 'start' && pilotId && entry.waiting && entry.host === pilotId) {
        entry.room.addBots(message.bots ?? 0, message.botDifficulty);
        roster(entry);
        entry.waiting = false;
        for (const other of entry.sockets.values()) send(other, { t: 'started' });
        roster(entry);
      }
      if (message.t === 'input' && pilotId && !entry.waiting) entry.room.queueInput(pilotId, message);
      if (message.t === 'signal' && pilotId) {
        const relay = entry.room.signal(pilotId, message.signal);
        if (relay) for (const other of entry.sockets.values()) send(other, relay);
      }
    });
    connection.on('close', () => {
      clearTimeout(timer);
      if (!pilotId || !entry) return;
      entry.room.leave(pilotId); entry.sockets.delete(pilotId); players--;
      if (entry.host === pilotId) entry.host = entry.sockets.keys().next().value ?? null;
      log(`room ${entry.room.code}: ${pilotId} left`);
      if (!entry.sockets.size) entry.emptySince = Date.now();
      roster(entry);
    });
  }

  // Load accounting: how much of the wall clock the simulation uses, how much game
  // time had to be dropped because the server could not keep up, and stalls.
  const meter = { start: performance.now(), workMs: 0, steps: 0, roomSteps: 0, droppedSteps: 0, stalls: 0, maxGapMs: 0, maxWorkMs: 0 };
  /** The last full window, for /health and the in-game network panel. */
  let lastLoad = { windowMs: 0, busyPct: 0, avgStepMs: 0, maxWorkMs: 0, droppedMs: 0, stalls: 0, maxGapMs: 0, rooms: 0 };
  function closeWindow(now) {
    const elapsed = now - meter.start;
    lastLoad = {
      windowMs: Math.round(elapsed), busyPct: Math.round(meter.workMs / elapsed * 1000) / 10,
      avgStepMs: meter.roomSteps ? Math.round(meter.workMs / meter.roomSteps * 1000) / 1000 : 0,
      maxWorkMs: Math.round(meter.maxWorkMs * 10) / 10, droppedMs: Math.round(meter.droppedSteps * stepMs),
      stalls: meter.stalls, maxGapMs: Math.round(meter.maxGapMs), rooms: [...rooms.values()].filter(entry => entry.sockets.size && !entry.waiting).length,
    };
    const struggling = lastLoad.droppedMs > 0 || lastLoad.stalls > 0 || lastLoad.busyPct >= BUSY_WARNING * 100;
    if (struggling) {
      const detail = [...rooms.values()].filter(entry => entry.sockets.size && !entry.waiting)
        .map(entry => `${entry.room.code}(${entry.room.players.size} pilots, ${entry.room.bots.size} bots)`).join(' ');
      log(`server load WARNING: busy ${lastLoad.busyPct}% of wall clock, ${lastLoad.avgStepMs} ms/room step, dropped ${lastLoad.droppedMs} ms of game time, ` +
        `${lastLoad.stalls} stalls (longest gap ${lastLoad.maxGapMs} ms) over ${Math.round(elapsed / 1000)} s; rooms: ${detail || 'none'}`);
    }
    for (const entry of rooms.values()) entry.room.serverLoad = { busyPct: lastLoad.busyPct, droppedMs: lastLoad.droppedMs, stalls: lastLoad.stalls };
    Object.assign(meter, { start: now, workMs: 0, steps: 0, roomSteps: 0, droppedSteps: 0, stalls: 0, maxGapMs: 0, maxWorkMs: 0 });
  }

  // Fixed-step loop on wall-clock time, shared by every room.
  const stepMs = 1000 / TICK_RATE;
  let last = performance.now(), owed = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    const gap = now - last;
    owed += gap; last = now;
    if (gap > STALL_MS) meter.stalls++;
    meter.maxGapMs = Math.max(meter.maxGapMs, gap);
    let steps = Math.floor(owed / stepMs);
    owed -= steps * stepMs;
    if (steps > MAX_CATCH_UP) { meter.droppedSteps += steps - MAX_CATCH_UP; steps = MAX_CATCH_UP; }
    meter.steps += steps;
    for (const [code, entry] of rooms) {
      if (entry.emptySince !== null && Date.now() - entry.emptySince > EMPTY_ROOM_MS) {
        entry.room.dispose(); rooms.delete(code); log(`room ${code} closed`); continue;
      }
      if (!entry.sockets.size || entry.waiting) continue;
      meter.roomSteps += steps;
      for (let i = 0; i < steps; i++) {
        entry.room.step();
        if (entry.room.tick % SNAPSHOT_EVERY === 0) {
          const events = entry.room.takeEvents();
          for (const [id, connection] of entry.sockets) send(connection, entry.room.snapshot(id, events));
        }
      }
    }
    const done = performance.now(), work = done - now;
    meter.workMs += work; meter.maxWorkMs = Math.max(meter.maxWorkMs, work);
    if (done - meter.start >= LOAD_WINDOW_MS) closeWindow(done);
  }, Math.max(4, Math.floor(stepMs / 2)));

  await new Promise((resolve, reject) => { http.once('error', reject); http.listen(port, host, resolve); });
  const actual = http.address().port;
  log(`Kestrel Salvage game server on ws://${host}:${actual}/play (protocol ${PROTOCOL_VERSION})`);
  return {
    port: actual, rooms, load: () => lastLoad,
    close: () => new Promise(resolve => {
      clearInterval(loop);
      for (const entry of rooms.values()) { for (const connection of entry.sockets.values()) connection.close(1001, 'server-closing'); entry.room.dispose(); }
      rooms.clear();
      http.close(() => resolve());
      http.closeAllConnections?.();
    }),
  };
}
