import * as THREE from 'three';

/** VR comfort vignette and hit cue.
 *
 * Seeing the world turn while your body sits still is the main cause of VR sickness
 * in free flight. While the ship turns fast, a soft dark ring closes in from the edge
 * of view (the brain reads less of the motion there). The same ring flashes red when
 * the ship is hit, because the desktop's HTML hit flash cannot be seen in a headset.
 *
 * The ring is fixed to the head (a child of the cockpit camera), drawn over everything. */

/** How far the ring closes at full strength for each comfort level (0 = never). */
export const COMFORT_STRENGTH = Object.freeze({ off: 0, gentle: 0.55, strong: 0.9 });
/** Turning slower than this (radians/second) never darkens the view; full effect by TURN_FULL. */
const TURN_START = 0.5, TURN_FULL = 2.2;
/** Rolling is harder on the stomach than turning, so it counts this many times over. */
const ROLL_WEIGHT = 2.5;
/** Closing is quick, opening slower, so the ring does not flicker on stick corrections. */
const CLOSE_RATE = 6, OPEN_RATE = 2.5;
const HIT_FADE_S = 0.45;

/** Target vignette amount (0..1) for a turn rate and comfort level.
 * @param {number} turnRate radians per second @param {'off' | 'gentle' | 'strong'} level */
export function vignetteTarget(turnRate, level) {
  const amount = THREE.MathUtils.clamp((turnRate - TURN_START) / (TURN_FULL - TURN_START), 0, 1);
  return amount * COMFORT_STRENGTH[level];
}

const turn = new THREE.Quaternion(), axis = new THREE.Vector3();
/** How fast the view turned between two poses (radians/second), with roll weighted up.
 * @param {THREE.Quaternion} from @param {THREE.Quaternion} to @param {number} dt seconds */
export function discomfortRate(from, to, dt) {
  if (!(dt > 0)) return 0;
  turn.copy(from).invert().multiply(to);
  axis.set(turn.x, turn.y, turn.z * ROLL_WEIGHT);
  const sine = Math.hypot(turn.x, turn.y, turn.z);
  return sine < 1e-6 ? 0 : 2 * Math.atan2(sine, Math.abs(turn.w)) * axis.length() / sine / dt;
}

/** A radial gradient: clear centre, black rim. Its size sets how far the ring closes. */
function ringTexture() {
  const size = 256;
  const canvas = typeof globalThis.document?.createElement === 'function' ? globalThis.document.createElement('canvas') : null;
  const ctx = canvas?.getContext?.('2d');
  if (!canvas || !ctx) return null;
  canvas.width = canvas.height = size;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.5);
  gradient.addColorStop(0, 'rgba(255,255,255,0)'); gradient.addColorStop(0.55, 'rgba(255,255,255,0.75)'); gradient.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export default class VrComfort {
  constructor() {
    this.material = new THREE.MeshBasicMaterial({ color: 0x000000, map: ringTexture(), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
    // Large enough that, unscaled, the clear centre already covers a headset's view.
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.name = 'vrVignette'; this.mesh.position.z = -0.3; this.mesh.renderOrder = 25; this.mesh.visible = false;
    // The gradient is fully dark at its rim; a dark sleeve continues it to the edge of any view.
    this.sleeveMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
    const sleeve = new THREE.Mesh(new THREE.RingGeometry(0.499, 12, 64), this.sleeveMaterial);
    sleeve.renderOrder = 25; this.mesh.add(sleeve);
    this.amount = 0; this.hit = 0; this.lastHealth = Infinity;
    this.lastQuaternion = new THREE.Quaternion(); this.hasLast = false;
  }

  reset() { this.amount = 0; this.hit = 0; this.lastHealth = Infinity; this.hasLast = false; this.apply(); }

  /** The view was turned in one step, which is not motion: do not count it. */
  jump() { this.hasLast = false; }

  /** @param {number} delta real seconds since the last frame
   * @param {{ quaternion: THREE.Quaternion, health: number, level: 'off' | 'gentle' | 'strong', flying: boolean, flashes: boolean }} state */
  update(delta, { quaternion, health, level, flying, flashes }) {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const rate = this.hasLast ? discomfortRate(this.lastQuaternion, quaternion, dt) : 0;
    this.lastQuaternion.copy(quaternion); this.hasLast = true;
    const target = flying ? vignetteTarget(rate, level) : 0;
    const speed = target > this.amount ? CLOSE_RATE : OPEN_RATE;
    this.amount += (target - this.amount) * Math.min(1, speed * dt);
    // A hit: a short red pulse (steady and dimmer with flashing hit cues turned off).
    if (health < this.lastHealth && flying) this.hit = flashes ? 1 : 0.5;
    this.lastHealth = health;
    this.hit = Math.max(0, this.hit - dt / HIT_FADE_S);
    this.apply();
  }

  /** @private */
  apply() {
    const close = Math.max(this.amount, this.hit * 0.6);
    this.mesh.visible = close > 0.01;
    // Wide when weak (the dark rim sits outside the view), narrow when strong.
    this.mesh.scale.setScalar(THREE.MathUtils.lerp(2.4, 0.75, close));
    this.material.opacity = this.sleeveMaterial.opacity = Math.min(1, close * 1.6);
    this.material.color.setRGB(this.hit * 0.75, 0, 0); this.sleeveMaterial.color.copy(this.material.color);
  }
}
