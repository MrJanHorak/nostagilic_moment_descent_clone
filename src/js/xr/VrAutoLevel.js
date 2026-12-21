import * as THREE from 'three';

/** Hands must be off the controls for this long (seconds) before levelling starts. */
export const LEVEL_DELAY = 1.5;
/** Fastest levelling (radians/second, about 20 degrees), and how long it takes to ease in. */
const LEVEL_RATE = 0.35, EASE_IN = 1;
/** Close enough to upright to stop (about one degree). */
const LEVEL_DONE = 0.02;
/** With the nose this near straight up or down, "upright" has no clear meaning. */
const MIN_HORIZON = 0.4;
const up = new THREE.Vector3(), inverse = new THREE.Quaternion();

/** The roll that would bring the ship upright (radians, positive = roll left), or 0.
 * @param {THREE.Quaternion} quaternion */
export function bankAngle(quaternion) {
  up.set(0, 1, 0).applyQuaternion(inverse.copy(quaternion).invert());
  return Math.hypot(up.x, up.y) < MIN_HORIZON ? 0 : Math.atan2(-up.x, up.y);
}

/** Brings a resting ship slowly upright in VR, by rolling about its nose, so the aim does
 * not move. Any touch of the controls cancels it and restarts the wait. It asks for roll
 * through the ordinary flight input, so online play and run recordings need nothing new. */
export default class VrAutoLevel {
  constructor() { this.idle = 0; }

  reset() { this.idle = 0; }

  /** @param {number} delta real seconds since the last frame
   * @param {{ quaternion: THREE.Quaternion, busy: boolean, enabled: boolean }} state
   * @returns {number} roll rate to ask for (radians/second, positive = left) */
  update(delta, { quaternion, busy, enabled }) {
    if (busy || !enabled) { this.idle = 0; return 0; }
    this.idle += Math.min(Math.max(delta, 0), 0.1);
    if (this.idle < LEVEL_DELAY) return 0;
    const angle = bankAngle(quaternion);
    if (Math.abs(angle) < LEVEL_DONE) return 0;
    const ease = Math.min(1, (this.idle - LEVEL_DELAY) / EASE_IN);
    return Math.sign(angle) * Math.min(LEVEL_RATE, Math.abs(angle)) * ease;
  }
}
