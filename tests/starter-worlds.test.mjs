import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { STARTER_WORLDS, untouchedStarter, worldPicture, worldSummary } from '../src/js/editor/StarterWorlds.js';
import EditorDocument, { createDocument } from '../src/js/editor/EditorDocument.js';
import compileLevelDocument from '../src/js/core/levels/document/compileLevelDocument.js';
import { openingFrame, toWorld } from '../src/js/core/levels/document/RoomMath.js';
import buildArena from '../src/js/core/ArenaGeometry.js';
import GameSession from '../src/js/core/GameSession.js';
import RelayController from '../src/js/core/RelayController.js';
import MissionObjective from '../src/js/core/MissionObjective.js';
import { moveSphere } from '../src/js/utils/sphereMovement.js';
import disposeObject from '../src/js/utils/disposeObject.js';

test('starter worlds: five of them, each with its own name, a picture and ideas', () => {
  assert.equal(STARTER_WORLDS.length, 5); assert.equal(new Set(STARTER_WORLDS.map(world => world.key)).size, 5);
  for (const world of STARTER_WORLDS) {
    assert.equal(world.document.name, world.name); assert.ok(world.about.length < 100); assert.ok(world.ideas.split(' · ').length === 3);
    assert.match(worldSummary(world.document), /^\d+ rooms · \d robots$/);
    const picture = worldPicture(world.document); assert.equal(picture.match(/<polygon/g).length, world.document.rooms.length * 3); assert.ok(!/NaN|Infinity/.test(picture));
    assert.ok(world.document.rooms.every(room => room.label), 'every room has a name');
    assert.ok(untouchedStarter(world.document));
    const changed = new EditorDocument(world.document); changed.setRoomLabel(changed.document.rooms[0].id, 'Mine'); assert.ok(!untouchedStarter(changed.document));
  }
  assert.ok(worldPicture(createDocument()));
});

/** The shortest flight between two points through open doorways. */
function route(document, closed, from, to) {
  const rooms = new Map(document.rooms.map(room => [room.id, room]));
  const stops = [{ at: from.at, rooms: [from.roomId] }, ...document.connections.filter(link => !closed.has(link.id)).map(link => ({ at: openingFrame(rooms.get(link.a.roomId), link.a).center, rooms: [link.a.roomId, link.b.roomId] })), { at: to.at, rooms: [to.roomId] }];
  const best = stops.map((_, i) => i ? Infinity : 0), open = new Set(stops.keys()), gap = (a, b) => Math.hypot(...a.map((value, axis) => value - b[axis]));
  while (open.size) {
    const now = [...open].reduce((a, b) => best[b] < best[a] ? b : a); open.delete(now);
    for (const next of open) if (stops[next].rooms.some(room => stops[now].rooms.includes(room))) best[next] = Math.min(best[next], best[now] + gap(stops[now].at, stops[next].at));
  }
  return best.at(-1);
}

for (const { name, document } of STARTER_WORLDS) test(`starter world ${name}: can be flown from start to exit as it is`, () => {
  const level = compileLevelDocument(document), world = buildArena(level), session = new GameSession(); session.begin(); session.transition('playing');
  const relay = new RelayController(level, world.group, world.colliders, session), mission = new MissionObjective(level.mission), exit = new THREE.Vector3(...level.mission.exit.position);
  const place = item => ({ roomId: item.roomId, at: toWorld(document.rooms.find(room => room.id === item.roomId), item.position) });
  let here = place(document.playerSpawn); assert.equal(mission.tryComplete(exit), false);
  // Shoot what is marked, leave the secret, and take the relays nearest first.
  for (const slide of relay.slides) if (slide.door.activation === 'shot' && !slide.door.concealed) relay.hitDoor(slide.panels[0].collider);
  relay.update(1);
  const left = [...document.devices];
  while (left.length) {
    const next = left.map(device => ({ device, far: route(document, relay.closedConnections, here, place(device)) })).sort((a, b) => a.far - b.far)[0];
    assert.ok(Number.isFinite(next.far), `${next.device.id} can be reached`); left.splice(left.indexOf(next.device), 1);
    if (next.device.kind === 'reactor') relay.hitReactor(world.colliders.find(collider => collider.id === next.device.id), next.device.health);
    else assert.equal(relay.tryActivate(new THREE.Vector3(...place(next.device).at))?.id, next.device.id);
    mission.recordDeviceActivation(next.device.id); relay.update(1); here = place(next.device);
  }
  const home = route(document, relay.closedConnections, here, place(document.entities.find(entity => entity.kind === 'exit')));
  assert.ok(Number.isFinite(home), 'the exit can be reached');
  if (document.mission.escape) assert.ok(home / 4 < document.mission.escape.durationSeconds, `${Math.round(home)} units home leaves time at two thirds of full speed`);
  assert.equal(mission.tryComplete(exit), true);
  for (const slide of relay.slides) if (slide.door.concealed) relay.hitDoor(slide.panels[0].collider);
  relay.update(1); assert.equal(relay.closedConnections.size, 0);
  for (const link of document.connections) for (const way of [-1, 1]) {
    const frame = openingFrame(document.rooms.find(room => room.id === link.a.roomId), link.a), normal = new THREE.Vector3(...frame.normal).multiplyScalar(way);
    assert.equal(moveSphere(new THREE.Vector3(...frame.center).addScaledVector(normal, -1.25), normal.multiplyScalar(2.5), 1, world.colliders).collided, false, link.id);
  }
  disposeObject(world.group);
});
