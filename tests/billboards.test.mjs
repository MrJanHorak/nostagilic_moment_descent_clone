import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import buildArena from '../src/js/core/ArenaGeometry.js';
import { billboardPlace } from '../src/js/core/Billboards.js';
import disposeObject from '../src/js/utils/disposeObject.js';
import createCampaign, { campaignDocuments } from '../src/js/core/levels/Campaign.js';
import { teamDocuments } from '../src/js/core/levels/TeamMissions.js';
import createAnarchyMaps from '../src/js/core/levels/Anarchy.js';
import createBomberDrill from '../src/js/core/levels/BomberDrill.js';
import createFighterDrill from '../src/js/core/levels/FighterDrill.js';
import createCrossfireRelay from '../src/js/core/levels/CrossfireRelay.js';
import createDeepRelay from '../src/js/core/levels/DeepRelay.js';
import createMineLink from '../src/js/core/levels/MineLink.js';
import createRelayGate from '../src/js/core/levels/RelayGate.js';
import { veinsFor } from '../src/js/core/SalvageField.js';
import compileLevelDocument from '../src/js/core/levels/document/compileLevelDocument.js';
import { validateLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';
import { BILLBOARD_LIMIT, POSTERS, POSTER_IDS, billboardCenter, billboardProblem, billboardSpot, billboardsOf } from '../src/js/core/levels/document/Billboard.js';
import { portFrame, toWorld } from '../src/js/core/levels/document/RoomMath.js';
import EditorDocument from '../src/js/editor/EditorDocument.js';
import { validationTarget } from '../src/js/editor/ValidationNavigation.js';
import { billboardSizes, build } from '../src/js/editor/QuickBuild.js';

const clone = value => JSON.parse(JSON.stringify(value));
const board = (model, index = 0) => billboardsOf(model.document)[index];
const errorsOf = document => { const result = validateLevelDocument(document); return result.valid ? [] : result.errors.map(issue => `${issue.path}: ${issue.message}`); };
/** One room with a billboard on its right wall. */
function hung(width = 6) { const model = new EditorDocument(), id = model.addBillboard('room-1', 'positiveX', undefined, 'air', width); return { model, id }; }

test('billboards: the first one upgrades a mine to format 20, and the level survives a round trip', () => {
  const { model, id } = hung();
  assert.equal(model.document.formatVersion, 20); assert.deepEqual(errorsOf(model.document), []); assert.equal(model.undoLabel, 'Put up billboard');
  const again = new EditorDocument(); again.import(model.export()); assert.deepEqual(billboardsOf(again.document), [{ id, roomId: 'room-1', face: 'positiveX', offset: [0, 0], width: 6, poster: 'air' }]);
  model.savePattern({ name: 'Dots', size: 4, colors: [0xffffff], tile: ['1'.repeat(16), ...Array(15).fill('0'.repeat(16))] }); assert.equal(model.document.formatVersion, 20, 'drawing a pattern does not take the level back a format');
  model.deleteContent(id); assert.equal('billboards' in model.document, false); model.undo(); assert.equal(billboardsOf(model.document).length, 1);
});

test('billboards: a level can only name the game\'s own posters, on a free stretch of upright wall', () => {
  const { model } = hung(), check = (mutate, expected) => { const document = clone(model.document); mutate(document, document.billboards[0]); assert.ok(errorsOf(document).some(error => error.includes(expected)), `${expected}: ${errorsOf(document)}`); };
  check((_, sign) => { sign.poster = 'https://example.com/ad.png'; }, 'poster'); check((_, sign) => { sign.image = 'data:'; }, 'image'); check((_, sign) => { sign.width = 7; }, 'width');
  check((_, sign) => { sign.offset = [0.1, 0]; }, '0.25'); check((_, sign) => { sign.offset = [40, 0]; }, 'does not fit'); check((_, sign) => { sign.offset = ['0', 0]; }, 'offset');
  check((_, sign) => { sign.face = 'negativeY'; }, 'upright'); check((_, sign) => { sign.roomId = 'nowhere'; }, 'Unknown room');
  check(document => { document.formatVersion = 19; }, 'formatVersion 20'); check(document => { document.billboards.push({ ...document.billboards[0], id: 'other' }); }, 'cover another');
  check(document => { document.billboards.push({ ...document.billboards[0], face: 'negativeX' }); }, 'Duplicate ID');
  check(document => { document.billboards = Array.from({ length: BILLBOARD_LIMIT + 1 }, (_, i) => ({ ...document.billboards[0], id: `b-${i}` })); }, 'billboards');
});

test('billboards: they keep clear of doorways, angled corners and sloped walls', () => {
  const model = new EditorDocument(); build(model, { roomId: 'room-1', face: 'negativeZ' }, 'hallway');
  const at = { roomId: 'room-1', face: 'negativeZ', width: 4 };
  assert.match(billboardProblem(model.document, { ...at, offset: [0, 0] }), /doorway/); const spot = billboardSpot(model.document, at); assert.ok(!spot || !billboardProblem(model.document, { ...at, offset: spot }));
  const shaped = new EditorDocument(); shaped.setRoomShape('room-1', 'z');
  const { height } = portFrame(shaped.room('room-1'), 'positiveX');
  assert.match(billboardProblem(shaped.document, { roomId: 'room-1', face: 'positiveX', width: 4, offset: [0, height / 2 - 1.75] }), /corners/);
  const slope = new EditorDocument(), { id } = build(slope, { roomId: 'room-1', face: 'negativeZ' }, 'ramp-up');
  assert.match(billboardProblem(slope.document, { roomId: id, face: 'positiveX', width: 4, offset: [0, 0] }), /sloped/); assert.throws(() => slope.addBillboard(id, 'positiveX', undefined, 'air', 4), /upright/);
  // A doorway cut through one is refused, and the reason names it.
  const blocked = hung(12).model; assert.throws(() => build(blocked, { roomId: 'room-1', face: 'positiveX' }, 'hallway'), /billboard/i);
});

test('billboards: moving one slides it along its wall or over to the nearest other, as one undo step', () => {
  const { model, id } = hung(4), room = model.room('room-1'), start = billboardCenter(room, board(model));
  assert.equal(model.content(id).kind, 'billboard'); assert.deepEqual(toWorld(room, model.content(id).position), start);
  model.moveContent(id, [start[0], start[1] + 1.1, start[2] - 2]); assert.equal(board(model).face, 'positiveX'); assert.deepEqual(board(model).offset, [-2, 1]); assert.equal(model.undoLabel, 'Move billboard');
  const far = portFrame(room, 'negativeX').center; model.moveContent(id, [far[0] + 1, far[1], far[2]]); assert.equal(board(model).face, 'negativeX');
  const steps = model.past.length; assert.throws(() => model.moveContent(id, [far[0], 90, 0]), /does not fit/); assert.equal(model.past.length, steps);
  model.moveContentGroup([id], [0, 1, 0]); assert.deepEqual(board(model).offset, [0, 1]);
  const { position } = model.content(id); model.updateContent(id, 'room-1', position, false); assert.deepEqual(board(model).offset, [0, 1], 'applying the same position changes nothing');
});

test('billboards: turning, copying and deleting a room takes its billboards along', () => {
  const { model, id } = hung(4); model.moveContent(id, toWorld(model.room('room-1'), [7.5, 1, 3])); const local = model.content(id).position;
  for (const yaw of [90, 180, 270, 0]) { model.updateRoom('room-1', { yaw }); assert.deepEqual(model.content(id).position.map(value => Math.round(value * 100) / 100 + 0), local, `yaw ${yaw}`); assert.deepEqual(errorsOf(model.document), []); }
  const copy = model.duplicateRoom('room-1', 'negativeZ'); assert.equal(billboardsOf(model.document).length, 2); assert.equal(board(model, 1).roomId, copy); assert.notEqual(board(model, 1).id, id);
  // Copied through the wall opposite the sign, the new doorway takes the sign's place.
  const other = model.duplicateRoom('room-1', 'negativeX'); assert.equal(billboardsOf(model.document).length, 2); model.deleteRoom(other);
  model.deleteRoom(copy); assert.deepEqual(billboardsOf(model.document).map(entry => entry.id), [id]); assert.deepEqual(errorsOf(model.document), []);
});

test('billboards: posters and sizes change in place, a wall offers only sizes that fit, and problems lead to the billboard', () => {
  const { model, id } = hung(4), wall = { roomId: 'room-1', face: 'positiveX' };
  model.updateBillboard(id, { poster: 'coffee' }); assert.equal(model.undoLabel, 'Change poster'); model.updateBillboard(id, { width: 6 }); assert.equal(model.undoLabel, 'Resize billboard'); assert.equal(board(model).poster, 'coffee');
  const { fits, usual } = billboardSizes(model, { ...wall, face: 'negativeX' }); assert.ok(fits.includes(usual) && usual <= 8);
  for (const width of fits) assert.deepEqual(errorsOf((() => { const trial = new EditorDocument(); trial.addBillboard('room-1', 'negativeX', undefined, 'store', width); return trial.document; })()), []);
  assert.deepEqual(validationTarget(model.document, '$.billboards[0]'), { roomId: 'room-1', contentId: id });
});

test('billboards: each hangs in its room\'s own group, faces inward and stays closer to the wall than a ship can fly', () => {
  const { model } = hung(6); for (const face of ['negativeX', 'negativeZ', 'positiveZ']) model.addBillboard('room-1', face, undefined, 'air', 6);
  const level = compileLevelDocument(model.document), before = buildArena(compileLevelDocument(new EditorDocument().document)), arena = buildArena(level), room = level.sourceDocument.rooms[0];
  assert.equal(arena.colliders.length, before.colliders.length, 'nothing to collide with');
  const groups = arena.group.children.filter(child => child.userData.billboardId); assert.equal(groups.length, 4); arena.group.updateMatrixWorld(true);
  for (const sign of billboardsOf(level.sourceDocument)) {
    const group = groups.find(child => child.userData.billboardId === sign.id), { normal, center, axis } = portFrame(room, sign.face), bounds = new THREE.Box3().setFromObject(group);
    assert.ok(group.name.startsWith('@detail/room-1/'));
    const out = new THREE.Vector3(0, 0, 1).applyEuler(group.rotation); assert.ok(out.dot(new THREE.Vector3(...normal)) < -0.99, `${sign.face} faces the room`);
    const reach = Math.max(Math.abs(bounds.min.getComponent(axis) - center[axis]), Math.abs(bounds.max.getComponent(axis) - center[axis])) - 0.5; assert.ok(reach > 0.24 && reach < 0.5, `${sign.face} ${reach}`);
    assert.deepEqual(billboardPlace(room, sign).position, group.position.toArray());
  }
  assert.equal(new Set(groups.map(group => group.children[2].material)).size, 1, 'one picture per poster, however often it hangs');
  disposeObject(arena.group); disposeObject(before.group);
});

test('billboards: every built-in level of rooms has some, never the same poster twice, and all posters are used', () => {
  const documents = [...campaignDocuments, ...teamDocuments, ...[createAnarchyMaps(), createBomberDrill(), createFighterDrill(), createCrossfireRelay(), createDeepRelay(), createMineLink(), createRelayGate()].flat().map(level => level.sourceDocument)];
  assert.equal(documents.length, 20);
  for (const document of documents) {
    const posters = billboardsOf(document).map(sign => sign.poster); assert.ok(posters.length >= (document.story ? 4 : 2), `${document.id}: ${posters.length}`);
    assert.equal(new Set(posters).size, posters.length, `${document.id} repeats a poster`); assert.deepEqual(errorsOf(document), [], document.id);
  }
  assert.deepEqual([...new Set(campaignDocuments.flatMap(document => billboardsOf(document).map(sign => sign.poster)))].sort(), [...POSTER_IDS].sort());
  assert.ok(campaignDocuments.slice(0, 4).every(document => billboardsOf(document).every(sign => sign.poster !== 'kestrel'))); assert.equal(Object.keys(POSTERS).length, 20);
});

test('billboards: ore never sits behind one', () => {
  for (const level of createCampaign()) {
    const vein = veinsFor(level)[0], room = level.sourceDocument.rooms.find(room => room.id === vein.room);
    const face = ['negativeX', 'positiveX', 'negativeZ', 'positiveZ'].find(face => portFrame(room, face).normal.every((value, axis) => Math.abs(value + vein.normal.getComponent(axis)) < 0.01)), { u, v, center } = portFrame(room, face);
    const at = [vein.position.getComponent(u) - center[u], vein.position.getComponent(v) - center[v]].map(value => Math.round(value * 4) / 4);
    const covered = veinsFor({ ...level, sourceDocument: { ...level.sourceDocument, billboards: [{ id: 'sign', roomId: room.id, face, offset: at, width: 4, poster: 'air' }] } });
    assert.ok(!covered.some(other => other.position.distanceTo(vein.position) < 0.01), level.id);
  }
});
