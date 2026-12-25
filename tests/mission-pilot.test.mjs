import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DESTROYER_FIRING_ARC, DESTROYER_TURN_RATE, turnToward } from '../src/js/entities/HeavyRoles.js';
import { EMERGENCY_PULSE } from '../src/js/core/Pilot.js';
import { campaignDocuments } from '../src/js/core/levels/Campaign.js';
import { teamDocuments } from '../src/js/core/levels/TeamMissions.js';
import { PAR_SECONDS } from '../src/js/core/MissionRating.js';
import { minimumTimeMs } from '../src/js/core/LeaderboardRules.js';
import { headlessGame } from './helpers/headlessGame.mjs';
import { flyMission } from './helpers/missionPilot.mjs';

// A simulated pilot flies every mission through the real game: doors, relays, bosses, escape clock, exit.
// It cannot be shot down here, so this proves each mission can be finished, not how hard it is.
for (const { id } of [...campaignDocuments, ...teamDocuments]) test(`${id} can be flown from start to exit inside its escape time`, t => {
  const result = flyMission(headlessGame(t), id, { seed: 11, immortal: true });
  assert.equal(result.outcome, 'completed', `${result.outcome} after ${result.seconds}s near ${result.stuckAt}`);
  const par = /** @type {Record<string, number>} */ (PAR_SECONDS)[id];
  assert.ok(result.seconds > 60, 'long enough to be worth flying');
  assert.ok(result.seconds < par * 1.2, `par ${par}s is within reach (flew ${result.seconds}s)`);
  assert.ok(result.seconds * 1000 > minimumTimeMs(id), 'the leaderboard believes an honest fast run');
  if (result.escapeLeft !== null) assert.ok(result.escapeLeft >= 15, `${result.escapeLeft}s of escape left for wrong turns`);
});

test('a destroyer turns slowly enough to be circled, and only fires at what it faces', () => {
  const mesh = new THREE.Object3D(), behind = new THREE.Vector3(0, 0, -10);
  turnToward(mesh, behind, DESTROYER_TURN_RATE, 1);
  const turned = new THREE.Vector3(0, 0, 1).angleTo(new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion));
  assert.ok(turned <= DESTROYER_TURN_RATE + 1e-6 && turned > 0, 'one second turns it by its rate');
  // The ship flies 6 units a second: at 8 units it circles faster than the destroyer turns.
  assert.ok(6 / 8 > DESTROYER_TURN_RATE);
  assert.ok(DESTROYER_FIRING_ARC < Math.PI / 2, 'the sides and back are safe');
});

test('an empty pulse gun trickles back a few shots in authored missions, so no run is stranded', t => {
  const game = headlessGame(t), index = game.levelManager.levels.findIndex(level => level.id === 'signal-breach');
  game.startSession({ endless: false, levelIndex: index, seed: 1, coop: false }); game.updateSimulation(1 / 60);
  const pulse = game.gameState.weaponInventory.pulse, full = pulse.ammo;
  for (let i = 0; i < 300; i++) game.updateSimulation(1 / 60);
  assert.equal(pulse.ammo, full, 'no recharge while there is ammunition');
  pulse.ammo = 0;
  for (let i = 0; i < 60 * 20; i++) game.updateSimulation(1 / 60);
  assert.equal(pulse.ammo, EMERGENCY_PULSE.shots, 'a trickle, never a refill');
});
