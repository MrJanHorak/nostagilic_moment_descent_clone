import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import Spaceship, { BOOST } from '../src/js/entities/Spaceship.js';
import { FUSION_CELL_FUEL, powerupTypes } from '../src/js/entities/PowerUpManager.js';
import { DEFAULT_BINDINGS, normalizeBindings } from '../src/js/core/ControlBindings.js';
import { readFlight } from '../src/js/core/GamepadInput.js';
import { PROTOCOL_VERSION, parseClientMessage } from '../src/js/net/Protocol.js';
import { reconcileShip } from '../src/js/net/ClientPrediction.js';
import { headlessGame } from './helpers/headlessGame.mjs';

const step = (ship, seconds, input) => { for (let t = 0; t < seconds; t += 1 / 60) { ship.update(1 / 60, input); ship.group.position.addScaledVector(ship.velocity, 1 / 60); } };

test('holding boost burns fuel, thrusts forward and lifts the speed limit; the extra speed bleeds off afterwards', () => {
  const ship = new Spaceship();
  assert.equal(ship.boostFuel, BOOST.startFuel);
  ship.boostFuel = BOOST.capacity;
  step(ship, 1, { boost: true });
  assert.ok(ship.boosting);
  assert.ok(Math.abs(ship.boostFuel - (BOOST.capacity - BOOST.drainPerSecond)) < 0.5, `burned ${BOOST.capacity - ship.boostFuel}`);
  assert.ok(ship.velocity.z < 0, 'boost thrusts forward with no other key held');
  assert.ok(ship.velocity.length() > ship.maxSpeed * 1.5, `boosted to ${ship.velocity.length().toFixed(2)}`);
  assert.ok(ship.velocity.length() <= ship.maxSpeed * BOOST.speed + 1e-9);
  step(ship, 2, { forward: true });
  assert.equal(ship.boosting, false);
  assert.ok(ship.velocity.length() <= ship.maxSpeed + 1e-6, 'back to the normal limit within two seconds');
});

test('an empty tank does nothing; a full burn lasts four seconds', () => {
  const ship = new Spaceship();
  ship.boostFuel = 0;
  step(ship, 0.5, { boost: true, forward: true });
  assert.equal(ship.boosting, false);
  assert.ok(ship.velocity.length() <= ship.maxSpeed + 1e-9);
  ship.boostFuel = BOOST.capacity;
  step(ship, 3.9, { boost: true }); assert.ok(ship.boostFuel > 0);
  step(ship, 0.2, { boost: true }); assert.equal(ship.boostFuel, 0);
  assert.equal(ship.addBoostFuel(500), BOOST.capacity, 'a refill never overfills');
});

test('a fusion cell adds a quarter tank and is left behind when the tank is full', () => {
  const cell = powerupTypes.find(type => type.name === 'fusionCell');
  const ship = new Spaceship(), messages = [];
  const state = { pilot: { ship } }, ui = { updateHUD() {}, showMessage: message => messages.push(message), boostKeyLabel: () => 'B / LT' };
  ship.boostFuel = 10;
  assert.equal(cell.canCollect(state), true);
  cell.effect(state, ui);
  assert.equal(ship.boostFuel, 10 + FUSION_CELL_FUEL);
  assert.match(messages[0], /FUSION CELL \+25% · Hold B \/ LT to boost/);
  ship.boostFuel = BOOST.capacity;
  assert.equal(cell.canCollect(state), false);
});

test('controls: B boosts by default, LT on a controller; an old save that already uses B keeps it', () => {
  assert.deepEqual(DEFAULT_BINDINGS.boost, ['KeyB']);
  const pad = buttons => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: (buttons[i] ?? 0) >= 1, value: buttons[i] ?? 0 })) });
  assert.equal(readFlight(pad({ 6: 1 })).boost, 1);
  assert.equal(readFlight(pad({ 6: 0.3 })).boost, 0, 'a light touch on the trigger does not burn fuel');
  const saved = normalizeBindings({ ...DEFAULT_BINDINGS, boost: undefined, map: ['KeyB'] });
  const old = { ...DEFAULT_BINDINGS, map: ['KeyB'] }; delete old.boost;
  const restored = normalizeBindings(old);
  assert.deepEqual([restored.map, restored.boost], [['KeyB'], []]);
  assert.ok(saved);
});

test('online: boost is part of the input, the protocol is version 2, and prediction replays from the server’s fuel', () => {
  assert.equal(PROTOCOL_VERSION, 2);
  const parsed = parseClientMessage(JSON.stringify({ t: 'input', seq: 1, input: { boost: true, forward: 0.5, nonsense: true }, look: [0, 0], fire: false, weapon: null, interact: false }));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.message.input, { boost: true, forward: 0.5 });
  const ship = new Spaceship();
  ship.boostFuel = 90; // this screen thought it had more
  reconcileShip(ship, { p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], f: 20 }, [{ dt: 0.5, input: { boost: true }, look: [0, 0] }]);
  assert.ok(Math.abs(ship.boostFuel - (20 - BOOST.drainPerSecond * 0.5)) < 1e-6, `replayed fuel ${ship.boostFuel}`);
});

test('in a mission (and on the game server, which runs this headless game): robots leave salvage and a fusion cell; a reactor going critical fills every tank', t => {
  const game = headlessGame(t);
  game.selectLevel(game.levelManager.levels.findIndex(level => level.id === 'signal-breach'));
  assert.equal(game.spaceship.boostFuel, BOOST.startFuel);
  game.updateSimulation(1 / 60);
  const robot = game.enemyManager.spawnEnemy(new THREE.Vector3(0, 0, -30), 'scout');
  robot.mesh.userData.isPredefined = true; robot.mesh.userData.spawnPointId = 'test-scout';
  const before = game.powerUpManager.powerups.length;
  game.enemyManager.hitEnemy(robot, { power: 10000 }, robot.mesh.position);
  const dropped = game.powerUpManager.powerups.slice(before);
  assert.deepEqual(dropped.map(pickup => pickup.type.name), ['pulseAmmo', 'fusionCell']);
  assert.equal(dropped[1].spawnId, 'fusion:test-scout', 'named after the robot, so online clients and the server agree');
  game.mission = /** @type {any} */ ({ definition: { escape: { triggerDeviceId: 'core', durationSeconds: 45 } }, recordDeviceActivation() {} });
  game.spaceship.boostFuel = 5;
  game.completeDeviceObjective({ id: 'core', label: 'Reactor' });
  assert.equal(game.spaceship.boostFuel, BOOST.capacity);
});
