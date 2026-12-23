import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import Soundtrack, { CALM_AFTER_MS, LEAD_IN, LOOK_MS, TRACKS, missionTrack } from '../src/js/core/Soundtrack.js';

/** A game with only what the music looks at, and an audio manager that records what plays. */
function stage(t, { broken = false } = {}) {
  const sounds = [], context = { currentTime: 0, async decodeAudioData(data) { return { duration: data.seconds }; } };
  const audio = { initialized: true, context, sounds: {}, init: () => true,
    createSynthesizedSound(id) { this.sounds[id] = { buffer: {}, playing: new Set() }; },
    playSound(id, options) { const sound = { id, options, fadeOut(seconds) { this.faded = seconds; } }; sounds.push(sound); return sound; } };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'fetch'), fetched = [];
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async url => { fetched.push(url); if (broken) throw new Error('offline'); return { ok: true, arrayBuffer: async () => ({ seconds: 200 }) }; } });
  t.after(() => previous ? Object.defineProperty(globalThis, 'fetch', previous) : delete globalThis.fetch);
  t.mock.method(console, 'warn', () => {});
  const game = { audioManager: audio, session: { id: 1, phase: 'playing', timeMs: 0 }, currentLevelIndex: 0, gameState: { playerHealth: 100 }, mission: null,
    spaceship: { group: new THREE.Group() }, levelManager: { currentLevel: { campaignOrder: 1 }, solidColliders: [] }, enemyManager: { enemies: [] }, projectileManager: { enemyProjectiles: [] } };
  const music = new Soundtrack(game), settle = () => new Promise(resolve => setTimeout(resolve, 5));
  const at = async (now, id) => { music.frame(now); await settle(); music.frame(now + 1); if (id) assert.equal(music.current, id); };
  return { game, music, sounds, fetched, at, settle };
}
const robot = (name, x) => ({ isActive: true, type: { name }, mesh: { position: new THREE.Vector3(x, 0, 0) } });

test('missions alternate between the two exploring tracks', () => {
  assert.deepEqual([1, 2, 3].map(campaignOrder => missionTrack({ campaignOrder })), ['exploring', 'deeper', 'exploring']);
  assert.equal(missionTrack(null, 1), 'deeper');
});

test('combat music starts at a robot in plain sight, holds, and the exploring track resumes where it was', async t => {
  const { game, music, sounds, at } = stage(t);
  music.startMission(); await at(0, 'exploring');
  const [first] = sounds; assert.equal(first.options.loopStart, LEAD_IN); assert.equal(first.options.loopEnd, LEAD_IN + TRACKS.exploring.seconds); assert.ok(first.options.isMusic);
  game.audioManager.context.currentTime = 70;
  game.enemyManager.enemies = [robot('scout', 12)]; await at(1000, 'combat');
  assert.ok(first.faded > 0); assert.equal(sounds[1].options.offset, LEAD_IN + TRACKS.combat.entry, 'straight into the drums');
  game.enemyManager.enemies = []; await at(1000 + CALM_AFTER_MS - 50, 'combat');
  await at(1000 + CALM_AFTER_MS + LOOK_MS, 'exploring'); assert.equal(sounds[2].options.offset, LEAD_IN + 70);
  await at(1000 + CALM_AFTER_MS * 2); assert.equal(sounds.length, 3, 'nothing restarts');
});

test('robots behind rock or far off are no fight; shots nearby and damage are', async t => {
  const { game, music, at } = stage(t);
  game.levelManager.solidColliders = [{ box: new THREE.Box3(new THREE.Vector3(5, -9, -9), new THREE.Vector3(6, 9, 9)) }];
  game.enemyManager.enemies = [robot('fighter', 12), robot('fighter', -60)];
  music.startMission(); await at(0, 'exploring'); await at(1000, 'exploring');
  game.gameState.playerHealth = 90; await at(2000, 'combat');
  const later = 2000 + CALM_AFTER_MS + LOOK_MS; await at(later, 'exploring');
  game.projectileManager.enemyProjectiles = [{ mesh: { position: new THREE.Vector3(0, 0, 20) } }]; await at(later + 1000, 'combat');
});

test('a boss and the reactor countdown bring the escape track, and a beaten boss ends it', async t => {
  const { game, music, at } = stage(t);
  music.startMission(); await at(0, 'exploring');
  game.enemyManager.enemies = [robot('boss', 30)]; await at(1000, 'escape');
  game.enemyManager.enemies = []; await at(2000, 'combat'); await at(2000 + CALM_AFTER_MS, 'exploring');
  let left = 60000; game.mission = { remainingEscapeMs: () => left }; await at(20000, 'escape');
  left = null; await at(21000, 'exploring');
});

test('only what is needed is fetched and kept', async t => {
  const { game, music, fetched, at } = stage(t);
  game.session.phase = 'menu'; await at(0, 'menu'); assert.deepEqual(fetched, ['/music/menu.mp3']);
  music.playing.ended = true; game.session = { id: 2, phase: 'playing', timeMs: 0 };
  music.startMission(); await at(1000, 'exploring');
  assert.deepEqual(fetched.slice(1).sort(), ['/music/combat.mp3', '/music/exploring.mp3'], 'no escape track without a boss or reactor');
  assert.equal(game.audioManager.sounds.menu, undefined, 'the title music is dropped');
  game.session.phase = 'dead'; music.playing.ended = true; const { current } = music; await at(2000); assert.equal(music.current, current, 'silent after failure');
});

test('without the files the generated loop plays, and a fault never stops the mission', async t => {
  const { game, music, sounds, at } = stage(t, { broken: true });
  music.startMission(); await at(0, 'fallback'); assert.equal(sounds[0].id, 'backgroundMusic');
  game.enemyManager.enemies = [robot('scout', 5)]; await at(1000, 'fallback'); assert.equal(sounds.length, 1);
  game.audioManager.playSound = null; game.session = null; music.frame(3000);
  Object.defineProperty(music, 'game', { value: { get audioManager() { throw new Error('device lost'); } } });
  music.frame(4000); assert.equal(music.failed, true);
});

test('every track ships, at a size that suits the web', () => {
  for (const id of Object.keys(TRACKS)) {
    const { size } = fs.statSync(new URL(`../public/music/${id}.mp3`, import.meta.url));
    assert.ok(size > (LEAD_IN + TRACKS[id].seconds) * 14000 && size < 2.5e6, `${id}: 112 kbit/s for at least one whole loop`);
  }
});
