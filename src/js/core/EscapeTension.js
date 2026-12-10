/** Reactor escape drama: how tense the countdown should feel, and which one-shot
 * cues (klaxon, call-outs, ticks, tremors) fall between two moments of it.
 *
 * Pure and presentation-only. It reads the mission's remaining escape time and
 * never feeds anything back into the simulation, so recorded runs replay the same
 * with or without it (see net/RunVerification.js). */

/** Final stretch: big centre digits, a tick every second and a continuous klaxon. */
export const FINAL_SECONDS = 10;
/** Spoken-style call-outs, in seconds remaining. */
export const CALLOUT_SECONDS = Object.freeze([60, 30, 20]);
/** Alarm pulse spacing at the start of the countdown and at the very end. */
export const PULSE_SLOW_MS = 2000;
export const PULSE_FAST_MS = 500;
/** A heavier tremor (a jolt and a distant boom) every this many seconds. */
export const JOLT_EVERY_SECONDS = 8;

/** @param {number} value */
const clamp01 = value => Math.max(0, Math.min(1, value));

/** How tense the countdown is right now.
 * @param {number} remainingMs @param {number} durationMs
 * @returns {{intensity: number, final: boolean, pulseMs: number}} intensity 0 at the start, 1 at zero */
export function escapeTension(remainingMs, durationMs) {
  const total = Math.max(1, durationMs);
  const remaining = Math.max(0, Math.min(total, remainingMs));
  // Ease in: the first half stays calm-ish, the last third climbs hard.
  const intensity = clamp01(1 - remaining / total) ** 1.6;
  const final = remaining <= FINAL_SECONDS * 1000;
  const pulseMs = final ? PULSE_FAST_MS : Math.round(PULSE_SLOW_MS - (PULSE_SLOW_MS - PULSE_FAST_MS * 2) * intensity);
  return { intensity: final ? Math.max(intensity, 0.85) : intensity, final, pulseMs };
}

/** @typedef {{kind: 'start'} | {kind: 'callout', seconds: number} | {kind: 'tick', seconds: number}
 *   | {kind: 'final'} | {kind: 'pulse'} | {kind: 'jolt'}} EscapeCue */

/** Turns a stream of "time remaining" readings into one-shot cues. Readings are
 * session time, so pausing the game pauses the drama too. */
export class EscapeCues {
  /** @param {number} durationMs */
  constructor(durationMs) {
    this.durationMs = durationMs;
    /** @type {number | null} */ this.last = null;
    this.nextPulseAt = 0;
  }

  /** Cues that fall between the previous reading and this one.
   * @param {number} remainingMs @returns {EscapeCue[]} */
  advance(remainingMs) {
    /** @type {EscapeCue[]} */ const cues = [];
    const now = Math.max(0, remainingMs);
    if (this.last === null) {
      cues.push({ kind: 'start' });
      this.last = now;
      this.nextPulseAt = now - escapeTension(now, this.durationMs).pulseMs;
      return cues;
    }
    const before = this.last;
    if (now >= before) return cues; // Paused, or a repeated reading.
    // Whole seconds crossed on the way down (ceil: 10.0 s shows "10" until it passes).
    for (let second = Math.ceil(before / 1000) - 1; second >= Math.ceil(now / 1000); second--) {
      if (second <= 0) continue;
      if (CALLOUT_SECONDS.includes(second) && second * 1000 < this.durationMs) cues.push({ kind: 'callout', seconds: second });
      if (second === FINAL_SECONDS) cues.push({ kind: 'final' });
      if (second <= FINAL_SECONDS) cues.push({ kind: 'tick', seconds: second });
      if (second > FINAL_SECONDS && second % JOLT_EVERY_SECONDS === 0) cues.push({ kind: 'jolt' });
    }
    // Alarm pulses, closer together as the end nears (at most one per reading).
    if (now <= this.nextPulseAt) {
      cues.push({ kind: 'pulse' });
      this.nextPulseAt = now - escapeTension(now, this.durationMs).pulseMs;
    }
    this.last = now;
    return cues;
  }
}

/** What the meltdown screen says beyond the title: how close the exit was and,
 * when it applies, the one thing that would have helped most.
 * @param {{exitDistance?: number | null, boostFraction?: number | null, durationSeconds?: number | null, boostKey?: string}} run
 * @returns {{detail: string, tip: string | null}} */
export function meltdownSummary({ exitDistance = null, boostFraction = null, durationSeconds = null, boostKey = 'B' }) {
  const parts = ['Escape time ran out with you still inside'];
  if (Number.isFinite(exitDistance)) parts.push(`exit ${Math.max(1, Math.round(/** @type {number} */ (exitDistance)))} m away`);
  const detail = parts.join(' · ');
  let tip = null;
  if (Number.isFinite(boostFraction) && /** @type {number} */ (boostFraction) > 0.5) {
    tip = `Fusion tanks still ${Math.round(/** @type {number} */ (boostFraction) * 100)}% full: hold ${boostKey} to boost the moment the countdown starts`;
  } else if (Number.isFinite(durationSeconds)) {
    tip = `You have ${durationSeconds} s once the core goes critical: learn the route out before you trigger it`;
  }
  return { detail, tip };
}
