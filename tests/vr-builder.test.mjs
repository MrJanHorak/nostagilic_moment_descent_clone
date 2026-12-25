import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import VrMenu from '../src/js/xr/VrMenu.js';
import EditorDocument from '../src/js/editor/EditorDocument.js';
import VrBuilder, { PLACEABLE, aimedItem, carryTarget, itemName, roomAt } from '../src/js/editor/VrBuilder.js';
import { PATTERN_STARTS } from '../src/js/editor/PatternShelf.js';
import { portFrame, toWorld } from '../src/js/core/levels/document/RoomMath.js';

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
  const seen = { ghost: [], hover: '' };
  const viewport = { markers, walls: [], passages: new Map(), arenaGroup: null, scene: new THREE.Scene(), showGhost: rooms => { seen.ghost = rooms; }, showHover: key => { seen.hover = key; } };
  const opened = [];
  const run = action => { try { action(); place(); return ''; } catch (error) { return error.message; } };
  const builder = new VrBuilder(viewport, { model: () => model, run, history: kind => { const label = model[kind](); place(); return label; }, save: () => 'Saved', fly: () => 'Flying', open: document => { opened.push(document); return ''; } });
  builder.beam = new THREE.Object3D(); builder.dot = new THREE.Object3D(); builder.pointer = new THREE.Object3D();
  const buttons = Array.from({ length: 6 }, () => ({ pressed: false, value: 0 })), axes = [0, 0, 0, 0];
  const hands = [{ handedness: 'right', gamepad: { axes, buttons } }];
  const aimAt = point => { builder.pointer.position.set(0, 0, 0).fromArray(model.room('room-1').position); builder.pointer.lookAt(builder.pointer.position.clone().multiplyScalar(2).sub(new THREE.Vector3(...point))); builder.pointer.updateMatrixWorld(true); };
  const trigger = on => { buttons[0].pressed = on; buttons[0].value = on ? 1 : 0; };
  return { builder, model, scout, second, seen, opened, viewport, hands, axes, aimAt, trigger, marker: id => markers.find(marker => marker.userData.contentId === id) };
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
  const shown = () => builder.content('room').items.find(item => item.action === 'build:shape');
  assert.ok(builder.content('main').items.some(item => item.action === 'build:room'));
  assert.equal(shown().value, 'Square');
  const seen = []; do { builder.choose('build:shape'); seen.push(shown().value); assert.ok(model.validation.valid); } while (model.room('room-1').angledAlong && seen.length < 9);
  assert.equal(seen.at(-1), 'Square'); assert.ok(seen.length > 1); assert.ok(seen[0].startsWith('Eight-sided'));
  builder.choose('build:undo'); assert.ok(model.room('room-1').angledAlong);
  builder.rig.position.set(900, 0, 0); builder.rig.updateMatrixWorld(true);
  assert.ok(!builder.content('main').items.some(item => item.action === 'build:room'), 'not in a room'); builder.reshape();
});

/** Give the stand-in builder a head and a menu, so its pages open. */
function wear(builder, at = [0, 0, 0]) {
  builder.rig = new THREE.Group(); builder.camera = new THREE.PerspectiveCamera(); builder.menu = new VrMenu(); builder.rig.add(builder.camera, builder.menu.mesh);
  builder.rig.position.fromArray(at); builder.rig.updateMatrixWorld(true);
}
/** A flat stand-in for one drawn wall of a room. */
function wallMesh(model, roomId, face) {
  const frame = portFrame(model.room(roomId), face), mesh = new THREE.Mesh(new THREE.PlaneGeometry(frame.width, frame.height), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.position.fromArray(frame.center); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...frame.normal)); mesh.updateMatrixWorld(true);
  mesh.name = `@solid/${roomId}/${face}/0`; mesh.userData = { roomId, face }; return mesh;
}

test('VR building: point at a wall, pull the trigger, and add a hallway with its doorway; then a door', () => {
  const { builder, model, viewport, seen, aimAt } = fakeBuilder(), rooms = model.document.rooms.length; wear(builder);
  viewport.walls.push(wallMesh(model, 'room-1', 'positiveX'));
  aimAt([8, 0, 0]); builder.point();
  assert.equal(builder.wall?.face, 'positiveX'); assert.equal(seen.hover, 'room-1/positiveX', 'the wall lights up');
  builder.act('fire'); assert.equal(builder.page, 'wall'); assert.equal(builder.carried, null);
  const menu = builder.content('wall');
  assert.match(menu.title, /RIGHT WALL/); assert.equal(menu.items[0].label, 'Hallway');
  for (const label of ['Room', 'Cavern', 'Ramp up', 'Bend left', 'Place a robot or item here']) assert.ok(menu.items.some(item => item.label === label), label);
  // The outline shows before anything is built.
  assert.equal(seen.ghost.length, 1); assert.equal(model.document.rooms.length, rooms);
  builder.choose('build:piece:hallway');
  assert.equal(model.document.rooms.length, rooms + 1); assert.ok(model.validation.valid); assert.match(builder.status, /Added: Hallway/); assert.equal(builder.page, '');
  // The same wall now offers its doorway.
  builder.point(); builder.act('fire');
  assert.equal(builder.content('wall').items[0].action, 'build:doorway');
  builder.choose('build:doorway'); assert.equal(builder.page, 'door'); builder.choose('build:door:relay');
  assert.equal(model.document.doors.length, 1); assert.match(builder.status, /relay is in/i); assert.ok(model.validation.valid);
  builder.act('weaponNext'); assert.equal(model.document.doors.length, 0, 'B undoes it');
});

test('VR building: paint a wall with a ready finish or a pattern drawn on the page, and take it back', () => {
  const { builder, model, viewport, aimAt } = fakeBuilder(); wear(builder);
  const id = model.savePattern(PATTERN_STARTS.find(entry => entry.name === 'Tiles'));
  viewport.walls.push(wallMesh(model, 'room-1', 'positiveX')); aimAt([8, 0, 0]); builder.point(); builder.act('fire');
  assert.ok(builder.content('wall').items.some(item => item.action === 'build:paint'));
  builder.choose('build:paint'); assert.equal(builder.page, 'paint');
  assert.equal(builder.content('paint').items[0].label, 'Tiles', 'the mine\'s own patterns come first');
  builder.choose(`build:paint:@${id}`); assert.equal(builder.page, ''); assert.equal(model.document.rooms[0].surfaces.positiveX.pattern, `@${id}`);
  builder.act('weaponNext'); assert.equal(model.document.rooms[0].surfaces, undefined);
  builder.open('paint'); builder.choose('build:paint:panels'); assert.equal(model.document.rooms[0].surfaces.positiveX.pattern, 'panels');
});

test('VR building: put up a billboard, change its poster, and take it back', () => {
  const { builder, model, viewport, aimAt } = fakeBuilder(); wear(builder);
  viewport.walls.push(wallMesh(model, 'room-1', 'positiveX')); aimAt([8, 0, 0]); builder.point(); builder.act('fire');
  assert.ok(builder.content('wall').items.some(item => item.action === 'build:poster'));
  builder.choose('build:poster'); assert.equal(builder.page, 'poster'); builder.choose('build:poster:coffee'); assert.equal(builder.page, '');
  const [board] = model.document.billboards; assert.equal(board.poster, 'coffee'); assert.equal(board.face, 'positiveX'); assert.ok(model.validation.valid);
  builder.subject = { id: board.id, point: [0, 0, 0] }; assert.ok(builder.content('item').items.some(item => item.action === 'build:poster'));
  builder.choose('build:poster:air'); assert.equal(model.document.billboards[0].poster, 'air'); assert.equal(model.document.billboards.length, 1);
  assert.deepEqual(carryTarget(model, board.id, [7, 1, 0], 'room-1'), { roomId: 'room-1', world: [7, 1, 0] }, 'it is carried by hand and finds the wall itself');
  builder.act('weaponNext'); builder.act('weaponNext'); assert.equal(model.document.billboards, undefined);
});

test('VR building: an item in front of a wall is carried, not built on; a doorway frame means the doorway', () => {
  const { builder, model, scout, viewport, aimAt, marker } = fakeBuilder(); wear(builder);
  viewport.walls.push(wallMesh(model, 'room-1', 'positiveX'), wallMesh(model, 'room-1', 'negativeZ'));
  aimAt(marker(scout).position.toArray()); builder.point(); assert.equal(builder.aim?.id, scout); assert.equal(builder.wall, null);
  const link = model.document.connections[0], line = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 6, 0.16)), new THREE.LineBasicMaterial());
  line.position.set(0, 0, -8); line.updateMatrixWorld(true); line.userData = { roomId: 'room-1', face: 'negativeZ', connectionId: link.id }; viewport.passages.set(link.id, line);
  aimAt([3, 1, -8]); builder.point(); assert.equal(builder.wall?.connectionId, link.id);
  builder.act('fire'); assert.equal(builder.page, 'door');
});

test('VR building: resize or delete the room around you, and start from another world on a second press', () => {
  const { builder, model, second, opened } = fakeBuilder();
  wear(builder, model.room(second).position);
  const height = model.room(second).size[1];
  builder.choose('build:size:higher'); assert.equal(model.room(second).size[1], height + 4); assert.ok(model.validation.valid);
  builder.choose('build:clear'); assert.throws(() => model.room(second)); builder.act('weaponNext'); assert.ok(model.room(second));
  builder.choose('build:world:crossroads'); assert.equal(opened.length, 0); assert.match(builder.menu.content.items[builder.menu.focus].label, /Press again: Crossroads/);
  builder.choose('build:world:crossroads'); assert.equal(opened[0].name, 'Crossroads');
});
