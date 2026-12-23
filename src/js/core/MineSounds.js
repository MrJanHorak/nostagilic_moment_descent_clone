/** Synthesized sounds that belong to a place in the mine: robot shots, robot engines and
 * doors. Deterministic, and centred on zero so none of them clicks.
 * @typedef {Pick<AudioContext, 'sampleRate' | 'createBuffer'>} SoundContext */

/** @param {number} seed */
function noiseSource(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2147483648 - 1; };
}

/** @param {SoundContext} context @param {number} seconds @param {(t: number) => number} wave */
function render(context, seconds, wave) {
  const rate = context.sampleRate, buffer = context.createBuffer(1, Math.round(rate * seconds), rate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = wave(i / rate);
  return buffer;
}

/** A robot's shot: a harsh falling zap, lower and rougher than the pilot's own. @param {SoundContext} context */
export function createEnemyShotSound(context) {
  const seconds = 0.32, noise = noiseSource(51); let phase = 0;
  return render(context, seconds, t => {
    phase += 2 * Math.PI * (150 + 620 * Math.exp(-t * 16)) / context.sampleRate;
    const envelope = Math.min(1, t / 0.004) * Math.exp(-t * 11) * Math.min(1, (seconds - t) / 0.03);
    return 0.5 * envelope * Math.tanh(1.8 * (Math.sin(phase) + 0.45 * Math.sin(phase * 2.01) + 0.5 * noise() * Math.exp(-t * 40)));
  });
}

/** A robot's engine: a gritty throbbing drone. Every partial fits the loop a whole number
 * of times, so it repeats without a seam. Higher partials carry the direction. @param {SoundContext} context */
export function createRobotEngineSound(context) {
  return render(context, 2, t => {
    const throb = 0.72 + 0.28 * Math.sin(2 * Math.PI * 7 * t);
    let sum = 0;
    for (const [hz, gain] of [[92, 1], [184.5, 0.6], [277, 0.4], [553, 0.28], [1107, 0.16], [1661.5, 0.1], [2215, 0.06]]) sum += gain * Math.sin(2 * Math.PI * hz * t);
    return 0.3 * Math.tanh(throb * sum);
  });
}

/** A heavy door: a clunk, a grinding slide, and a thud at the end. @param {SoundContext} context */
export function createDoorSound(context) {
  const seconds = 0.95, noise = noiseSource(77); let low = 0, mid = 0;
  return render(context, seconds, t => {
    const white = noise(); mid += (white - mid) * 0.25; low += (mid - low) * 0.06;
    const slide = Math.min(1, t / 0.06) * Math.max(0, 1 - Math.max(0, t - 0.6) / 0.12);
    const knock = (/** @type {number} */ at, /** @type {number} */ hz) => t < at ? 0 : Math.exp(-(t - at) * 26) * (Math.sin(2 * Math.PI * hz * (t - at)) + 0.35 * mid);
    const motor = 0.12 * Math.sin(2 * Math.PI * (210 + 60 * t) * t);
    return 0.6 * Math.tanh(knock(0, 130) + 0.9 * knock(0.68, 82) + slide * (2.2 * (mid - low) * 0.35 + motor)) * Math.min(1, t / 0.002) * Math.min(1, (seconds - t) / 0.05);
  });
}

/** id -> builder, registered by AudioManager. */
export const MINE_SOUNDS = Object.freeze({ enemyShot: createEnemyShotSound, robotEngine: createRobotEngineSound, door: createDoorSound });
