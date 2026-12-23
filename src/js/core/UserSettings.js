import { DEFAULT_DIFFICULTY, isDifficultyId } from './Difficulty.js';

export const SETTINGS_KEY = 'descended.settings.v1';
/** @type {import('../contracts.js').UserPreferences} */
export const DEFAULT_SETTINGS = Object.freeze({
  mouseSensitivity: 1, invertY: false, musicVolume: 0.4, effectsVolume: 0.6, muted: false,
  cameraView: 'cockpit', headlights: true, showHUD: true, difficulty: DEFAULT_DIFFICULTY,
  hitCues: true, ghost: true, vrComfort: 'gentle', vrWorldSize: 'large', vrRoll: 'slow', vrTurn: 'smooth', vrAutoLevel: true,
  soundOutput: 'headphones',
});
/** VR comfort vignette levels, weakest first. */
export const VR_COMFORT_LEVELS = /** @type {const} */ (['off', 'gentle', 'strong']);
/** How fast the ship rolls in VR. Rolling is the turn most likely to cause sickness. */
export const VR_ROLL_SPEEDS = /** @type {const} */ (['slow', 'normal', 'off']);
/** Sideways turning in VR: with the stick, or in quick steps with nothing sweeping past. */
export const VR_TURNS = /** @type {const} */ (['smooth', 'snap']);
/** How big the mine feels in VR, biggest first. */
export const VR_WORLD_SIZES = /** @type {const} */ (['large', 'medium', 'small']);

/** @param {unknown} source @param {number} fallback */
function volume(source, fallback) {
  return typeof source === 'number' && Number.isFinite(source)
    ? Math.round(Math.max(0, Math.min(1, source)) * 100) / 100 : fallback;
}

/** @param {unknown} source @param {import('../contracts.js').UserPreferences} [fallback] */
function normalize(source, fallback = DEFAULT_SETTINGS) {
  const record = source !== null && typeof source === 'object' ? source : {};
  const sensitivity = 'mouseSensitivity' in record ? record.mouseSensitivity : undefined;
  const invertY = 'invertY' in record ? record.invertY : undefined;
  const muted = 'muted' in record ? record.muted : undefined;
  return Object.freeze({
    mouseSensitivity: typeof sensitivity === 'number' && Number.isFinite(sensitivity)
      ? Math.round(Math.max(0.25, Math.min(3, sensitivity)) * 20) / 20 : fallback.mouseSensitivity,
    invertY: typeof invertY === 'boolean' ? invertY : fallback.invertY,
    musicVolume: volume('musicVolume' in record ? record.musicVolume : undefined, fallback.musicVolume),
    effectsVolume: volume('effectsVolume' in record ? record.effectsVolume : undefined, fallback.effectsVolume),
    muted: typeof muted === 'boolean' ? muted : fallback.muted,
    cameraView: 'cameraView' in record && (record.cameraView === 'hud' || record.cameraView === 'external' || record.cameraView === 'cockpit') ? record.cameraView : fallback.cameraView,
    headlights: 'headlights' in record && typeof record.headlights === 'boolean' ? record.headlights : fallback.headlights,
    showHUD: 'showHUD' in record && typeof record.showHUD === 'boolean' ? record.showHUD : fallback.showHUD,
    difficulty: 'difficulty' in record && isDifficultyId(record.difficulty) ? record.difficulty : fallback.difficulty,
    hitCues: 'hitCues' in record && typeof record.hitCues === 'boolean' ? record.hitCues : fallback.hitCues,
    ghost: 'ghost' in record && typeof record.ghost === 'boolean' ? record.ghost : fallback.ghost,
    vrComfort: 'vrComfort' in record && VR_COMFORT_LEVELS.includes(/** @type {any} */ (record.vrComfort)) ? /** @type {any} */ (record.vrComfort) : fallback.vrComfort,
    vrWorldSize: 'vrWorldSize' in record && VR_WORLD_SIZES.includes(/** @type {any} */ (record.vrWorldSize)) ? /** @type {any} */ (record.vrWorldSize) : fallback.vrWorldSize,
    vrRoll: 'vrRoll' in record && VR_ROLL_SPEEDS.includes(/** @type {any} */ (record.vrRoll)) ? /** @type {any} */ (record.vrRoll) : fallback.vrRoll,
    vrTurn: 'vrTurn' in record && VR_TURNS.includes(/** @type {any} */ (record.vrTurn)) ? /** @type {any} */ (record.vrTurn) : fallback.vrTurn,
    vrAutoLevel: 'vrAutoLevel' in record && typeof record.vrAutoLevel === 'boolean' ? record.vrAutoLevel : fallback.vrAutoLevel,
    soundOutput: 'soundOutput' in record && (record.soundOutput === 'headphones' || record.soundOutput === 'speakers') ? record.soundOutput : fallback.soundOutput,
  });
}

// Preferences outlive sessions. Storage failures never prevent flight or applying a change.
export default class UserSettings {
  /** @param {() => import('../contracts.js').SettingsStorage | undefined} [storageProvider]
   * @param {(values: import('../contracts.js').UserPreferences) => void} [onChange]
   */
  constructor(storageProvider = () => globalThis.window?.localStorage, onChange = () => {}) {
    this.onChange = onChange;
    this.values = DEFAULT_SETTINGS;
    /** @type {import('../contracts.js').SettingsSaveStatus} */
    this.saveStatus = 'ready';
    /** @type {import('../contracts.js').SettingsStorage | undefined} */
    this.storage = undefined;
    let raw;
    try {
      this.storage = storageProvider();
      if (!this.storage) this.saveStatus = 'unavailable';
      else raw = this.storage.getItem(SETTINGS_KEY);
    } catch {
      this.saveStatus = 'unavailable';
    }
    if (raw) {
      try {
        /** @type {unknown} */
        const saved = JSON.parse(raw);
        // New profiles start in the cockpit; saves from before the camera option existed keep the HUD view they knew.
        if (saved !== null && typeof saved === 'object' && 'version' in saved && saved.version === 1) this.values = normalize(saved, { ...DEFAULT_SETTINGS, cameraView: 'hud' });
      } catch { /* A malformed preference record falls back to defaults. */ }
    }
    this.onChange(this.values);
  }

  /** Untrusted saved/user data is validated here, rather than asserted to be settings.
   * @param {unknown} patch
   */
  update(patch) {
    this.values = normalize(patch, this.values);
    this.onChange(this.values);
    try {
      if (!this.storage) throw new Error('Storage unavailable');
      this.storage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, ...this.values }));
      this.saveStatus = 'saved';
    } catch {
      this.saveStatus = 'unavailable';
    }
    return this.values;
  }

  reset() { return this.update(DEFAULT_SETTINGS); }
}
