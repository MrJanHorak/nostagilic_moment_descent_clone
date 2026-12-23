import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import ExplorationMap from '../src/js/core/ExplorationMap.js';
import VrMap, { VR_MAP_ZOOM } from '../src/js/xr/VrMap.js';
import VrMode from '../src/js/xr/VrMode.js';
import ShipView from '../src/js/core/ShipView.js';
import UserSettings from '../src/js/core/UserSettings.js';
import { headlessGame } from './helpers/headlessGame.mjs';

const pad = ({ stick = [0, 0], press = [] } = {}) => ({ axes: [0, 0, ...stick], buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: press.includes(i), value: press.includes(i) ? 1 : 0 })) });
const hands = (left = pad(), right = pad()) => [{ handedness: 'left', gamepad: left }, { handedness: 'right', gamepad: right }];

function flying(t) {
  const game = headlessGame(t);
  game.settings = new UserSettings(() => ({ getItem: () => null, setItem() {} }));
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.id === 'signal-breach') });
  game.shipView = new ShipView(game.spaceship, game.camera); game.xrRig = new THREE.Group();
  game.exploration.update(game.spaceship.group.position);
  const vr = new VrMode(game); game.vr = vr; vr.presenting = true;
  const poll = (left, right) => { vr.lastFrameAt = performance.now() - 50; vr.session = { inputSources: hands(left, right) }; vr.pollControllers(); vr.updateMenu(); };
  const press = button => { poll(pad(), pad({ press: [button] })); poll(); };
  poll();
  return { game, vr, map: vr.map, poll, press };
}

/** Where a point of the mine shows, in cabin metres. */
const shown = (map, point) => { map.mesh.updateMatrixWorld(true); return point.clone().applyMatrix4(map.mine.matrixWorld); };
const corners = map => { const { position } = map.rooms.geometry.attributes; return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i)); };

test('the 3D map shows only entered rooms, and grows as more are entered', t => {
  const { game, map } = flying(t), survey = game.exploration;
  map.toggle(); map.update(game, true, 0);
  const known = () => [...survey.visited].flatMap(id => survey.outlines.get(id).points).map(corner => new THREE.Vector3(...corner));
  const inside = () => new THREE.Box3().setFromPoints(known()).expandByScalar(0.01);
  assert.equal(survey.visited.size, 1); assert.ok(corners(map).length > 0);
  for (const point of corners(map)) assert.ok(inside().containsPoint(point), 'nothing outside the first room');
  const before = map.rooms.geometry;
  map.update(game, true, 300); assert.equal(map.rooms.geometry, before, 'not rebuilt while nothing changes');
  const link = survey.document.connections.find(({ a, b }) => survey.visited.has(a.roomId) !== survey.visited.has(b.roomId));
  survey.visited.add(link.a.roomId).add(link.b.roomId); map.update(game, true, 600);
  assert.notEqual(map.rooms.geometry, before); for (const point of corners(map)) assert.ok(inside().containsPoint(point));
  for (let now = 616; now < 3000; now += 16) map.update(game, true, now);
  for (const point of known()) assert.ok(shown(map, point).distanceTo(map.model.position) < 0.171, 'the whole explored mine fits the model');
});

test('every campaign mine fits, whole, with its doors and devices', t => {
  const { game } = flying(t);
  for (const level of game.levelManager.levels.filter(entry => entry.sourceDocument)) {
    const map = new VrMap(), survey = new ExplorationMap(level.sourceDocument);
    for (const room of survey.document.rooms) survey.visited.add(room.id);
    map.toggle(); map.update({ exploration: survey, spaceship: game.spaceship }, true, 0);
    const { position, offset } = map.rooms.geometry.attributes;
    for (const array of [position.array, offset.array]) assert.ok(array.every(Number.isFinite), level.id);
    assert.ok(Math.max(...map.rooms.geometry.index.array) < position.count);
    for (const room of survey.document.rooms) for (const corner of survey.outlines.get(room.id).points) assert.ok(shown(map, new THREE.Vector3(...corner)).distanceTo(map.model.position) < 0.171, level.id);
  }
});

test('in flight, ahead on the model is ahead of the ship, whichever way it turns', t => {
  const { game, map } = flying(t), ship = game.spaceship.group;
  map.toggle();
  for (const [x, y, z] of [[0, 0, 0], [0.4, 2, -0.7], [-1.2, -1, 2.5]]) {
    ship.quaternion.setFromEuler(new THREE.Euler(x, y, z)); map.settled = false; map.update(game, true, 0);
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion).add(ship.position);
    const ahead = shown(map, nose).sub(shown(map, ship.position)).normalize();
    assert.ok(Math.abs(ahead.x) < 1e-4 && ahead.z < -0.8 && ahead.y > 0, 'away from the pilot, leaning up');
  }
});

test('paused, the right stick click opens a large map the sticks turn and zoom, and B returns to the menu', t => {
  const { game, vr, map, poll, press } = flying(t), ship = game.spaceship.group;
  game.pauseGame(); vr.updateMenu(); const pose = ship.quaternion.clone(), at = ship.position.clone();
  press(3); assert.equal(map.studying, true); assert.equal(vr.menu.content, null, 'the menu makes way');
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion).add(ship.position);
  map.tilt = 0; map.update(game, true, 0);
  const ahead = shown(map, nose).sub(shown(map, ship.position)); assert.ok(ahead.z < 0 && Math.abs(ahead.x) < 1e-6, 'starts facing the way the ship does');
  const { turn, tilt } = map;
  for (let i = 0; i < 5; i++) poll(pad({ stick: [0, -1] }), pad({ stick: [1, 1] }));
  assert.ok(map.turn > turn && map.tilt > tilt && map.zoom > 1);
  for (let i = 0; i < 200; i++) poll(pad({ stick: [0, -1] }), pad({ stick: [0, 1] }));
  assert.equal(map.zoom, VR_MAP_ZOOM.max); assert.ok(map.tilt <= Math.PI / 2);
  map.settled = false; map.update(game, true, 0);
  assert.ok(shown(map, ship.position).distanceTo(map.model.position) < 1e-6, 'zooming in closes on the ship');
  assert.ok(ship.quaternion.equals(pose) && ship.position.equals(at), 'the sticks turn the map, not the ship');
  poll(); press(5); assert.equal(map.studying, false); assert.equal(vr.menu.content.title, 'PAUSED'); assert.equal(vr.menu.selected(), 'map');
  vr.choose('map'); assert.equal(map.studying, true);
  poll(pad({ press: [5] })); assert.equal(game.session.phase, 'playing'); assert.equal(map.studying, false, 'Y flies on');
  map.update(game, true, 0); assert.equal(map.mesh.visible, false);
});

test('a place without rooms says so instead of failing', t => {
  const { game, map } = flying(t);
  map.toggle(); game.exploration = null; map.update(game, true, 0);
  assert.equal(map.mesh.visible, true); assert.equal(map.rooms.visible, false);
});
