import * as THREE from 'three';
import { PLAYER_RADIUS } from '../core/levels/document/LevelContent.js';
import { buildHull } from './meshBuilders/HullMeshBuilder.js';
import disposeObject from '../utils/disposeObject.js';

/** Keys report booleans; controllers report analog amounts. Turning may exceed 1 so a
 * full stick can turn faster than a key; thrust never exceeds full.
 * @param {boolean | number | undefined} value @param {number} [max] */
function amount(value, max = 1) {
  if (typeof value === 'boolean') return value ? 1 : 0;
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0;
}
const MAX_TURN_RATE = 3;

/** Fusion boost: a tank filled by fusion cells and burned while the boost key is held.
 * Burning pushes the ship forward hard and lifts its speed limit; afterwards the extra
 * speed bleeds off over about a second instead of stopping dead. */
export const BOOST = Object.freeze({
  capacity: 100,
  /** A full tank burns for four seconds. */
  drainPerSecond: 25,
  speed: 1.8,
  acceleration: 3,
  /** Every ship starts a mission with a little fuel, enough to try it. */
  startFuel: 25,
  /** Fraction of the extra speed kept per 1/60 s once the burn stops. */
  bleed: 0.94,
});

class Spaceship {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'playerRoot';
    this.model = new THREE.Group();
    this.model.name = 'externalShipModel';
    this.model.visible = false;
    this.viewEffects = new THREE.Group();
    this.viewEffects.name = 'viewEffects';
    this.group.add(this.model, this.viewEffects);
    this.createModel();

    this.velocity = new THREE.Vector3(); // Add velocity for drift
    this.acceleration = 8; // Lowered for better control
    this.damping = 0.96; // Slightly more friction
    this.maxSpeed = 6; // Cap the max speed
    /** Hangar ship (single player): top speed, acceleration and turn rate multipliers. */
    this.hangarSpeed = 1;
    this.hangarAcceleration = 1;
    this.hangarTurn = 1;
    /** The hull drawn in the external view ('stock' is the original model). */
    this.hullId = 'stock';

    this.rotationSpeed = 1.5; // Radians/second for keyboard rotation
    this.radius = PLAYER_RADIUS;
    /** Fusion boost fuel, 0..BOOST.capacity, and whether it burned on the last step. @type {number} */
    this.boostFuel = BOOST.startFuel;
    this.boosting = false;
    this.flaring = false;
  }

  createModel() {
    // === Main Body ===
    const bodyGeometry = new THREE.BoxGeometry(0.6, 0.25, 1);
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x4d6d80,
      roughness: 0.3,
      metalness: 0.8,
    });
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    this.model.add(body);

    // === Cockpit Dome ===
    const cockpitGeometry = new THREE.SphereGeometry(
      0.25,
      32,
      32,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2
    );
    const cockpitMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x44ccff,
      transparent: true,
      opacity: 0.75,
      roughness: 0,
      metalness: 0.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const cockpit = new THREE.Mesh(cockpitGeometry, cockpitMaterial);
    cockpit.position.set(0, 0.2, -0.25);
    cockpit.rotation.x = Math.PI;
    this.model.add(cockpit);

    // === Red Nose Cone ===
    const noseGeometry = new THREE.ConeGeometry(0.18, 0.4, 24);
    const noseMaterial = new THREE.MeshStandardMaterial({
      color: 0xd78134,
      roughness: 0.2,
      metalness: 0.6,
    });
    const nose = new THREE.Mesh(noseGeometry, noseMaterial);
    nose.position.z = -0.75;
    nose.rotation.x = Math.PI / 2;
    this.model.add(nose);

    // === Wings (Flatter, Sleeker) ===
    const wingGeometry = new THREE.BoxGeometry(1.2, 0.05, 0.3);
    const wingMaterial = new THREE.MeshStandardMaterial({
      color: 0x293f50,
      metalness: 0.6,
      roughness: 0.3,
    });
    const wings = new THREE.Mesh(wingGeometry, wingMaterial);
    wings.position.set(0, -0.05, 0.25);
    this.model.add(wings);

    // === Engine Glow ===
    const engineGlowGeometry = new THREE.CylinderGeometry(0.08, 0.12, 0.12, 20);
    const engineMaterial = new THREE.MeshStandardMaterial({
      color: 0x00ffff,
      emissive: 0x00ddee,
      emissiveIntensity: 2,
      transparent: true,
      opacity: 0.9,
    });
    const engine = new THREE.Mesh(engineGlowGeometry, engineMaterial);
    engine.position.z = 0.6;
    engine.rotation.x = Math.PI / 2;
    this.model.add(engine);

    // === Side Thrusters (Rounder, Stylized) ===
    const thrusterGeometry = new THREE.CylinderGeometry(0.04, 0.06, 0.12, 16);
    const thrusterMaterial = new THREE.MeshStandardMaterial({
      color: 0x00aaff,
      transparent: true,
      opacity: 0.6,
    });

    const leftThruster = new THREE.Mesh(thrusterGeometry, thrusterMaterial);
    leftThruster.position.set(-0.35, 0, 0.3);
    leftThruster.rotation.x = Math.PI / 2;
    this.model.add(leftThruster);

    const rightThruster = new THREE.Mesh(thrusterGeometry, thrusterMaterial);
    rightThruster.position.set(0.35, 0, 0.3);
    rightThruster.rotation.x = Math.PI / 2;
    this.model.add(rightThruster);
  }

  /** Draw a hangar ship in the external view: its hull, paint and size. The painted
   * body stays the model's first child (online play recolours it). The wall-collision
   * radius never changes.
   * @param {import('../core/ShipCatalog.js').HullId} hullId @param {Partial<import('../core/ShipCatalog.js').Look>} [look] @param {number} [size] */
  setHull(hullId, look = {}, size = 1) {
    const hull = buildHull(hullId, look);
    for (const child of [...this.model.children]) disposeObject(child);
    this.model.add(...hull.children);
    this.model.scale.setScalar(size);
    this.hullId = hullId;
    this.flaring = false;
  }

  // Mount the first-person camera once; the root is the only gameplay pose.
  /** @param {THREE.Camera} camera */
  attachCamera(camera) {
    const scene = camera.parent;
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    this.viewEffects.add(camera);
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    scene?.add(this.group);
  }

  reset() {
    this.group.position.set(0, 0, 5);
    this.group.quaternion.identity();
    this.velocity.set(0, 0, 0);
    this.viewEffects.position.set(0, 0, 0);
    this.boostFuel = BOOST.startFuel;
    this.boosting = false;
  }

  /** Add fusion fuel (a cell, an emergency charge); returns how much went in. @param {number} amount */
  addBoostFuel(amount) {
    const before = this.boostFuel;
    this.boostFuel = Math.min(BOOST.capacity, this.boostFuel + Math.max(0, amount));
    return this.boostFuel - before;
  }

  // Ordered, intrinsic yaw -> pitch -> roll. No world-up constraint.
  /** @param {number} [yaw] @param {number} [pitch] @param {number} [roll] */
  rotate(yaw = 0, pitch = 0, roll = 0) {
    this.group.rotateY(yaw);
    this.group.rotateX(pitch);
    this.group.rotateZ(roll);
    this.group.quaternion.normalize();
  }

  // Integrate world velocity; Game resolves collision before committing position.
  /** @param {number} delta @param {import('../contracts.js').FlightInput} [input]
   * @param {number} [speedMultiplier]
   */
  update(delta, input = {}, speedMultiplier = 1) {
    this.rotate(
      (amount(input.yawLeft, MAX_TURN_RATE) - amount(input.yawRight, MAX_TURN_RATE)) * this.rotationSpeed * this.hangarTurn * delta,
      (amount(input.pitchUp, MAX_TURN_RATE) - amount(input.pitchDown, MAX_TURN_RATE)) * this.rotationSpeed * this.hangarTurn * delta,
      (amount(input.rollLeft, MAX_TURN_RATE) - amount(input.rollRight, MAX_TURN_RATE)) * this.rotationSpeed * this.hangarTurn * delta
    );
    // Fusion boost: burns while held and fuel lasts, and always thrusts forward.
    this.boosting = !!input.boost && this.boostFuel > 0;
    if (this.boosting) this.boostFuel = Math.max(0, this.boostFuel - BOOST.drainPerSecond * delta);
    const thrust = new THREE.Vector3(
      amount(input.right) - amount(input.left),
      amount(input.up) - amount(input.down),
      this.boosting ? -1 : amount(input.backward) - amount(input.forward)
    );
    if (thrust.lengthSq() > 0) {
      // Diagonal keys never exceed full thrust; a partly deflected stick gives partial thrust.
      if (thrust.lengthSq() > 1) thrust.normalize();
      thrust.applyQuaternion(this.group.quaternion);
      this.velocity.addScaledVector(thrust, this.acceleration * speedMultiplier * this.hangarAcceleration * (this.boosting ? BOOST.acceleration : 1) * delta);
    } else this.velocity.multiplyScalar(Math.pow(this.damping, delta * 60));
    const limit = this.maxSpeed * speedMultiplier * this.hangarSpeed, speed = this.velocity.length();
    if (this.boosting) this.velocity.clampLength(0, limit * BOOST.speed);
    else if (speed > limit) this.velocity.setLength(Math.max(limit, speed * Math.pow(BOOST.bleed, delta * 60)));
    this.showBoostFlame();
  }

  /** Engines flare in the external view while the boost burns. */
  showBoostFlame() {
    if (this.flaring === this.boosting) return;
    this.flaring = this.boosting;
    for (const child of this.model.children) if (child.name === 'engine') child.scale.set(this.boosting ? 1.5 : 1, this.boosting ? 2.6 : 1, this.boosting ? 1.5 : 1);
  }
}

export default Spaceship;
