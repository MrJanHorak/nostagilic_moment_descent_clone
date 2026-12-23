import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.mjs';
import SalvageField, { MAX_VEINS, ORE_VALUE, SCRAP_VALUE, veinsFor } from '../src/js/core/SalvageField.js';
import Hangar, { MAX_SALVAGE, creditBreakdown, creditItems, creditsForRun, dailyBonus } from '../src/js/core/Hangar.js';
import { DailyRecords } from '../src/js/core/DailyChallenge.js';
import { vrMenuContent } from '../src/js/xr/VrMenu.js';

const missions = game => game.levelManager.levels.map((level, index) => ({ level, index })).filter(({ level }) => level.campaignOrder || level.team);
const start = (game, id) => { assert.equal(game.selectLevel(game.levelManager.levels.findIndex(level => level.id === id)), true); };
const steps = (game, count) => { for (let i = 0; i < count; i++) game.updateSimulation(1 / 60); };

test('secrets and salvage pay, salvage has a ceiling, and replays still pay half', () => {
  assert.equal(creditsForRun({ secrets: 2, salvage: 40 }), 50 + 60 + 40);
  assert.equal(creditsForRun({ salvage: 9999 }), 50 + MAX_SALVAGE);
  assert.equal(creditsForRun({ secrets: 2, salvage: 40, kind: 'replay' }), 75);
  const run = { kills: 3, secrets: 1, salvage: 12, medal: 'gold' };
  assert.equal(creditItems(run).reduce((sum, [, amount]) => sum + amount, 0), creditsForRun(run), 'the breakdown adds up');
  assert.equal(creditBreakdown({ items: creditItems(run), kind: 'replay', daily: 75 }), 'contract 50 · robots 30 · secrets 30 · salvage 12 · gold medal 120 (replay: half pay) · daily bonus 75');
});

test('the daily bonus grows for a week, then holds', () => {
  assert.deepEqual([1, 2, 7, 30].map(dailyBonus), [60, 75, 150, 150]);
});

test('every mission has reachable ore on bare rock, the same each time', t => {
  const game = headlessGame(t);
  for (const { level, index } of missions(game)) {
    game.selectLevel(index);
    const veins = veinsFor(game.levelManager.currentLevel), again = veinsFor(game.levelManager.currentLevel);
    assert.ok(veins.length >= 2 && veins.length <= MAX_VEINS, `${level.id}: ${veins.length} veins`);
    assert.deepEqual(veins.map(vein => vein.position.toArray()), again.map(vein => vein.position.toArray()));
    assert.equal(new Set(veins.map(vein => vein.room)).size, veins.length, 'at most one a room');
    const inside = new THREE.Vector3();
    for (const { position, normal, room } of veins) {
      inside.copy(position).addScaledVector(normal, 0.7);
      assert.ok(game.levelManager.solidColliders.every(collider => collider.box.distanceToPoint(inside) > 0.5), `${level.id}/${room} stands clear in the room`);
      assert.equal(game.levelManager.visibility.navigation.roomAt(inside), room);
    }
  }
});

test('ore takes two shots, wrecks leave scrap, and both are taken by flying close', t => {
  const game = headlessGame(t); start(game, 'signal-breach');
  const field = game.salvage, vein = field.veins[0], at = vein.mesh.position.clone(), normal = vein.normal.clone(), count = field.veins.length;
  assert.equal(field.shotAt(at.clone().addScaledVector(normal, 5)), false, 'a shot elsewhere does nothing');
  let hints = 0; field.onSpot = () => { hints++; };
  for (let i = 0; i < 3; i++) field.update(1 / 60, at.clone().addScaledVector(normal, 2));
  assert.equal(hints, 1, 'one hint near the first vein');
  assert.ok(field.shotAt(at)); assert.equal(field.pieces.length, 0);
  assert.ok(field.shotAt(at)); assert.deepEqual([field.pieces.length, field.veins.length], [3, count - 1]);
  const ship = at.clone().addScaledVector(normal, 2);
  for (let i = 0; i < 120; i++) field.update(1 / 60, ship);
  assert.deepEqual([field.aboard, field.pieces.length], [ORE_VALUE, 0]);
  field.wreck('destroyer', ship);
  for (let i = 0; i < 120; i++) field.update(1 / 60, ship);
  assert.equal(field.aboard, ORE_VALUE + SCRAP_VALUE.destroyer);
  const { group } = field; game.endSession();
  assert.equal(group.parent, null); assert.equal(game.salvage, null, 'nothing is left behind, and unpaid salvage is lost');
});

test('salvage never changes the flight: the same run gives the same result with and without it', t => {
  const fly = keep => {
    const game = headlessGame(t); game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.id === 'signal-breach'), seed: 77 });
    if (!keep) { game.salvage.dispose(); game.salvage = null; }
    else { const vein = game.salvage.veins[0]; game.salvage.shotAt(vein.mesh.position); game.salvage.shotAt(vein.mesh.position); }
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) game.projectileManager.fireProjectile(game.gameState);
      if (i === 200) { const robot = game.enemyManager.enemies.findIndex(enemy => enemy.mesh.userData.isPredefined); game.enemyManager.destroyEnemy(robot, 'shot'); }
      if (game.session.phase === 'playing') steps(game, 1);
    }
    return { time: game.session.timeMs, next: game.session.random(), score: game.gameState.score, health: game.gameState.playerHealth, ammo: game.gameState.weaponInventory.pulse.ammo,
      ship: game.spaceship.group.position.toArray(), robots: game.enemyManager.enemies.map(enemy => enemy.mesh.position.toArray()), pickups: game.powerUpManager.powerups.length };
  };
  assert.deepEqual(fly(true), fly(false));
});

test('a finished mission pays for its secrets and salvage; only the day\'s first challenge finish adds the bonus', t => {
  const game = headlessGame(t); game.hangar = new Hangar(() => undefined); game.dailyRecords = new DailyRecords(() => undefined);
  const finish = begin => {
    begin(); game.salvage.aboard = 20; steps(game, 1);
    const mission = game.mission, relays = game.levelManager.interaction;
    for (const id of mission.requiredIds) mission.recordDefeat(id, 'shot');
    for (const device of relays?.devices ?? []) if (mission.requiredDeviceIds.has(device.id)) mission.activatedDevices.add(device.id);
    mission.completed = true; game.runStats.secretsFound = 1;
    assert.equal(game.completeSession(), true); return game.lastCredits;
  };
  const plain = finish(() => start(game, 'signal-breach'));
  assert.equal(plain.daily, 0); assert.deepEqual(plain.items.filter(([label]) => ['secrets', 'salvage'].includes(label)), [['secrets', 30], ['salvage', 20]]);
  assert.equal(plain.earned, creditsForRun({ secrets: 1, salvage: 20, medal: game.lastRating.medal }));
  const daily = () => assert.equal(game.startDailyChallenge(new Date('2026-12-22T12:00:00Z')), true);
  assert.equal(finish(daily).daily, 60); assert.equal(finish(daily).daily, 0, 'once a day');
});

test('the headset shows what the mission paid', () => {
  const { lines } = vrMenuContent({ phase: 'completed', rating: { medal: 'gold', timeMs: 61000 }, credits: { earned: 212, total: 900 }, debrief: ['a', 'b', 'c', 'd'] });
  assert.ok(lines[0].includes('+212 credits (900 in all)')); assert.equal(lines.length, 5);
});

test('drawing-free modes carry no salvage', t => {
  const game = headlessGame(t); game.selectEndlessMode(); assert.equal(game.salvage, null);
  const scene = new THREE.Scene(), field = new SalvageField({ scene, level: { id: 'empty', solids: [], spawn: [0, 0, 0] }, colliders: () => [] });
  assert.equal(field.veins.length, 0); field.dispose(); assert.equal(scene.children.length, 0);
});
