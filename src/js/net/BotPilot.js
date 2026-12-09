import { Vector3 } from 'three';
import RoomNavigation from '../core/levels/document/RoomNavigation.js';
import { BOOST } from '../entities/Spaceship.js';
import { hasLineOfSight, traceShot } from '../utils/combatTrace.js';

/** Per-difficulty flying. `weave` is the gentle sideways drift while travelling,
 * `jink` the hard dodging once the bot knows it is being chased, `awareness`
 * scales how far away it notices a pursuer, `grudgeMs` how long it remembers
 * who hit it, and `boost` whether it burns its fusion fuel. */
const SKILLS = Object.freeze({
  easy: { turn: 0.025, fireMs: 650, aim: 0.07, strafe: 0, weave: 0, jink: 1.2, awareness: 0.35, grudgeMs: 1500, boost: false },
  normal: { turn: 0.045, fireMs: 300, aim: 0.1, strafe: 1.4, weave: 0.6, jink: 2.2, awareness: 0.7, grudgeMs: 3000, boost: true },
  hard: { turn: 0.065, fireMs: 180, aim: 0.13, strafe: 2.5, weave: 1, jink: 3, awareness: 1, grudgeMs: 4500, boost: true },
});

/** Opponents, best target first, checked for a clear line of sight each decision. */
export const LOS_CANDIDATES = 3;
/** A pilot this close (scaled by awareness) and pointing at the bot counts as a pursuer. */
export const THREAT_RANGE = 30;
/** Target choice, in distance units: how much a recent attacker, the current target
 * and other bots already on a target change the choice. */
export const RETALIATE_BONUS = 20;
export const STICKY_BONUS = 5;
/** A fusion cell this close is worth a detour when the tank is not full. */
export const CELL_DETOUR = 14;
const BURST_MS = 600, BURST_COOLDOWN_MS = 1800;
const UP = new Vector3(0, 1, 0);

/** Small deterministic hash, so bots behave the same on every run of a seeded match. @param {number} value */
function mix(value) {
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

/** A server-controlled Anarchy pilot. It uses the same flight, weapons and pickups as players. */
export default class BotPilot {
  /** @param {import('../levelDocument.js').LevelDocument} document @param {'easy' | 'normal' | 'hard'} [difficulty] @param {string} [id] */
  constructor(document, difficulty = 'normal', id = '') {
    this.navigation = new RoomNavigation(document);
    this.skill = SKILLS[difficulty] ?? SKILLS.normal;
    this.seed = [...id].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 7);
    // A little personality, so a room of bots does not all think alike: some hold
    // grudges harder, some mind sharing a target more.
    this.grudge = 0.7 + mix(this.seed ^ 0x9e37) * 0.6;
    this.crowding = 0.35 + mix(this.seed ^ 0x51ed) * 0.4;
    /** @type {Vector3[]} */ this.route = [];
    this.goal = ''; this.goalRoom = null; this.replanAt = 0;
    /** The opponent this bot is fighting (other bots spread out from it). @type {string | null} */ this.targetId = null;
    /** Who last hurt this bot, and when. @type {string | null} */ this.hurtBy = null; this.hurtAt = -Infinity;
    this.dodgeCount = 0; this.dodgeUntil = -Infinity; this.dodgeAngle = 0;
    this.boostUntil = -Infinity; this.boostReadyAt = -Infinity;
  }

  /** The room tells the bot when it is hit. @param {string | null} by @param {number} now */
  noteHurt(by, now) { if (by) { this.hurtBy = by; this.hurtAt = now; } }

  /** @param {any} game @param {any} pilot @param {any[]} opponents @param {number} lastFireMs @param {number} [decisionSteps]
   * @param {{claims?: Map<string, number>}} [context] claims: how many other bots are fighting each opponent */
  command(game, pilot, opponents, lastFireMs, decisionSteps = 1, { claims } = {}) {
    const ship = pilot.ship, position = ship.group.position, now = game.session.timeMs;
    const solids = game.levelManager.solidColliders ?? [];
    /** Line-of-sight traces were most of a bot's cost on a busy server: test each pilot once per decision. @type {Map<any, boolean>} */
    const sight = new Map();
    const canSee = /** @param {any} other */ other => {
      if (!sight.has(other)) sight.set(other, hasLineOfSight(position, other.ship.group.position, solids));
      return /** @type {boolean} */ (sight.get(other));
    };
    const enemies = opponents.filter(other => other?.alive && other.ship);
    const distance = new Map(enemies.map(other => [other, position.distanceTo(other.ship.group.position)]));
    const grudge = now - this.hurtAt < this.skill.grudgeMs ? this.hurtBy : null;

    // Choose a target rather than always the nearest: hit back at whoever is shooting,
    // keep a target once chosen, and leave a pilot other bots are already on to them.
    const cost = /** @param {any} other */ other => /** @type {number} */ (distance.get(other)) * (1 + this.crowding * (claims?.get(other.id) ?? 0))
      - (other.id === this.targetId ? STICKY_BONUS : 0) - (other.id === grudge ? RETALIATE_BONUS * this.grudge : 0);
    const ranked = enemies.map(other => ({ other, cost: cost(other) })).sort((a, b) => a.cost - b.cost).map(entry => entry.other);
    const seen = ranked.slice(0, LOS_CANDIDATES).find(canSee);
    const enemy = seen ?? ranked[0], visible = !!seen;
    const targetDistance = enemy ? /** @type {number} */ (distance.get(enemy)) : Infinity;
    const inventory = pilot.weaponInventory;
    const usable = /** @param {string} type */ type => inventory[type]?.unlocked && inventory[type].ammo > 0;
    const weapon = usable('laser') ? 'laser' : usable('plasma') ? 'plasma' : targetDistance > 12 && usable('missile') ? 'missile' : usable('pulse') ? 'pulse' : null;

    // Seek real ammunition pickups before the starting supply runs dry. Taken
    // pickups are skipped until they respawn, even if they have not been rendered.
    const ammo = inventory.pulse.ammo;
    const pickups = ammo <= 10 && !['laser', 'plasma', 'missile'].some(usable) ? (game.levelManager.currentLevel?.powerupSpawns ?? [])
      .filter(/** @param {any} spot */ spot => spot.powerupType === 'pulseAmmo' && !game.powerUpManager.respawnAt.has(spot.id))
      .sort(/** @param {any} a @param {any} b */ (a, b) => position.distanceToSquared(a.position) - position.distanceToSquared(b.position)) : [];
    /** @type {{id: string, position: Vector3} | null} */
    let errand = pickups[0] ? { id: `pickup:${pickups[0].id}`, position: pickups[0].position } : null;
    // A fusion cell close by and in the open is worth a detour when not in a fight.
    const fuel = ship.boostFuel ?? 0;
    if (!errand && !visible && this.skill.boost && fuel < BOOST.capacity * 0.75) {
      const cell = (game.powerUpManager.powerups ?? []).find(/** @param {any} powerup */ powerup => powerup.type?.name === 'fusionCell'
        && position.distanceTo(powerup.mesh.position) < CELL_DETOUR && !traceShot(position, powerup.mesh.position, { colliders: solids, radius: ship.radius + 0.05 }));
      if (cell) errand = { id: `cell:${cell.id}`, position: cell.mesh.position };
    }
    const destination = errand?.position ?? enemy?.ship.group.position;
    this.targetId = errand ? null : enemy?.id ?? null;
    if (!destination) return { input: {}, look: [0, 0], fire: false, weapon };
    const goal = errand ? errand.id : `pilot:${enemy.id}`;
    const goalRoom = this.navigation.roomAt(destination);
    const direct = !traceShot(position, destination, { colliders: solids, radius: ship.radius + 0.05 });
    let waypoint = destination;
    if (!direct) {
      if (goal !== this.goal || goalRoom !== this.goalRoom || now >= this.replanAt) {
        this.route = this.navigation.route(position, destination, ship.radius, game.levelManager.interaction?.closedConnections) ?? [];
        this.goal = goal; this.goalRoom = goalRoom; this.replanAt = now + 2500;
      }
      while (this.route.length && position.distanceToSquared(this.route[0]) < 1) this.route.shift();
      waypoint = this.route[0] ?? position;
    } else { this.route = []; this.goal = ''; }

    const fighting = !errand && visible;
    const threat = this.pursuer(position, enemies, distance, grudge, canSee);
    const aim = fighting ? enemy.ship.group.position : waypoint;
    const localAim = new Vector3().subVectors(aim, position).applyQuaternion(ship.group.quaternion.clone().invert());
    const yaw = Math.atan2(-localAim.x, -localAim.z);
    const pitch = Math.atan2(localAim.y, Math.hypot(localAim.x, localAim.z));
    const turn = /** @param {number} value */ value => Math.max(-this.skill.turn, Math.min(this.skill.turn, value / decisionSteps));

    // Limit speed near turns and use all six thrust directions to brake and fly
    // through portals even while the ship is turning. Chased, it flies flat out.
    const travel = new Vector3().subVectors(waypoint, position), span = travel.length();
    let speed = Math.min(threat && !fighting ? ship.maxSpeed ?? 6 : 4, span * 1.5);
    if (fighting) speed = span > 15 ? Math.min(4, (span - 15) * 1.5) : span < (weapon ? 7 : 13) ? -2 : 0;
    const thrust = span > 0.001 ? travel.clone().multiplyScalar(speed / span) : new Vector3();

    // Never fly a straight line someone can lead: weave a little while travelling,
    // dodge hard and often once chased, and strafe unpredictably in a fight.
    const dodge = fighting ? (span > 8 || threat ? this.skill.strafe : 0) : threat ? this.skill.jink : this.skill.weave;
    if (dodge && span > 0.001) {
      // Line up for portals and turns: dodge less as the next waypoint gets close.
      const amount = fighting ? dodge : dodge * Math.min(1, span / 6);
      const sideways = this.dodge(now, !!threat || fighting, position, travel, ship, solids);
      if (sideways) thrust.addScaledVector(sideways, amount);
    }

    // Fusion boost always pushes the nose forward, so burn only when pointed where
    // the bot wants to go, with room ahead: to break away from a pursuer while on an
    // errand or routing, or to run down a far target when there is fuel to spare.
    let boost = false;
    if (this.skill.boost && fuel > 0) {
      const lined = Math.abs(yaw) < 0.2 && Math.abs(pitch) < 0.2;
      const escape = !!threat && !fighting && span > 8;
      const chase = fighting && direct && targetDistance > 28 && fuel > BOOST.startFuel;
      if (lined && (escape || chase)) {
        if (now < this.boostUntil) boost = true;
        else if (now >= this.boostReadyAt) { boost = true; this.boostUntil = now + BURST_MS; this.boostReadyAt = now + BURST_MS + BURST_COOLDOWN_MS; }
      }
    }

    thrust.sub(ship.velocity).applyQuaternion(ship.group.quaternion.clone().invert());
    const amount = /** @param {number} value */ value => Math.min(1, Math.max(0, value / 2));
    const input = { right: amount(thrust.x), left: amount(-thrust.x), up: amount(thrust.y), down: amount(-thrust.y), backward: amount(thrust.z), forward: amount(-thrust.z), ...(boost ? { boost: true } : {}) };
    return { input, look: [turn(yaw), turn(pitch)], weapon, fire: !!weapon && fighting && localAim.length() < 65 && Math.abs(yaw) < this.skill.aim && Math.abs(pitch) < this.skill.aim && now - lastFireMs >= this.skill.fireMs };
  }

  /** Who is after this bot: whoever hit it recently, or a nearby pilot pointing at it
   * with a clear shot. Only the nearest two are checked, and only those facing it are traced.
   * @param {Vector3} position @param {any[]} enemies @param {Map<any, number>} distance @param {string | null} grudge @param {(other: any) => boolean} canSee */
  pursuer(position, enemies, distance, grudge, canSee) {
    const attacker = grudge ? enemies.find(other => other.id === grudge) : null;
    if (attacker) return attacker;
    const range = THREAT_RANGE * this.skill.awareness;
    const nearest = [...enemies].sort((a, b) => /** @type {number} */ (distance.get(a)) - /** @type {number} */ (distance.get(b))).slice(0, 2);
    for (const other of nearest) {
      const far = /** @type {number} */ (distance.get(other));
      if (far > range || far < 0.001) continue;
      const toMe = new Vector3().subVectors(position, other.ship.group.position).divideScalar(far);
      const nose = new Vector3(0, 0, -1).applyQuaternion(other.ship.group.quaternion);
      if (nose.dot(toMe) > 0.85 && canSee(other)) return other;
    }
    return null;
  }

  /** A sideways direction (unit length) across the line of travel that changes at
   * irregular moments, quicker when chased; null when walls leave no room either way.
   * @param {number} now @param {boolean} urgent @param {Vector3} position @param {Vector3} travel @param {any} ship @param {any[]} solids */
  dodge(now, urgent, position, travel, ship, solids) {
    if (now >= this.dodgeUntil) {
      const roll = mix(this.seed + this.dodgeCount * 0x9e3779b1), hold = mix((this.seed ^ 0xa5a5) + this.dodgeCount++ * 0x85ebca6b);
      // Mostly side to side with some up and down, so it reads as a pilot not a pendulum.
      this.dodgeAngle = (this.dodgeAngle + Math.PI * (0.6 + roll * 0.8)) % (Math.PI * 2);
      this.dodgeUntil = now + (urgent ? 300 + hold * 600 : 800 + hold * 1400);
    }
    const forward = travel.clone().normalize();
    const side = forward.clone().cross(UP);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const lift = side.clone().cross(forward).normalize();
    const offset = side.multiplyScalar(Math.cos(this.dodgeAngle)).addScaledVector(lift, Math.sin(this.dodgeAngle) * 0.7).normalize();
    for (const sign of [1, -1]) {
      const probe = position.clone().addScaledVector(offset, sign * 2.5);
      if (this.navigation.roomAt(probe) !== null && !traceShot(position, probe, { colliders: solids, radius: ship.radius + 0.05 })) return offset.multiplyScalar(sign);
    }
    return null;
  }
}
