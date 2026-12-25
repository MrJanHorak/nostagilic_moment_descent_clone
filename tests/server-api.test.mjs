import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startGameServer } from '../server/GameServer.mjs';
import { readFileSync } from 'node:fs';
import { MAP_EDITION, parTimeMs, rateMission, bestMedal } from '../src/js/core/MissionRating.js';
import { leaderboardLines } from '../src/js/net/GameServerApi.js';
import { minimumTimeMs } from '../src/js/core/LeaderboardRules.js';

async function server(t, options = {}) {
  const running = await startGameServer({ port: 0, host: '127.0.0.1', log: () => {}, ...options });
  t.after(() => running.close());
  const base = `http://127.0.0.1:${running.port}`;
  return { base, post: (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }) };
}

test('medals: gold needs par, every miner and every log; silver allows 1.5x par and half the miners', () => {
  const parMs = parTimeMs({ id: 'signal-breach' });
  assert.equal(parMs, 165_000);
  assert.equal(rateMission({ timeMs: 140_000, parMs, rescued: 2, survivorsTotal: 2, logsFound: 3, logsTotal: 3 }).medal, 'gold');
  const silver = rateMission({ timeMs: 230_000, parMs, rescued: 1, survivorsTotal: 2, logsFound: 3, logsTotal: 3 });
  assert.equal(silver.medal, 'silver'); assert.match(silver.next, /beat par.*rescue every miner/);
  assert.equal(rateMission({ timeMs: 300_000, parMs, rescued: 2, survivorsTotal: 2 }).medal, 'bronze');
  assert.equal(parTimeMs({ mission: { requiredDeviceIds: ['a', 'b'], requiredEnemyIds: ['x'] } }), 140_000);
  assert.equal(bestMedal('silver', 'gold'), 'gold'); assert.equal(bestMedal('silver', null), 'silver');
});

test('leaderboard keeps each pilot\'s best time, ranks by time and persists to DATA_DIR', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'descended-'));
  const { base, post } = await server(t, { dataDir });
  const submit = (name, timeMs, ip) => post('/scores', { mission: 'signal-breach', name, timeMs, score: 5000, medal: 'silver', difficulty: 'pilot' }, { 'x-forwarded-for': ip });
  assert.equal((await submit('Ada', 200_000, '1.1.1.1')).status, 200);
  const second = await (await submit('Bo', 150_000, '2.2.2.2')).json();
  assert.equal(second.rank, 1);
  assert.equal((await submit('Ada', 180_000, '1.1.1.1')).status, 429, 'rate limited');
  const slower = await (await submit('Bo', 400_000, '3.3.3.3')).json();
  assert.equal(slower.personalBest.timeMs, 150_000, 'a slower run keeps the best time');
  const board = await (await fetch(`${base}/scores?mission=signal-breach&difficulty=pilot&ship=hangar`)).json();
  assert.deepEqual(board.entries.map(entry => entry.name), ['Bo', 'Ada']);
  assert.equal((await fetch(`${base}/scores?mission=nope`)).status, 404);
  assert.equal((await post('/scores', { mission: 'signal-breach', name: 'X', timeMs: 5, score: 1 }, { 'x-forwarded-for': '4.4.4.4' })).status, 400, 'impossible time');
  const saved = JSON.parse(await readFile(join(dataDir, 'scores.json'), 'utf8'));
  assert.equal(saved['signal-breach'].length, 2);
});

test('leaderboard retains all game difficulty IDs and defaults unknown values', async t => {
  const { post } = await server(t);
  for (const [index, difficulty] of ['trainee', 'pilot', 'veteran', 'insane', 'unknown'].entries()) {
    const response = await post('/scores', { mission: 'signal-breach', name: `Pilot${index}`, timeMs: 150_000, score: 100, difficulty },
      { 'x-forwarded-for': `192.0.2.${index + 1}` });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.personalBest.difficulty, difficulty === 'unknown' ? 'pilot' : difficulty);
  }
});

test('leaderboard results name their ruleset and say times are unverified', () => {
  const lines = leaderboardLines({ rank: 1, difficulty: 'veteran', ship: 'stock', entries: [{ name: 'Ada', timeMs: 60_000 }] }, 'Ada');
  assert.match(lines.join('\n'), /Server leaderboard \(Veteran · stock Kestrel\): you are #1/);
  assert.match(lines.join('\n'), /✓ = replay verified, others unverified/);
  assert.match(lines.join('\n'), /Ada 1:00/);
});

test('boards are split by difficulty and ship, and each ranks only its own runs', async t => {
  const { base, post } = await server(t);
  const submit = (name, timeMs, difficulty, ship, ip) => post('/scores', { mission: 'signal-breach', name, timeMs, score: 1, difficulty, ship }, { 'x-forwarded-for': ip });
  await submit('Fast', 60_000, 'trainee', 'hangar', '10.0.0.1');
  const vet = await (await submit('Vet', 140_000, 'veteran', 'stock', '10.0.0.2')).json();
  assert.equal(vet.rank, 1, 'the faster Trainee/hangar run is on another board');
  assert.deepEqual(vet.entries.map(entry => entry.name), ['Vet']);
  await submit('Vet', 130_000, 'veteran', 'hangar', '10.0.0.3');
  const board = rules => fetch(`${base}/scores?mission=signal-breach&${rules}`).then(response => response.json());
  assert.deepEqual((await board('difficulty=veteran&ship=stock')).entries.map(entry => entry.timeMs), [140_000], 'same name, other ship: separate entries');
  assert.deepEqual((await board('difficulty=veteran&ship=hangar')).entries.map(entry => entry.timeMs), [130_000]);
  assert.deepEqual((await board('difficulty=trainee&ship=hangar')).entries.map(entry => entry.name), ['Fast']);
  // Older clients send no ship: their runs go to the hangar board.
  const legacy = await (await post('/scores', { mission: 'signal-breach', name: 'Old', timeMs: 200_000, score: 1, difficulty: 'pilot' }, { 'x-forwarded-for': '10.0.0.4' })).json();
  assert.equal(legacy.ship, 'hangar');
});

test('times from an older edition of the maps are dropped when the server starts', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'descended-'));
  const entry = { name: 'Old', timeMs: 21_000, score: 1, difficulty: 'pilot', ship: 'hangar' };
  await writeFile(join(dataDir, 'scores.json'), JSON.stringify({ 'signal-breach': [entry, { ...entry, name: 'New', timeMs: 150_000, edition: MAP_EDITION }] }));
  const { base } = await server(t, { dataDir });
  const board = await (await fetch(`${base}/scores?mission=signal-breach&difficulty=pilot&ship=hangar`)).json();
  assert.deepEqual(board.entries.map(item => item.name), ['New']);
});

test('a time faster than a third of par is rejected', async t => {
  const { post } = await server(t);
  assert.equal(minimumTimeMs('signal-breach'), 55_000);
  assert.equal(minimumTimeMs('asterion-deepworks'), 140_000);
  assert.equal(minimumTimeMs('some-user-level'), 10_000);
  const daily = minimumTimeMs('daily-2026-11-25');
  assert.ok(daily >= 50_000, 'a daily board uses its mission\'s par');
  const submit = (timeMs, ip) => post('/scores', { mission: 'signal-breach', name: 'Quick', timeMs, score: 1 }, { 'x-forwarded-for': ip });
  assert.equal((await submit(54_000, '10.1.0.1')).status, 400);
  assert.equal((await submit(55_000, '10.1.0.2')).status, 200);
});

test('shared levels: upload validates, lists, downloads and only an admin can delete', async t => {
  const { base, post } = await server(t, { adminToken: 'secret' });
  const document = JSON.parse(readFileSync(new URL('../src/js/core/levels/documents/relay-gate.v2.json', import.meta.url), 'utf8'));
  const bad = await post('/levels', { document: { formatVersion: 99 } }, { 'x-forwarded-for': '9.9.9.8' });
  assert.equal(bad.status, 400);
  const created = await post('/levels', { document, name: 'My gate', author: 'Ada' }, { 'x-forwarded-for': '9.9.9.9' });
  assert.equal(created.status, 201);
  const { level } = await created.json();
  assert.match(level.id, /^[a-z0-9]{10}$/); assert.equal(level.name, 'My gate');
  const list = await (await fetch(`${base}/levels`)).json();
  assert.equal(list.levels[0].id, level.id);
  const got = await (await fetch(`${base}/levels/${level.id}`)).json();
  assert.equal(got.document.id, document.id); assert.equal(got.level.downloads, 1);
  assert.equal((await fetch(`${base}/levels/${level.id}`, { method: 'DELETE' })).status, 401);
  assert.equal((await fetch(`${base}/levels/${level.id}`, { method: 'DELETE', headers: { authorization: 'Bearer secret' } })).status, 200);
  assert.equal((await fetch(`${base}/levels/${level.id}`)).status, 404);
});

test('API answers CORS preflight only for allowed origins', async t => {
  const { base } = await server(t, { allowOrigins: ['https://game.example'] });
  const ok = await fetch(`${base}/scores`, { method: 'OPTIONS', headers: { origin: 'https://game.example' } });
  assert.equal(ok.status, 204); assert.equal(ok.headers.get('access-control-allow-origin'), 'https://game.example');
  assert.equal((await fetch(`${base}/scores`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })).status, 403);
});

test('a submitted replay is checked: verified runs are marked, mismatched ones refused, unverifiable ones kept', async () => {
  const { createHttpApi } = await import('../server/HttpApi.mjs');
  const outcomes = { '1': { verified: true, reason: null }, '2': { verified: false, reason: 'time-mismatch' }, '3': { verified: false, reason: 'unsupported-ship' } };
  const api = await createHttpApi({ missionIds: ['signal-breach'], verifyReplay: async replay => outcomes[String(replay.seed)] });
  const call = body => new Promise(resolve => {
    const response = { status: 0, body: '', writeHead(status) { this.status = status; return this; }, end(text) { this.body = text; resolve({ status: this.status, json: JSON.parse(text) }); } };
    const request = { url: '/scores', method: 'POST', headers: {}, socket: { remoteAddress: `10.9.0.${body.name.length * 10 + (body.replay?.seed ?? 9)}${body.name}` },
      on(event, handler) { if (event === 'data') handler(Buffer.from(JSON.stringify(body))); if (event === 'end') setImmediate(handler); return this; }, destroy() {} };
    api.handle(request, response);
  });
  const run = (name, seed, extra = {}) => ({ mission: 'signal-breach', name, timeMs: 120_000, score: 900, difficulty: 'pilot', ship: 'stock',
    replay: { missionId: 'signal-breach', seed, difficulty: 'pilot', ship: 'stock', daily: null, claim: { timeMs: 120_000, score: 900, completed: true } }, ...extra });
  const good = await call(run('Ada', 1));
  assert.equal(good.status, 200); assert.equal(good.json.verified, true); assert.equal(good.json.entries[0].verified, true);
  const edited = await call(run('Bo', 2));
  assert.equal(edited.status, 400); assert.equal(edited.json.error, 'replay-mismatch');
  const hangar = await call(run('Cy', 3));
  assert.equal(hangar.status, 200); assert.equal(hangar.json.verified, false); assert.equal(hangar.json.verification, 'unsupported-ship');
  const swapped = await call(run('Dimitri', 1, { timeMs: 100_000 }));
  assert.equal(swapped.status, 400, 'a replay for a different time than the one submitted is refused');
});

test('the worker-thread verifier loads the game and answers', async () => {
  const { createRunVerifier } = await import('../server/RunVerifier.mjs');
  const verify = createRunVerifier({ concurrent: 1 });
  const result = await verify({ format: 1, missionId: 'signal-breach', seed: 1, difficulty: 'pilot', ship: 'hangar', daily: null, inputs: [[1, 0]], looks: {}, events: [], steps: 1 });
  assert.deepEqual(result, { verified: false, reason: 'unsupported-ship', ms: 0 });
  const replay = { format: 1, missionId: 'signal-breach', seed: 7, difficulty: 'pilot', ship: 'stock', daily: null, inputs: [[60, 0]], looks: {}, events: [], steps: 60,
    claim: { timeMs: 1000, score: 0, completed: true } };
  const real = await verify(replay);
  assert.equal(real.reason, 'not-completed', 'one second of sitting still does not finish Signal Breach');
});

test('players can report a shared level; enough reporters hide it until an admin reviews it', async t => {
  const { base, post } = await server(t, { adminToken: 'secret' });
  const document = JSON.parse(readFileSync(new URL('../src/js/core/levels/documents/relay-gate.v2.json', import.meta.url), 'utf8'));
  const { level } = await (await post('/levels', { document, name: 'Spam?' }, { 'x-forwarded-for': '7.7.7.1' })).json();
  const report = (ip, reason = 'offensive name') => post(`/levels/${level.id}/report`, { reason }, { 'x-forwarded-for': ip });
  assert.equal((await report('8.0.0.1')).status, 200);
  assert.equal((await report('8.0.0.1')).status, 429, 'one report per address at a time');
  const admin = { authorization: 'Bearer secret' };
  assert.equal((await fetch(`${base}/admin/reports`)).status, 401);
  let queue = await (await fetch(`${base}/admin/reports`, { headers: admin })).json();
  assert.equal(queue.levels[0].reports, 1); assert.deepEqual(queue.levels[0].reasons, ['offensive name']);
  assert.equal((await (await fetch(`${base}/levels`)).json()).levels.length, 1, 'still listed after one report');
  assert.equal((await (await fetch(`${base}/levels`)).json()).levels[0].reports, undefined, 'report details stay private');
  await report('8.0.0.2'); await report('8.0.0.3');
  assert.equal((await (await fetch(`${base}/levels`)).json()).levels.length, 0, 'three reporters hide it');
  assert.equal((await fetch(`${base}/levels/${level.id}`)).status, 404, 'and it cannot be downloaded');
  queue = await (await fetch(`${base}/admin/reports`, { headers: admin })).json();
  assert.equal(queue.levels[0].hidden, true);
  assert.equal((await fetch(`${base}/admin/levels/${level.id}/restore`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${base}/admin/levels/${level.id}/restore`, { method: 'POST', headers: admin })).status, 200);
  assert.equal((await (await fetch(`${base}/levels`)).json()).levels.length, 1, 'kept after review');
});

test('level uploads are capped per address and per server each day', async t => {
  let clock = Date.parse('2026-12-10T10:00:00Z');
  const { createHttpApi, API_LIMITS } = await import('../server/HttpApi.mjs');
  const api = await createHttpApi({ now: () => clock });
  const document = JSON.parse(readFileSync(new URL('../src/js/core/levels/documents/relay-gate.v2.json', import.meta.url), 'utf8'));
  const upload = ip => new Promise(resolve => {
    const response = { status: 0, writeHead(status) { this.status = status; return this; }, end(text) { resolve({ status: this.status, json: JSON.parse(text) }); } };
    const request = { url: '/levels', method: 'POST', headers: {}, socket: { remoteAddress: ip },
      on(event, handler) { if (event === 'data') handler(Buffer.from(JSON.stringify({ document }))); if (event === 'end') setImmediate(handler); return this; }, destroy() {} };
    api.handle(request, response);
  });
  for (let index = 0; index < API_LIMITS.levelsPerAddressPerDay; index++) { assert.equal((await upload('6.6.6.6')).status, 201); clock += API_LIMITS.levelIntervalMs; }
  const capped = await upload('6.6.6.6');
  assert.equal(capped.status, 429); assert.equal(capped.json.error, 'daily-limit');
  for (let index = API_LIMITS.levelsPerAddressPerDay; index < API_LIMITS.levelsPerDay; index++) assert.equal((await upload(`6.6.${index}.1`)).status, 201);
  assert.equal((await upload('5.5.5.5')).json.error, 'daily-limit', 'many addresses together hit the server cap');
  clock += 86_400_000;
  assert.equal((await upload('6.6.6.6')).status, 201, 'a new day resets the caps');
});

test('the featured mission is set by an admin and hides itself if its level is hidden or gone', async t => {
  const { base, post } = await server(t, { adminToken: 'secret' });
  const admin = { authorization: 'Bearer secret', 'content-type': 'application/json' };
  assert.deepEqual(await (await fetch(`${base}/featured`)).json(), { featured: null });
  const feature = body => fetch(`${base}/admin/featured`, { method: 'PUT', headers: admin, body: JSON.stringify(body) });
  assert.equal((await fetch(`${base}/admin/featured`, { method: 'PUT', body: '{}' })).status, 401);
  assert.equal((await feature({ kind: 'mission', id: 'nope' })).status, 404);
  assert.equal((await feature({ kind: 'mission', id: 'the-seal', note: 'Flood escape under 2:30?' })).status, 200);
  let { featured } = await (await fetch(`${base}/featured`)).json();
  assert.equal(featured.id, 'the-seal'); assert.equal(featured.note, 'Flood escape under 2:30?');
  const document = JSON.parse(readFileSync(new URL('../src/js/core/levels/documents/relay-gate.v2.json', import.meta.url), 'utf8'));
  const { level } = await (await post('/levels', { document, name: 'Community pick', author: 'Ada' }, { 'x-forwarded-for': '4.3.2.1' })).json();
  await feature({ kind: 'shared', id: level.id });
  ({ featured } = await (await fetch(`${base}/featured`)).json());
  assert.equal(featured.level.name, 'Community pick'); assert.equal(featured.level.reports, undefined);
  await fetch(`${base}/levels/${level.id}`, { method: 'DELETE', headers: admin });
  assert.deepEqual(await (await fetch(`${base}/featured`)).json(), { featured: null }, 'a deleted level is no longer featured');
});
