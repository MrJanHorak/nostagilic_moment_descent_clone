import * as THREE from 'three';
import { EscapeCues, escapeTension } from '../core/EscapeTension.js';

/** Reactor escape drama. During the countdown: klaxon, rising rumble, alarm pulses,
 * red emergency light, red screen edge, camera tremor, call-outs and a big final
 * 10…1. When time runs out: a white flash, a blast, fire filling the tunnel and
 * embers rushing past from the reactor, then the meltdown screen.
 *
 * Presentation only. It moves the camera (which ShipView re-poses every frame),
 * never the ship, and reads the mission clock without changing it, so recorded runs
 * replay identically. Pausing freezes the countdown cues (session time) and the
 * mixer; "Visual hit cues" off in Settings replaces flashes and strobing with
 * steady colour and a gentler shake. */

const ALARM_RED = 0xff2a1a;
const FIRE = 0xff6a1a;
/** Meltdown timeline, seconds of real time. */
const FLASH_S = 0.14, BURN_S = 2.3, FADE_S = 3.1, SKIP_AFTER_S = 0.6;
const EMBERS = 260;

/** @typedef {{phase: string, remainingMs: number | null, durationMs: number}} EscapeFrame */

export default class ReactorDrama {
  /** @param {{scene: THREE.Scene, camera: THREE.Camera, ship: {group: THREE.Object3D}, audio: any,
   *   calm?: () => boolean, showMessage?: (text: string, ms: number, color: string) => void}} options */
  constructor({ scene, camera, ship, audio, calm = () => false, showMessage = () => {} }) {
    this.scene = scene; this.camera = camera; this.ship = ship; this.audio = audio;
    this.calm = calm; this.showMessage = showMessage;
    /** @type {EscapeCues | null} */ this.cues = null;
    this.intensity = 0; this.jolt = 0; this.wallClock = 0; this.finalStretch = false;
    /** Sounds this drama started, so it can stop exactly those. */
    /** @type {{klaxon: any, rumble: any}} */ this.loops = { klaxon: null, rumble: null };
    /** @type {ReturnType<typeof setTimeout>[]} */ this.timers = [];
    const fog = /** @type {THREE.FogExp2 | null} */ (scene.fog);
    this.fogBase = fog ? { color: fog.color.clone(), density: fog.density } : null;
    this.musicRate = 1;
    /** @type {THREE.PointLight | null} */ this.light = null;
    /** @type {HTMLElement | null} */ this.edge = null;
    /** @type {HTMLElement | null} */ this.digits = null;
    /** @type {{t: number, origin: THREE.Vector3 | null, done: (() => void) | null, overlay: HTMLElement | null, embers: THREE.Points | null, velocities: Float32Array | null, skip: (() => void) | null} | null} */
    this.meltdownState = null;
  }

  get active() { return !!this.cues || !!this.meltdownState; }

  /** Call once per rendered frame, after ShipView has posed the camera.
   * @param {number} delta real seconds since the last frame @param {EscapeFrame} frame */
  frame(delta, frame) {
    this.wallClock += delta;
    if (this.meltdownState) { this.updateMeltdown(delta); return; }
    const counting = frame.remainingMs !== null && (frame.phase === 'playing' || frame.phase === 'paused');
    if (!counting) { if (this.cues) this.stopCountdown(); return; }
    const remaining = /** @type {number} */ (frame.remainingMs);
    if (!this.cues) this.startCountdown(frame.durationMs);
    const tension = escapeTension(remaining, frame.durationMs);
    this.intensity = tension.intensity;
    if (frame.phase === 'playing') for (const cue of /** @type {EscapeCues} */ (this.cues).advance(remaining)) this.cue(cue);
    // Alarm cycle follows session time so it freezes with the pause menu.
    const cycle = (frame.durationMs - remaining) / tension.pulseMs;
    const pulse = this.calm() ? 0.75 : 0.5 + 0.5 * Math.cos(2 * Math.PI * cycle);
    this.applyCountdownLook(pulse, tension.final, frame.phase === 'playing' ? delta : 0, remaining);
  }

  /** @private @param {number} durationMs */
  startCountdown(durationMs) {
    this.cues = new EscapeCues(durationMs);
    this.light = new THREE.PointLight(ALARM_RED, 0, 22, 1.4);
    this.light.name = 'reactor-alarm-light'; this.light.position.set(0, 0.9, 0.6);
    this.ship.group.add(this.light);
    this.loops.rumble = this.audio?.playSound?.('reactorRumble', { loop: true, volume: 0.15 }) ?? null;
    if (typeof globalThis.document?.createElement === 'function') {
      ensureStyles();
      this.edge = document.createElement('div'); this.edge.id = 'reactor-alarm-edge'; this.edge.setAttribute('aria-hidden', 'true');
      this.digits = document.createElement('div'); this.digits.id = 'reactor-final-count'; this.digits.setAttribute('aria-hidden', 'true'); this.digits.hidden = true;
      document.body.append(this.edge, this.digits);
    }
  }

  /** @private @param {import('../core/EscapeTension.js').EscapeCue} cue */
  cue(cue) {
    const audio = this.audio;
    if (cue.kind === 'start') {
      // Three wails, then the pulses and the rumble carry the tension.
      this.loops.klaxon = audio?.playSound?.('klaxon', { loop: true, volume: 0.55 }) ?? null;
      this.later(() => { if (!this.finalStretch) this.stopLoop('klaxon'); }, 4800);
      this.jolt = 1;
    } else if (cue.kind === 'callout') {
      this.showMessage(`${cue.seconds} SECONDS TO MELTDOWN`, 2400, '#ff6a4a');
      audio?.playSound?.('distantBoom', { volume: 0.6 });
      this.jolt = Math.max(this.jolt, 0.7);
    } else if (cue.kind === 'final') {
      this.finalStretch = true;
      this.stopLoop('klaxon');
      this.loops.klaxon = audio?.playSound?.('klaxon', { loop: true, volume: 0.45, pitch: 1.12 }) ?? null;
      if (this.digits) this.digits.hidden = false;
    } else if (cue.kind === 'tick') {
      audio?.playSound?.('countdownTick', { volume: 0.7, pitch: 1 + (10 - cue.seconds) * 0.06 });
      if (this.digits) {
        this.digits.textContent = String(cue.seconds);
        this.digits.classList.remove('tick'); void this.digits.offsetWidth; this.digits.classList.add('tick');
      }
    } else if (cue.kind === 'pulse') {
      if (!this.finalStretch) audio?.playSound?.('alarmPulse', { volume: 0.25 + 0.3 * this.intensity });
    } else if (cue.kind === 'jolt') {
      audio?.playSound?.('distantBoom', { volume: 0.4 + 0.4 * this.intensity, pitch: 0.9 + 0.2 * this.intensity });
      this.jolt = Math.max(this.jolt, 0.6);
    }
  }

  /** @private @param {number} pulse 0..1 @param {boolean} final @param {number} delta @param {number} remaining */
  applyCountdownLook(pulse, final, delta, remaining) {
    const i = this.intensity, calm = this.calm();
    if (this.light) this.light.intensity = (0.8 + 3.2 * i) * (0.25 + 0.75 * pulse);
    const fog = /** @type {THREE.FogExp2 | null} */ (this.scene.fog);
    if (fog && this.fogBase) {
      fog.color.copy(this.fogBase.color).lerp(new THREE.Color(0x3a0604), Math.min(0.85, (0.25 + 0.6 * i) * (0.6 + 0.4 * pulse)));
      fog.density = this.fogBase.density * (1 + 0.5 * i);
    }
    if (this.edge) {
      this.edge.style.opacity = String(Math.min(1, (0.25 + 0.75 * i) * (0.45 + 0.55 * pulse)));
      this.edge.classList.toggle('final', final);
    }
    if (this.digits && final && remaining > 0 && this.digits.hidden) { this.digits.hidden = false; this.digits.textContent = String(Math.ceil(remaining / 1000)); }
    if (this.loops.rumble?.gainNode) this.loops.rumble.gainNode.gain.value = 0.15 + 0.6 * i;
    // The score speeds up with the danger.
    const source = this.audio?.music?.source;
    if (source?.playbackRate) { this.musicRate = 1 + 0.1 * i; source.playbackRate.value = this.musicRate; }
    // Tremor: grows with intensity; jolts kick it up and decay.
    this.jolt = Math.max(0, this.jolt - delta * 1.6);
    const amplitude = (0.004 + 0.022 * i + 0.05 * this.jolt) * (calm ? 0.35 : 1);
    if (delta > 0) this.shake(amplitude);
  }

  /** @private Offset the camera this frame only (ShipView re-poses it next frame). @param {number} amplitude */
  shake(amplitude) {
    if (amplitude <= 0) return;
    const t = this.wallClock;
    this.camera.position.x += amplitude * (Math.sin(t * 37.1) + 0.5 * Math.sin(t * 91.3));
    this.camera.position.y += amplitude * (Math.sin(t * 43.7 + 1.3) + 0.5 * Math.sin(t * 77.9));
    this.camera.rotateZ(amplitude * 0.6 * Math.sin(t * 29.3 + 0.7));
    this.camera.rotateX(amplitude * 0.3 * Math.sin(t * 53.1));
  }

  /** Time ran out: play the meltdown and call `done` when the screen should show
   * (about three seconds; a key or click after the first moment skips ahead).
   * @param {THREE.Vector3 | null} origin where the reactor (or its control) is @param {() => void} done */
  meltdown(origin, done) {
    if (this.meltdownState) return;
    this.stopLoop('klaxon'); this.stopLoop('rumble');
    if (this.digits) this.digits.hidden = true;
    this.audio?.playSound?.('meltdownBlast', { volume: 1 });
    const state = { t: 0, origin: origin?.clone() ?? null, done, overlay: /** @type {HTMLElement | null} */ (null),
      embers: /** @type {THREE.Points | null} */ (null), velocities: /** @type {Float32Array | null} */ (null), skip: /** @type {(() => void) | null} */ (null) };
    this.meltdownState = state;
    if (typeof globalThis.document?.createElement === 'function') {
      ensureStyles();
      state.overlay = document.createElement('div'); state.overlay.id = 'meltdown-overlay'; state.overlay.setAttribute('aria-hidden', 'true');
      document.body.append(state.overlay);
      const skip = () => { if (state.t >= SKIP_AFTER_S) this.finishMeltdown(); };
      state.skip = skip;
      globalThis.addEventListener?.('keydown', skip); globalThis.addEventListener?.('pointerdown', skip);
    }
    this.spawnEmbers(state);
    if (!this.light) { this.light = new THREE.PointLight(FIRE, 0, 30, 1.2); this.ship.group.add(this.light); }
    this.light.color.setHex(FIRE);
    this.updateMeltdown(0);
  }

  /** @private @param {NonNullable<ReactorDrama['meltdownState']>} state */
  spawnEmbers(state) {
    const ship = this.ship.group.position;
    // The blast travels from the reactor toward the ship; with no origin it comes from ahead.
    const direction = state.origin ? ship.clone().sub(state.origin) : new THREE.Vector3(0, 0, 1).applyQuaternion(this.ship.group.quaternion);
    if (direction.lengthSq() < 1e-6) direction.set(0, 0, 1);
    direction.normalize();
    const positions = new Float32Array(EMBERS * 3), velocities = new Float32Array(EMBERS * 3);
    for (let n = 0; n < EMBERS; n++) {
      const spread = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(7);
      const start = ship.clone().addScaledVector(direction, -6 - Math.random() * 14).add(spread);
      positions.set([start.x, start.y, start.z], n * 3);
      const speed = 18 + Math.random() * 26;
      const jitter = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4);
      velocities.set([direction.x * speed + jitter.x, direction.y * speed + jitter.y, direction.z * speed + jitter.z], n * 3);
    }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({ color: 0xffa040, size: 0.3, map: emberTexture(), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    state.embers = new THREE.Points(geometry, material); state.embers.name = 'meltdown-embers'; state.embers.frustumCulled = false;
    state.velocities = velocities;
    this.scene.add(state.embers);
  }

  /** @private @param {number} delta */
  updateMeltdown(delta) {
    const state = this.meltdownState;
    if (!state) return;
    state.t += delta;
    const t = state.t, calm = this.calm();
    const flicker = calm ? 0.85 : 0.7 + 0.3 * Math.sin(t * 31) * Math.sin(t * 13.7);
    // Fire fills the tunnel: fog turns orange and thickens, then darkens.
    const fog = /** @type {THREE.FogExp2 | null} */ (this.scene.fog);
    if (fog && this.fogBase) {
      const burn = Math.min(1, t / 0.9), dark = Math.max(0, (t - BURN_S) / (FADE_S - BURN_S));
      fog.color.copy(this.fogBase.color).lerp(new THREE.Color(FIRE), burn * (1 - dark) * flicker).lerp(new THREE.Color(0x120000), Math.min(1, dark));
      fog.density = this.fogBase.density * (1 + 1.8 * burn);
    }
    if (this.light) this.light.intensity = t < BURN_S ? (calm ? 4 : 9 * flicker) : Math.max(0, 9 * (1 - (t - BURN_S) / (FADE_S - BURN_S)));
    if (state.overlay) {
      const o = state.overlay;
      if (t < FLASH_S && !calm) { o.style.background = '#fff6e8'; o.style.opacity = String(0.95 - (t / FLASH_S) * 0.35); }
      else if (t < BURN_S) {
        // Thin in the middle so the burning tunnel shows through; thick fire at the edges.
        o.style.background = 'radial-gradient(ellipse at center, rgba(255,170,80,0.12) 0%, rgba(255,90,20,0.45) 55%, rgba(120,10,0,0.92) 100%)';
        o.style.opacity = String(Math.min(0.8, (0.3 + 0.35 * (t / BURN_S)) * (calm ? 1 : flicker + 0.15)));
      } else {
        o.style.background = 'radial-gradient(ellipse at center, rgba(60,0,0,0.75) 0%, rgba(10,0,0,0.97) 100%)';
        o.style.opacity = String(Math.min(0.92, 0.6 + 0.32 * (t - BURN_S) / (FADE_S - BURN_S)));
      }
    }
    // Embers rush past and fade with the fire.
    if (state.embers && state.velocities) {
      const attribute = /** @type {THREE.BufferAttribute} */ (state.embers.geometry.getAttribute('position'));
      const array = /** @type {Float32Array} */ (attribute.array);
      for (let n = 0; n < array.length; n++) array[n] += state.velocities[n] * delta;
      attribute.needsUpdate = true;
      /** @type {THREE.PointsMaterial} */ (state.embers.material).opacity = Math.max(0, 0.95 * (1 - Math.max(0, t - BURN_S) / (FADE_S - BURN_S)));
    }
    // Heavy shake that settles as everything burns out.
    if (t < FADE_S) this.shake((t < BURN_S ? 0.12 * Math.exp(-t * 0.9) + 0.03 : 0.02) * (calm ? 0.3 : 1));
    if (t >= FADE_S) this.finishMeltdown();
  }

  /** @private The meltdown screen takes over; the dark overlay stays behind it. */
  finishMeltdown() {
    const state = this.meltdownState;
    if (!state?.done) return;
    const done = state.done; state.done = null;
    if (state.skip) { globalThis.removeEventListener?.('keydown', state.skip); globalThis.removeEventListener?.('pointerdown', state.skip); state.skip = null; }
    state.t = Math.max(state.t, FADE_S); // Jump the look to its end state.
    if (state.overlay) { state.overlay.style.background = 'radial-gradient(ellipse at center, rgba(60,0,0,0.75) 0%, rgba(10,0,0,0.97) 100%)'; state.overlay.style.opacity = '0.9'; }
    done();
  }

  /** The pilot made it out (or the countdown ended some other way): silence the alarms. */
  stopCountdown() {
    this.stopLoop('klaxon'); this.audio?.fadeOutSound?.('reactorRumble', 1.2); this.loops.rumble = null;
    this.cues = null; this.finalStretch = false; this.intensity = 0; this.jolt = 0;
    this.edge?.remove(); this.edge = null; this.digits?.remove(); this.digits = null;
    if (this.light && !this.meltdownState) { this.ship.group.remove(this.light); this.light.dispose(); this.light = null; }
    this.restoreFog();
    const source = this.audio?.music?.source;
    if (source?.playbackRate) source.playbackRate.value = 1;
  }

  /** @private */
  restoreFog() {
    const fog = /** @type {THREE.FogExp2 | null} */ (this.scene.fog);
    if (fog && this.fogBase) { fog.color.copy(this.fogBase.color); fog.density = this.fogBase.density; }
  }

  /** @private @param {'klaxon' | 'rumble'} name */
  stopLoop(name) {
    try { this.loops[name]?.stop?.(); } catch { /* Already stopped. */ }
    this.loops[name] = null;
  }

  /** @private @param {() => void} callback @param {number} ms */
  later(callback, ms) { this.timers.push(setTimeout(callback, ms)); }

  /** Remove everything this drama added: sounds, light, embers, overlays, fog tint. */
  dispose() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
    const state = this.meltdownState;
    if (state) {
      if (state.skip) { globalThis.removeEventListener?.('keydown', state.skip); globalThis.removeEventListener?.('pointerdown', state.skip); }
      state.overlay?.remove();
      if (state.embers) { this.scene.remove(state.embers); state.embers.geometry.dispose(); /** @type {THREE.Material} */ (state.embers.material).dispose(); }
      emberMap?.dispose(); emberMap = null;
      this.meltdownState = null;
    }
    this.stopCountdown();
    if (this.light) { this.ship.group.remove(this.light); this.light.dispose(); this.light = null; }
  }
}

/** @type {THREE.Texture | null} */ let emberMap = null;
/** A soft round glow for embers (without it points draw as hard squares). Null without a DOM. */
function emberTexture() {
  if (emberMap) return emberMap;
  const canvas = globalThis.document?.createElement?.('canvas');
  const context = canvas?.getContext?.('2d');
  if (!canvas || !context) return null;
  canvas.width = canvas.height = 32;
  const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, 'rgba(255,255,230,1)'); glow.addColorStop(0.3, 'rgba(255,200,110,0.85)'); glow.addColorStop(1, 'rgba(255,90,20,0)');
  context.fillStyle = glow; context.fillRect(0, 0, 32, 32);
  emberMap = new THREE.CanvasTexture(canvas);
  return emberMap;
}

/** One stylesheet for the alarm edge, the final digits and the meltdown overlay. */
function ensureStyles() {
  if (document.getElementById('reactor-drama-style')) return;
  const style = document.createElement('style'); style.id = 'reactor-drama-style';
  style.textContent = `
    #reactor-alarm-edge { position: fixed; inset: 0; pointer-events: none; z-index: 140; opacity: 0;
      background: radial-gradient(ellipse at center, transparent 55%, rgba(255, 30, 10, 0.32) 82%, rgba(200, 0, 0, 0.62) 100%); }
    #reactor-alarm-edge.final { background: radial-gradient(ellipse at center, transparent 45%, rgba(255, 30, 10, 0.4) 75%, rgba(220, 0, 0, 0.75) 100%); }
    #reactor-final-count { position: fixed; left: 50%; top: 38%; transform: translate(-50%, -50%); pointer-events: none; z-index: 145;
      font: 900 clamp(72px, 14vw, 180px)/1 'Arial Black', system-ui, sans-serif; color: #ff3b2b;
      text-shadow: 0 0 24px rgba(255, 40, 20, 0.9), 0 0 60px rgba(255, 0, 0, 0.6), 0 4px 0 #400; opacity: 0.85; }
    #reactor-final-count.tick { animation: reactor-tick 1s ease-out; }
    @keyframes reactor-tick { 0% { transform: translate(-50%, -50%) scale(1.35); opacity: 1; } 60% { opacity: 0.85; } 100% { transform: translate(-50%, -50%) scale(0.92); opacity: 0.55; } }
    #meltdown-overlay { position: fixed; inset: 0; pointer-events: none; z-index: 190; opacity: 0; }
    #game-over-display.meltdown { animation: meltdown-in 0.7s cubic-bezier(.2,.9,.3,1.2); border-color: #ff5a1a !important;
      box-shadow: 0 0 40px rgba(255, 70, 0, 0.6), inset 0 0 40px rgba(255, 40, 0, 0.25) !important; }
    #game-over-display.meltdown h2 { animation: meltdown-flicker 2.4s linear infinite; }
    @keyframes meltdown-in { 0% { transform: translate(-50%, -50%) scale(1.25); opacity: 0; } 100% { transform: translate(-50%, -50%) scale(1); opacity: 1; } }
    @keyframes meltdown-flicker { 0%, 100% { opacity: 1; } 47% { opacity: 1; } 48% { opacity: 0.55; } 50% { opacity: 1; } 51% { opacity: 0.7; } 53% { opacity: 1; } }
    #escape-countdown.critical { font-size: 24px !important; animation: escape-critical 0.5s steps(2, jump-none) infinite; }
    @keyframes escape-critical { 0% { opacity: 1; } 100% { opacity: 0.45; } }
    @media (prefers-reduced-motion: reduce) { #reactor-final-count.tick, #escape-countdown.critical, #game-over-display.meltdown, #game-over-display.meltdown h2 { animation: none; } }`;
  document.head.append(style);
}
