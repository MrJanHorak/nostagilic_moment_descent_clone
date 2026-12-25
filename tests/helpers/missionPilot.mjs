import * as THREE from 'three';
import RoomNavigation from '../../src/js/core/levels/document/RoomNavigation.js';
import { openingFrame } from '../../src/js/core/levels/document/RoomMath.js';
import { hasLineOfSight, traceShot } from '../../src/js/utils/combatTrace.js';

const FORWARD = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0);
const PULSE_SPEED = 30;

/** Flies a whole mission with legal inputs only (aim, thrust, fire, activate), the way a steady but
 * unremarkable player would: nearest objective first, fight what it sees, take supplies when low, run
 * for the exit once the clock starts. It proves a mission can be finished and measures it.
 * @param {any} game @param {string} missionId @param {{ seed?: number, minutes?: number, skill?: number, immortal?: boolean }} [options]
 * @returns {{ outcome: string, seconds: number, damage: number, shots: number, kills: number, distance: number, escapeLeft: number | null, stuckAt: string }} */
export function flyMission(game, missionId, { seed = 11, minutes = 15, immortal = false } = {}) {
  const levelIndex = game.levelManager.levels.findIndex(level => level.id === missionId);
  game.startSession({ endless: false, levelIndex, seed, coop: false });
  const level = game.levelManager.currentLevel, document = level.sourceDocument, navigation = new RoomNavigation(document), state = game.gameState;
  const ship = game.spaceship, body = ship.group, relays = () => game.levelManager.interaction, solids = () => game.levelManager.solidColliders ?? [];
  const rooms = new Map(document.rooms.map(room => [room.id, room]));
  const doorway = new Map(document.connections.map(link => [link.id, new THREE.Vector3(...openingFrame(rooms.get(link.a.roomId), link.a).center)]));
  const shotDoors = new Map((level.doors ?? []).filter(door => door.activation === 'shot' && !door.concealed).map(door => [door.connectionId, door]));
  const input = game.inputManager.analog, keys = ['forward', 'backward', 'left', 'right', 'up', 'down', 'boost'];
  const result = { outcome: 'time', seconds: 0, damage: 0, shots: 0, kills: 0, distance: 0, escapeLeft: null, stuckAt: '' };
  let route = [], goalKey = '', replanAt = 0, lastFire = -1e9, health = state.playerHealth, last = body.position.clone(), idleFrom = 0, idleAt = body.position.clone(), side = 1, sideUntil = 0;

  /** Doors the route may not use: everything shut except marked doors, which it will shoot. */
  const blocked = () => new Set([...(relays()?.closedConnections ?? [])].filter(id => !shotDoors.has(id)));
  const reach = point => {
    const path = navigation.route(body.position, point, 0.5, blocked()); if (!path) return null;
    let far = 0, at = body.position; for (const step of path) { far += at.distanceTo(step); at = step; }
    return { path, far };
  };
  /** The next thing to do, nearest first; the escape trigger comes last by the rules. */
  const nextGoal = () => {
    const mission = game.mission, controller = relays();
    if (mission.ready) return { key: 'exit', at: mission.exitPosition };
    const goals = [], armed = new Set(controller?.armed.keys() ?? []), partner = [...armed].map(id => controller.links.get(id)?.partner)[0];
    for (const device of controller?.devices ?? []) if ((mission.requiredDeviceIds.has(device.id) || controller.choiceIds?.has?.(device.id)) && !mission.activatedDevices.has(device.id) && !controller.activatedIds.has(device.id) && mission.canActivateDevice(device.id) && !armed.has(device.id) && (!partner || device.id === partner)) goals.push({ key: device.id, at: device.position, device });
    // One of a pair is ticking: go straight to the other.
    if (partner && goals.length) { const way = reach(goals[0].at); if (way) return { ...goals[0], way, hurry: true }; }
    for (const { device } of controller?.reactors ?? []) if (mission.requiredDeviceIds.has(device.id) && !mission.activatedDevices.has(device.id) && mission.canActivateDevice(device.id)) goals.push({ key: device.id, at: new THREE.Vector3(...(device.position.toArray?.() ?? device.position)), reactor: true });
    for (const id of mission.requiredIds) if (!mission.defeats.has(id)) { const robot = game.enemyManager.enemies.find(enemy => enemy.mesh.userData.spawnPointId === id); if (robot) goals.push({ key: id, at: robot.mesh.position.clone(), robot }); }
    return goals.map(goal => ({ ...goal, way: reach(goal.at) })).filter(goal => goal.way).sort((a, b) => a.way.far - b.way.far)[0] ?? null;
  };
  /** After the last objective of a choice mission: take the nearer relay. */
  const choice = () => { const ids = game.mission.definition.choice?.deviceIds; if (!ids || relays().chosenId) return null; return relays().devices.filter(device => ids.includes(device.id)).map(device => ({ key: device.id, at: device.position, device, way: reach(device.position) })).filter(goal => goal.way).sort((a, b) => a.way.far - b.way.far)[0] ?? null; };

  for (let step = 0; step < minutes * 3600 && game.session.phase === 'playing'; step++) {
    const now = game.session.timeMs, position = body.position;
    for (const key of keys) input[key] = 0;
    // What can hurt or be hurt from here.
    const enemies = game.enemyManager.enemies.filter(enemy => enemy.isActive && enemy.health > 0);
    const seen = enemies.map(enemy => ({ enemy, far: enemy.mesh.position.distanceTo(position) })).filter(({ enemy, far }) => far < 34 && hasLineOfSight(position, enemy.mesh.position, solids())).sort((a, b) => a.far - b.far);
    const hurried = (relays()?.armed.size ?? 0) > 0, running = game.mission.escapeDeadline !== null || hurried, target = running && seen[0]?.far > 9 ? null : seen[0];
    if (now >= replanAt || !route.length) {
      let goal = game.mission.ready ? choice() ?? nextGoal() : nextGoal();
      const low = state.playerHealth < 45, dry = (state.weaponInventory.pulse?.ammo ?? 0) < 25;
      if (!running && (low || dry && !(game.mission.ready && !choice()))) {
        const kind = low ? 'health' : 'pulseAmmo';
        const supply = (game.powerUpManager.powerups ?? []).filter(item => item.type?.name === kind).map(item => ({ key: `supply:${item.id}`, at: item.mesh.position, way: reach(item.mesh.position) })).filter(item => item.way).sort((a, b) => a.way.far - b.way.far)[0];
        if (supply) goal = supply;
      }
      if (goal) { route = [...(goal.way ?? reach(goal.at))?.path ?? []]; goalKey = goal.key; } else goalKey = 'nothing reachable';
      replanAt = now + 1200;
    }
    while (route.length > 1 && position.distanceTo(route[0]) < 1.2) route.shift();
    if (route.length > 1 && !traceShot(position, route[1], { colliders: solids(), radius: 0.62 })) route.shift();
    const waypoint = route[0] ?? position, reactor = (relays()?.reactors ?? []).find(({ device }) => device.id === goalKey);
    const shut = [...shotDoors.keys()].find(id => relays()?.closedConnections.has(id) && doorway.get(id).distanceTo(position) < 14 && waypoint.distanceTo(doorway.get(id)) < 6);
    // Aim: a robot in sight, a door in the way, the reactor, or the way ahead.
    let aim = waypoint, fire = false;
    if (target) { const away = target.far / PULSE_SPEED; aim = target.enemy.mesh.position.clone().addScaledVector(target.enemy.velocity ?? new THREE.Vector3(), away * 60 * 0.6); fire = true; }
    else if (shut) { aim = doorway.get(shut); fire = true; }
    else if (reactor && position.distanceTo(new THREE.Vector3(...(reactor.device.position.toArray?.() ?? reactor.device.position))) < 20) { aim = new THREE.Vector3(...(reactor.device.position.toArray?.() ?? reactor.device.position)); fire = true; }
    const toAim = aim.clone().sub(position);
    if (toAim.lengthSq() > 1e-6) { // Turn at a human rate, not instantly.
      const wanted = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, aim, Math.abs(toAim.clone().normalize().y) > 0.98 ? new THREE.Vector3(0, 0, 1) : UP));
      body.quaternion.rotateTowards(wanted, 0.055);
    }
    const nose = FORWARD.clone().applyQuaternion(body.quaternion), lined = toAim.lengthSq() < 1e-6 || nose.angleTo(toAim) < (target ? Math.max(0.05, 0.6 / target.far) : 0.08);
    // Move: circle a robot, otherwise follow the route and brake into turns.
    const move = new THREE.Vector3();
    if (target && !running) {
      const toward = target.enemy.mesh.position.clone().sub(position).normalize();
      if (now > sideUntil) { side = -side; sideUntil = now + 900 + (step * 7919 % 900); }
      const across = toward.clone().cross(UP).normalize();
      const behind = target.enemy.type.name === 'destroyer' ? 1.4 : 1;
      move.addScaledVector(across, side * 5 * behind).addScaledVector(toward, target.far > 13 ? 4 : target.far < 7 ? -4 : 0);
      const probe = position.clone().addScaledVector(move.clone().normalize(), 2.2);
      if (traceShot(position, probe, { colliders: solids(), radius: 0.6 })) { side = -side; sideUntil = now + 900; move.set(0, 0, 0).addScaledVector(toward, 2); }
    } else {
      const travel = waypoint.clone().sub(position), span = travel.length();
      if (span > 0.05 && !shut) move.copy(travel).multiplyScalar(Math.min(route.length > 1 ? 6 : 5, Math.max(1.5, span * 1.6)) / span);
      if (running && ship.boostFuel > 0 && span > 9 && lined) input.boost = 1;
    }
    const push = move.sub(ship.velocity).applyQuaternion(body.quaternion.clone().invert()), amount = value => Math.min(1, Math.max(0, value / 1.5));
    input.right = amount(push.x); input.left = amount(-push.x); input.up = amount(push.y); input.down = amount(-push.y); input.backward = amount(push.z); input.forward = amount(-push.z);
    // Weapons: whatever salvage it holds, then pulse.
    if (fire && lined && now - lastFire >= 220) {
      const held = target ? ['plasma', 'laser', 'missile'].find(name => state.weaponInventory[name]?.unlocked && state.weaponInventory[name].ammo > 0 && (name !== 'missile' || target.far > 9)) : null;
      const weapon = held ?? 'pulse'; if (state.currentWeapon !== weapon) state.switchWeapon(weapon);
      if ((state.weaponInventory[weapon]?.ammo ?? 1) > 0) { game.inputManager.fireWeapon({ requirePointerLock: false }); result.shots++; lastFire = now; }
    }
    const device = relays()?.nearest?.(position); if (device && !relays().activatedIds.has(device.id) && !relays().armed.has(device.id) && (goalKey === device.id)) { if (game.interact()) { route = []; replanAt = 0; } }
    if (immortal) state.playerHealth = 100;
    game.updateSimulation(1 / 60);
    if (state.playerHealth < health) result.damage += health - state.playerHealth;
    health = state.playerHealth; result.distance += last.distanceTo(position); last.copy(position);
    if (game.mission.escapeDeadline !== null) result.escapeLeft = Math.round((game.mission.remainingEscapeMs(game.session.timeMs) ?? 0) / 1000);
    if (idleAt.distanceTo(position) > 3) { idleFrom = step; idleAt.copy(position); }
    if (step - idleFrom > 60 * 45) { if (!target) { result.outcome = 'stuck'; result.stuckAt = `${navigation.roomAt(position)} → ${goalKey}`; break; } idleFrom = step; idleAt.copy(position); }
  }
  for (const key of keys) input[key] = 0;
  if (game.session.phase !== 'playing') result.outcome = game.session.phase === 'completed' ? 'completed' : game.mission.failed ? 'too slow' : 'lost';
  if (!result.stuckAt) result.stuckAt = `${navigation.roomAt(body.position)} → ${goalKey}`;
  result.seconds = Math.round(game.session.timeMs / 1000); result.damage = Math.round(result.damage); result.distance = Math.round(result.distance);
  result.kills = game.enemyManager.destroyedPredefinedEnemies.size;
  return result;
}
