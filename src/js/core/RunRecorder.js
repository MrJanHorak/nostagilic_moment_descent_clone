/** Records a single-player run as replayable input, so the game server can fly the
 * same run headless and check the claimed time (see net/RunVerification.js).
 *
 * The simulation is deterministic for a seed and a sequence of per-step inputs. What
 * the player does reaches it through three channels, and each is captured:
 *  - held flight input, read once per fixed 60 Hz step (`step`);
 *  - the ship's orientation at the start of a step, which mouse look changes between
 *    steps. It is stored only on steps where it differs from where the previous step
 *    left it, so keyboard and controller turning cost nothing;
 *  - one-shot actions between steps: fire, relay/interact and weapon selection
 *    (`event`). Fire also stores the orientation at the moment of the shot.
 *
 * Quaternions are stored as plain JSON numbers, which round-trip exactly.
 * Presentation-free and storage-free: Game owns one recorder per session. */

export const REPLAY_FORMAT = 1;
/** Above this many steps (about 2 hours) recording stops: the server would reject it anyway. */
export const MAX_REPLAY_STEPS = 60 * 60 * 120;

const FLIGHT_KEYS = /** @type {const} */ (['forward', 'backward', 'left', 'right', 'up', 'down', 'boost', 'yawLeft', 'yawRight', 'pitchUp', 'pitchDown', 'rollLeft', 'rollRight']);

/** @typedef {[number, number, number, number]} Quat */
/** @typedef {'fire' | 'interact' | 'weapon' | 'cycle'} ReplayEventKind */
/** @typedef {{format: number, missionId: string, seed: number, difficulty: string, ship: string, daily: string | null,
 *   inputs: (number | number[])[][], looks: Record<string, Quat>, events: [number, ReplayEventKind, (string | number | null)?, Quat?][], steps: number,
 *   claim?: {timeMs: number, score: number, completed: boolean}}} Replay */

/** Flight input as a compact value: a bitmask when every axis is on/off (keyboard),
 * otherwise the 13 amounts in order (controller).
 * @param {Partial<Record<string, boolean | number>> | null | undefined} input @returns {number | number[]} */
export function encodeInput(input) {
  if (!input) return 0;
  let mask = 0, analog = false;
  FLIGHT_KEYS.forEach((key, bit) => {
    const value = input[key];
    if (typeof value === 'number' && value !== 0 && value !== 1) analog = true;
    if (value) mask |= 1 << bit;
  });
  return analog ? FLIGHT_KEYS.map(key => Number(input[key] ?? 0)) : mask;
}

/** @param {number | number[]} code @returns {Record<string, boolean | number>} */
export function decodeInput(code) {
  /** @type {Record<string, boolean | number>} */ const input = {};
  FLIGHT_KEYS.forEach((key, bit) => { input[key] = Array.isArray(code) ? code[bit] : (code & (1 << bit)) !== 0; });
  return input;
}

/** @param {{x: number, y: number, z: number, w: number}} q @returns {Quat} */
const quat = q => [q.x, q.y, q.z, q.w];
/** @param {Quat | null} a @param {Quat} b */
const sameQuat = (a, b) => !!a && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

export default class RunRecorder {
  /** @param {{missionId: string, seed: number, difficulty: string, ship: string, daily?: string | null}} header */
  constructor({ missionId, seed, difficulty, ship, daily = null }) {
    /** @type {Replay} */
    this.replay = { format: REPLAY_FORMAT, missionId, seed, difficulty, ship, daily, inputs: [], looks: {}, events: [], steps: 0 };
    /** Orientation the previous step ended on. @type {Quat | null} */ this.lastEnd = null;
    /** Last run-length entry, for appending. @type {(number | number[])[] | null} */ this.lastRun = null;
    this.lastCode = /** @type {number | number[] | null} */ (null);
    this.overflow = false;
  }

  /** Before a step's movement: note the orientation mouse look left the ship in.
   * @param {{x: number, y: number, z: number, w: number}} orientation */
  beginStep(orientation) {
    if (this.overflow) return;
    const start = quat(orientation);
    if (!sameQuat(this.lastEnd, start)) this.replay.looks[this.replay.steps] = start;
  }

  /** After a step's movement: the held input it used and where it left the ship.
   * @param {Partial<Record<string, boolean | number>> | null | undefined} input @param {{x: number, y: number, z: number, w: number}} orientation */
  endStep(input, orientation) {
    if (this.overflow) return;
    if (this.replay.steps >= MAX_REPLAY_STEPS) { this.overflow = true; return; }
    const code = encodeInput(input);
    if (this.lastRun && JSON.stringify(code) === JSON.stringify(this.lastCode)) this.lastRun[0] = /** @type {number} */ (this.lastRun[0]) + 1;
    else { this.lastRun = [1, code]; this.lastCode = code; this.replay.inputs.push(this.lastRun); }
    this.replay.steps++;
    this.lastEnd = quat(orientation);
  }

  /** A one-shot action between steps; it takes effect before the next step.
   * @param {ReplayEventKind} kind @param {string | number | null} [arg] @param {{x: number, y: number, z: number, w: number}} [orientation] */
  event(kind, arg = null, orientation) {
    if (this.overflow) return;
    /** @type {[number, ReplayEventKind, (string | number | null)?, Quat?]} */
    const entry = [this.replay.steps, kind];
    if (arg !== null || orientation) entry.push(arg);
    if (orientation) entry.push(quat(orientation));
    this.replay.events.push(entry);
  }

  /** The finished replay with the client's claim attached, or null if it overflowed.
   * @param {{timeMs: number, score: number, completed: boolean}} claim @returns {Replay | null} */
  finish(claim) {
    return this.overflow ? null : { ...this.replay, claim };
  }
}
