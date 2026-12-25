import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import buildArena from '../src/js/core/ArenaGeometry.js';
import disposeObject from '../src/js/utils/disposeObject.js';
import { PAINT_SIZE, paintPixels } from '../src/js/core/SurfaceTextures.js';
import compileLevelDocument from '../src/js/core/levels/document/compileLevelDocument.js';
import { validateLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';
import { FACES } from '../src/js/core/levels/document/LevelContent.js';
import { patternRef, patternsOf } from '../src/js/core/levels/document/CustomPattern.js';
import EditorDocument from '../src/js/editor/EditorDocument.js';
import PatternShelf, { PATTERN_SHELF_KEY, PATTERN_STARTS } from '../src/js/editor/PatternShelf.js';
import { floodFill, shiftCells, strokeCells } from '../src/js/editor/PatternBoard.js';
import { build, setDoorKind } from '../src/js/editor/QuickBuild.js';

const start = name => PATTERN_STARTS.find(entry => entry.name === name);
const clone = value => JSON.parse(JSON.stringify(value));
/** Where a point on a mesh sits in its texture, as tile coordinates: x to the right, y up. */
function tileAt(root, name, world, inward) {
  root.updateMatrixWorld(true);
  const hit = new THREE.Raycaster(world.clone().addScaledVector(inward, 1), inward.clone().negate(), 0, 3).intersectObject(root, true).find(entry => !name || entry.object.name === name || entry.object.name.startsWith(name));
  assert.ok(hit, `nothing hit on ${name}`);
  const material = Array.isArray(hit.object.material) ? hit.object.material[hit.face.materialIndex] : hit.object.material, uv = hit.uv.clone().multiply(material.map.repeat);
  return { x: uv.x, y: uv.y, material };
}

test('every starting pattern is valid, and a level carries its own patterns through export and import', () => {
  const model = new EditorDocument();
  for (const drawing of PATTERN_STARTS) model.setSurface('room-1', 'walls', 0x405a6b, patternRef(model.savePattern(drawing)));
  assert.equal(model.document.formatVersion, 19); assert.equal(patternsOf(model.document).length, PATTERN_STARTS.length);
  assert.ok(model.validation.valid, JSON.stringify(model.validation.errors));
  const copy = new EditorDocument(); copy.import(model.export()); assert.deepEqual(copy.document, model.document);
  assert.deepEqual(Object.keys(model.document.rooms[0].surfaces).sort(), ['negativeX', 'negativeZ', 'positiveX', 'positiveZ'], 'the walls, not the floor or ceiling');
});

test('levels with broken or missing patterns are refused with a reason', () => {
  const model = new EditorDocument(), id = model.savePattern(start('Bricks')); model.setSurface('room-1', 'negativeZ', 0x405a6b, patternRef(id));
  const check = (edit, expected) => { const document = clone(model.document); edit(document); const result = validateLevelDocument(document); assert.equal(result.valid, false, expected); assert.ok(result.errors.some(error => error.message.includes(expected)), JSON.stringify(result.errors)); };
  check(document => { delete document.patterns; }, 'Unknown wall pattern');
  check(document => { document.formatVersion = 18; }, 'formatVersion 19');
  check(document => { document.patterns[0].tile[3] = '9'.repeat(16); }, 'rows of 16');
  check(document => { document.patterns[0].tile.pop(); }, 'rows of 16');
  check(document => { document.patterns[0].colors = []; }, 'colours');
  check(document => { document.patterns[0].glow = [7]; }, 'Glowing');
  check(document => { document.patterns[0].url = 'https://example.com/a.png'; }, 'Unknown field');
  check(document => { document.patterns.push(document.patterns[0]); }, 'share the ID');
  check(document => { document.patterns = Array.from({ length: 13 }, (_, i) => ({ ...document.patterns[0], id: `p${i}` })); }, 'at most 12');
});

for (const yaw of [0, 90, 180, 270]) test(`a drawn tile reads the right way round and sits evenly on every wall (room turned ${yaw})`, t => {
  const model = new EditorDocument(); model.document.rooms[0].yaw = yaw; model.document.rooms[0].position = [3, 1, -5];
  model.setSurface('room-1', 'all', 0x405a6b, patternRef(model.savePattern(start('Arrows'))));
  const level = compileLevelDocument(clone(model.document)), arena = buildArena(level); t.after(() => disposeObject(arena.group));
  const center = new THREE.Vector3(3, 1, -5);
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const out = new THREE.Vector3().setComponent(axis, sign), inward = out.clone().negate(), up = axis === 1 ? new THREE.Vector3(0, 0, sign > 0 ? 1 : -1) : new THREE.Vector3(0, 1, 0), right = out.clone().cross(up);
    const half = [8, 6, 8][axis], wall = center.clone().addScaledVector(out, half - 0.5);
    // Off the light fittings, which hang along the middle of the ceiling.
    const from = wall.clone().addScaledVector(right, 0.7).addScaledVector(up, 0.7), a = tileAt(arena.group, '@solid/', from, inward), b = tileAt(arena.group, '@solid/', from.clone().addScaledVector(right, 1), inward), c = tileAt(arena.group, '@solid/', from.clone().addScaledVector(up, 1), inward);
    assert.ok(Math.abs(b.x - a.x - 0.25) < 1e-6 && Math.abs(b.y - a.y) < 1e-6, `${axis} ${sign}: right on the wall is right in the drawing`);
    assert.ok(Math.abs(c.y - a.y - 0.25) < 1e-6 && Math.abs(c.x - a.x) < 1e-6, `${axis} ${sign}: up is up`);
    // The wall's middle is a tile edge or a tile middle, never somewhere between.
    const middleX = (a.x - 0.7 / 4) * 2, middleY = (a.y - 0.7 / 4) * 2;
    assert.ok(Math.abs(middleX - Math.round(middleX)) < 1e-6 && Math.abs(middleY - Math.round(middleY)) < 1e-6, `${axis} ${sign}: centred`);
  }
});

test('a hidden door carries the drawing on from the wall on both sides, so it stays hidden', t => {
  const model = new EditorDocument(), { id: other } = build(model, { roomId: 'room-1', face: 'negativeZ' }, 'room'), link = model.document.connections[0];
  setDoorKind(model, link.id, 'hidden');
  const a = model.savePattern(start('Danger sign')), b = model.savePattern(start('Tiles'));
  model.setSurface('room-1', 'walls', 0x405a6b, patternRef(a)); model.setSurface(other, 'walls', 0x71604b, patternRef(b));
  assert.ok(model.validation.valid, JSON.stringify(model.validation.errors));
  const level = compileLevelDocument(clone(model.document)), arena = buildArena(level); t.after(() => disposeObject(arena.group));
  const door = level.doors[0], [width] = link.openingSize, z = door.solid.center[2];
  for (const [side, inward] of [['room-1', new THREE.Vector3(0, 0, 1)], [other, new THREE.Vector3(0, 0, -1)]]) {
    // Two points either side of the door's edge, a hand apart.
    const face = z + inward.z * 0.5, inside = tileAt(arena.group, door.id, new THREE.Vector3(width / 2 - 0.1, 0.3, face), inward), beside = tileAt(arena.group, `@solid/${side}`, new THREE.Vector3(width / 2 + 0.1, 0.3, face), inward);
    assert.ok(Math.abs(Math.abs(beside.x - inside.x) - 0.2 / 4) < 1e-6 && Math.abs(beside.y - inside.y) < 1e-6, `${side}: ${inside.x} → ${beside.x}`);
    assert.equal(inside.material.map.image.data, beside.material.map.image.data, 'the same paint');
  }
});

test('paint: the wall colour shows through empty cells, the top row is at the top, and only chosen colours glow', () => {
  const tile = ['1'.repeat(16), ...Array(14).fill('0'.repeat(16)), '2'.repeat(16)], { color, glow } = paintPixels({ id: 'x', name: 'x', size: 4, colors: [0xff0000, 0x00ff00], glow: [2], tile }, 0x0000ff);
  const at = (pixels, row) => { const i = (row * PAINT_SIZE + 100) * 4; return [...pixels.slice(i, i + 3)].map(value => value > 90); };
  assert.deepEqual(at(color, PAINT_SIZE - 8), [true, false, false], 'first row of the drawing: top of the wall');
  assert.deepEqual(at(color, 128), [false, false, true]); assert.deepEqual(at(color, 8), [false, true, false]);
  assert.deepEqual(at(glow, 8), [false, true, false]); assert.deepEqual(at(glow, PAINT_SIZE - 8), [false, false, false]);
  assert.equal(paintPixels({ id: 'x', name: 'x', size: 4, colors: [1, 2], tile }, 0).glow, null);
});

test('one undo step per change; changing a pattern changes every wall; deleting it leaves bare rock', () => {
  const model = new EditorDocument();
  model.batch(candidate => candidate.setSurface('room-1', 'walls', 0x112233, patternRef(candidate.savePattern(start('Bands')))));
  assert.equal(model.past.length, 1); assert.equal(model.undoLabel, 'Add pattern Bands');
  model.savePattern({ ...patternsOf(model.document)[0], name: 'Loading bay' }); assert.equal(model.undoLabel, 'Change pattern Loading bay'); assert.equal(patternsOf(model.document).length, 1);
  model.deletePattern('pattern-1'); assert.equal(model.document.rooms[0].surfaces.negativeZ.pattern, 'plain'); assert.equal(model.document.rooms[0].surfaces.negativeZ.color, 0x112233); assert.ok(model.validation.valid);
  model.undo(); assert.equal(model.document.rooms[0].surfaces.negativeZ.pattern, '@pattern-1');
  assert.throws(() => model.setSurface('room-1', 'negativeZ', 0, '@nothing'), /supported wall pattern/);
  for (let i = 0; i < 11; i++) model.savePattern({ ...start('Tiles'), name: `T${i}` });
  assert.throws(() => model.savePattern(start('Tiles')), /12 patterns/);
  assert.equal(FACES.length, 6);
});

test('deleting a room takes its story with it in every level format', () => {
  const model = new EditorDocument(), room = model.attachRoom('room-1', 'negativeZ', 'box-room');
  model.addStoryMessage({ speaker: 'Vey', text: 'In.', trigger: { on: 'enter', roomId: room } }); model.savePattern(start('Tiles'));
  model.deleteRoom(room); assert.ok(model.validation.valid, JSON.stringify(model.validation.errors)); assert.equal(model.document.story.messages.length, 0);
});

test('drawing tools: fill wraps round the tile, strokes leave no gaps, moving loses nothing', () => {
  const cells = Array(256).fill(0); for (let y = 0; y < 16; y++) { cells[y * 16 + 4] = 1; cells[y * 16 + 11] = 1; }
  const filled = floodFill(cells, 0, 2);
  assert.equal(filled[15], 2, 'joined across the edge, because the wall repeats'); assert.equal(filled[7], 0, 'not past the lines');
  assert.deepEqual(floodFill(cells, 0, 0), cells);
  const stroke = strokeCells(0, 15 * 16 + 15); assert.equal(stroke.length, 16); assert.ok(stroke.every((cell, i) => cell === i * 17));
  assert.deepEqual(shiftCells(shiftCells(cells, 5, -3), -5, 3), cells);
});

test('patterns drawn before are kept for other mines, and bad saved data is ignored', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }, shelf = new PatternShelf(() => storage);
  shelf.keep(start('Bricks')); shelf.keep(start('Tiles')); shelf.keep(start('Bricks'));
  assert.deepEqual(shelf.list().map(entry => entry.name), ['Bricks', 'Tiles'], 'newest first, once each');
  shelf.keep({ ...start('Bricks'), name: 'Old bricks' }, start('Bricks')); assert.deepEqual(shelf.list().map(entry => entry.name), ['Old bricks', 'Tiles'], 'a changed pattern replaces itself');
  const model = new EditorDocument(); model.savePattern(start('Tiles')); assert.deepEqual(shelf.others(model.document).map(entry => entry.name), ['Old bricks']);
  shelf.forget(shelf.list()[0]); assert.deepEqual(shelf.list().map(entry => entry.name), ['Tiles']);
  for (const raw of ['{bad', '[]', '{"version":1,"patterns":[{"id":"x"}]}']) { data.set(PATTERN_SHELF_KEY, raw); assert.deepEqual(shelf.list(), []); }
  assert.doesNotThrow(() => new PatternShelf(() => { throw new Error('blocked'); }).keep(start('Tiles')));
});
