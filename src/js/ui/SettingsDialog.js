import { DIFFICULTIES, DIFFICULTY_ORDER } from '../core/Difficulty.js';
import createControlsPanel from './ControlsPanel.js';
import { installTheme } from './Theme.js';

// One modal at a time. Native modality supplies background inertness; Tab edges stay inside.
export default class SettingsDialog {
  /** @param {import('../core/UserSettings.js').default} settings
   * @param {import('../core/ControlBindings.js').default | null} [controls] */
  constructor(settings, controls = null) {
    this.settings = settings;
    this.controls = controls;
    /** @type {HTMLDialogElement | null} */
    this.dialog = null;
    /** @type {HTMLElement | SVGElement | null} */
    this.returnFocus = null;
  }

  get isOpen() { return !!this.dialog?.open; }

  open() {
    if (this.isOpen) return;
    const active = document.activeElement;
    this.returnFocus = active instanceof HTMLElement || active instanceof SVGElement ? active : null;
    const dialog = document.createElement('dialog');
    dialog.className = 'control-settings';
    dialog.setAttribute('aria-labelledby', 'control-settings-title');
    installTheme();
    dialog.innerHTML = `
      <style>
        .control-settings { box-sizing: border-box; width: min(960px, calc(100vw - 32px));
          max-height: calc(100dvh - 32px); overflow: auto; padding: 22px 28px;
          background: linear-gradient(180deg, #0a1a23, #050d13); color: #cafaff; border: 1px solid #1f4a5c; border-radius: 6px;
          box-shadow: 0 0 0 1px #000a, 0 24px 70px #000a, inset 0 1px 0 #22d3ee2e; font: 16px/1.4 var(--dk-font, Arial), sans-serif; }
        .control-settings::backdrop { background: #000b; }
        .control-settings h2 { margin: 0 0 14px; color: white; font: 400 26px/1.1 var(--dk-heading, Arial); letter-spacing: 0.08em; }
        .control-settings .settings-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 4px 28px; }
        .control-settings section { min-width: 0; }
        .control-settings h3 { margin: 6px 0 4px; padding-bottom: 6px; border-bottom: 1px solid #1f4a5c; color: #8fb6c3; font: 600 15px/1.2 var(--dk-font, Arial); letter-spacing: 0.06em; }
        .control-settings label { display: block; margin: 12px 0 6px; }
        .control-settings input[type=range] { width: 100%; accent-color: #45e5ed; }
        .control-settings input[type=checkbox] { accent-color: #45e5ed; width: 18px; height: 18px; vertical-align: middle; margin: 0 6px 0 0; }
        .control-settings select { font: inherit; color: #e2f6fb; background: #0e222d; border: 1px solid #2f6a7c; border-radius: 3px; padding: 6px 8px; max-width: 100%; }
        .control-settings input:focus-visible, .control-settings button:focus-visible, .control-settings select:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
        .control-settings p { line-height: 1.45; }
        .control-settings .settings-hint { font-size: 13px; color: #8fb6c3; margin: 6px 0 0; }
        .control-settings .settings-actions { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-top: 16px; }
        .control-settings button { padding: 10px 16px; border: 1px solid #00aaff; border-radius: 5px; background: #003048; color: white; font: inherit; cursor: pointer; }
        .control-settings .settings-save-status { margin: 8px 0 0; min-height: 1.2em; font-size: 13px; color: #8fb6c3; }
      </style>
      <h2 id="control-settings-title">GAME SETTINGS</h2>
      <div class="settings-groups">
        <section aria-labelledby="settings-flight">
          <h3 id="settings-flight">Flight</h3>
          <label for="mouse-sensitivity">Mouse sensitivity <output id="sensitivity-value" for="mouse-sensitivity"></output></label>
          <input id="mouse-sensitivity" type="range" min="0.25" max="3" step="0.05" aria-describedby="sensitivity-hint" autofocus>
          <p id="sensitivity-hint" class="settings-hint">0.25× slow, 1× default, 3× fast</p>
          <label><input id="invert-mouse-y" type="checkbox" aria-describedby="invert-hint"> Invert mouse Y</label>
          <p id="invert-hint" class="settings-hint">Moving the mouse up pitches the ship down.</p>
          <label for="difficulty-level">Difficulty</label><select id="difficulty-level" aria-describedby="difficulty-hint">${DIFFICULTY_ORDER.map(id => `<option value="${id}">${DIFFICULTIES[id].label}</option>`).join('')}</select>
          <p id="difficulty-hint" class="settings-hint"></p>
        </section>
        <section aria-labelledby="settings-display">
          <h3 id="settings-display">Display</h3>
          <label for="camera-view">Ship camera</label><select id="camera-view"><option value="hud">HUD / first person</option><option value="external">External chase camera</option><option value="cockpit">Immersive cockpit</option></select>
          <label><input id="ship-headlights" type="checkbox"> Ship headlights</label>
          <label><input id="show-flight-hud" type="checkbox"> Show flight HUD</label>
          <label><input id="hit-cues" type="checkbox" aria-describedby="hit-cues-hint"> Visual hit cues</label>
          <p id="hit-cues-hint" class="settings-hint">A marker on the crosshair when your shots hit, and a coloured glow on the screen edge where you are hit from. Turn off to avoid flashing.</p>
          <label><input id="ghost-route" type="checkbox" aria-describedby="ghost-route-hint"> Personal-best ghost</label>
          <p id="ghost-route-hint" class="settings-hint">A faint marker flies the route of your fastest clear of a mission, so you can race it. Kept in this browser only.</p>
          <p class="settings-hint">In flight: C cycles the camera, M expands the map, L toggles headlights, H toggles instruments (default keys).</p>
        </section>
        <section aria-labelledby="settings-sound">
          <h3 id="settings-sound">Sound</h3>
          <label for="music-volume">Music volume <output id="music-volume-value" for="music-volume"></output></label>
          <input id="music-volume" type="range" min="0" max="100" step="1">
          <label for="effects-volume">Effects volume <output id="effects-volume-value" for="effects-volume"></output></label>
          <input id="effects-volume" type="range" min="0" max="100" step="1">
          <label for="sound-output">3D sound for</label><select id="sound-output" aria-describedby="sound-output-hint"><option value="headphones">Headphones</option><option value="speakers">Speakers</option></select>
          <p id="sound-output-hint" class="settings-hint">Headphones also tell behind from in front and above from below. A VR headset always uses that.</p>
          <label><input id="mute-audio" type="checkbox" aria-describedby="mute-hint"> Mute all audio</label>
          <p id="mute-hint" class="settings-hint">Mute keeps your volume levels. Audio stays silent while the game is paused.</p>
        </section>
      </div>
      <p class="settings-save-status" role="status" aria-label="Settings saving status" aria-live="polite"></p>
      <div class="settings-actions"><button type="button" class="settings-reset dk-btn">Reset to defaults</button>
        <button type="button" class="settings-done dk-btn dk-primary">Done</button></div>`;
    const controlsPanel = this.controls ? createControlsPanel(this.controls) : null;
    if (controlsPanel) dialog.querySelector('.settings-save-status')?.before(controlsPanel.element);
    // These controls are owned by the fixed markup above; fail locally if it drifts.
    const difficulty = dialog.querySelector('select#difficulty-level');
    const difficultyHint = dialog.querySelector('p#difficulty-hint');
    const sensitivity = dialog.querySelector('input#mouse-sensitivity');
    const invert = dialog.querySelector('input#invert-mouse-y');
    const music = dialog.querySelector('input#music-volume');
    const effects = dialog.querySelector('input#effects-volume');
    const mute = dialog.querySelector('input#mute-audio');
    const soundOutput = dialog.querySelector('select#sound-output');
    const cameraView = dialog.querySelector('select#camera-view');
    const headlights = dialog.querySelector('input#ship-headlights');
    const showHUD = dialog.querySelector('input#show-flight-hud');
    const hitCues = dialog.querySelector('input#hit-cues');
    const ghost = dialog.querySelector('input#ghost-route');
    const musicOutput = dialog.querySelector('output#music-volume-value');
    const effectsOutput = dialog.querySelector('output#effects-volume-value');
    const output = dialog.querySelector('output#sensitivity-value');
    const status = dialog.querySelector('.settings-save-status');
    const reset = dialog.querySelector('button.settings-reset');
    const done = dialog.querySelector('button.settings-done');
    if (!(sensitivity instanceof HTMLInputElement) || !(invert instanceof HTMLInputElement) ||
      !(music instanceof HTMLInputElement) || !(effects instanceof HTMLInputElement) ||
      !(mute instanceof HTMLInputElement) || !(soundOutput instanceof HTMLSelectElement) || !(cameraView instanceof HTMLSelectElement) || !(headlights instanceof HTMLInputElement) || !(showHUD instanceof HTMLInputElement) || !(hitCues instanceof HTMLInputElement) || !(ghost instanceof HTMLInputElement) || !musicOutput || !effectsOutput ||
      !output || !status || !(reset instanceof HTMLButtonElement) || !(done instanceof HTMLButtonElement) ||
      !(difficulty instanceof HTMLSelectElement) || !difficultyHint) {
      throw new Error('Settings dialog controls are missing');
    }
    const refresh = () => {
      difficulty.value = this.settings.values.difficulty;
      difficultyHint.textContent = `${DIFFICULTIES[this.settings.values.difficulty].summary}. Applies when a mission starts or restarts.`;
      sensitivity.value = String(this.settings.values.mouseSensitivity);
      invert.checked = this.settings.values.invertY;
      music.value = String(Math.round(this.settings.values.musicVolume * 100));
      effects.value = String(Math.round(this.settings.values.effectsVolume * 100));
      mute.checked = this.settings.values.muted; soundOutput.value = this.settings.values.soundOutput;
      cameraView.value = this.settings.values.cameraView; headlights.checked = this.settings.values.headlights; showHUD.checked = this.settings.values.showHUD;
      hitCues.checked = this.settings.values.hitCues;
      ghost.checked = this.settings.values.ghost;
      musicOutput.textContent = `${music.value}%`;
      effectsOutput.textContent = `${effects.value}%`;
      output.textContent = `${this.settings.values.mouseSensitivity.toFixed(2)}×`;
      status.textContent = this.settings.saveStatus === 'unavailable'
        ? 'Changes apply now, but could not be saved in this browser.'
        : this.settings.saveStatus === 'saved' ? 'Saved on this browser. Changes apply immediately.'
          : 'Changes apply immediately and are saved on this browser.';
    };
    difficulty.addEventListener('change', () => { this.settings.update({ difficulty: difficulty.value }); refresh(); });
    sensitivity.addEventListener('input', () => { this.settings.update({ mouseSensitivity: Number(sensitivity.value) }); refresh(); });
    invert.addEventListener('change', () => { this.settings.update({ invertY: invert.checked }); refresh(); });
    music.addEventListener('input', () => { this.settings.update({ musicVolume: Number(music.value) / 100 }); refresh(); });
    effects.addEventListener('input', () => { this.settings.update({ effectsVolume: Number(effects.value) / 100 }); refresh(); });
    mute.addEventListener('change', () => { this.settings.update({ muted: mute.checked }); refresh(); });
    soundOutput.addEventListener('change', () => { this.settings.update({ soundOutput: soundOutput.value }); refresh(); });
    cameraView.addEventListener('change', () => { this.settings.update({ cameraView: cameraView.value }); refresh(); });
    headlights.addEventListener('change', () => { this.settings.update({ headlights: headlights.checked }); refresh(); });
    showHUD.addEventListener('change', () => { this.settings.update({ showHUD: showHUD.checked }); refresh(); });
    hitCues.addEventListener('change', () => { this.settings.update({ hitCues: hitCues.checked }); refresh(); });
    ghost.addEventListener('change', () => { this.settings.update({ ghost: ghost.checked }); refresh(); });
    reset.addEventListener('click', () => { this.settings.reset(); refresh(); });
    done.addEventListener('click', () => this.close());
    // Escape closes only this dialog; slider arrows and F never reach gameplay handlers.
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (controlsPanel?.handleKey(event)) return;
      if (event.key !== 'Tab') return;
      if (!event.shiftKey && document.activeElement === done) {
        event.preventDefault(); sensitivity.focus();
      } else if (event.shiftKey && document.activeElement === sensitivity) {
        event.preventDefault(); done.focus();
      }
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); if (!controlsPanel?.listening) this.close(); });
    refresh();
    document.body.appendChild(dialog);
    this.dialog = dialog;
    dialog.showModal();
  }

  /** @param {boolean} [restoreFocus] */
  close(restoreFocus = true) {
    if (!this.dialog) return;
    this.dialog.close();
    this.dialog.remove();
    this.dialog = null;
    if (restoreFocus && this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }
}
