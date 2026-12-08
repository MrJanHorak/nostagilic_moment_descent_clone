import test from 'node:test';
import assert from 'node:assert/strict';
import Hangar from '../src/js/core/Hangar.js';
import { DailyRecords } from '../src/js/core/DailyChallenge.js';
import { TWIN_SHOT_STRENGTH } from '../src/js/entities/ProjectileManager.js';
import { headlessGame } from './helpers/headlessGame.mjs';

const memory = () => { let value = null; return { getItem: () => value, setItem: (_key, next) => { value = next; } }; };

/** A headless game whose hangar flies `hull` fitted with `fits` ([slot, index, part]). */
function flying(t, hull, fits = []) {
  const game = headlessGame(t);
  game.hangar = new Hangar(() => /** @type {any} */ (memory()));
  game.dailyRecords = new DailyRecords(() => /** @type {any} */ (memory()));
  game.hangar.earn(20000);
  if (hull !== 'kestrel') game.hangar.buyHull(hull);
  for (const [, , partId] of fits) if (partId && !game.hangar.ownsPart(partId)) game.hangar.buyPart(partId);
  for (const [slot, index, partId] of fits) game.hangar.fitPart(hull, slot, index, partId);
  game.hangar.selectHull(hull);
  game.selectLevel(game.levelManager.levels.findIndex(level => level.id === 'signal-breach'));
  return game;
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test('a hangar ship flies with its own shields, handling, size and model', t => {
  const game = flying(t, 'mule');
  const pilot = game.gameState.localPilot;
  assert.deepEqual([pilot.maxHealth, pilot.health], [140, 140]);
  near(game.spaceship.hangarSpeed, 0.85); near(game.spaceship.hangarAcceleration, 0.85); near(game.spaceship.hangarTurn, 0.85);
  assert.equal(pilot.loadout.hullId, 'mule');
  assert.equal(game.spaceship.hullId, 'mule');
  near(game.spaceship.model.scale.x, 1.15);
  assert.equal(game.spaceship.model.children[0].name, 'hullBody');
  assert.equal(game.spaceship.radius, 0.5, 'walls still use the level-validated radius');
  near(game.projectileManager.pilotBodies(game.spaceship.group, game.gameState)[0].radius, 0.5 * 1.15);
});

test('a small ship is a smaller target; turn rate changes how fast keys turn it', t => {
  const game = flying(t, 'raven');
  near(game.projectileManager.pilotBodies(game.spaceship.group, game.gameState)[0].radius, 0.5 * 0.85);
  const before = game.spaceship.group.quaternion.clone();
  game.spaceship.update(0.1, { yawLeft: true });
  const turned = 2 * Math.acos(Math.min(1, Math.abs(before.dot(game.spaceship.group.quaternion))));
  near(turned, game.spaceship.rotationSpeed * 1.1 * 0.1);
});

test('mounts and racks start the mission with their weapons; twin pulse fires pairs; homing missiles steer', t => {
  const game = flying(t, 'mule', [['primary', 0, 'twin-pulse'], ['secondary', 0, 'missile-rack'], ['secondary', 1, 'homing-rack']]);
  const inventory = game.gameState.weaponInventory;
  assert.deepEqual([inventory.missile.unlocked, inventory.missile.ammo], [true, 10]);
  assert.equal(game.gameState.localPilot.loadout.twin, true);
  const count = () => game.projectileManager.projectiles.length;
  const before = count();
  const shot = game.projectileManager.fireProjectile(game.gameState, { requirePointerLock: false });
  assert.equal(count(), before + 2, 'one trigger pull, two shots');
  near(shot.power, 10 * TWIN_SHOT_STRENGTH);
  game.gameState.currentWeapon = 'missile';
  const missile = game.projectileManager.fireProjectile(game.gameState, { requirePointerLock: false });
  assert.equal(missile.homing, true);
  assert.equal(inventory.missile.ammo, 9);
});

test('a laser mount unlocks the laser with 30 rounds', t => {
  const game = flying(t, 'kestrel', [['primary', 0, 'laser-mount']]);
  assert.deepEqual([game.gameState.weaponInventory.laser.unlocked, game.gameState.weaponInventory.laser.ammo], [true, 30]);
});

test('a hardened shield halves blast damage; a salvage magnet doubles pickup reach', t => {
  const game = flying(t, 'wasp', [['shield', 0, 'shield-hardened'], ['utility', 0, 'salvage-magnet']]);
  const pilot = game.gameState.localPilot, start = pilot.health;
  game.gameState.takeDamage(20);
  const direct = start - pilot.health;
  game.gameState.takeDamage(20, undefined, null, { splash: true });
  near(start - direct - pilot.health, direct * 0.5);
  assert.equal(game.powerUpManager.collectors()[0].reach, 2);
});

test('a regenerative shield recharges only after 4 s without a hit', t => {
  const game = flying(t, 'kestrel', [['shield', 0, 'shield-regen']]);
  const pilot = game.gameState.localPilot;
  assert.equal(pilot.maxHealth, 85);
  game.gameState.takeDamage(30);
  const hurt = pilot.health;
  game.regenerateShields(1);
  assert.equal(pilot.health, hurt, 'no recharge right after a hit');
  pilot.lastHitMs = game.session.timeMs - 4000;
  game.regenerateShields(1);
  near(pilot.health, hurt + 5);
  game.regenerateShields(100);
  assert.equal(pilot.health, pilot.maxHealth, 'never above the maximum');
});

test('the daily challenge always flies the stock Kestrel, whatever is in the hangar', t => {
  const game = flying(t, 'raven', [['shield', 0, 'shield-regen']]);
  game.startDailyChallenge(new Date('2026-11-25T12:00:00Z'));
  const pilot = game.gameState.localPilot;
  assert.deepEqual([pilot.maxHealth, pilot.loadout.hullId, pilot.loadout.size, pilot.loadout.regen, game.spaceship.hullId], [100, 'kestrel', 1, 0, 'kestrel']);
  assert.deepEqual([game.spaceship.hangarSpeed, game.spaceship.hangarTurn], [1, 1]);
});
