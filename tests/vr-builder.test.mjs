import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import EditorDocument from '../src/js/editor/EditorDocument.js';
import VrBuilder, { PLACEABLE, aimedItem, carryTarget, itemName, roomAt } from '../src/js/editor/VrBuilder.js';
import { toWorld } from '../src/js/core/levels/document/RoomMath.js';

/** Two joined rooms with a scout and a relay in the first. */
function twoRooms() {
  const model = new EditorDocument();
  const second = model.attachRoom('room-1', 'negativeZ', 'box-room');
  const scout = model.addContent('room-1', 'enemy', 'scout', [4, 0, 4]);
  assert.ok(model.validation.valid);
  return { model, second, scout };
}

test('VR building: a point belongs to the room around it, and to none outside the mine', () => {
  const { model, second } = twoRooms(), first = model.room('room-1'), other = model.room(second);
  assert.equal(roomAt(model.document, first.position)?.id, 'room-1');
  assert.equal(roomAt(model.document, other.position)?.id, second);
  const shared = first.position.map((value, axis) => (value + other.position[axis]) / 2);
  assert.equal(roomAt(model.document, shared, second)?.id, second, 'on the shared wall, the current room wins');
  assert.equal(roomAt(model.document, [900, 0, 0]), null);
});

test('VR building: the ray finds the closest item, forgives a small miss, and stops at walls', () => {
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  const items = [{ id: 'near-miss', position: new THREE.Vector3(0.9, 0, -10) }, { id: 'straight', position: new THREE.Vector3(0.1, 0, -14) },
    { id: 'behind', position: new THREE.Vector3(0, 0, 5) }, { id: 'wide', position: new THREE.Vector3(6, 0, -10) }];
  assert.equal(aimedItem(ray, items, 50)?.id, 'straight');
  assert.equal(aimedItem(ray, items, 11)?.id, 'near-miss', 'the straight one is behind the wall');
  assert.equal(aimedItem(ray, items, 5), null);
});

test('VR building: items can be carried into another room as one undo step, and stay inside the walls', () => {
  const { model, second, scout } = twoRooms(), steps = model.past.length;
  const target = carryTarget(model, scout, model.room(second).position, 'room-1');
  assert.equal(target.roomId, second);
  assert.equal(model.previewContentMove(scout, target.world, target.roomId).error, '');
  assert.equal(model.past.length, steps, 'a preview changes nothing');
  model.moveContent(scout, target.world, target.roomId);
  assert.equal(model.content(scout).roomId, second); assert.ok(model.validation.valid);
  assert.ok(model.document.mission.requiredEnemyIds.includes(scout), 'still an objective');
  assert.equal(model.past.length, steps + 1);
  model.undo(); assert.equal(model.content(scout).roomId, 'room-1');
  // Held far outside the mine: it stops at the wall of the last room.
  const outside = carryTarget(model, scout, [500, 0, 0], 'room-1');
  assert.equal(outside.roomId, 'room-1');
  assert.ok(Math.abs(outside.world[0] - model.room('room-1').position[0]) < model.room('room-1').size[0] / 2);
  assert.equal(model.previewContentMove(scout, outside.world, outside.roomId).error, '');
});

test('VR building: everything in the add menu can be placed in a valid level', () => {
  for (const entry of PLACEABLE) {
    const model = new EditorDocument();
    model.resizeRoom('room-1', [48, 32, 48]); // The boss needs a big room.
    const id = model.placeAt('room-1', [14, 0, 14], entry.kind, entry.type);
    assert.ok(model.validation.valid, entry.label);
    assert.ok(itemName(model.content(id)));
  }
});

/** A builder with a stand-in headset, hand and page. */
function fakeBuilder() {
  const { model, second, scout } = twoRooms();
  const markers = [];
  const place = () => { markers.length = 0; for (const item of [{ ...model.document.playerSpawn, id: '@spawn' }, ...model.document.entities]) {
    const marker = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x123456 }));
    marker.position.fromArray(toWorld(model.room(item.roomId), item.position)); marker.userData.contentId = item.id; markers.push(marker);
  } };
  place();
  const viewport = { markers, walls: [], arenaGroup: null, scene: new THREE.Scene() };
  const run = action => { try { action(); place(); return ''; } catch (error) { return error.message; } };
  const builder = new VrBuilder(viewport, { model: () => model, run, history: kind => { const label = model[kind](); place(); return label; }, save: () => 'Saved', fly: () => 'Flying' });
  builder.beam = new THREE.Object3D(); builder.dot = new THREE.Object3D(); builder.pointer = new THREE.Object3D();
  const buttons = Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })), axes = [0, 0, 0, 0];
  const hands = [{ handedness: 'right', gamepad: { axes, buttons } }];
  const aimAt = point => { builder.pointer.position.set(0, 0, 0).fromArray(model.room('room-1').position); builder.pointer.lookAt(builder.pointer.position.clone().multiplyScalar(2).sub(new THREE.Vector3(...point))); builder.pointer.updateMatrixWorld(true); };
  const trigger = on => { buttons[0].pressed = on; buttons[0].value = on ? 1 : 0; };
  return { builder, model, scout, second, hands, axes, aimAt, trigger, marker: id => markers.find(marker => marker.userData.contentId === id) };
}

test('VR building: hold to carry, let go to place; a click without moving changes nothing', () => {
  const { builder, model, scout, hands, aimAt, trigger, marker } = fakeBuilder(), steps = model.past.length;
  const start = marker(scout).position.clone();
  aimAt(start.toArray()); builder.point(); assert.equal(builder.aim?.id, scout);
  trigger(true); builder.act('fire'); builder.carry(hands, 0.01);
  assert.deepEqual(marker(scout).position.toArray(), start.toArray(), 'no jump on pick-up');
  trigger(false); builder.carry(hands, 0.01);
  assert.equal(builder.carried, null); assert.equal(model.past.length, steps);
  // Now swing the hand up.
  builder.point(); trigger(true); builder.act('fire'); builder.carry(hands, 0.01);
  aimAt([start.x, start.y + 2, start.z]); builder.carry(hands, 0.01);
  assert.ok(marker(scout).position.y > start.y + 1, 'it follows the hand'); assert.equal(model.past.length, steps, 'nothing is committed while carrying');
  trigger(false); builder.carry(hands, 0.01);
  assert.equal(model.past.length, steps + 1); assert.ok(model.content(scout).position[1] > 1);
  assert.match(builder.status, /Moved: Scout/);
});

test('VR building: the stick pulls a carried item closer; B or a lost controller puts it back', () => {
  const { builder, model, scout, hands, axes, aimAt, trigger, marker } = fakeBuilder(), steps = model.past.length;
  const start = marker(scout).position.clone();
  for (const letGo of [() => builder.act('weaponNext'), () => builder.carry([], 0.01)]) {
    aimAt(start.toArray()); builder.point(); trigger(true); builder.act('fire'); builder.carry(hands, 0.01);
    const distance = builder.carried.distance;
    axes[3] = 1; for (let i = 0; i < 20; i++) builder.carry(hands, 0.02); axes[3] = 0;
    assert.ok(builder.carried.distance < distance);
    assert.ok(marker(scout).position.distanceTo(start) > 0.4);
    letGo();
    assert.equal(builder.carried, null); assert.deepEqual(marker(scout).position.toArray(), start.toArray());
    assert.equal(model.past.length, steps); trigger(false);
  }
});

test('VR building: add, delete and undo from the menus; the start and exit cannot be deleted', () => {
  const { builder, model, scout } = fakeBuilder();
  const count = model.document.entities.length;
  builder.subject = { id: '', point: toWorld(model.room('room-1'), [-4, 0, -3]) };
  builder.choose(`build:add:${PLACEABLE.findIndex(entry => entry.kind === 'health')}`);
  assert.equal(model.document.entities.length, count + 1); assert.match(builder.status, /Added: Health/);
  builder.subject = { id: '', point: [900, 0, 0] }; builder.choose('build:add:0');
  assert.equal(model.document.entities.length, count + 1); assert.match(builder.status, /inside a room/);
  builder.subject = { id: scout, point: [0, 0, 0] };
  assert.ok(builder.content('item').items.some(item => item.action === 'build:delete'));
  builder.choose('build:required'); assert.ok(!model.document.mission.requiredEnemyIds.includes(scout));
  builder.choose('build:delete'); assert.throws(() => model.content(scout));
  builder.act('weaponNext'); assert.ok(model.content(scout));
  builder.act('headlights'); assert.throws(() => model.content(scout));
  for (const id of ['@spawn', model.document.mission.exitId]) {
    builder.subject = { id, point: [0, 0, 0] };
    assert.ok(!builder.content('item').items.some(item => item.action === 'build:delete'), id);
  }
});

test('VR building: turning and resizing the world keep the head in place', () => {
  const { builder } = fakeBuilder();
  builder.rig = new THREE.Group(); builder.rig.position.set(4, 1, 2); builder.rig.scale.setScalar(builder.scale);
  builder.camera = new THREE.PerspectiveCamera(); builder.camera.position.set(0.3, 0.1, -0.4); builder.rig.add(builder.camera);
  const head = () => { builder.rig.updateMatrixWorld(true); return builder.camera.getWorldPosition(new THREE.Vector3()); };
  const before = head();
  builder.turn(Math.PI / 6); assert.ok(head().distanceTo(before) < 1e-9);
  builder.settings.values = { ...builder.settings.values, vrWorldSize: 'small' }; builder.rescale();
  assert.equal(builder.rig.scale.x, 1); assert.ok(head().distanceTo(before) < 1e-9);
});

test('VR building: the menu gives the room around you the next shape that fits, and undo takes it back', () => {
  const { builder, model } = fakeBuilder();
  builder.rig = new THREE.Group(); builder.camera = new THREE.PerspectiveCamera(); builder.rig.add(builder.camera);
  builder.rig.position.fromArray(model.room('room-1').position); builder.rig.updateMatrixWorld(true);
  const shown = () => builder.content('main').items.find(item => item.action === 'build:shape');
  assert.equal(shown().value, 'Square');
  const seen = []; do { builder.choose('build:shape'); seen.push(shown().value); assert.ok(model.validation.valid); } while (model.room('room-1').angledAlong && seen.length < 9);
  assert.equal(seen.at(-1), 'Square'); assert.ok(seen.length > 1); assert.ok(seen[0].startsWith('Eight-sided'));
  builder.choose('build:undo'); assert.ok(model.room('room-1').angledAlong);
  builder.rig.position.set(900, 0, 0); builder.rig.updateMatrixWorld(true);
  assert.equal(shown(), undefined, 'not in a room'); builder.reshape();
});
