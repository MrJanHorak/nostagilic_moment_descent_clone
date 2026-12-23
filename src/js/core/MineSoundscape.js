import { Quaternion, Vector3 } from 'three';
import { LOW_POWER_VOICES, MAX_VOICES } from './SoundField.js';
import { hasLineOfSight } from '../utils/combatTrace.js';

/** Robots heard at once, how far, and how long until the choice is looked at again. */
export const ENGINES = 4, ENGINE_RANGE = 34;
const CHOOSE_MS = 250, FADE_SECONDS = 0.3;
/** Bigger robots drone lower. */
const ENGINE_PITCH = Object.freeze({ scout: 1.45, fighter: 1.12, bomber: 0.82, destroyer: 0.64, boss: 0.46 });
const ENGINE_LEVEL = Object.freeze({ scout: 0.4, fighter: 0.45, bomber: 0.55, destroyer: 0.65, boss: 0.9 });
/** A sound is checked for rock from just short of its source: a door or a relay is itself solid. */
const CLEARANCE = 1.2;

/** Whether a wall lies between a sound and the pilot.
 * @param {import('./SoundField.js').Point} from @param {import('./SoundField.js').Point} to @param {any} colliders */
export function behindRock(from, to, colliders) {
  const source = new Vector3(from.x, from.y, from.z), ear = new Vector3(to.x, to.y, to.z), distance = source.distanceTo(ear);
  if (distance <= CLEARANCE) return false;
  return !hasLineOfSight(source.lerp(ear, CLEARANCE / distance), ear, colliders);
}

/** What the mine sounds like around the pilot: moves the listener with the ship (and the
 * head in VR), gives nearby robots an engine and doors their noise. It watches the game and
 * changes nothing in it, so recorded runs replay the same. */
export default class MineSoundscape {
  /** @param {any} game */
  constructor(game) {
    this.game = game; this.sessionId = -1; this.chosenAt = -Infinity; this.failed = false;
    /** @type {Map<any, any>} */ this.engines = new Map();
    /** Doors that have been heard, or were open from the start. @type {Set<string>} */ this.opened = new Set();
  }

  /** Once per frame; sound must never stop a mission. @param {number} now real ms */
  frame(now) {
    if (this.failed) return;
    try { this.update(now); } catch (error) { this.failed = true; console.warn('3D sound stopped; the rest of the audio continues.', error); }
  }

  /** @param {number} now */
  update(now) {
    const { game } = this, audio = game.audioManager, field = audio?.field;
    if (!audio?.initialized || !field?.available || !game.session || !game.spaceship) return;
    if (game.session.id !== this.sessionId) { // A new attempt: its doors are as it finds them.
      this.sessionId = game.session.id; this.engines.clear(); this.opened = this.openDoors(); this.chosenAt = -Infinity;
      field.blocked = (/** @type {any} */ from, /** @type {any} */ to) => behindRock(from, to, game.levelManager?.solidColliders ?? []);
    }
    const vr = game.vr, ship = game.spaceship.group, facing = new Quaternion().copy(ship.quaternion);
    if (vr?.presenting && vr.hasHead) facing.multiply(vr.headQuaternion);
    // A headset's speakers sit at the ears, whatever the desktop uses.
    field.model = vr?.presenting || game.settings?.values.soundOutput !== 'speakers' ? 'HRTF' : 'equalpower';
    field.limit = vr?.lowPowerActive ? LOW_POWER_VOICES : MAX_VOICES;
    field.update(ship.position, new Vector3(0, 0, -1).applyQuaternion(facing), new Vector3(0, 1, 0).applyQuaternion(facing), now);
    if (game.session.phase !== 'playing') return;
    for (const id of this.openDoors()) if (!this.opened.has(id)) { this.opened.add(id); this.playDoor(id); }
    if (now - this.chosenAt >= CHOOSE_MS) { this.chosenAt = now; this.chooseEngines(); }
  }

  /** Doors open or opening. */
  openDoors() {
    const interaction = this.game.levelManager?.interaction, open = new Set();
    for (const door of interaction?.doors ?? []) {
      const slide = interaction.slides?.find((/** @type {any} */ value) => value.door === door);
      if (slide ? slide.elapsed >= 0 : !interaction.closedConnections.has(door.connectionId)) open.add(door.id);
    }
    return open;
  }

  /** @param {string} id */
  playDoor(id) {
    const door = this.game.levelManager.interaction.doors.find((/** @type {any} */ value) => value.id === id), center = door?.solid?.center;
    if (center) this.game.audioManager.playSound('door', { at: { x: center[0], y: center[1], z: center[2] }, volume: 1.2, pitch: door.kind === 'force-field' ? 1.9 : 1 });
  }

  /** The nearest few robots keep a running engine. */
  chooseEngines() {
    const { game } = this, ear = game.spaceship.group.position;
    const near = (game.enemyManager?.enemies ?? []).filter((/** @type {any} */ enemy) => enemy.isActive !== false && enemy.mesh)
      .map((/** @type {any} */ enemy) => ({ enemy, distance: enemy.mesh.position.distanceTo(ear) }))
      .filter((/** @type {any} */ { distance }) => distance < ENGINE_RANGE).sort((/** @type {any} */ a, /** @type {any} */ b) => a.distance - b.distance)
      .slice(0, ENGINES).map((/** @type {any} */ { enemy }) => enemy);
    for (const [enemy, sound] of this.engines) if (!near.includes(enemy) || sound.ended) { if (!sound.ended) sound.fadeOut(FADE_SECONDS); this.engines.delete(enemy); }
    for (const enemy of near) {
      if (this.engines.has(enemy)) continue;
      const type = /** @type {keyof typeof ENGINE_PITCH} */ (enemy.type?.name);
      const sound = game.audioManager.playSound('robotEngine', { at: enemy.mesh.position, moving: true, loop: true, fadeIn: FADE_SECONDS, volume: ENGINE_LEVEL[type] ?? 0.45, pitch: ENGINE_PITCH[type] ?? 1 });
      if (sound) this.engines.set(enemy, sound);
    }
  }
}
