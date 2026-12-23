// VR controller support. WebXR exposes each hand as an `xr-standard` gamepad:
// buttons 0 trigger, 1 grip, 3 stick click, 4 A/X, 5 B/Y; axes 2/3 the thumbstick.
// Pure and testable: snapshots of both hands become analog flight values and
// edge-triggered actions, the same shape the standard gamepad path produces.
import { applyDeadzone, neutralFlight } from '../core/GamepadInput.js';

/** @typedef {import('../core/GamepadInput.js').AnalogFlight} AnalogFlight */
/** @typedef {{ axes: readonly number[], buttons: readonly ({ pressed: boolean, value: number } | undefined)[] }} XrPad */
/** @typedef {{ handedness: string, gamepad?: XrPad | null }} XrHand */
/** @typedef {'fire' | 'interact' | 'weaponNext' | 'headlights' | 'pause' | 'map'} XrAction */

export const XR_BUTTONS = Object.freeze({ trigger: 0, grip: 1, stick: 3, lower: 4, upper: 5 });
/** One-shot actions by hand and button. Flight (sticks, triggers, grips) is analog. */
/** @type {Readonly<Record<'left' | 'right', Readonly<Record<number, XrAction>>>>} */
export const XR_ACTIONS = Object.freeze({
  right: Object.freeze({ [XR_BUTTONS.trigger]: 'fire', [XR_BUTTONS.lower]: 'interact', [XR_BUTTONS.upper]: 'weaponNext', [XR_BUTTONS.stick]: 'map' }),
  left: Object.freeze({ [XR_BUTTONS.lower]: 'headlights', [XR_BUTTONS.upper]: 'pause' }),
});

/** Player-facing reference, in display order (Quest Touch names; other controllers match by position). */
export const XR_LAYOUT = Object.freeze([
  ['Left stick', 'Thrust forward/back, slide left/right'],
  ['Left trigger · left grip', 'Slide up · slide down'],
  ['Left stick click (hold)', 'Fusion boost'],
  ['Right stick', 'Turn and pitch'],
  ['Right grip + right stick ← →', 'Roll'],
  ['Right stick click', '3D map on / off; while paused, a large one to turn and zoom'],
  ['Right trigger', 'Fire'],
  ['A · B', 'Activate relay · next weapon'],
  ['X · Y', 'Headlights · pause / resume'],
  ['In VR menus', 'Either stick ↑ ↓ to choose · trigger or A to select · B back · Y to resume'],
]);

/** Real ms. Kept out of the parameter default: there, the production build's minifier breaks
 * chained `?.` (scripts/check-bundle.mjs catches that). */
const realTime = () => globalThis.performance?.now?.() ?? Date.now();

const REPEAT_AFTER = 500, REPEAT_EVERY = 140, SNAP_REPEAT = 450; // ms
const TRIGGER_THRESHOLD = 0.5;
/** One snap turn, radians. */
export const XR_SNAP_ANGLE = Math.PI / 6;
/** Full stick deflection turns this much faster than a held key, as on a gamepad. */
export const XR_TURN_SCALE = 1.5;
/** Share of the full roll rate for each VR roll setting. */
export const XR_ROLL_SCALE = Object.freeze({ slow: 0.35, normal: 1, off: 0 });

/** @param {XrPad | null | undefined} pad @param {number} index */
function value(pad, index) {
  const button = pad?.buttons[index];
  if (!button) return 0;
  // Analog triggers and grips report travel; trust it over the pressed flag.
  const amount = Number.isFinite(button.value) ? Math.min(1, Math.max(0, button.value)) : 0;
  return amount > 0 ? amount : button.pressed ? 1 : 0;
}

/** Triggers and grips count as pressed past half travel; other buttons use their state.
 * @param {XrPad | null | undefined} pad @param {number} index */
export function pressed(pad, index) {
  return index === XR_BUTTONS.trigger || index === XR_BUTTONS.grip ? value(pad, index) >= TRIGGER_THRESHOLD : !!pad?.buttons[index]?.pressed;
}

/** The thumbstick: xr-standard puts it on axes 2/3; some runtimes report it on 0/1 only.
 * @param {XrPad | null | undefined} pad */
export function stick(pad) {
  if (!pad) return { x: 0, y: 0 };
  const [x, y] = pad.axes.length >= 4 ? [pad.axes[2], pad.axes[3]] : [pad.axes[0], pad.axes[1]];
  return applyDeadzone(x ?? 0, y ?? 0);
}

/** @param {readonly XrHand[]} hands */
export function handPads(hands) {
  /** @type {{ left: XrPad | null, right: XrPad | null }} */
  const pads = { left: null, right: null };
  for (const hand of hands) if ((hand.handedness === 'left' || hand.handedness === 'right') && hand.gamepad) pads[hand.handedness] = hand.gamepad;
  return pads;
}

/** Both hands to flight values (0..1 per direction, turns up to XR_TURN_SCALE × sensitivity).
 * @param {readonly XrHand[]} hands @param {{ invertY?: boolean, sensitivity?: number, roll?: 'slow' | 'normal' | 'off', snap?: boolean }} [options] `snap`: XrSnapTurn does the sideways turning @returns {AnalogFlight} */
export function readXrFlight(hands, options = {}) {
  const { left, right } = handPads(hands);
  const flight = neutralFlight();
  const move = stick(left), look = stick(right);
  flight.forward = Math.max(0, -move.y); flight.backward = Math.max(0, move.y);
  flight.left = Math.max(0, -move.x); flight.right = Math.max(0, move.x);
  flight.up = value(left, XR_BUTTONS.trigger); flight.down = value(left, XR_BUTTONS.grip);
  flight.boost = pressed(left, XR_BUTTONS.stick) ? 1 : 0;
  const scale = XR_TURN_SCALE * (options.sensitivity ?? 1);
  // Gentle response curve: fine aim near the centre, full rate at the edge.
  const curve = (/** @type {number} */ amount) => Math.pow(amount, 1.5) * scale;
  // Right grip turns the stick's sideways axis into roll, so yaw and roll never mix.
  // With roll off, the grip does nothing and the stick keeps turning the ship.
  const roll = XR_ROLL_SCALE[options.roll ?? 'normal'];
  if (roll && pressed(right, XR_BUTTONS.grip)) { flight.rollLeft = curve(Math.max(0, -look.x)) * roll; flight.rollRight = curve(Math.max(0, look.x)) * roll; }
  else if (!options.snap) { flight.yawLeft = curve(Math.max(0, -look.x)); flight.yawRight = curve(Math.max(0, look.x)); }
  const pitch = options.invertY ? look.y : -look.y;
  flight.pitchUp = curve(Math.max(0, pitch)); flight.pitchDown = curve(Math.max(0, -pitch));
  return flight;
}

/** Snap turn: one step per sideways push of the right stick. Holding it over repeats slowly.
 * While the right grip rolls the ship, the stick does not turn it. */
export class XrSnapTurn {
  constructor() { this.direction = 0; this.repeatAt = 0; }

  reset() { this.direction = 0; }

  /** @param {readonly XrHand[]} hands @param {{ rolls?: boolean, now?: number }} [options] `rolls`: the grip rolls the ship
   * @returns {-1 | 0 | 1} -1 left, 1 right */
  move(hands, { rolls = true, now = realTime() } = {}) {
    const { right } = handPads(hands), { x, y } = stick(right);
    if (rolls && pressed(right, XR_BUTTONS.grip)) { this.direction = 0; return 0; }
    if (this.direction !== 0) {
      if (Math.abs(x) < 0.35) this.direction = 0;
      else if (now >= this.repeatAt) { this.repeatAt = now + SNAP_REPEAT; return /** @type {-1 | 1} */ (this.direction); }
      return 0;
    }
    // Mostly sideways: pitching with a slightly crooked thumb must not turn the ship.
    if (Math.abs(x) < 0.65 || Math.abs(x) < Math.abs(y) * 1.2) return 0;
    this.direction = x < 0 ? -1 : 1; this.repeatAt = now + SNAP_REPEAT;
    return /** @type {-1 | 1} */ (this.direction);
  }
}

/** Whether the pilot is touching any control: a stick off centre, or any trigger, grip or button.
 * @param {readonly XrHand[]} hands */
export function handsBusy(hands) {
  const { left, right } = handPads(hands);
  return [left, right].some(pad => {
    const { x, y } = stick(pad);
    return x !== 0 || y !== 0 || !!pad?.buttons.some((_, index) => value(pad, index) > 0.1);
  });
}

/** Menu focus from either stick: one step per push, with hysteresis so a stick
 * resting near the threshold does not repeat. Held over, it steps on through long lists. */
export class XrMenuStick {
  constructor() { this.direction = 0; this.repeatAt = 0; }

  reset() { this.direction = 0; }

  /** @param {readonly XrHand[]} hands @param {number} [now] real ms @returns {-1 | 0 | 1} -1 moves focus up, 1 down */
  move(hands, now = realTime()) {
    const { left, right } = handPads(hands);
    const y = [stick(left).y, stick(right).y].reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0);
    if (this.direction !== 0) {
      if (Math.abs(y) < 0.3) this.direction = 0;
      else if (now >= this.repeatAt) { this.repeatAt = now + REPEAT_EVERY; return /** @type {-1 | 1} */ (this.direction); }
      return 0;
    }
    if (Math.abs(y) < 0.6) return 0;
    this.direction = y < 0 ? -1 : 1; this.repeatAt = now + REPEAT_AFTER;
    return /** @type {-1 | 1} */ (this.direction);
  }
}

/** Tracks button edges between frames so each press triggers its action once. */
export class XrButtonTracker {
  constructor() { /** @type {Set<string>} */ this.held = new Set(); this.primed = false; }

  reset() { this.held.clear(); this.primed = false; }

  /** @param {readonly XrHand[]} hands @returns {XrAction[]} actions newly pressed this frame */
  presses(hands) {
    const pads = handPads(hands);
    /** @type {XrAction[]} */ const actions = [];
    /** @type {Set<string>} */ const now = new Set();
    for (const side of /** @type {const} */ (['left', 'right'])) {
      for (const [index, action] of Object.entries(XR_ACTIONS[side])) {
        if (!pressed(pads[side], Number(index))) continue;
        const key = `${side}:${index}`; now.add(key);
        // The first poll after (re)entering VR only records what is already held.
        if (this.primed && !this.held.has(key)) actions.push(action);
      }
    }
    this.held = now; this.primed = true;
    return actions;
  }
}
