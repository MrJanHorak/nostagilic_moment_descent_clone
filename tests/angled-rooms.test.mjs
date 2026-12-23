import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import compileLevelDocument from '../src/js/core/levels/document/compileLevelDocument.js';
import { validateLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';
import RoomNavigation from '../src/js/core/levels/document/RoomNavigation.js';
import { cornerRuns, openingsByFace } from '../src/js/core/levels/document/AngledCorners.js';
import { bevel, fitsInside, toLocal, toWorld } from '../src/js/core/levels/document/RoomMath.js';
import { tunnelFittings } from '../src/js/core/InteriorDetails.js';
import { veinsFor } from '../src/js/core/SalvageField.js';
import buildArena from '../src/js/core/ArenaGeometry.js';
import { moveSphere } from '../src/js/utils/sphereMovement.js';

const file = version => JSON.parse(fs.readFileSync(new URL(`../src/js/core/levels/documents/signal-breach.v${version}.json`, import.meta.url), 'utf8'));
const copy = () => file(18), level = compileLevelDocument(copy()), rooms = new Map(level.sourceDocument.rooms.map(room => [room.id, room]));
const angled = [...rooms.values()].filter(room => room.angledAlong);
const cornersOf = (compiled, id) => compiled.solids.filter(solid => solid.id.startsWith(`@solid/${id}/`) && solid.id.includes('/corner-'));

test('Signal Breach has eight-sided tunnels and caverns; its control hall and hidden store stay square', () => {
  assert.deepEqual([...rooms.values()].filter(room => !room.angledAlong).map(room => room.id).sort(), ['repair-alcove', 'signal-hall']);
  for (const room of angled) assert.ok(cornersOf(level, room.id).length >= 4, room.id);
  assert.equal(cornersOf(level, 'signal-hall').length, 0);
});

test('corner pieces are closed solids facing outwards, whichever way the tunnel runs or is turned', () => {
  for (const axis of ['x', 'y', 'z']) for (const turn of [{}, { yaw: 90 }, { yaw: 180, pitch: 90 }, { yaw: 270, roll: 90 }]) {
    const document = copy(), room = { ...document.rooms.find(room => room.id === 'repair-alcove'), yaw: 0, ...turn, angledAlong: axis };
    document.rooms = [room]; document.connections = []; document.devices = []; document.doors = []; document.entities = []; delete document.story;
    const openings = new Map(), runs = cornerRuns(room, openings); assert.equal(runs.length, 4);
    const lone = { ...document, playerSpawn: { roomId: room.id, position: [0, 0, 0], rotation: [0, 0, 0, 1] }, entities: [{ id: 'exit', kind: 'exit', roomId: room.id, position: [2.5, 0, 0], radius: 1 }],
      mission: { type: 'relay-clear-and-exit', requiredEnemyIds: [], requiredDeviceIds: [], exitId: 'exit' } };
    const compiled = compileLevelDocument(lone), world = buildArena(compiled), pieces = world.colliders.filter(collider => collider.convex);
    assert.equal(pieces.length, 4);
    for (const { convex } of pieces) {
      const average = convex.vertices.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(8);
      for (const plane of convex.planes) { assert.ok(plane.distanceToPoint(average) < 0, 'faces turn outwards'); for (const point of convex.vertices) assert.ok(plane.distanceToPoint(point) < 1e-6, 'convex and flat'); }
    }
    // Flying into each corner stops at the angled wall, not in the old square corner.
    const { u, v, limit } = bevel(room);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const target = [0, 0, 0]; target[u] = su * 20; target[v] = sv * 20;
      const position = new THREE.Vector3(...room.position), velocity = new THREE.Vector3(...toWorld(room, target)).sub(position).normalize().multiplyScalar(15);
      for (let i = 0; i < 120; i++) moveSphere(position, velocity.clone(), 1 / 60, world.colliders, 0.5);
      const local = toLocal(room, position.toArray());
      assert.ok(Math.abs(local[u]) + Math.abs(local[v]) <= limit - 0.5 * Math.SQRT2 + 1e-3, `${axis} ${su} ${sv}`);
      assert.ok(Math.abs(local[u]) + Math.abs(local[v]) > limit - 0.5 * Math.SQRT2 - 0.3);
    }
  }
});

test('every doorway of the mission is clear across its whole width', () => {
  const world = buildArena({ ...level, doors: [] });
  const navigation = new RoomNavigation(level.sourceDocument);
  for (const [id, edges] of navigation.edges) for (const edge of edges) {
    const axis = edge.normal.toArray().findIndex(value => Math.abs(value) > 0.9), [u, v] = [axis === 0 ? 2 : 0, axis === 1 ? 2 : 1];
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
      const point = edge.center.clone();
      point.setComponent(u, point.getComponent(u) + x * (edge.width / 2 - 0.55)); point.setComponent(v, point.getComponent(v) + y * (edge.height / 2 - 0.55));
      const position = point.clone().addScaledVector(edge.normal, -1.5), flown = moveSphere(position, edge.normal.clone().multiplyScalar(3), 1, world.colliders, 0.5);
      assert.equal(flown.collided, false, `${id} ${edge.id} ${x} ${y}`);
    }
  }
});

test('hatches in the gallery floor cut gaps in its lower corners only', () => {
  const runs = cornerRuns(rooms.get('overhead-gallery'), openingsByFace(level.sourceDocument)), { u } = bevel(rooms.get('overhead-gallery'));
  const height = run => u === 1 ? run.su : run.sv;
  assert.equal(runs.filter(run => height(run) > 0).length, 2); assert.equal(runs.filter(run => height(run) < 0).length, 6);
  for (const run of runs) assert.ok(run.to > run.from);
});

test('robots head for places inside the angled walls, and nothing starts in a corner', () => {
  const navigation = new RoomNavigation(level.sourceDocument);
  for (const room of angled) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (const radius of [0.5, 1.2]) {
    const corner = toWorld(room, room.size.map((size, axis) => [x, y, z][axis] * (size / 2 - 0.01)));
    const goal = navigation.destination(new THREE.Vector3(...corner), radius);
    assert.ok(goal && fitsInside(room, toLocal(room, goal.toArray()), radius), room.id);
  }
  const document = copy(), pickup = document.entities.find(entity => entity.id === 'cache-health');
  pickup.position = [8.5, 5.5, 0];
  assert.ok(validateLevelDocument(document).errors.some(error => error.code === 'clearance' && error.message.includes('cache-health')));
});

test('ore stays off the angled walls and fittings stay inside the tunnel', () => {
  for (const vein of veinsFor(level)) { const room = rooms.get(vein.room); assert.ok(fitsInside(room, toLocal(room, vein.position.clone().addScaledVector(vein.normal, 0.7).toArray()), 0.1), vein.room); }
  const openings = openingsByFace(level.sourceDocument); let fitted = 0;
  for (const room of angled) {
    const fittings = tunnelFittings(room, openings); if (fittings.steel) fitted++;
    const { u, v, limit, halfU, halfV } = bevel(room);
    for (const geometry of [fittings.steel, fittings.lights, fittings.rubble]) {
      if (!geometry) continue;
      const points = geometry.getAttribute('position');
      for (let i = 0; i < points.count; i++) {
        const a = Math.abs(points.getComponent(i, u)), b = Math.abs(points.getComponent(i, v));
        assert.ok(a <= halfU + 0.45 && b <= halfV + 0.45, 'nothing pokes through the outer wall');
        assert.ok(a + b >= limit - 0.65 || a >= halfU - 0.45 || b >= halfV - 0.45, 'nothing hangs in the flight path');
      }
      geometry.dispose();
    }
  }
  assert.equal(fitted, 5, 'three tunnels and two shafts');
});

test('the shape needs format 18, and end doorways must clear the corners', () => {
  const old = copy(); old.formatVersion = 17; assert.equal(validateLevelDocument(old).valid, false);
  const odd = copy(); odd.rooms[1].angledAlong = 'w'; assert.equal(validateLevelDocument(odd).valid, false);
  const wide = copy(); wide.connections.find(link => link.id === 'extraction-gate').openingSize = [16, 12];
  assert.ok(validateLevelDocument(wide).errors.some(error => error.message.includes('angled corners')));
  assert.equal(validateLevelDocument(file(13)).valid, true, 'square levels still load');
  assert.equal(compileLevelDocument(file(13)).solids.some(solid => solid.vertices), false);
});
