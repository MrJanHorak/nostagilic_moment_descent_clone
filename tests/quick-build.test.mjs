import test from 'node:test';
import assert from 'node:assert/strict';
import EditorDocument from '../src/js/editor/EditorDocument.js';
import { DOORS, PIECES, PLACEABLE, SIZE_STEPS, build, closeDoorway, doorKind, doorwayAt, placeNear, previewBuild, setDoorKind, stepSize, wallOptions } from '../src/js/editor/QuickBuild.js';
import { STARTER_WORLDS } from '../src/js/editor/StarterWorlds.js';
import { FACES } from '../src/js/core/levels/document/LevelContent.js';
import { connectableFace, portFrame, worldSize } from '../src/js/core/levels/document/RoomMath.js';

const wall = (roomId, face, point = [0, 0, 0]) => ({ roomId, face, point });

test('quick build: every piece fits every side of the empty room, as one undo step, and its outline tells the truth', () => {
  for (const face of FACES) for (const option of wallOptions(new EditorDocument(), wall('room-1', face))) {
    const model = new EditorDocument(), before = model.export();
    assert.equal(option.problem, '', `${face} ${option.key}`);
    const shown = previewBuild(model, wall('room-1', face), option.key).rooms;
    assert.equal(model.export(), before, 'a preview changes nothing');
    const { id } = build(model, wall('room-1', face), option.key);
    assert.ok(model.validation.valid); assert.equal(model.past.length, 1); assert.deepEqual(shown, model.document.rooms.filter(room => room.id === id));
    model.undo(); assert.equal(model.export(), before);
  }
  // Floors and ceilings get shafts, not ramps.
  assert.deepEqual(wallOptions(new EditorDocument(), wall('room-1', 'negativeY')).map(option => option.label), ['Shaft down', 'Room below', 'Cavern below']);
});

test('quick build: the far wall comes back ready, so pieces chain in a straight line', () => {
  for (const face of ['negativeZ', 'positiveX', 'negativeX', 'positiveZ', 'positiveY']) {
    const model = new EditorDocument(); let at = { roomId: 'room-1', face };
    const start = portFrame(model.room('room-1'), face);
    for (const key of ['hallway', 'room', 'hallway', 'cavern', ...(face === 'positiveY' ? [] : ['ramp-up', 'room', 'bend-left'])]) {
      const { id, end } = build(model, wall(at.roomId, at.face, [3, 2, 3]), key); at = { roomId: id, face: end };
      const frame = portFrame(model.room(id), end); assert.equal(frame.axis, start.axis); assert.equal(frame.direction, start.direction, `${face} ${key}`);
    }
    assert.ok(model.validation.valid);
  }
});

test('quick build: off-centre clicks still give centred doorways, except on wide walls', () => {
  const model = new EditorDocument(); build(model, wall('room-1', 'negativeZ', [6, 5, -8]), 'hallway');
  assert.deepEqual(model.document.connections[0].a.offset ?? [0, 0], [0, 0]);
  const wide = new EditorDocument(); wide.resizeRoom('room-1', [48, 12, 48]);
  build(wide, wall('room-1', 'negativeZ', [-14, 5, -24]), 'hallway'); build(wide, wall('room-1', 'negativeZ', [14, 5, -24]), 'hallway');
  assert.equal(wide.document.connections.length, 2); assert.ok(wide.validation.valid);
});

test('quick build: pieces shrink when space is short, and say so plainly when there is none', () => {
  const model = new EditorDocument(), first = build(model, wall('room-1', 'negativeZ'), 'hallway').id;
  const far = build(model, wall(first, 'negativeZ'), 'room').id; // Leaves 16 units between two walls that face each other.
  assert.ok(far);
  const side = build(model, wall('room-1', 'positiveX'), 'room').id, up = build(model, wall(side, 'negativeZ'), 'hallway').id;
  assert.ok(up); assert.ok(model.validation.valid);
  // room-1's front wall is only 16 wide and already has its doorway.
  const taken = previewBuild(model, wall('room-1', 'negativeZ'), 'cavern'); assert.match(taken.problem, /No space/); assert.ok(!taken.problem.includes('$'));
});

test('quick build: a wall that faces another room offers to dig straight to it, closing the loop', () => {
  const model = new EditorDocument();
  // An L of rooms whose ends face each other across a gap.
  const a = build(model, wall('room-1', 'positiveX'), 'hallway'), b = build(model, wall(a.id, a.end), 'room');
  const c = build(model, wall('room-1', 'negativeZ'), 'hallway'), d = build(model, wall(c.id, c.end), 'room');
  const e = build(model, wall(b.id, 'negativeZ'), 'hallway'), f = build(model, wall(e.id, e.end), 'room');
  const option = wallOptions(model, wall(d.id, 'positiveX'))[0];
  assert.match(option.key, new RegExp(`^join:${f.id}:`)); assert.match(option.label, /^Hallway to /);
  const rooms = model.document.rooms.length, links = model.document.connections.length;
  build(model, wall(d.id, 'positiveX'), option.key);
  assert.equal(model.document.rooms.length, rooms + 1); assert.equal(model.document.connections.length, links + 2); assert.ok(model.validation.valid);
  assert.equal(model.document.connections.length - model.document.rooms.length + 1, 1, 'one loop');
  assert.ok(!wallOptions(model, wall(d.id, 'positiveX')).some(next => next.key.startsWith('join:')), 'not offered twice');
});

test('quick build: doors change kind without leaving spare relays, and a doorway that is needed stays', () => {
  const model = new EditorDocument(); const { id } = build(model, wall('room-1', 'negativeZ'), 'room');
  const link = doorwayAt(model, wall('room-1', 'negativeZ')); assert.equal(link.other, id); assert.equal(doorKind(model, link.id), 'open');
  for (const { key } of [...DOORS, ...DOORS].reverse()) { setDoorKind(model, link.id, key); assert.equal(doorKind(model, link.id), key); assert.ok(model.validation.valid, key); }
  assert.equal(model.document.devices.length, 1, 'relay and force field share one relay');
  assert.throws(() => closeDoorway(model, link.id), /cut part of the mine off/);
});

test('quick build: items placed twice in one spot sit side by side, and flyers start above the floor', () => {
  for (const entry of PLACEABLE.filter(entry => entry.type !== 'boss')) {
    const model = new EditorDocument(); model.resizeRoom('room-1', [40, 20, 40]);
    const first = placeNear(model, 'room-1', [10, -10, 10], entry.kind, entry.type); assert.ok(model.validation.valid, entry.label);
    if (entry.kind === 'enemy') assert.ok(model.content(first).position[1] > -8);
    if (entry.kind === 'spawn' || entry.kind === 'exit') continue;
    const again = placeNear(model, 'room-1', [10, -10, 10], entry.kind, entry.type); assert.notEqual(first, again); assert.ok(model.validation.valid);
  }
});

test('quick build: size steps change the side they name, also in turned rooms', () => {
  const model = new EditorDocument(), shaft = build(model, wall('room-1', 'positiveY'), 'hallway').id;
  for (const id of ['room-1', shaft]) for (const { key, axis, by } of SIZE_STEPS) {
    const before = worldSize(model.room(id)); stepSize(model, id, key); const after = worldSize(model.room(id)), changed = [0, 1, 2].filter(i => after[i] !== before[i]);
    assert.equal(changed.length, 1); assert.equal(after[changed[0]] - before[changed[0]], by); assert.equal(changed[0] === 1, axis === 'up', key);
    assert.ok(model.validation.valid);
  }
});

test('quick build: starter worlds all have somewhere to grow', () => {
  for (const { name, document } of STARTER_WORLDS) {
    const model = new EditorDocument(document); let open = 0;
    for (const room of document.rooms.filter(room => room.prefab === 'box-room')) for (const face of FACES) if (connectableFace(room, face) && !previewBuild(model, wall(room.id, face), 'room').problem) open++;
    assert.ok(open >= 8, `${name}: ${open} walls take a new room`);
  }
  assert.ok(Object.keys(PIECES).length);
});
