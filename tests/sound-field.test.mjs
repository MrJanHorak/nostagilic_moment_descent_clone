import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import AudioManager from '../src/js/core/AudioManager.js';
import SoundField, { HEARING_RANGE, MAX_VOICES } from '../src/js/core/SoundField.js';
import MineSoundscape, { ENGINES, behindRock } from '../src/js/core/MineSoundscape.js';
import { MINE_SOUNDS } from '../src/js/core/MineSounds.js';
import { headlessGame } from './helpers/headlessGame.mjs';

const param = value => ({ value, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } });
const node = extra => ({ to: [], connect(target) { this.to.push(target); }, disconnect() { this.to = []; }, ...extra });
class Context {
  sampleRate = 8000; currentTime = 0; destination = node();
  listener = Object.fromEntries(['position', 'forward', 'up'].flatMap(name => ['X', 'Y', 'Z'].map(axis => [name + axis, param(0)])));
  createBuffer(channels, length) { const data = Array.from({ length: channels }, () => new Float32Array(Math.floor(length))); return { getChannelData: index => data[index] }; }
  createGain() { return node({ gain: param(1) }); }
  createPanner() { return node({ positionX: param(0), positionY: param(0), positionZ: param(0) }); }
  createBiquadFilter() { return node({ frequency: param(350) }); }
  createBufferSource() { return node({ playbackRate: param(1), start() {}, stop() { this.onended?.(); } }); }
  resume() { return Promise.resolve(); }
}
function audioFor(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext: Context } });
  t.after(() => previous ? Object.defineProperty(globalThis, 'window', previous) : delete globalThis.window);
  const audio = new AudioManager(); assert.equal(audio.init(), true); return audio;
}
const at = (x, y = 0, z = 0) => ({ x, y, z });
const forward = at(0, 0, -1), up = at(0, 1, 0);

test('placed sounds get a direction through the effects volume; others play as before', t => {
  const audio = audioFor(t);
  audio.playSound('explosion', { at: at(4, 2, -3) });
  const [voice] = audio.field.voices;
  assert.deepEqual([voice.panner.positionX.value, voice.panner.positionY.value, voice.panner.positionZ.value], [4, 2, -3]);
  assert.equal(voice.panner.panningModel, 'HRTF'); assert.deepEqual(voice.panner.to, [audio.effectsGain]);
  const flat = audio.playSound('playerDamage'); assert.deepEqual(flat.gainNode.to, [audio.effectsGain]); assert.equal(audio.field.voices.size, 1);
  audio.stopAllSounds(); assert.equal(audio.field.voices.size, 0, 'finished sounds free their place');
});

test('out of earshot is silent, and when all places are taken the quietest gives way', t => {
  const audio = audioFor(t);
  assert.equal(audio.playSound('explosion', { at: at(HEARING_RANGE + 1) }), null);
  const sounds = Array.from({ length: MAX_VOICES }, (_, i) => audio.playSound('explosion', { at: at(10 + i) }));
  assert.equal(audio.playSound('explosion', { at: at(60) }), null);
  assert.ok(audio.playSound('explosion', { at: at(6) }));
  assert.equal(audio.field.voices.size, MAX_VOICES); assert.equal(sounds.at(-1).ended, true); assert.equal(sounds[0].ended, undefined);
});

test('rock muffles a sound, and moving ones are followed', t => {
  const field = new SoundField(new Context(), node()), place = at(10);
  let wall = true; field.blocked = () => wall;
  const voice = field.place(node(), place, { moving: true, stop() {} });
  assert.ok(voice.filter.frequency.value < 1000);
  assert.equal(voice.wall.gain.value, 0.5); wall = false; place.x = 3; field.update(at(0), forward, up, 0);
  assert.ok(voice.filter.frequency.value > 10000); assert.equal(voice.panner.positionX.value, 3);
  const box = { box: new THREE.Box3(new THREE.Vector3(4, -5, -5), new THREE.Vector3(5, 5, 5)) };
  assert.equal(behindRock(at(10), at(0), [box]), true); assert.equal(behindRock(at(10), at(7), [box]), false);
  assert.equal(behindRock(at(4.5), at(0), [box]), false, 'a door does not muffle itself');
});

test('the listener turns with the ship, and with the head in VR', t => {
  const game = headlessGame(t), scape = new MineSoundscape(game);
  game.audioManager = audioFor(t); game.settings = { values: { soundOutput: 'speakers' } };
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.id === 'signal-breach') });
  const { listener } = game.audioManager.context, ship = game.spaceship.group, turn = angle => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  ship.quaternion.copy(turn(Math.PI / 2)); scape.update(0);
  assert.ok(Math.abs(listener.forwardX.value + 1) < 1e-6); assert.equal(listener.positionX.value, ship.position.x); assert.equal(game.audioManager.field.model, 'equalpower');
  game.vr = { presenting: true, hasHead: true, headQuaternion: turn(Math.PI / 2) }; scape.update(1);
  assert.ok(Math.abs(listener.forwardZ.value - 1) < 1e-6); assert.equal(game.audioManager.field.model, 'HRTF', 'a headset always places all round');
});

test('a door is heard once, where it opens, and the nearest robots keep a running engine', t => {
  const game = headlessGame(t), audio = audioFor(t), played = [], scape = new MineSoundscape(game);
  game.startSession({ endless: false, levelIndex: game.levelManager.levels.findIndex(level => level.id === 'signal-breach') });
  const play = audio.playSound.bind(audio); audio.playSound = (id, options) => { played.push([id, options]); return play(id, options); };
  game.audioManager = audio; const { interaction } = game.levelManager, ship = game.spaceship.group;
  scape.update(0); assert.equal(played.filter(([id]) => id === 'door').length, 0);
  const door = interaction.doors[0]; interaction.open(door); scape.update(16); scape.update(32);
  const heard = played.filter(([id]) => id === 'door'); assert.equal(heard.length, 1); assert.deepEqual(Object.values(heard[0][1].at), [...door.solid.center]);
  const robots = Array.from({ length: ENGINES + 2 }, (_, i) => ({ isActive: true, type: { name: 'scout' }, mesh: { position: ship.position.clone().add(new THREE.Vector3(2 + i, 0, 0)) } }));
  const own = game.enemyManager; game.enemyManager = { enemies: robots };
  scape.update(1000); assert.deepEqual([...scape.engines.keys()], robots.slice(0, ENGINES));
  const first = scape.engines.get(robots[0]); robots[0].isActive = false; scape.update(1300);
  assert.equal(scape.engines.has(robots[0]), false); assert.ok(scape.engines.has(robots[ENGINES])); assert.ok(first);
  audio.stopAllSounds(); scape.update(1600); assert.equal(scape.engines.size, ENGINES, 'engines come back after everything was stopped'); audio.stopAllSounds();
  for (const sound of [...audio.sounds.robotEngine.playing]) sound.stop(); clearTimeout(first.fadeTimer);
  game.enemyManager = own;
});

test('a fault in 3D sound is reported once and never stops the mission', t => {
  const warn = t.mock.method(console, 'warn', () => {}), scape = new MineSoundscape({ get audioManager() { throw new Error('device lost'); } });
  scape.frame(0); scape.frame(16); assert.equal(warn.mock.callCount(), 1);
});

test('the mine sounds stay in range, centred on zero, and the engine loops without a seam', () => {
  for (const [id, build] of Object.entries(MINE_SOUNDS)) {
    const data = build(Object.assign(new Context(), { sampleRate: 48000 })).getChannelData(0), mean = data.reduce((sum, v) => sum + v, 0) / data.length;
    assert.ok(data.every(v => Math.abs(v) < 0.95), id); assert.ok(Math.abs(mean) < 0.01, id);
    if (id === 'robotEngine') assert.ok(Math.abs(data[0] - data.at(-1)) < 0.04);
  }
});
