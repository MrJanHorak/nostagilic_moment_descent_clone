/** @typedef {import('three').Object3D} Object3D @typedef {import('three').Vector3} Vector3 @typedef {import('three').Quaternion} Quaternion */

/** Headsets refresh at 72–120 Hz while the simulation steps at 60 Hz. Drawing moving
 * things at their latest step pose makes them (and, for the player's own ship, the
 * whole world) judder, which is uncomfortable in VR. This draws each tracked object
 * between its last two step poses instead (one step of visual delay), then puts the
 * simulated poses back before anything else reads them.
 *
 * Turns made between steps (mouse look, a VR snap turn) are drawn at once, on top of the blend.
 *
 * Presentation only: `restore()` always returns the exact simulated transforms, so
 * recorded runs, collision and the server never see a blended pose. */
export default class PoseSmoother {
  /** @param {Object3D | (() => Iterable<Object3D | null | undefined>)} targets
   * one object, or a function listing the objects that move this step
   * @param {{ snapDistance?: number }} [options] */
  constructor(targets, { snapDistance = 4 } = {}) {
    this.targets = typeof targets === 'function' ? targets : () => [targets];
    /** A jump longer than this between steps (respawn, restart, a reused shot) is drawn as a cut. */
    this.snapDistance = snapDistance;
    /** @type {Map<Object3D, { position: Vector3, quaternion: Quaternion, stepped: Quaternion, seen: number }>} */
    this.previous = new Map();
    /** @type {{ object: Object3D, position: Vector3, quaternion: Quaternion }[]} */
    this.applied = [];
    this.step = 0;
    /** Whether `afterStep` is being called. */ this.stepsEnd = false;
  }

  /** Forget every earlier step (new session, entering VR). */
  reset() { this.restore(); this.previous.clear(); }

  /** Call right before each simulation step: the poses about to be replaced. */
  beforeStep() {
    this.step++;
    for (const object of this.targets()) {
      if (!object) continue;
      const entry = this.previous.get(object);
      if (entry) { entry.position.copy(object.position); entry.quaternion.copy(object.quaternion); entry.stepped.copy(object.quaternion); entry.seen = this.step; }
      else this.previous.set(object, { position: object.position.clone(), quaternion: object.quaternion.clone(), stepped: object.quaternion.clone(), seen: this.step });
    }
    // Objects that stopped moving (destroyed robots, finished shots) are dropped.
    for (const [object, entry] of this.previous) if (entry.seen < this.step - 1) this.previous.delete(object);
  }

  /** Call right after each simulation step: how it left things turned. */
  afterStep() {
    this.stepsEnd = true;
    for (const object of this.targets()) if (object) this.previous.get(object)?.stepped.copy(object.quaternion);
  }

  /** Pose every tracked object `alpha` (0..1) of the way from its previous step to the latest.
   * @param {number} alpha */
  apply(alpha) {
    this.restore();
    const t = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
    for (const object of this.targets()) {
      const from = object && this.previous.get(object);
      // Only objects seen in the last step: one created since has no earlier pose.
      if (!object || !from || from.seen !== this.step) continue;
      if (from.position.distanceTo(object.position) > this.snapDistance) continue;
      const simulated = { object, position: object.position.clone(), quaternion: object.quaternion.clone() };
      this.applied.push(simulated);
      // Blend toward the saved copies: slerpQuaternions copies its first argument into
      // the target before reading the second, so the target must not be an argument.
      object.position.lerpVectors(from.position, simulated.position, t);
      if (!this.stepsEnd || from.stepped.equals(simulated.quaternion)) object.quaternion.slerpQuaternions(from.quaternion, simulated.quaternion, t);
      else {
        const turned = from.stepped.clone().invert().multiply(simulated.quaternion);
        object.quaternion.slerpQuaternions(from.quaternion, from.stepped, t).multiply(turned);
      }
    }
  }

  /** Put the simulated poses back. Safe to call when nothing was applied. */
  restore() {
    for (const { object, position, quaternion } of this.applied) { object.position.copy(position); object.quaternion.copy(quaternion); }
    this.applied.length = 0;
  }
}
