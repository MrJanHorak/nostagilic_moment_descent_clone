import * as THREE from 'three';
import { traceShot } from '../utils/combatTrace.js';
import { neutralFlight } from '../core/GamepadInput.js';
import PoseSmoother from './PoseSmoother.js';
import { XrButtonTracker, readXrFlight } from './XrControllers.js';

/** VR prototype: fly a mission seated in a headset through WebXR.
 *
 * - The headset view hangs off the ship (`game.xrRig`); your head moves inside the
 *   cockpit, the ship still flies from the sticks. World scale: one metre of head
 *   movement is VR_WORLD_SCALE world units, so rooms feel twice their desktop size
 *   and the cabin fits inside the ship's collision sphere.
 * - The cabin keeps its own lit scene and is drawn in a second stereo pass on top of
 *   the world, so it never clips into walls.
 * - The ship is drawn between simulation steps (PoseSmoother) so 72–120 Hz headsets
 *   do not judder; the simulation itself is unchanged.
 * - HTML menus cannot be seen in a headset: a small cockpit panel shows the
 *   objective, radio and messages, pause and the end of a mission.
 *
 * Start a mission, pause it, and press "Enter VR". Leaving VR pauses a running mission. */

/** World units per metre of head movement. */
export const VR_WORLD_SCALE = 0.5;
/** Cabin size and height in metres around the seated head (the desktop cabin is built
 * for a 75° screen camera: about 3.7 units wide with the cowl 2.25 units ahead). */
export const VR_CABIN = Object.freeze({ scale: 0.36, lift: -0.06 });
/** Near/far for both passes: the headset has one depth range per session. */
export const VR_NEAR = 0.02, VR_FAR = 1000;
const PANEL_WIDTH = 1024, PANEL_HEIGHT = 288;
const PANEL_REFRESH_MS = 200;

/** @typedef {import('./XrControllers.js').XrHand} XrHand */

/** Word-wrap `text` into at most `lines` lines that fit `width`.
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} width @param {number} lines */
export function wrapText(ctx, text, width, lines) {
  /** @type {string[]} */ const out = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) { line = next; continue; }
    out.push(line); line = word;
    if (out.length === lines) break;
  }
  if (line && out.length < lines) out.push(line);
  else if (line && out.length === lines) out[lines - 1] = `${out[lines - 1].replace(/\s*\S*$/, '')} …`;
  return out;
}

/** What the cockpit panel says: a title line and up to three detail lines.
 * @param {{ phase: string, objective?: string, comms?: { label: string, text: string, tone?: string } | null, message?: { text: string, color: string } | null }} state */
export function panelContent({ phase, objective = '', comms = null, message = null }) {
  if (phase === 'paused') return { title: 'PAUSED', color: '#ffb547', detail: 'Y: resume · Leave VR with the headset\'s system button' };
  if (phase === 'completed') return { title: 'MISSION COMPLETE', color: '#45ff96', detail: 'Press any button to leave VR and read your debrief' };
  if (phase === 'dead') return { title: 'SHIP LOST', color: '#ff5d55', detail: 'Press any button to leave VR' };
  if (phase === 'error') return { title: 'SOMETHING WENT WRONG', color: '#ff5d55', detail: 'Press any button to leave VR' };
  const detail = comms ? `${comms.label}: ${comms.text}` : message?.text ?? '';
  const color = comms ? (comms.tone === 'log' ? '#ffd27a' : '#7fe3ef') : message?.color ?? '#e2f6fb';
  return { title: objective, color: '#e2f6fb', detail, detailColor: color };
}

export default class VrMode {
  /** @param {any} game the running Game, after its camera, renderer and cockpit exist */
  constructor(game) {
    this.game = game;
    this.supported = false; this.presenting = false; this.previewing = false;
    /** @type {any} */ this.session = null;
    this.buttons = new XrButtonTracker();
    this.smoother = new PoseSmoother(game.spaceship.group);
    /** Last head pose relative to the rig, for room culling before the next frame. */
    this.headPosition = new THREE.Vector3(); this.headQuaternion = new THREE.Quaternion(); this.hasHead = false;
    /** A wide stand-in for both eyes: culling must keep everything either eye can see. */
    this.cullCamera = new THREE.PerspectiveCamera(140, 1.2, VR_NEAR, VR_FAR);
    /** @type {HTMLButtonElement | null} */ this.button = null;
    this.panelKey = ''; this.panelCheckedAt = -Infinity;
    this.panel = this.createPanel(); this.reticle = this.createReticle();
    game.cockpit?.scene.add(this.panel.mesh, this.reticle);
  }

  /** In a headset, or the desktop layout preview (`?vrpreview`, development only). */
  get active() { return this.presenting || this.previewing; }

  /** Show the Enter VR button only where an immersive session can start.
   * @param {any} [nav] */
  async detect(nav = globalThis.navigator) {
    try { this.supported = !!(await nav?.xr?.isSessionSupported?.('immersive-vr')); } catch { this.supported = false; }
    if (this.supported) this.createButton();
    return this.supported;
  }

  createButton() {
    if (this.button || typeof document?.createElement !== 'function') return;
    const button = document.createElement('button');
    button.id = 'enter-vr'; button.type = 'button'; button.className = 'dk-btn dk-primary';
    button.textContent = 'Enter VR'; button.hidden = true;
    button.title = 'Fly this mission in a VR headset. The mission stays paused until you press Y.';
    Object.assign(button.style, { position: 'fixed', right: '20px', bottom: '20px', zIndex: '10000' });
    button.addEventListener('click', event => { event.stopPropagation(); void this.enter(); });
    document.body.append(button); this.button = button;
  }

  /** The button is for a mission in progress; menus have nothing to fly yet. */
  updateButton() {
    if (!this.button) return;
    const hidden = this.presenting || !['playing', 'paused'].includes(this.game.session.phase);
    if (this.button.hidden !== hidden) this.button.hidden = hidden;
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
      await renderer.xr.setSession(session);
      this.start(session);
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
    this.buttons.reset(); this.smoother.reset(); this.hasHead = false; this.panelKey = '';
    this.applyLayout(true);
    this.updateButton();
  }

  end() {
    if (!this.presenting) return;
    this.presenting = false; this.session = null;
    if (this.game.inputManager) this.game.inputManager.xrAnalog = neutralFlight();
    this.applyLayout(this.previewing);
    // Back at the desk: the HTML pause menu takes over.
    this.game.pauseGame();
    this.updateButton();
  }

  /** @param {boolean} on */
  applyLayout(on) {
    const { game } = this;
    game.xrRig?.scale.setScalar(on && this.presenting ? VR_WORLD_SCALE : 1);
    game.camera.near = on ? VR_NEAR : 0.1;
    game.camera.fov = this.previewing && on ? 90 : 75;
    game.camera.updateProjectionMatrix();
    if (on) game.shipView.mode = 'cockpit'; else game.shipView.apply(game.settings.values);
    this.panel.mesh.visible = this.reticle.visible = on;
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
    if (!this.active) return;
    if (this.presenting) this.pollControllers();
    this.smoother.apply(this.game.stepper.alpha);
    this.updateReticle();
    this.updatePanel();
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
  afterRender() { this.smoother.restore(); }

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
      ? readXrFlight(hands, { invertY: game.controls?.values.invertStickY, sensitivity: game.controls?.values.stickSensitivity })
      : neutralFlight();
    for (const action of this.buttons.presses(hands)) {
      if (['completed', 'dead', 'error'].includes(game.session.phase)) { this.exit(); return; }
      if (action === 'pause') { game.togglePause(); continue; }
      if (game.session.phase === 'playing') input?.performAction(action);
    }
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
    // Cockpit space is metres; world distance d is d / VR_WORLD_SCALE metres away.
    const metres = THREE.MathUtils.clamp(start.distanceTo(point) / VR_WORLD_SCALE, 1.2, 200);
    this.reticle.position.set(0, 0, -metres);
    this.reticle.scale.setScalar(metres * 0.011);
  }

  createPanel() {
    const canvas = typeof document?.createElement === 'function' ? document.createElement('canvas') : null;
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
      phase: this.game.session.phase,
      objective: ui?.guideSummary?.textContent || ui?.guidePrimary?.textContent || '',
      comms: ui?.comms?.showing ?? null,
      message: ui?.messages?.visible?.().at(-1) ?? null,
    });
    const key = JSON.stringify(content);
    if (key === this.panelKey) return;
    this.panelKey = key;
    const { ctx, texture } = this.panel;
    if (!ctx || !texture) return;
    ctx.clearRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    if (!content.title && !content.detail) { texture.needsUpdate = true; return; }
    ctx.fillStyle = 'rgba(4, 12, 18, 0.82)'; ctx.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    ctx.strokeStyle = '#1f4a5c'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, PANEL_WIDTH - 4, PANEL_HEIGHT - 4);
    ctx.textBaseline = 'top';
    ctx.font = 'bold 40px system-ui, sans-serif'; ctx.fillStyle = content.color;
    const [title = ''] = wrapText(ctx, content.title, PANEL_WIDTH - 48, 1);
    ctx.fillText(title, 24, 22);
    ctx.font = '34px system-ui, sans-serif'; ctx.fillStyle = content.detailColor ?? '#c9e6ee';
    wrapText(ctx, content.detail, PANEL_WIDTH - 48, 4).forEach((line, i) => ctx.fillText(line, 24, 84 + i * 46));
    texture.needsUpdate = true;
  }
}
