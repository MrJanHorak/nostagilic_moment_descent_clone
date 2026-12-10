import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EscapeCues, escapeTension, meltdownSummary, FINAL_SECONDS } from '../src/js/core/EscapeTension.js';
import { ALARM_SOUNDS, createKlaxonSound, createReactorRumbleSound } from '../src/js/core/AlarmSounds.js';
import ReactorDrama from '../src/js/effects/ReactorDrama.js';
import { headlessGame } from './helpers/headlessGame.mjs';

/** Runs cues over a countdown read every `stepMs`. @param {number} durationMs @param {number} stepMs */
function cuesOver(durationMs, stepMs = 1000 / 60) {
  const cues = new EscapeCues(durationMs), all = [];
  for (let remaining = durationMs; remaining >= 0; remaining -= stepMs) all.push(...cues.advance(remaining).map(cue => ({ ...cue, remaining })));
  return all;
}

test('tension rises from calm to the final stretch, with alarm pulses closing in', () => {
  const start = escapeTension(60_000, 60_000), middle = escapeTension(30_000, 60_000), end = escapeTension(5_000, 60_000);
  assert.equal(start.intensity, 0); assert.equal(start.final, false);
  assert.ok(middle.intensity > 0.2 && middle.intensity < 0.6, String(middle.intensity));
  assert.ok(end.final && end.intensity >= 0.85);
  assert.ok(start.pulseMs > middle.pulseMs && middle.pulseMs > end.pulseMs);
});

test('a 45 s countdown cues the klaxon once, call-outs at 30 and 20, then 10…1', () => {
  const cues = cuesOver(45_000);
  assert.equal(cues.filter(cue => cue.kind === 'start').length, 1);
  assert.deepEqual(cues.filter(cue => cue.kind === 'callout').map(cue => cue.seconds), [30, 20], 'no 60 s call-out in a 45 s window');
  assert.deepEqual(cues.filter(cue => cue.kind === 'tick').map(cue => cue.seconds), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(cues.filter(cue => cue.kind === 'final').length, 1);
  // Each tick lands as its second is crossed, not before.
  for (const tick of cues.filter(cue => cue.kind === 'tick')) assert.ok(tick.remaining <= tick.seconds * 1000 && tick.remaining > (tick.seconds - 1) * 1000 - 20);
  const pulses = cues.filter(cue => cue.kind === 'pulse').map(cue => cue.remaining);
  const firstGap = pulses[0] - pulses[1], lastGap = pulses.at(-2) - pulses.at(-1);
  assert.ok(firstGap > lastGap * 2, `alarm pulses speed up (${firstGap} ms -> ${lastGap} ms)`);
  assert.ok(cues.filter(cue => cue.kind === 'jolt').length >= 2, 'tremors during the run');
});

test('pausing (a repeated reading) cues nothing, and coarse frames still hit every tick', () => {
  const cues = new EscapeCues(20_000);
  cues.advance(20_000); cues.advance(12_000);
  assert.deepEqual(cues.advance(12_000), []);
  const ticks = [];
  for (let remaining = 12_000; remaining >= 0; remaining -= 2_300) ticks.push(...cues.advance(remaining).filter(cue => cue.kind === 'tick').map(cue => cue.seconds));
  ticks.push(...cues.advance(0).filter(cue => cue.kind === 'tick').map(cue => cue.seconds));
  assert.deepEqual(ticks, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(FINAL_SECONDS, 10);
});

test('the meltdown screen says how close the exit was and points at an unused boost', () => {
  const unused = meltdownSummary({ exitDistance: 37.6, boostFraction: 0.92, durationSeconds: 45, boostKey: 'B / LT' });
  assert.equal(unused.detail, 'Escape time ran out with you still inside · exit 38 m away');
  assert.match(unused.tip ?? '', /Fusion tanks still 92% full: hold B \/ LT to boost/);
  assert.match(meltdownSummary({ exitDistance: 4, boostFraction: 0, durationSeconds: 45 }).tip ?? '', /45 s once the core goes critical/);
  assert.equal(meltdownSummary({}).tip, null);
});

/** A minimal AudioContext stand-in for building buffers. */
const fakeContext = { sampleRate: 22_050, createBuffer: (channels, length, sampleRate) => {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return { numberOfChannels: channels, length, sampleRate, getChannelData: index => data[index] };
} };

test('every alarm sound is finite, within range and audible; loops meet cleanly', () => {
  for (const [id, build] of Object.entries(ALARM_SOUNDS)) {
    const buffer = build(/** @type {any} */ (fakeContext));
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      let peak = 0;
      for (const value of data) { assert.ok(Number.isFinite(value), id); peak = Math.max(peak, Math.abs(value)); }
      assert.ok(peak <= 1 && peak > 0.05, `${id} peak ${peak}`);
    }
  }
  for (const build of [createKlaxonSound, createReactorRumbleSound]) {
    const data = build(/** @type {any} */ (fakeContext)).getChannelData(0);
    // The jump from the last sample back to the first is no bigger than an ordinary step.
    let step = 0;
    for (let i = 1; i < data.length; i++) step = Math.max(step, Math.abs(data[i] - data[i - 1]));
    const seam = Math.abs(data[0] - data.at(-1));
    assert.ok(seam <= step * 1.1, `${build.name} loops without a click (seam ${seam}, largest step ${step})`);
  }
});

/** A drama on a bare scene with a recording audio stand-in. */
function stage() {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x000511, 0.03);
  const camera = new THREE.PerspectiveCamera(), group = new THREE.Group(); group.add(camera); scene.add(group);
  const played = [], messages = [];
  const audio = { music: null, playSound: (id, options) => { played.push({ id, ...options }); return { stop() {}, gainNode: { gain: { value: 0 } } }; }, fadeOutSound() {} };
  const drama = new ReactorDrama({ scene, camera, ship: { group }, audio, showMessage: text => messages.push(text) });
  return { scene, camera, group, drama, played, messages };
}

test('the countdown sounds the alarms, reddens the mine and shakes only the camera', () => {
  const { scene, camera, group, drama, played, messages } = stage();
  for (let remaining = 31_000; remaining >= 9_000; remaining -= 1000 / 60) {
    camera.position.set(0, 0, 0); camera.quaternion.identity(); // ShipView re-poses the camera each frame.
    drama.frame(1 / 60, { phase: 'playing', remainingMs: remaining, durationMs: 45_000 });
  }
  const ids = new Set(played.map(sound => sound.id));
  for (const id of ['klaxon', 'reactorRumble', 'alarmPulse', 'countdownTick', 'distantBoom']) assert.ok(ids.has(id), `${id} played`);
  assert.deepEqual(messages, ['30 SECONDS TO MELTDOWN', '20 SECONDS TO MELTDOWN']);
  assert.ok(group.getObjectByName('reactor-alarm-light'), 'red emergency light on the ship');
  assert.notEqual(scene.fog.color.getHex(), 0x000511, 'the fog turns red');
  assert.ok(camera.position.length() > 0, 'the camera trembles');
  assert.deepEqual(group.position.toArray(), [0, 0, 0], 'the ship itself never moves');
  // Escaped: alarms stop and the mine looks normal again.
  drama.frame(1 / 60, { phase: 'completed', remainingMs: 8_000, durationMs: 45_000 });
  assert.equal(drama.active, false);
  assert.equal(scene.fog.color.getHex(), 0x000511);
  assert.equal(group.getObjectByName('reactor-alarm-light'), undefined);
});

test('the meltdown plays a blast and embers, then hands over to the failure screen; dispose cleans up', () => {
  const { scene, drama, played } = stage();
  drama.frame(1 / 60, { phase: 'playing', remainingMs: 100, durationMs: 45_000 });
  let shown = 0;
  drama.meltdown(new THREE.Vector3(0, 0, -30), () => shown++);
  assert.ok(played.some(sound => sound.id === 'meltdownBlast'));
  assert.ok(scene.getObjectByName('meltdown-embers'));
  for (let frame = 0; frame < 60 * 2; frame++) drama.frame(1 / 60, { phase: 'dead', remainingMs: 0, durationMs: 45_000 });
  assert.equal(shown, 0, 'still burning after two seconds');
  for (let frame = 0; frame < 60 * 2; frame++) drama.frame(1 / 60, { phase: 'dead', remainingMs: 0, durationMs: 45_000 });
  assert.equal(shown, 1, 'the screen shows once, about three seconds in');
  drama.dispose();
  assert.equal(scene.getObjectByName('meltdown-embers'), undefined);
  assert.equal(scene.fog.color.getHex(), 0x000511);
});

test('running out of escape time records what the meltdown screen reports', t => {
  const game = headlessGame(t);
  const index = game.levelManager.levels.findIndex(level => level.mission?.escape);
  assert.ok(index !== -1, 'a campaign mission has a reactor escape');
  game.selectLevel(index);
  assert.equal(game.reactorDrama, null, 'no drama without a renderer');
  game.mission.escapeDeadline = game.session.timeMs + 50;
  for (let step = 0; step < 10 && game.session.phase === 'playing'; step++) game.updateSimulation(1 / 60);
  assert.equal(game.session.phase, 'dead'); assert.equal(game.failureReason, 'reactor');
  assert.ok(Number.isFinite(game.lastMeltdown.exitDistance) && game.lastMeltdown.exitDistance > 0);
  assert.ok(game.lastMeltdown.boostFraction >= 0 && game.lastMeltdown.boostFraction <= 1);
});
