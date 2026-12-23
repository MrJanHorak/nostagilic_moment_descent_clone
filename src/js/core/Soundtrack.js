import { behindRock } from './MineSoundscape.js';

/** @typedef {'menu' | 'exploring' | 'deeper' | 'combat' | 'escape'} TrackId */

/** Each file holds a quarter second of the loop's end, one whole loop, and half a second of its
 * start, so the loop points sit inside it and MP3 padding is never heard. `seconds` is one
 * loop; `entry` skips a quiet opening when the track answers something happening now. */
export const LEAD_IN = 0.25;
export const TRACKS = Object.freeze(/** @type {const} */ ({
  menu: { seconds: 128 * 60 / 84, entry: 0 },
  exploring: { seconds: 160, entry: 0 },
  deeper: { seconds: 150, entry: 0 },
  combat: { seconds: 320 * 60 / 138, entry: 32 * 60 / 138 },
  escape: { seconds: 132, entry: 12 },
}));
/** Decoded below the usual rate: a third less memory, with nothing audible lost in these tracks. */
const DECODE_RATE = 32000;
const VOLUME = 0.5, FALLBACK_VOLUME = 0.4;
const FADE = Object.freeze({ in: 1.6, urgent: 0.5, out: 2.4 });
/** Combat music stays this long (ms) after the last sign of danger, and danger is looked for this often. */
export const CALM_AFTER_MS = 9000, LOOK_MS = 300;
/** World units: shots passing this near, robots this near in plain sight, and bosses. */
const SHOT_RANGE = 40, ROBOT_RANGE = 24, BOSS_RANGE = 48;

/** Which exploring track a mission has: they alternate through the campaign.
 * @param {{ campaignOrder?: number } | null | undefined} level @param {number} [index] @returns {TrackId} */
export function missionTrack(level, index = 0) { return (level?.campaignOrder ?? index + 1) % 2 ? 'exploring' : 'deeper'; }

/** The game's music: one track at a time, faded into the next as the action changes. A track
 * is fetched when first needed; until it is ready the one before plays on, and if none can be
 * loaded the short generated loop plays instead. It only reads the game. */
export default class Soundtrack {
  /** @param {any} game */
  constructor(game) {
    this.game = game; this.failed = false;
    /** @type {TrackId | 'fallback' | null} */ this.current = null;
    /** @type {any} */ this.playing = null;
    /** Where each track was left, so exploring music resumes after a fight. @type {Map<string, number>} */ this.left = new Map();
    this.startedAt = 0; this.startedFrom = 0;
    /** @type {Map<string, 'loading' | 'failed'>} */ this.loads = new Map();
    this.sessionId = -1; this.lookedAt = -Infinity; this.dangerUntil = -Infinity; this.bossUntil = -Infinity;
    /** @type {number | null} */ this.health = null;
    this.unlocked = false;
  }

  get audio() { return this.game.audioManager; }

  /** The sound now playing as music, by its name in the audio manager. */
  get soundId() { return this.current === 'fallback' ? 'backgroundMusic' : this.current; }

  /** The browser allows sound only after a click or key: the title music starts then. */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    try { if (this.audio.init()) this.audio.context.resume?.()?.catch?.(() => {}); } catch (error) { console.warn('Music could not start.', error); }
  }

  /** A mission begins: sound is ready, and its exploring track comes first. */
  startMission() {
    this.unlocked = true; this.newSession();
    this.want(missionTrack(this.game.levelManager?.currentLevel, this.game.currentLevelIndex));
  }

  newSession() {
    this.sessionId = this.game.session?.id ?? -1; this.loads.clear(); this.left.clear();
    this.dangerUntil = this.bossUntil = this.lookedAt = -Infinity; this.health = null;
  }

  /** Once per frame; music must never stop a mission. @param {number} now real ms */
  frame(now) {
    if (this.failed) return;
    try { this.update(now); } catch (error) { this.failed = true; console.warn('Music stopped; the rest of the audio continues.', error); }
  }

  /** @param {number} now */
  update(now) {
    const { audio, game } = this, phase = game.session?.phase;
    if (!audio?.initialized) return;
    if (phase === 'menu') { this.want('menu'); return; }
    if (phase !== 'playing') return; // Paused is silent; results and failure have their own sounds.
    if (game.session.id !== this.sessionId) this.newSession();
    if (now - this.lookedAt >= LOOK_MS) { this.lookedAt = now; this.look(now); }
    this.want(this.choose(now));
  }

  /** @param {number} now @returns {TrackId} */
  choose(now) {
    const { game } = this;
    if ((game.mission?.remainingEscapeMs?.(game.session.timeMs) ?? null) !== null || now < this.bossUntil) return 'escape';
    if (now < this.dangerUntil) return 'combat';
    return missionTrack(game.levelManager?.currentLevel, game.currentLevelIndex);
  }

  /** Signs of danger: damage taken, hostile shots nearby, or a robot close and in plain sight. @param {number} now */
  look(now) {
    const { game } = this, ear = game.spaceship?.group.position, health = game.gameState?.playerHealth ?? null;
    if (!ear) return;
    const colliders = game.levelManager?.solidColliders ?? [];
    let danger = health !== null && this.health !== null && health < this.health; this.health = health;
    danger ||= (game.projectileManager?.enemyProjectiles ?? []).some((/** @type {any} */ shot) => shot.mesh.position.distanceTo(ear) < SHOT_RANGE);
    for (const enemy of game.enemyManager?.enemies ?? []) {
      if (enemy.isActive === false || !enemy.mesh) continue;
      const boss = enemy.type?.name === 'boss', distance = enemy.mesh.position.distanceTo(ear);
      if ((danger && !boss) || distance > (boss ? BOSS_RANGE : ROBOT_RANGE) || behindRock(enemy.mesh.position, ear, colliders)) continue;
      danger = true; if (boss) this.bossUntil = now + CALM_AFTER_MS;
    }
    if (danger) this.dangerUntil = now + CALM_AFTER_MS;
    // The boss is gone: no need to wait for its music to run out.
    if (this.bossUntil > now && !(game.enemyManager?.enemies ?? []).some((/** @type {any} */ enemy) => enemy.isActive !== false && enemy.type?.name === 'boss')) this.bossUntil = -Infinity;
    this.forget(); // The title track, once it has faded out.
    // Fetch the fight's music before it is needed.
    this.load('combat');
    if (game.mission?.definition?.escape || game.levelManager?.currentLevel?.enemySpawns?.some?.((/** @type {any} */ spawn) => spawn.enemyType === 'boss')) this.load('escape');
  }

  /** Make `id` the music, once it is ready. @param {TrackId} id */
  want(id) {
    if (this.playing?.ended) { this.playing = null; this.current = null; } // Everything was stopped.
    if (this.current === id) return;
    if (this.audio.sounds[id]?.buffer) { this.play(id); return; }
    this.load(id);
    if (!this.playing && this.loads.get(id) === 'failed') this.play('fallback');
  }

  /** @param {TrackId | 'fallback'} id */
  play(id) {
    const { audio } = this, before = this.playing, urgent = id === 'combat' || id === 'escape';
    if (before && !before.ended) {
      if (this.current && this.current !== 'fallback') this.left.set(this.current, this.position());
      before.fadeOut(urgent ? FADE.in : FADE.out);
    }
    if (id === 'fallback') {
      if (!audio.sounds.backgroundMusic) audio.createSynthesizedSound('backgroundMusic');
      this.playing = audio.playSound('backgroundMusic', { isMusic: true, loop: true, volume: FALLBACK_VOLUME });
    } else {
      const { seconds, entry } = TRACKS[id];
      this.startedFrom = urgent ? entry : this.left.get(id) ?? entry; this.startedAt = audio.context.currentTime;
      this.playing = audio.playSound(id, { isMusic: true, loop: true, volume: VOLUME, fadeIn: urgent ? FADE.urgent : FADE.in,
        loopStart: LEAD_IN, loopEnd: LEAD_IN + seconds, offset: LEAD_IN + this.startedFrom });
    }
    this.current = this.playing ? id : null;
  }

  /** Seconds into the current track's loop. */
  position() {
    const id = /** @type {TrackId} */ (this.current);
    return (this.startedFrom + this.audio.context.currentTime - this.startedAt) % TRACKS[id].seconds;
  }

  /** @param {TrackId} id */
  load(id) {
    const { audio } = this, { context } = audio;
    if (audio.sounds[id]?.buffer || this.loads.has(id)) return;
    if (typeof context?.decodeAudioData !== 'function' || typeof globalThis.fetch !== 'function') { this.loads.set(id, 'failed'); return; }
    this.loads.set(id, 'loading'); this.forget();
    const Offline = globalThis.window?.OfflineAudioContext;
    fetch(`/music/${id}.mp3`).then(response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.arrayBuffer(); })
      .then(data => (Offline ? new Offline(2, 1, DECODE_RATE) : context).decodeAudioData(data))
      .then(buffer => {
        if (audio.context !== context) return;
        // A server that answers every address with the page itself cannot get this far, but a cut-off file could.
        if (buffer.duration < LEAD_IN + TRACKS[id].seconds) throw new Error('the file is incomplete');
        audio.sounds[id] = { buffer, playing: new Set(), isLoading: false }; this.loads.delete(id);
      })
      .catch(error => { this.loads.set(id, 'failed'); console.warn(`Music "${id}" could not be loaded: ${error?.message ?? error}`); });
  }

  /** Decoded music is large: drop what this part of the game does not use. */
  forget() {
    const { audio, game } = this, menu = game.session?.phase === 'menu', own = missionTrack(game.levelManager?.currentLevel, game.currentLevelIndex);
    for (const id of /** @type {TrackId[]} */ (Object.keys(TRACKS))) {
      const sound = audio.sounds[id];
      if (sound && !sound.playing.size && id !== this.current && (menu ? id !== 'menu' : id === 'menu' || (id !== own && (id === 'exploring' || id === 'deeper')))) delete audio.sounds[id];
    }
  }
}
