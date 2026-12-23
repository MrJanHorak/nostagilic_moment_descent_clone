/** Where sounds are in the mine: each placed sound gets its own direction, fades with
 * distance and is muffled by rock between it and the pilot. Presentation only: it reads
 * positions and never touches the simulation, so recorded runs are unaffected.
 *
 * @typedef {{ x: number, y: number, z: number }} Point
 * @typedef {{ panner: PannerNode, filter: BiquadFilterNode, wall: GainNode, at: Point, moving: boolean, level: number, stop: () => void }} Voice */

/** World units at which a sound has its full level, and beyond which it is not played. */
export const FULL_LEVEL = 5, HEARING_RANGE = 70;
/** Placed sounds at once. Each headphone-panned voice costs processor time, and a Quest has little to spare. */
export const MAX_VOICES = 20, LOW_POWER_VOICES = 12;
const CLEAR_HZ = 20000, MUFFLED_HZ = 600, MUFFLED_LEVEL = 0.5;
/** Rock checks are spread out: a wall does not appear between two frames. */
const CHECK_MS = 120, GLIDE = 0.05;

/** The browser's inverse distance curve, for choosing which voices matter. @param {number} distance */
export const loudness = distance => FULL_LEVEL / Math.max(FULL_LEVEL, distance);

/** @param {any} param @param {number} value @param {number} now */
function glide(param, value, now) {
  if (param?.setTargetAtTime) param.setTargetAtTime(value, now, GLIDE); else if (param) param.value = value;
}

export default class SoundField {
  /** @param {AudioContext} context @param {AudioNode} output */
  constructor(context, output) {
    this.context = context; this.output = output;
    /** `HRTF` for headphones and headsets, `equalpower` for loudspeakers. @type {PanningModelType} */ this.model = 'HRTF';
    /** @type {Set<Voice>} */ this.voices = new Set();
    /** @type {Point} */ this.ear = { x: 0, y: 0, z: 0 };
    /** Whether rock lies between two points. @type {(from: Point, to: Point) => boolean} */ this.blocked = () => false;
    this.limit = MAX_VOICES; this.checkedAt = -Infinity;
  }

  /** Some test and old-browser contexts cannot place sounds: those play as before. */
  get available() { return typeof this.context.createPanner === 'function' && typeof this.context.createBiquadFilter === 'function'; }

  /** @param {Point} at */
  distance(at) { return Math.hypot(at.x - this.ear.x, at.y - this.ear.y, at.z - this.ear.z); }

  /** Route `input` through a place in the mine. Null when it is out of earshot, or when all
   * voices are busy with louder ones. `moving` keeps following `at` as it changes.
   * @param {AudioNode} input @param {Point} at @param {{ level?: number, moving?: boolean, stop: () => void }} options @returns {Voice | null} */
  place(input, at, { level = 1, moving = false, stop }) {
    const distance = this.distance(at);
    if (distance > HEARING_RANGE) return null;
    while (this.voices.size >= this.limit) {
      let quietest = null, least = level * loudness(distance);
      for (const voice of this.voices) { const heard = voice.level * loudness(this.distance(voice.at)); if (heard < least) { quietest = voice; least = heard; } }
      if (!quietest) return null;
      quietest.stop(); this.release(quietest);
    }
    const panner = this.context.createPanner(), filter = this.context.createBiquadFilter(), wall = this.context.createGain();
    panner.panningModel = this.model; panner.distanceModel = 'inverse';
    panner.refDistance = FULL_LEVEL; panner.maxDistance = HEARING_RANGE; panner.rolloffFactor = 1;
    const muffled = this.blocked(at, this.ear);
    // Quieter as well as duller. No resonance: the default one would boost what gets through.
    filter.type = 'lowpass'; if (filter.Q) filter.Q.value = -3;
    filter.frequency.value = muffled ? MUFFLED_HZ : CLEAR_HZ; wall.gain.value = muffled ? MUFFLED_LEVEL : 1;
    const voice = { panner, filter, wall, at: moving ? at : { x: at.x, y: at.y, z: at.z }, moving, level, stop };
    this.move(voice, false);
    input.connect(filter); filter.connect(wall); wall.connect(panner); panner.connect(this.output);
    this.voices.add(voice);
    return voice;
  }

  /** @param {Voice} voice */
  release(voice) { if (this.voices.delete(voice)) { voice.filter.disconnect?.(); voice.wall.disconnect?.(); voice.panner.disconnect?.(); } }

  /** @param {Voice} voice @param {boolean} smooth */
  move({ panner, at }, smooth) {
    if (!panner.positionX) { /** @type {any} */ (panner).setPosition?.(at.x, at.y, at.z); return; }
    for (const [param, value] of /** @type {const} */ ([[panner.positionX, at.x], [panner.positionY, at.y], [panner.positionZ, at.z]])) {
      if (smooth) glide(param, value, this.context.currentTime); else param.value = value;
    }
  }

  /** Once per frame, with where the pilot's head is and faces.
   * @param {Point} position @param {Point} forward @param {Point} up @param {number} now real ms */
  update(position, forward, up, now) {
    this.ear = { x: position.x, y: position.y, z: position.z };
    const { listener, currentTime } = this.context, values = [position.x, position.y, position.z, forward.x, forward.y, forward.z, up.x, up.y, up.z];
    if (!values.every(Number.isFinite)) return;
    if (listener.positionX) {
      [listener.positionX, listener.positionY, listener.positionZ, listener.forwardX, listener.forwardY, listener.forwardZ, listener.upX, listener.upY, listener.upZ]
        .forEach((param, index) => { param.value = values[index]; });
    } else { // Firefox and older Safari.
      /** @type {any} */ (listener).setPosition?.(...values.slice(0, 3)); /** @type {any} */ (listener).setOrientation?.(...values.slice(3));
    }
    const check = now - this.checkedAt >= CHECK_MS; if (check) this.checkedAt = now;
    for (const voice of this.voices) {
      if (voice.moving) this.move(voice, true);
      if (!check) continue;
      const muffled = this.blocked(voice.at, this.ear);
      glide(voice.filter.frequency, muffled ? MUFFLED_HZ : CLEAR_HZ, currentTime); glide(voice.wall.gain, muffled ? MUFFLED_LEVEL : 1, currentTime);
    }
  }
}
