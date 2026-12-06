// Server load and input pacing (Dec 2026): the fixes for ships jumping mid-match
// when bots made the game server fall behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import MatchRoom, { INPUT_BACKLOG_MAX, INPUT_BACKLOG_SOFT } from '../src/js/net/MatchRoom.js';
import { parseClientMessage } from '../src/js/net/Protocol.js';
import { nearbyColliders, markDynamic, setGridEnabled, GRID_MIN_COLLIDERS } from '../src/js/utils/ColliderGrid.js';
import { traceShot } from '../src/js/utils/combatTrace.js';
import { moveSphere } from '../src/js/utils/sphereMovement.js';
import { netRows } from '../src/js/ui/NetPanel.js';
import { startGameServer } from '../server/GameServer.mjs';

const input = (seq, extra = {}) => /** @type {any} */ (parseClientMessage(JSON.stringify({ t: 'input', seq, ...extra }))).message;

function room(t) {
  t.mock.method(console, 'log', () => {});
  const value = new MatchRoom({ code: 'LOAD', seed: 5 });
  t.after(() => value.dispose());
  return value;
}

test('queued inputs are applied one per step, and ack names only simulated inputs', t => {
  const match = room(t);
  const { id } = match.join('Ana');
  for (let seq = 1; seq <= 5; seq++) assert.equal(match.queueInput(id, input(seq, { input: { forward: true } })), true);
  assert.equal(match.queueInput(id, input(3)), false, 'an old sequence number is refused');
  assert.equal(match.snapshot(id).ack, -1, 'nothing applied before a step');
  assert.equal(match.backlog(id), 5);
  match.step(); assert.equal(match.snapshot(id).ack, 1);
  match.step(); match.step(); assert.equal(match.snapshot(id).ack, 3);
  assert.equal(match.snapshot(id).load.backlog, 2);
});

test('a backlog is worked off two per step, and a huge one is applied at once', t => {
  const match = room(t);
  const { id } = match.join('Ana');
  for (let seq = 1; seq <= INPUT_BACKLOG_SOFT + 4; seq++) match.queueInput(id, input(seq));
  match.step();
  assert.equal(match.backlog(id), INPUT_BACKLOG_SOFT + 2, 'two applied while backed up');
  for (let seq = 100; seq < 100 + INPUT_BACKLOG_MAX + 20; seq++) match.queueInput(id, input(seq));
  assert.equal(match.backlog(id), INPUT_BACKLOG_MAX);
});

test('the server moves a queued ship the same distance as the client predicted', t => {
  const match = room(t);
  const { id } = match.join('Ana');
  const ship = match.game.gameState.pilot(id).ship, start = ship.group.position.clone();
  // A burst of 30 inputs arriving together (network bunching) is still 30 steps of thrust.
  for (let seq = 1; seq <= 30; seq++) match.queueInput(id, input(seq, { input: { forward: true } }));
  for (let i = 0; i < 30; i++) match.step();
  const queued = ship.group.position.distanceTo(start);
  const other = room(t), b = other.join('Ben'), otherShip = other.game.gameState.pilot(b.id).ship, otherStart = otherShip.group.position.clone();
  // The old path: all 30 applied as they arrive, then 30 steps hold only the last thrust.
  for (let seq = 1; seq <= 30; seq++) other.input(b.id, input(seq, { input: { forward: true } }));
  for (let i = 0; i < 30; i++) other.step();
  assert.ok(Math.abs(queued - otherShip.group.position.distanceTo(otherStart)) < 1e-6, 'same flight when thrust is steady');
  assert.equal(match.snapshot(id).ack, 30);
});

test('the collider grid returns every collider a box could touch, in list order', () => {
  const colliders = [];
  for (let i = 0; i < GRID_MIN_COLLIDERS * 2; i++) colliders.push({ id: `w${i}`, box: new THREE.Box3(new THREE.Vector3(i * 3, 0, 0), new THREE.Vector3(i * 3 + 1, 1, 1)) });
  const ids = (/** @type {any} */ list) => list.map((/** @type {any} */ collider) => collider.id);
  // Cells are coarse, so a few neighbours come too; never a touching box missed, never far ones.
  const near = ids(nearbyColliders(colliders, 9.5, 0, 0, 12.5, 1, 1));
  assert.ok(near.includes('w3') && near.includes('w4')); assert.ok(near.length <= 4); assert.ok(!near.includes('w20'));
  assert.deepEqual(near, [...near].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))), 'list order');
  assert.deepEqual(ids(nearbyColliders([...colliders], 9.5, 0, 0, 12.5, 1, 1)), near, 'a copy of the list works too');
  // A sliding panel is always considered, wherever it has moved.
  markDynamic(colliders[0], colliders);
  colliders[0].box.translate(new THREE.Vector3(30, 0, 0));
  assert.equal(ids(nearbyColliders(colliders, 9.5, 0, 0, 12.5, 1, 1))[0], 'w0');
  // Removing a collider rebuilds the grid.
  colliders.splice(3, 1);
  assert.ok(!ids(nearbyColliders(colliders, 9.5, 0, 0, 12.5, 1, 1)).includes('w3'));
});

test('traces and sphere movement give the same results with the grid as without', t => {
  t.after(() => setGridEnabled(true));
  const random = (() => { let seed = 7; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; })();
  const colliders = [];
  for (let i = 0; i < 200; i++) {
    const min = new THREE.Vector3(random() * 60 - 30, random() * 20 - 10, random() * 60 - 30);
    colliders.push({ id: `b${i}`, box: new THREE.Box3(min, min.clone().add(new THREE.Vector3(1 + random() * 4, 1 + random() * 4, 1 + random() * 4))) });
  }
  for (let i = 0; i < 400; i++) {
    const a = new THREE.Vector3(random() * 60 - 30, random() * 20 - 10, random() * 60 - 30);
    const b = a.clone().add(new THREE.Vector3(random() * 20 - 10, random() * 6 - 3, random() * 20 - 10));
    const velocity = new THREE.Vector3(random() * 20 - 10, random() * 4 - 2, random() * 20 - 10), delta = random() * 0.3;
    const run = () => {
      const hit = traceShot(a, b, { colliders, radius: 0.3 });
      const position = a.clone(), v = velocity.clone(), result = moveSphere(position, v, delta, colliders, 0.5);
      return { hit: hit ? [hit.target.id, hit.fraction] : null, position: position.toArray(), v: v.toArray(), result };
    };
    setGridEnabled(true); const withGrid = run();
    setGridEnabled(false); const without = run();
    assert.deepEqual(withGrid, without, `case ${i}`);
  }
});

test('the network panel rows flag a struggling server', () => {
  const rows = netRows({ rttMs: 40, serverBusyPct: 85, serverDroppedMs: 400, serverStalls: 0, inputBacklog: 2, snapsRecent: 4, lastErrorUnits: 3.5, worstSnapshotGapMs: 90, serverBusy: true });
  const byLabel = Object.fromEntries(rows.map(row => [row.label, row.level]));
  assert.equal(byLabel['Round trip'], 'ok'); assert.equal(byLabel['Server busy'], 'bad');
  assert.equal(byLabel['Game time dropped'], 'bad'); assert.equal(byLabel['Ship snapped back'], 'bad');
});

test('/health reports the server load', async t => {
  t.mock.method(console, 'log', () => {});
  const server = await startGameServer({ port: 0, host: '127.0.0.1', log: () => {} });
  t.after(() => server.close());
  const health = await (await fetch(`http://127.0.0.1:${server.port}/health`)).json();
  assert.equal(typeof health.load.busyPct, 'number');
  assert.equal(typeof health.load.droppedMs, 'number');
});
