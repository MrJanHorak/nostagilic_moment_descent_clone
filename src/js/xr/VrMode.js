import * as THREE from 'three';
import { THEME_FONT } from '../ui/Theme.js';
import { traceShot } from '../utils/combatTrace.js';
import { neutralFlight } from '../core/GamepadInput.js';
import { failureCause } from '../core/MissionDebrief.js';
import PoseSmoother from './PoseSmoother.js';
import VrAutoLevel from './VrAutoLevel.js';
import { VR_WORLD_SCALE, VR_WORLD_SCALES } from './worldScale.js';
import VrComfort from './VrComfort.js';
import VrLowPower from './VrLowPower.js';
import VrMap from './VrMap.js';
import VrSplash from './VrSplash.js';
import VrPages from './VrPages.js';
import { wrapText } from './wrapText.js';
import VrMenu, { nextComfort, nextRoll, nextTurn, nextWorldSize, vrComfortContent, vrMenuContent } from './VrMenu.js';
import { XR_SNAP_ANGLE, XrButtonTracker, XrMenuStick, XrSnapTurn, handsBusy, readXrFlight } from './XrControllers.js';

/** VR prototype: fly a mission seated in a headset through WebXR.
 *
 * - The headset view hangs off the ship (`game.xrRig`); your head moves inside the
 *   cockpit, the ship still flies from the sticks. World scale: one metre of head
 *   movement is VR_WORLD_SCALE world units, so rooms feel twice their desktop size
 *   and the cabin fits inside the ship's collision sphere. The menu offers smaller worlds.
 * - The cabin keeps its own lit scene and is drawn in a second stereo pass on top of
 *   the world, so it never clips into walls.
 * - Moving things are drawn between simulation steps (PoseSmoother) so they do not
 *   judder on 72–120 Hz headsets: the ship, robots, shots and other pilots. The
 *   simulation itself is unchanged.
 * - HTML menus cannot be seen in a headset: VrMenu handles pause, mission end and
 *   failure (resume, restart, next mission, comfort, leave VR), and VrComfort draws
 *   the turning vignette and hit cue. In flight, a small cockpit panel shows the
 *   objective, radio and messages.
 *
 * Start a mission, pause it, and press "Enter VR". Leaving VR pauses a running mission. */

export { VR_WORLD_SCALE, VR_WORLD_SCALES };
/** Cabin size and height in metres around the seated head (the desktop cabin is built
 * for a 75° screen camera: about 3.7 units wide with the cowl 2.25 units ahead). */
export const VR_CABIN = Object.freeze({ scale: 0.36, lift: -0.06 });
/** Near/far for both passes: the headset has one depth range per session. */
export const VR_NEAR = 0.02, VR_FAR = 1000;
const PANEL_WIDTH = 1024, PANEL_HEIGHT = 288;
const PANEL_REFRESH_MS = 200;
/** A mission often ends with the trigger held: its menu takes no choice for this long (ms). */
export const END_MENU_HOLD_MS = 1200;
/** Browsers of standalone headsets (phone-class GPUs): these get the low-power profile. */
export const STANDALONE_BROWSER = /OculusBrowser|Quest|Pico|Wolvic/i;

/** Low-power profile and diagnostics from the page address: `vrscale` (0.5–1.5) sets the
 * headset render resolution, `vrstats` shows frame timing, `vrlowpower=0|1` forces the
 * profile off or on. @param {string} search @param {string} userAgent */
export function vrOptions(search, userAgent) {
  const params = new URLSearchParams(search);
  const scale = Number(params.get('vrscale'));
  const forced = params.get('vrlowpower');
  return {
    framebufferScale: params.has('vrscale') && Number.isFinite(scale) && scale >= 0.5 && scale <= 1.5 ? scale : null,
    stats: params.has('vrstats'),
    lowPower: forced === '1' ? true : forced === '0' ? false : STANDALONE_BROWSER.test(userAgent),
  };
}

/** @typedef {import('./XrControllers.js').XrHand} XrHand */

/** What the in-flight cockpit panel says: the objective line, then the current radio
 * message or newest notice. Pause and mission end use the VR menu instead.
 * @param {{ objective?: string, comms?: { label: string, text: string, tone?: string } | null, message?: { text: string, color: string } | null }} state */
export function panelContent({ objective = '', comms = null, message = null }) {
  const detail = comms ? `${comms.label}: ${comms.text}` : message?.text ?? '';
  const color = comms ? (comms.tone === 'log' ? '#ffd27a' : '#7fe3ef') : message?.color ?? '#e2f6fb';
  return { title: objective, color: '#e2f6fb', detail, detailColor: color };
}

export default class VrMode {
  /** @param {any} game the running Game, after its camera, renderer and cockpit exist */
  constructor(game) {
    this.game = game;
    this.supported = false; this.presenting = false; this.previewing = false;
    this.options = vrOptions(globalThis.location?.search ?? '', globalThis.navigator?.userAgent ?? '');
    /** Average real frame time (ms), for `?vrstats`. */ this.frameMs = 0;
    /** Average script time per frame (ms): if this is high the processor is the limit, not the graphics. */ this.scriptMs = 0;
    /** @type {number | undefined} */ this.lastFrameAt = undefined;
    /** @type {number | undefined} */ this.frameStartedAt = undefined;
    this.lowPower = new VrLowPower(game); this.autoLevel = new VrAutoLevel(); this.levelAt = 0;
    /** @type {any} */ this.session = null;
    this.buttons = new XrButtonTracker(); this.menuStick = new XrMenuStick(); this.snapTurn = new XrSnapTurn();
    /** A saved level to fly first, sent here by the level builder (`/?mine=key`). */
    this.requested = new URLSearchParams(globalThis.location?.search ?? '').get('mine');
    this.smoother = new PoseSmoother(() => this.movingObjects());
    this.menu = new VrMenu(); this.pages = new VrPages(game); this.map = new VrMap(); this.splash = new VrSplash(); this.pageKey = ''; this.menuOpensAt = 0;
    /** The level builder was chosen once; a second press leaves the mission. */
    this.leaving = false;
    this.comfort = new VrComfort();
    /** Last head pose relative to the rig, for room culling before the next frame. */
    this.headPosition = new THREE.Vector3(); this.headQuaternion = new THREE.Quaternion(); this.hasHead = false;
    /** A wide stand-in for both eyes: culling must keep everything either eye can see. */
    this.cullCamera = new THREE.PerspectiveCamera(140, 1.2, VR_NEAR, VR_FAR);
    /** @type {HTMLButtonElement | null} */ this.button = null;
    this.panelKey = ''; this.panelCheckedAt = -Infinity;
    this.panel = this.createPanel(); this.reticle = this.createReticle();
    if (game.cockpit) {
      // The vignette follows the head: it hangs off the cockpit camera, which the headset poses.
      game.cockpit.scene.add(this.panel.mesh, this.reticle, this.menu.mesh, this.map.mesh, this.splash.group, game.cockpit.camera);
      game.cockpit.camera.add(this.comfort.mesh);
    }
  }

  /** Everything the simulation moves each step: drawn between steps in VR. Online,
   * other ships already move smoothly from snapshots and are left alone. */
  *movingObjects() {
    const { game } = this;
    yield game.spaceship.group;
    for (const enemy of game.enemyManager?.enemies ?? []) if (enemy.isActive !== false) yield enemy.mesh;
    for (const shot of game.projectileManager?.projectiles ?? []) yield shot.mesh;
    for (const shot of game.projectileManager?.enemyProjectiles ?? []) yield shot.mesh;
    if (!game.online) for (const pilot of game.gameState?.pilots ?? []) if (!pilot.local) yield pilot.ship?.group;
  }

  /** In a headset, or the desktop layout preview (`?vrpreview`, development only). */
  get active() { return this.presenting || this.previewing; }

  /** The low-power profile is in effect (standalone headset, while presenting). */
  get lowPowerActive() { return this.active && this.options.lowPower; }

  /** World units per metre for the chosen world size. */
  get worldScale() { return VR_WORLD_SCALES[/** @type {keyof typeof VR_WORLD_SCALES} */ (this.game.settings?.values.vrWorldSize)] ?? VR_WORLD_SCALE; }

  /** Follow the low-power profile: cheaper mine, cabin and lights. */
  syncLowPower() { this.lowPower.sync(this.lowPowerActive); this.game.cockpit?.setLowPower?.(this.lowPowerActive); }

  /** Show the Enter VR button only where an immersive session can start.
   * @param {any} [nav] */
  async detect(nav = globalThis.navigator) {
    try { this.supported = !!(await nav?.xr?.isSessionSupported?.('immersive-vr')); } catch { this.supported = false; }
    if (this.supported) { this.createButton(); this.splash.prepare(); }
    return this.supported;
  }

  /** The name of the level the builder sent us to fly, if it is still there. */
  requestedName() {
    if (!this.requested) return '';
    try { return this.game.uiManager.userLibraries().levels.get(this.requested)?.document.name || ''; } catch { return ''; }
  }

  createButton() {
    if (this.button || typeof globalThis.document?.createElement !== 'function') return;
    const button = document.createElement('button');
    button.id = 'enter-vr'; button.type = 'button'; button.className = 'dk-btn dk-primary';
    const own = this.requestedName();
    button.textContent = own ? `Fly “${own}” in VR` : 'Enter VR'; button.hidden = true;
    button.title = 'Fly in a VR headset. The mission stays paused until you choose Resume or press Y.';
    // The theme positions its own buttons, so the corner belongs to a holder.
    const corner = document.createElement('div');
    const build = document.createElement('a');
    build.id = 'build-in-vr'; build.className = 'dk-btn'; build.href = '/editor.html'; build.hidden = true;
    build.textContent = 'Build levels in VR'; build.title = 'Opens the level designer; press Build in VR there.';
    build.addEventListener('click', event => event.stopPropagation());
    corner.append(build, button);
    Object.assign(corner.style, { position: 'fixed', right: '20px', bottom: '20px', zIndex: '10000', display: 'flex', gap: '10px' });
    button.addEventListener('click', event => { event.stopPropagation(); void this.enter(); });
    document.body.append(corner); this.button = button; this.buildLink = build;
  }

  /** The button is for a mission in progress, or the main menu, where VR opens the mission list. */
  updateButton() {
    if (!this.button) return;
    const hidden = this.presenting || !(['playing', 'paused'].includes(this.game.session.phase) || this.atMainMenu());
    if (this.button.hidden !== hidden) this.button.hidden = hidden;
    const noBuild = this.presenting || !this.atMainMenu();
    if (this.buildLink && this.buildLink.hidden !== noBuild) this.buildLink.hidden = noBuild;
  }

  atMainMenu() {
    const screen = this.game.uiManager?.startScreen;
    return this.game.session.phase === 'menu' && !this.game.online && !!screen?.isConnected && screen.style.display !== 'none';
  }

  async enter() {
    const xr = /** @type {any} */ (globalThis.navigator)?.xr, renderer = this.game.renderer;
    if (!xr || !renderer?.xr || this.session) return false;
    // Keep the mission still while the player puts the headset on.
    if (this.game.session.phase === 'playing') this.game.pauseGame();
    try {
      const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local'] });
      // Seated: the origin is where the head starts, not the floor.
      renderer.xr.setReferenceSpaceType('local');
      if (this.options.framebufferScale !== null) renderer.xr.setFramebufferScaleFactor(this.options.framebufferScale);
      await renderer.xr.setSession(session);
      // From the main menu: the next campaign mission waits, paused, behind the mission list.
      const choosing = this.game.session.phase === 'menu';
      const own = choosing && this.requested ? this.requested : ''; this.requested = null;
      if (own && this.button) this.button.textContent = 'Enter VR';
      const flying = own ? this.flyOwn(`level:${own}`) : false;
      if (choosing) { if (!flying) this.game.continueCampaign(); this.game.pauseGame(); }
      this.start(session);
      if (choosing && !flying) this.openPage('missions');
      if (!this.game.online) this.splash.show(); // A match does not wait.
      return true;
    } catch (error) {
      console.warn('VR session failed to start:', error);
      this.game.uiManager?.showMessage('VR could not start. Check the headset is connected and awake.', 3200, '#ff9944');
      return false;
    }
  }

  exit() { try { this.session?.end(); } catch { this.end(); } }

  /** @param {any} session */
  start(session) {
    this.session = session; this.presenting = true;
    session.addEventListener('end', () => this.end(), { once: true });
    // The system menu or taking the headset off: hold the mission.
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') this.game.pauseGame(); });
    this.game.releasePointerLock();
    this.buttons.reset(); this.menuStick.reset(); this.snapTurn.reset(); this.smoother.reset(); this.comfort.reset(); this.hasHead = false; this.panelKey = '';
    this.applyLayout(true);
    this.syncLowPower(); this.frameMs = this.scriptMs = 0; this.lastFrameAt = undefined;
    this.updateButton();
  }

  end() {
    if (!this.presenting) return;
    this.presenting = false; this.session = null;
    if (this.game.inputManager) this.game.inputManager.xrAnalog = neutralFlight();
    this.pages.close(); this.map.reset(); this.splash.hide();
    this.applyLayout(this.previewing); this.syncLowPower();
    // Back at the desk: the HTML pause menu takes over.
    this.game.pauseGame();
    this.updateButton();
  }

  /** @param {boolean} on */
  applyLayout(on) {
    const { game } = this;
    game.xrRig?.scale.setScalar(on && this.presenting ? this.worldScale : 1);
    game.camera.near = on ? VR_NEAR : 0.1;
    game.camera.fov = this.previewing && on ? 90 : 75;
    game.camera.updateProjectionMatrix();
    if (on) game.shipView.mode = 'cockpit'; else game.shipView.apply(game.settings.values);
    this.panel.mesh.visible = this.reticle.visible = on;
    if (!on) { this.menu.show(null); this.comfort.reset(); }
  }

  /** Desktop check of the VR cabin, panel and reticle without a headset. @param {boolean} on */
  preview(on) { this.previewing = on; this.applyLayout(on || this.presenting); this.smoother.reset(); }

  /** Cabin layout for CockpitView.render, or null outside VR. */
  cockpitLayout() {
    return this.active ? { ...VR_CABIN, near: VR_NEAR, far: VR_FAR, fov: this.previewing && !this.presenting ? 90 : 75 } : null;
  }

  /** Each frame after the simulation steps, before the world is posed and drawn. */
  beforeRender() {
    this.updateButton();
    // Back at the main menu (connection lost, left the room): nothing to fly in VR, and
    // the menus are HTML, so return to the desktop.
    if (this.presenting && this.game.session.phase === 'menu') { this.exit(); return; }
    if (!this.active) {
      // Monitors faster than the simulation: draw between its steps here too.
      if (this.game.session.phase === 'playing') this.smooth();
      return;
    }
    // A settings change re-applies the saved camera view; a headset always flies from the cockpit.
    this.game.shipView.mode = 'cockpit';
    this.syncLowPower();
    const started = globalThis.performance?.now?.() ?? Date.now();
    if (this.splash.update(this.lastFrameAt === undefined ? 0 : (started - this.lastFrameAt) / 1000)) {
      if (this.buttons.presses(this.hands()).some(action => action === 'fire' || action === 'interact')) this.splash.skip();
    } else if (this.presenting) this.pollControllers();
    this.smooth();
    this.updateMenu();
    const flying = this.game.session.phase === 'playing';
    this.reticle.visible = flying;
    this.panel.mesh.visible = !this.menu.content && !this.map.studying;
    this.updateReticle();
    this.updatePanel();
    const now = globalThis.performance?.now?.() ?? Date.now();
    if (this.lastFrameAt !== undefined) this.frameMs += ((now - this.lastFrameAt) - this.frameMs) * 0.05;
    this.comfort.update(this.lastFrameAt === undefined ? 0 : (now - this.lastFrameAt) / 1000, {
      quaternion: this.game.spaceship.group.quaternion, health: this.game.gameState.playerHealth,
      level: this.game.settings.values.vrComfort ?? 'gentle', flying, flashes: this.game.settings.values.hitCues !== false });
    this.map.update(this.game, ['playing', 'paused'].includes(this.game.session.phase) && !this.pages.page, now);
    this.lastFrameAt = now;
  }

  /** Draw moving things, and the effects attached to them, between simulation steps. */
  smooth() {
    const { stepper, enemyManager } = this.game;
    this.smoother.apply(stepper.alpha);
    enemyManager?.effectsManager?.present?.((1 - stepper.alpha) * stepper.step * 1000);
  }

  /** Start something from My Levels: `level:key` or `campaign:key:index`. HTML briefings cannot
   * be seen in a headset, so a campaign's shows as a message. @param {string} choice @returns {boolean} */
  flyOwn(choice) {
    const { game } = this, [kind, key, index] = choice.split(':');
    try {
      if (kind === 'campaign') {
        const found = game.userCampaignMission(key, Number(index));
        if (!found) throw new Error('That campaign mission is no longer available.');
        game.startLevelDocument(found.entry.document, { key, missionId: found.mission.id });
        if (found.mission.briefing) game.uiManager?.showMessage?.(found.mission.briefing, 9000, '#ffd27a');
      } else {
        const { levels } = game.uiManager.userLibraries(); levels.sync();
        const entry = levels.get(key);
        if (!entry) throw new Error('That level is no longer in My Levels.');
        game.startLevelDocument(entry.document);
      }
    } catch (error) { this.pages.notice = error instanceof Error ? error.message : String(error); return false; }
    this.pages.close(); this.smoother.reset();
    return true;
  }

  /** The next mission, without the HTML briefing of a user campaign. */
  flyNext() {
    const { game } = this, index = game.userCampaign ? game.nextUserCampaignIndex() : null;
    if (index !== null) { if (!this.flyOwn(`campaign:${game.userCampaign.key}:${index}`)) { const { notice } = this.pages; this.openPage('levels'); this.pages.notice = notice; } return; }
    this.pages.close(); game.nextMission(); this.smoother.reset();
  }

  /** @param {import('./VrPages.js').VrPage} page */
  openPage(page) {
    this.updateMenu(); // Settle on the current attempt first: a new one closes open pages.
    this.pages.open(page); this.updateMenu();
    if (page === 'missions') this.menu.focusOn(this.pages.nextMissionAction());
  }

  /** Study the map in place of the pause menu, or go back to the menu. @param {boolean} on */
  studyMap(on) {
    if (on && (this.game.session.phase !== 'paused' || this.pages.page)) return;
    this.map.study(on, this.game.spaceship.group.quaternion); this.updateMenu();
    if (!on) this.menu.focusOn('map');
  }

  /** The pause / mission end menu, refreshed from the session each frame. */
  updateMenu() {
    const { game } = this, phase = game.session.phase;
    // A new attempt or a change of phase starts at the first screen again.
    const key = `${game.session.id}|${phase}`;
    if (key !== this.pageKey) {
      this.pageKey = key; this.pages.close(); this.leaving = false; this.map.study(false);
      this.menuOpensAt = ['completed', 'dead'].includes(phase) ? (globalThis.performance?.now?.() ?? Date.now()) + END_MENU_HOLD_MS : 0;
    }
    if (this.map.studying) { this.menu.show(null); return; } // The model takes the menu's place.
    if (this.pages.page) {
      this.menu.show(this.pages.page === 'comfort' ? vrComfortContent(game.settings.values) : this.pages.content());
      return;
    }
    const hasNext = phase === 'completed' && !game.lastDaily && (game.userCampaign ? game.nextUserCampaignIndex?.() !== null : game.nextMissionIndex?.() !== -1);
    this.menu.show(vrMenuContent({
      phase, leaving: this.leaving, hasNext: hasNext && !game.online, online: game.online?.room ?? null,
      objective: game.uiManager?.guideSummary?.textContent || '',
      rating: game.lastRating ?? null, debrief: game.lastDebrief ?? null, credits: game.lastCredits ?? null,
      failure: phase === 'dead' ? (game.failureReason === 'reactor' ? 'The reactor went critical before you got out.' : failureCause(game.runStats)) : null,
    }));
  }

  /** @param {import('./VrMenu.js').VrMenuAction | null} action */
  choose(action) {
    const { game } = this;
    if (!action) return;
    const confirmed = this.leaving && action === 'builder'; this.leaving = action === 'builder';
    if (action === 'page:missions') this.openPage('missions');
    else if (action.startsWith('mission:')) { if (!game.online) { this.pages.close(); game.selectLevel(Number(action.slice(8))); this.smoother.reset(); } }
    else if (action === 'resume') game.resumeGame();
    else if (action === 'map') this.studyMap(true);
    else if (action === 'restart' && !game.online) { this.pages.close(); game.restartLevel(); this.smoother.reset(); }
    else if (action === 'next' && !game.online) this.flyNext();
    else if (action === 'builder') { if (confirmed && !game.online) { this.exit(); globalThis.location?.assign('/editor.html'); } }
    else if (action === 'comfort') game.settings.update({ vrComfort: nextComfort(game.settings.values.vrComfort ?? 'gentle') });
    else if (action === 'daily') { if (!game.online) { this.pages.close(); game.startDailyChallenge(); this.smoother.reset(); } }
    else if (action.startsWith('own:')) { if (!game.online) this.flyOwn(action.slice(4)); }
    else if (action === 'turn') game.settings.update({ vrTurn: nextTurn(game.settings.values.vrTurn ?? 'smooth') });
    else if (action === 'roll') game.settings.update({ vrRoll: nextRoll(game.settings.values.vrRoll ?? 'slow') });
    else if (action === 'level') game.settings.update({ vrAutoLevel: game.settings.values.vrAutoLevel === false });
    else if (action === 'world') {
      game.settings.update({ vrWorldSize: nextWorldSize(game.settings.values.vrWorldSize ?? 'large') });
      if (this.presenting) game.xrRig?.scale.setScalar(this.worldScale);
    } else if (action === 'leave') this.exit();
    else this.pages.choose(action);
  }

  /** The camera that decides which rooms are drawn this frame. */
  cullingCamera() {
    const { camera, xrRig } = this.game;
    if (!this.presenting || !this.hasHead || !xrRig) return camera;
    xrRig.updateWorldMatrix(true, false);
    const head = new THREE.Matrix4().compose(this.headPosition, this.headQuaternion, new THREE.Vector3(1, 1, 1));
    new THREE.Matrix4().multiplyMatrices(xrRig.matrixWorld, head).decompose(this.cullCamera.position, this.cullCamera.quaternion, new THREE.Vector3());
    this.cullCamera.updateMatrixWorld(true);
    return this.cullCamera;
  }

  /** After the world pass: the renderer has posed the camera from the headset. */
  afterWorldRender() {
    if (!this.presenting) return;
    this.headPosition.copy(this.game.camera.position); this.headQuaternion.copy(this.game.camera.quaternion);
    this.hasHead = true;
  }

  /** End of frame: the simulation gets its exact pose back. */
  afterRender() {
    this.smoother.restore(); this.lowPower.showSkipped();
    if (this.frameStartedAt === undefined) return;
    this.scriptMs += ((globalThis.performance?.now?.() ?? Date.now()) - this.frameStartedAt - this.scriptMs) * 0.05;
    this.frameStartedAt = undefined;
  }

  /** Start of the frame, before the simulation steps. */
  beginFrame() { if (this.active) this.frameStartedAt = globalThis.performance?.now?.() ?? Date.now(); }

  /** @returns {XrHand[]} */
  hands() {
    /** @type {XrHand[]} */ const hands = [];
    for (const source of this.session?.inputSources ?? []) hands.push({ handedness: source.handedness, gamepad: source.gamepad ?? null });
    return hands;
  }

  pollControllers() {
    const { game } = this, input = game.inputManager;
    const hands = this.hands(), phase = game.session.phase;
    if (input) input.xrAnalog = phase === 'playing'
      ? readXrFlight(hands, { invertY: game.controls?.values.invertStickY, sensitivity: game.controls?.values.stickSensitivity, roll: game.settings?.values.vrRoll ?? 'slow', snap: game.settings?.values.vrTurn === 'snap' })
      : neutralFlight();
    this.snap(hands);
    this.levelShip(hands);
    const step = this.menuStick.move(hands), studying = this.map.studying;
    if (studying) this.map.steer(hands, this.lastFrameAt === undefined ? 0 : ((globalThis.performance?.now?.() ?? Date.now()) - this.lastFrameAt) / 1000);
    for (const action of this.buttons.presses(hands)) {
      if (game.session.phase === 'playing') {
        if (action === 'pause') game.togglePause(); else if (action === 'map') this.map.toggle(); else input?.performAction(action);
        continue;
      }
      if (this.map.studying) {
        if (action === 'pause') game.resumeGame(); else if (action !== 'headlights') this.studyMap(false);
        continue;
      }
      // In a menu: trigger or A picks the focused item; B goes back a page; Y resumes from pause.
      if (action === 'weaponNext') { this.pages.back(); continue; }
      if (action === 'map') { this.studyMap(true); continue; }
      if (action === 'pause' && game.session.phase === 'paused') { game.resumeGame(); continue; }
      if (action === 'fire' || action === 'interact') {
        this.updateMenu();
        if ((globalThis.performance?.now?.() ?? Date.now()) >= this.menuOpensAt) this.choose(this.menu.selected());
        return;
      }
    }
    if (game.session.phase !== 'playing') { this.updateMenu(); if (step && !studying) { this.pages.disarm(); this.menu.move(step); } }
  }

  /** Snap turn: the ship turns at once, like mouse look on the desktop. @param {XrHand[]} hands */
  snap(hands) {
    const { game } = this, values = game.settings?.values;
    if (values?.vrTurn !== 'snap' || game.session.phase !== 'playing' || game.gameState.localPilot?.alive === false) { this.snapTurn.reset(); return; }
    const step = this.snapTurn.move(hands, { rolls: values.vrRoll !== 'off' });
    if (!step) return;
    const yaw = -step * XR_SNAP_ANGLE;
    game.spaceship.rotate(yaw, 0); game.online?.addLook(yaw, 0);
    this.comfort.jump(); // Nothing swept past: the vignette stays open.
  }

  /** Hands off the controls for a moment: roll slowly upright. @param {XrHand[]} hands */
  levelShip(hands) {
    const { game } = this, input = game.inputManager, now = globalThis.performance?.now?.() ?? Date.now();
    const delta = (now - this.levelAt) / 1000; this.levelAt = now;
    if (!input || game.session.phase !== 'playing') { this.autoLevel.reset(); return; }
    const ship = game.spaceship;
    const rate = this.autoLevel.update(delta, { quaternion: ship.group.quaternion, busy: handsBusy(hands), enabled: game.settings?.values.vrAutoLevel !== false });
    if (rate) input.xrAnalog[rate > 0 ? 'rollLeft' : 'rollRight'] = Math.abs(rate) / (ship.rotationSpeed * ship.hangarTurn);
  }

  createReticle() {
    const reticle = new THREE.Mesh(new THREE.RingGeometry(0.55, 1, 32), new THREE.MeshBasicMaterial({ color: 0x9cf6ff, transparent: true, opacity: 0.85, toneMapped: false, depthTest: false }));
    reticle.name = 'vrReticle'; reticle.renderOrder = 10; reticle.visible = false;
    return reticle;
  }

  /** The reticle sits on whatever the nose points at, so both eyes converge on the target. */
  updateReticle() {
    const { spaceship, levelManager } = this.game;
    const start = spaceship.group.position;
    const end = new THREE.Vector3(0, 0, -100).applyQuaternion(spaceship.group.quaternion).add(start);
    const point = traceShot(start, end, { colliders: levelManager?.solidColliders ?? [] })?.point ?? end;
    // Cockpit space is metres; world distance d is d / worldScale metres away.
    const metres = THREE.MathUtils.clamp(start.distanceTo(point) / this.worldScale, 1.2, 200);
    this.reticle.position.set(0, 0, -metres);
    this.reticle.scale.setScalar(metres * 0.011);
  }

  createPanel() {
    const canvas = typeof globalThis.document?.createElement === 'function' ? globalThis.document.createElement('canvas') : null;
    if (canvas) { canvas.width = PANEL_WIDTH; canvas.height = PANEL_HEIGHT; }
    const ctx = canvas?.getContext?.('2d') ?? null;
    const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (texture) { texture.colorSpace = THREE.SRGBColorSpace; texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false; }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56 * PANEL_HEIGHT / PANEL_WIDTH),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthTest: false }));
    // Just under the line of sight, tilted to face the seated pilot.
    mesh.name = 'vrPanel'; mesh.position.set(0, -0.135, -0.8); mesh.rotation.x = -0.17; mesh.renderOrder = 11; mesh.visible = false;
    return { mesh, ctx, texture };
  }

  updatePanel() {
    const now = globalThis.performance?.now?.() ?? Date.now();
    if (now - this.panelCheckedAt < PANEL_REFRESH_MS) return;
    this.panelCheckedAt = now;
    const ui = this.game.uiManager;
    const content = panelContent({
      objective: ui?.guideSummary?.textContent || ui?.guidePrimary?.textContent || '',
      comms: ui?.comms?.showing ?? null,
      message: ui?.messages?.visible?.().at(-1) ?? null,
    });
    const info = this.game.renderer?.info?.render;
    // `?vrstats`: frame rate, frame and script time, and draw calls, for headset performance checks.
    const stats = this.options.stats && this.frameMs > 0
      ? `${Math.round(1000 / this.frameMs)} fps · ${this.frameMs.toFixed(1)} ms · script ${this.scriptMs.toFixed(1)} · ${info?.calls ?? 0} calls${this.lowPowerActive ? ' · low power' : ''}` : '';
    const key = JSON.stringify([content, stats]);
    if (key === this.panelKey) return;
    this.panelKey = key;
    const { ctx, texture } = this.panel;
    if (!ctx || !texture) return;
    ctx.clearRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    if (!content.title && !content.detail && !stats) { texture.needsUpdate = true; return; }
    ctx.fillStyle = 'rgba(4, 12, 18, 0.82)'; ctx.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    ctx.strokeStyle = '#1f4a5c'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, PANEL_WIDTH - 4, PANEL_HEIGHT - 4);
    ctx.textBaseline = 'top';
    ctx.font = `700 40px ${THEME_FONT}`; ctx.fillStyle = content.color;
    const [title = ''] = wrapText(ctx, content.title, PANEL_WIDTH - 48, 1);
    ctx.fillText(title, 24, 22);
    ctx.font = `500 34px ${THEME_FONT}`; ctx.fillStyle = content.detailColor ?? '#c9e6ee';
    wrapText(ctx, content.detail, PANEL_WIDTH - 48, stats ? 3 : 4).forEach((line, i) => ctx.fillText(line, 24, 84 + i * 46));
    if (stats) { ctx.font = '26px monospace'; ctx.fillStyle = '#ffd08a'; ctx.textAlign = 'right'; ctx.fillText(stats, PANEL_WIDTH - 24, PANEL_HEIGHT - 42); ctx.textAlign = 'left'; }
    texture.needsUpdate = true;
  }
}
