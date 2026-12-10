/** Synthesized sounds for the reactor escape: klaxon, alarm pulse, countdown tick,
 * reactor rumble and the meltdown blast. Deterministic (seeded noise) and played
 * through the ordinary effects mixer, so mute, pause and volume all apply.
 * @typedef {Pick<AudioContext, 'sampleRate' | 'createBuffer'>} SoundContext */

/** @param {number} seed */
function noiseSource(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2147483648 - 1; };
}

/** @param {SoundContext} context @param {number} seconds @param {number} [channels] */
const makeBuffer = (context, seconds, channels = 1) => context.createBuffer(channels, Math.ceil(context.sampleRate * seconds), context.sampleRate);

/** Two-tone wailing klaxon, one up-down cycle, loops seamlessly (starts and ends at the low tone).
 * @param {SoundContext} context */
export function createKlaxonSound(context) {
  const duration = 1.6, buffer = makeBuffer(context, duration), data = buffer.getChannelData(0), rate = context.sampleRate;
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    // Smooth sweep 420 Hz -> 760 Hz -> 420 Hz.
    const frequency = 420 + 340 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / duration));
    // A square-ish horn: odd harmonics, softened. 944 whole cycles, so the loop is seamless.
    const horn = Math.sin(phase) + 0.33 * Math.sin(3 * phase) + 0.18 * Math.sin(5 * phase) + 0.08 * Math.sin(7 * phase);
    data[i] = 0.28 * Math.tanh(horn * 1.4);
    phase += 2 * Math.PI * frequency / rate;
  }
  return buffer;
}

/** A short urgent double beep: the alarm pulse that speeds up as time runs out.
 * @param {SoundContext} context */
export function createAlarmPulseSound(context) {
  const duration = 0.3, buffer = makeBuffer(context, duration), data = buffer.getChannelData(0), rate = context.sampleRate;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, second = t >= 0.15, local = second ? t - 0.15 : t;
    if (local >= 0.11) continue;
    const envelope = Math.min(1, local / 0.005) * Math.max(0, 1 - local / 0.11);
    const hz = second ? 1180 : 980;
    data[i] = 0.26 * envelope * Math.sign(Math.sin(2 * Math.PI * hz * local)) * 0.7 + 0.1 * envelope * Math.sin(4 * Math.PI * hz * local);
  }
  return buffer;
}

/** A hard metallic countdown tick. Played with a rising pitch over the last seconds.
 * @param {SoundContext} context */
export function createCountdownTickSound(context) {
  const duration = 0.22, buffer = makeBuffer(context, duration), data = buffer.getChannelData(0), rate = context.sampleRate;
  const noise = noiseSource(7);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const body = Math.sin(2 * Math.PI * 1760 * t) * Math.exp(-t * 28) + 0.5 * Math.sin(2 * Math.PI * 2640 * t) * Math.exp(-t * 40);
    const click = noise() * Math.exp(-t * 300);
    data[i] = 0.35 * body + 0.25 * click;
  }
  return buffer;
}

/** Deep reactor rumble with a slow throb; loops seamlessly (whole number of throbs).
 * @param {SoundContext} context */
export function createReactorRumbleSound(context) {
  const duration = 4, buffer = makeBuffer(context, duration), data = buffer.getChannelData(0), rate = context.sampleRate;
  const noise = noiseSource(31), fade = Math.floor(rate * 0.25);
  // Synthesize a little past the end, then fold that extra onto the start, so the
  // sample after the last one is (nearly) the first one: no click at the loop point.
  const raw = new Float32Array(data.length + fade);
  let low = 0, lower = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = i / rate;
    // Two-pole low-passed noise for the roar, plus a detuned 38/41 Hz hum.
    low += (noise() - low) * 0.02; lower += (low - lower) * 0.02;
    const hum = Math.sin(2 * Math.PI * 38 * t) + 0.7 * Math.sin(2 * Math.PI * 41 * t);
    const throb = 0.65 + 0.35 * Math.sin(2 * Math.PI * t * 1.5); // 6 throbs in 4 s.
    raw[i] = throb * (0.35 * hum + 4.5 * lower);
  }
  for (let i = 0; i < data.length; i++) {
    const value = i < fade ? raw[i] * (i / fade) + raw[data.length + i] * (1 - i / fade) : raw[i];
    data[i] = 0.5 * Math.tanh(value);
  }
  return buffer;
}

/** The meltdown: a sharp crack, a huge low boom, then a long burning, crackling roar.
 * Stereo, about five seconds. @param {SoundContext} context */
export function createMeltdownBlastSound(context) {
  const duration = 5.5, buffer = makeBuffer(context, duration, 2), rate = context.sampleRate;
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const noiseL = noiseSource(101), noiseR = noiseSource(202), crackle = noiseSource(303);
  let lowL = 0, lowR = 0, midL = 0, midR = 0;
  for (let i = 0; i < left.length; i++) {
    const t = i / rate;
    const nL = noiseL(), nR = noiseR();
    lowL += (nL - lowL) * 0.012; lowR += (nR - lowR) * 0.012;
    midL += (nL - midL) * 0.15; midR += (nR - midR) * 0.15;
    // Initial crack: bright noise for ~60 ms.
    const crack = Math.exp(-t * 45);
    // Boom: a sine falling from 70 to 28 Hz (phase is the integral of that frequency).
    const boom = Math.sin(2 * Math.PI * (28 * t + 42 * (1 - Math.exp(-t * 3)) / 3)) * Math.exp(-t * 1.1);
    // Roar: low noise swelling then dying away.
    const roarEnv = Math.min(1, t / 0.15) * Math.exp(-t * 0.55);
    // Fire crackle: sparse sharp pops, thicker early on.
    const pop = crackle() > 0.995 - 0.004 * Math.exp(-t * 0.6) ? crackle() * 0.8 : 0;
    const l = 0.9 * crack * nL + 1.1 * boom + 9 * roarEnv * lowL + 0.7 * roarEnv * midL * 0.4 + pop * roarEnv;
    const r = 0.9 * crack * nR + 1.1 * boom + 9 * roarEnv * lowR + 0.7 * roarEnv * midR * 0.4 + pop * roarEnv;
    const tail = Math.min(1, (duration - t) / 0.5);
    left[i] = 0.75 * Math.tanh(l * 1.2) * tail; right[i] = 0.75 * Math.tanh(r * 1.2) * tail;
  }
  return buffer;
}

/** A distant structural boom for tremors during the countdown.
 * @param {SoundContext} context */
export function createDistantBoomSound(context) {
  const duration = 1.8, buffer = makeBuffer(context, duration), data = buffer.getChannelData(0), rate = context.sampleRate;
  const noise = noiseSource(404);
  let low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    low += (noise() - low) * 0.01;
    const env = Math.min(1, t / 0.04) * Math.exp(-t * 2.2);
    data[i] = 0.6 * Math.tanh(env * (6 * low + 0.8 * Math.sin(2 * Math.PI * (45 - 15 * t) * t)));
  }
  return buffer;
}

/** id -> builder, registered by AudioManager. */
export const ALARM_SOUNDS = Object.freeze({
  klaxon: createKlaxonSound,
  alarmPulse: createAlarmPulseSound,
  countdownTick: createCountdownTickSound,
  reactorRumble: createReactorRumbleSound,
  meltdownBlast: createMeltdownBlastSound,
  distantBoom: createDistantBoomSound,
});
