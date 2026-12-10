import * as THREE from 'three';
import RunRecorder from '../../src/js/core/RunRecorder.js';

/** Flies the combat arena with legal inputs only (aim, fire, thrust), the way a
 * player would, while a RunRecorder records it. Returns the finished replay.
 * @param {any} game @param {{seed?: number, cheat?: (game: any, step: number) => void}} [options] */
export function flyCombatArena(game, { seed = 4242, cheat } = {}) {
  const levelIndex = game.levelManager.levels.findIndex(level => level.id === 'combat-arena');
  game.startSession({ endless: false, levelIndex, seed, coop: false });
  game.runRecorder = new RunRecorder({ missionId: 'combat-arena', seed: game.session.rng.seed, difficulty: game.gameState.difficulty.id, ship: 'stock' });
  const ship = game.spaceship.group, forward = new THREE.Vector3(0, 0, -1);
  const aim = target => ship.quaternion.setFromUnitVectors(forward, target.clone().sub(ship.position).normalize());
  const waypoints = [new THREE.Vector3(0, 0, -4), new THREE.Vector3(0, 0, -12), new THREE.Vector3(0, 0, -24)];
  let step = 0, leg = 0;
  for (; step < 60 * 90 && game.session.phase === 'playing'; step++) {
    const enemy = game.enemyManager.enemies.find(candidate => candidate.health > 0 && candidate.mesh?.visible !== false);
    game.inputManager.analog.forward = 0;
    if (enemy) {
      const at = enemy.mesh.getWorldPosition(new THREE.Vector3()), distance = at.distanceTo(ship.position);
      aim(at.addScaledVector(enemy.velocity ?? new THREE.Vector3(), distance / 30));
      game.inputManager.analog.forward = distance > 6 ? 1 : 0;
      if (distance < 9 && step % 10 === 0) game.inputManager.fireWeapon({ requirePointerLock: false });
    } else {
      if (leg < waypoints.length - 1 && waypoints[leg].distanceTo(ship.position) < 1.5) leg++;
      const next = waypoints[leg];
      aim(next);
      game.inputManager.analog.forward = ship.position.distanceTo(next) > 2 || game.spaceship.velocity.length() < 2 ? 1 : 0;
    }
    cheat?.(game, step);
    game.updateSimulation(1 / 60);
  }
  game.inputManager.analog.forward = 0;
  return game.runRecorder.finish({ timeMs: game.session.timeMs, score: game.gameState.score, completed: game.session.phase === 'completed' });
}
