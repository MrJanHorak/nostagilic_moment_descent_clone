import * as THREE from 'three';

/** Headsets refresh at 72–120 Hz while the simulation steps at 60 Hz. Drawing the
 * ship's latest step pose makes the whole world judder, which is uncomfortable in VR.
 * This draws the ship between its last two step poses instead (one step of visual
 * delay), then puts the simulated pose back before anything else reads it.
 *
 * Presentation only: `restore()` always returns the exact simulated transform, so
 * recorded runs, collision and the server never see a blended pose. */
export default class PoseSmoother {
  /** @param {THREE.Object3D} target @param {{ snapDistance?: number }} [options] */
  constructor(target, { snapDistance = 2 } = {}) {
    this.target = target;
    /** A jump longer than this between steps (respawn, restart) is drawn as a cut. */
    this.snapDistance = snapDistance;
    this.previousPosition = new THREE.Vector3(); this.previousQuaternion = new THREE.Quaternion();
    this.simPosition = new THREE.Vector3(); this.simQuaternion = new THREE.Quaternion();
    this.hasPrevious = false; this.applied = false;
  }

  /** Forget the last step (new session, entering VR). */
  reset() { this.hasPrevious = false; }

  /** Call right before each simulation step: the pose about to be replaced. */
  beforeStep() {
    this.previousPosition.copy(this.target.position); this.previousQuaternion.copy(this.target.quaternion);
    this.hasPrevious = true;
  }

  /** Pose the target `alpha` (0..1) of the way from the previous step to the latest one.
   * @param {number} alpha */
  apply(alpha) {
    if (this.applied) this.restore();
    this.simPosition.copy(this.target.position); this.simQuaternion.copy(this.target.quaternion);
    this.applied = true;
    if (!this.hasPrevious || this.previousPosition.distanceTo(this.simPosition) > this.snapDistance) return;
    const t = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
    this.target.position.lerpVectors(this.previousPosition, this.simPosition, t);
    this.target.quaternion.slerpQuaternions(this.previousQuaternion, this.simQuaternion, t);
  }

  /** Put the simulated pose back. Safe to call when nothing was applied. */
  restore() {
    if (!this.applied) return;
    this.target.position.copy(this.simPosition); this.target.quaternion.copy(this.simQuaternion);
    this.applied = false;
  }
}
