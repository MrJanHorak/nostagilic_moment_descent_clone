import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import EffectsManager from '../src/js/effects/EffectsManager.js';
import UserSettings, { DEFAULT_SETTINGS } from '../src/js/core/UserSettings.js';
import MatchRoom from '../src/js/net/MatchRoom.js';
import OnlineMatch from '../src/js/net/OnlineMatch.js';
import Spaceship from '../src/js/entities/Spaceship.js';
import { headlessGame } from './helpers/headlessGame.mjs';

/** Record calls to `name` on `object`. */
function spy(object, name) {
  const calls = [];
  object[name] = (...args) => { calls.push(args); };
  return calls;
}

test('a shield impact flashes a lattice and a spark, follows its target, then fades back into the pool', () => {
  const scene = new THREE.Scene(), effects = new EffectsManager(scene);
  effects.visual = true; // a page; the game server's headless game leaves this false
  const robot = new THREE.Object3D(); robot.position.set(0, 0, -10); scene.add(robot);
  effects.createShieldImpact(robot.position, 1, new THREE.Vector3(0, 0, -8), 0x66e0ff, robot);
  assert.equal(effects.shieldEffects.length, 1);
  const { bubble, spark } = effects.shieldEffects[0];
  assert.equal(bubble.material.wireframe, true);
  assert.ok(Math.abs(spark.position.z - -9) < 1e-9, 'the spark sits on the side the shot came from');
  robot.position.x = 2; effects.update(0.1);
  assert.equal(bubble.position.x, 2, 'it stays on a moving robot');
  assert.ok(bubble.material.opacity < 0.6 && bubble.material.opacity > 0);
  effects.update(0.3);
  assert.equal(effects.shieldEffects.length, 0);
  assert.equal(bubble.parent, null);
  const server = new EffectsManager(new THREE.Scene());
  server.createShieldImpact(new THREE.Vector3(), 1, new THREE.Vector3(1, 0, 0), 0xffffff);
  assert.equal(server.shieldEffects.length, 0, 'no meshes without a page (the game server)');
});

test('your shot on a robot: its shield flashes and your crosshair shows a hit marker (amber off armour, red on a kill)', t => {
  const game = headlessGame(t);
  game.selectLevel(game.levelManager.levels.findIndex(level => level.id === 'signal-breach'));
  game.updateSimulation(1 / 60);
  const markers = spy(game.uiManager, 'showHitMarker'), impacts = spy(game.enemyManager.effectsManager, 'createShieldImpact');
  const robot = game.enemyManager.spawnEnemy(new THREE.Vector3(0, 0, -30), 'fighter');
  const mine = { power: 1, ownerId: game.gameState.localPilot.id };
  game.enemyManager.hitEnemy(robot, mine, robot.mesh.position.clone());
  assert.deepEqual(markers[0][0], { kill: false, armored: false });
  assert.equal(impacts[0][3], 0x66e0ff);
  assert.equal(impacts[0][4], robot.mesh, 'the flash follows the robot');
  game.enemyManager.hitEnemy(robot, { power: 1, ownerId: 'someone-else' }, robot.mesh.position.clone());
  assert.equal(markers.length, 1, 'another pilot’s hit shows the flash but not your marker');
  assert.equal(impacts.length, 2);
  game.enemyManager.hitEnemy(robot, { power: 10000, ownerId: game.gameState.localPilot.id }, robot.mesh.position.clone());
  assert.deepEqual(markers[1][0], { kill: true, armored: false });
  assert.equal(impacts[2][3], 0xffffff);
});

test('being hit: the flash knows where the hit came from and its colour', t => {
  const game = headlessGame(t);
  game.selectLevel(game.levelManager.levels.findIndex(level => level.id === 'signal-breach'));
  game.updateSimulation(1 / 60);
  const flashes = spy(game.uiManager, 'hitFlash');
  const robot = game.enemyManager.spawnEnemy(game.spaceship.group.position.clone().add(new THREE.Vector3(5, 0, 0)), 'scout');
  game.enemyManager.damageTarget(robot, 5);
  assert.equal(flashes.length, 1);
  const { from, color } = flashes[0][0];
  assert.ok(from.distanceTo(robot.mesh.position) < 1e-9);
  assert.equal(color, robot.type.color);
  game.gameState.takeDamage(1); // lava or a scripted hit: no direction
  assert.deepEqual(flashes[1][0], { from: undefined, color: undefined });
});

test('the game server turns every hit on a pilot into a hurt event with direction and colour', t => {
  t.mock.method(console, 'log', () => {});
  const room = new MatchRoom({ code: 'TEST', seed: 5 });
  t.after(() => room.dispose());
  const ana = room.join('Ana'), ben = room.join('Ben');
  room.takeEvents();
  const pilot = room.game.gameState.pilot(ana.id);
  room.game.gameState.takeDamage(10, pilot, ben.id, { from: new THREE.Vector3(1, 2, 3), color: 0x00ffff });
  const hurt = room.takeEvents().find(event => event.t === 'hurt');
  assert.deepEqual(hurt, { t: 'hurt', id: ana.id, by: ben.id, f: [1, 2, 3], c: 0x00ffff });
});

test('online: a hurt event flashes your screen from its direction, and marks your crosshair when you were the shooter', () => {
  const flashes = [], markers = [];
  const ui = { hitFlash: source => flashes.push(source), showHitMarker: result => markers.push(result), showMessage() {} };
  const self = { id: 'p1', coopState: null, nameOf: id => id, game: { uiManager: ui, spaceship: new Spaceship(), session: { phase: 'playing' }, settings: { values: { cameraView: 'cockpit' } },
    gameState: { localPilot: { loadout: { size: 1 } }, pilot: () => ({ ship: new Spaceship() }) }, enemyManager: null } };
  OnlineMatch.prototype.onEvent.call(self, { t: 'hurt', id: 'p1', by: 'p2', f: [4, 0, 0], c: 0xff0000 });
  assert.equal(flashes.length, 1);
  assert.ok(flashes[0].from.equals(new THREE.Vector3(4, 0, 0)));
  assert.equal(flashes[0].color, 0xff0000);
  OnlineMatch.prototype.onEvent.call(self, { t: 'hurt', id: 'p2', by: 'p1', f: [0, 0, 0], c: 0x00ff00 });
  assert.equal(markers.length, 1, 'your shot landed on another pilot');
  assert.equal(flashes.length, 1, 'their hit is not flashed on your screen');
});

test('settings: visual hit cues are on by default and can be turned off', () => {
  assert.equal(DEFAULT_SETTINGS.hitCues, true);
  let stored = null;
  const settings = new UserSettings(() => ({ getItem: () => stored, setItem: (_key, value) => { stored = value; } }));
  settings.update({ hitCues: false });
  assert.equal(settings.values.hitCues, false);
  assert.equal(new UserSettings(() => ({ getItem: () => stored, setItem() {} })).values.hitCues, false, 'remembered');
  settings.update({ hitCues: 'yes' });
  assert.equal(settings.values.hitCues, false, 'a bad value keeps the current one');
});

test('a hit robot shows a health bar that tracks its health, drains its loss in white, faces you and fades', () => {
  const scene = new THREE.Scene(), effects = new EffectsManager(scene);
  effects.visual = true;
  const viewer = new THREE.Object3D(); viewer.rotation.y = 0.7; effects.viewer = viewer;
  const robot = new THREE.Object3D(); robot.position.set(0, 0, -10); scene.add(robot);
  let health = 0.75;
  effects.showHealthBar(robot, health, 0.6, () => health);
  const bar = effects.healthBars.get(robot);
  effects.update(0.016);
  assert.ok(bar.group.position.y > robot.position.y, 'drawn above the robot');
  assert.ok(bar.group.quaternion.equals(viewer.quaternion), 'turned to face the pilot');
  const width = bar.group.userData.width;
  assert.ok(Math.abs(bar.fill.scale.x - width * 0.75) < 1e-9);
  assert.equal(bar.fill.material.color.getHex(), 0x45ff7a);
  health = 0.25; // a later hit, or the server's number arriving online
  effects.update(0.016);
  assert.ok(Math.abs(bar.fill.scale.x - width * 0.25) < 1e-9);
  assert.equal(bar.fill.material.color.getHex(), 0xff4d4d, 'red when nearly down');
  assert.ok(bar.ghost.scale.x > bar.fill.scale.x, 'the lost health drains away in white');
  effects.update(1.7);
  assert.ok(bar.fill.material.opacity < 1, 'fading after 1.6 s');
  effects.update(0.4);
  assert.equal(effects.healthBars.size, 0, 'gone');
  effects.showHealthBar(robot, 0.5, 0.6);
  robot.removeFromParent(); effects.update(0.016);
  assert.equal(effects.healthBars.size, 0, 'removed when the robot is destroyed');
});

test('a robot hit but not killed asks for a health bar; the killing blow does not', t => {
  const game = headlessGame(t);
  game.selectLevel(game.levelManager.levels.findIndex(level => level.id === 'signal-breach'));
  game.updateSimulation(1 / 60);
  const bars = spy(game.enemyManager.effectsManager, 'showHealthBar');
  const robot = game.enemyManager.spawnEnemy(new THREE.Vector3(0, 0, -30), 'destroyer');
  game.enemyManager.hitEnemy(robot, { power: 1, ownerId: 'someone-else' }, robot.mesh.position.clone().add(new THREE.Vector3(0, 0, 5)));
  assert.equal(bars.length, 1, 'shown for any pilot’s hit');
  assert.equal(bars[0][0], robot.mesh);
  assert.ok(bars[0][1] > 0 && bars[0][1] < 1);
  assert.equal(bars[0][3](), robot.health / robot.maxHealth, 'reads the live health');
  game.enemyManager.hitEnemy(robot, { power: 1e6, ownerId: 'someone-else' }, robot.mesh.position.clone());
  assert.equal(bars.length, 1);
});
