import * as THREE from 'three';
import { VR_COMFORT_LEVELS, VR_ROLL_SPEEDS, VR_WORLD_SIZES } from '../core/UserSettings.js';

/** The in-headset menu for pause, mission end and failure. HTML menus cannot be seen
 * in VR, so these choices are drawn on a panel in the cockpit and picked with a stick
 * and the trigger. The desktop screens still open underneath for after VR. */

/** @typedef {'resume' | 'restart' | 'next' | 'comfort' | 'world' | 'roll' | 'level' | 'leave'} VrMenuAction */
/** @typedef {{ label: string, action: VrMenuAction }} VrMenuItem */
/** @typedef {{ title: string, color: string, lines: string[], items: VrMenuItem[] }} VrMenuContent */

const COMFORT_LABEL = /** @type {const} */ ({ off: 'Off', gentle: 'Gentle', strong: 'Strong' });

/** Next comfort level, wrapping round. @param {'off' | 'gentle' | 'strong'} level */
export function nextComfort(level) {
  return VR_COMFORT_LEVELS[(VR_COMFORT_LEVELS.indexOf(level) + 1) % VR_COMFORT_LEVELS.length];
}

const WORLD_LABEL = /** @type {const} */ ({ large: 'Large', medium: 'Medium', small: 'Small' });

/** Next world size, wrapping round. @param {'large' | 'medium' | 'small'} size */
export function nextWorldSize(size) {
  return VR_WORLD_SIZES[(VR_WORLD_SIZES.indexOf(size) + 1) % VR_WORLD_SIZES.length];
}

const ROLL_LABEL = /** @type {const} */ ({ slow: 'Slow', normal: 'Normal', off: 'Off' });

/** Next roll speed, wrapping round. @param {'slow' | 'normal' | 'off'} speed */
export function nextRoll(speed) {
  return VR_ROLL_SPEEDS[(VR_ROLL_SPEEDS.indexOf(speed) + 1) % VR_ROLL_SPEEDS.length];
}

/** @param {number} ms */
function clock(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** What the menu shows for a session phase, or null while flying.
 * Online, the server runs the match: there is no restart or next mission, and the
 * match keeps going while this pilot is paused.
 * @param {{ phase: string, objective?: string, comfort?: 'off' | 'gentle' | 'strong', worldSize?: 'large' | 'medium' | 'small', roll?: 'slow' | 'normal' | 'off', autoLevel?: boolean, hasNext?: boolean, online?: string | null,
 *   rating?: { medal?: string | null, timeMs?: number } | null, debrief?: readonly string[] | null, failure?: string | null }} state
 * @returns {VrMenuContent | null} */
export function vrMenuContent({ phase, objective = '', comfort = 'gentle', worldSize = 'large', roll = 'slow', autoLevel = true, hasNext = false, online = null, rating = null, debrief = null, failure = null }) {
  const comfortItem = { label: `Comfort vignette: ${COMFORT_LABEL[comfort]}`, action: /** @type {const} */ ('comfort') };
  const worldItem = { label: `World size: ${WORLD_LABEL[worldSize]}`, action: /** @type {const} */ ('world') };
  const rollItem = { label: `Roll: ${ROLL_LABEL[roll]}`, action: /** @type {const} */ ('roll') };
  const levelItem = { label: `Auto-level: ${autoLevel ? 'On' : 'Off'}`, action: /** @type {const} */ ('level') };
  const leave = { label: 'Leave VR', action: /** @type {const} */ ('leave') };
  if (online) {
    const room = `ONLINE · Room ${online}`;
    if (phase === 'paused') return { title: 'PAUSED', color: '#ffb547', lines: [`${room} · The match keeps running`, ...(objective ? [objective] : [])],
      items: [{ label: 'Resume', action: 'resume' }, comfortItem, rollItem, levelItem, worldItem, leave] };
    if (phase === 'completed' || phase === 'dead') return { title: phase === 'completed' ? 'MISSION COMPLETE' : 'MISSION FAILED', color: phase === 'completed' ? '#45ff96' : '#ff5d55',
      lines: [room, 'The next round starts automatically'], items: [leave] };
  }
  if (phase === 'paused') return { title: 'PAUSED', color: '#ffb547', lines: objective ? [objective] : [],
    items: [{ label: 'Resume', action: 'resume' }, { label: 'Restart mission', action: 'restart' }, comfortItem, rollItem, levelItem, worldItem, leave] };
  if (phase === 'completed') {
    const medal = rating?.medal ? ` · ${rating.medal.toUpperCase()}` : '';
    const time = typeof rating?.timeMs === 'number' ? [`Time ${clock(rating.timeMs)}`] : [];
    return { title: `MISSION COMPLETE${medal}`, color: '#45ff96', lines: [...time, ...(debrief ?? []).slice(0, 4)],
      items: [...(hasNext ? [{ label: 'Next mission', action: /** @type {const} */ ('next') }] : []), { label: 'Fly it again', action: 'restart' }, leave] };
  }
  if (phase === 'dead') return { title: 'SHIP LOST', color: '#ff5d55', lines: failure ? [failure] : [],
    items: [{ label: 'Try again', action: 'restart' }, leave] };
  if (phase === 'error') return { title: 'SOMETHING WENT WRONG', color: '#ff5d55', lines: ['The desktop screen has the details.'], items: [leave] };
  return null;
}

const WIDTH = 1024, HEIGHT = 720;

export default class VrMenu {
  constructor() {
    const canvas = typeof globalThis.document?.createElement === 'function' ? globalThis.document.createElement('canvas') : null;
    if (canvas) { canvas.width = WIDTH; canvas.height = HEIGHT; }
    this.ctx = canvas?.getContext?.('2d') ?? null;
    this.texture = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (this.texture) { this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.minFilter = THREE.LinearFilter; this.texture.generateMipmaps = false; }
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.64 * HEIGHT / WIDTH),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, depthTest: false }));
    // At eye height, a comfortable reading distance ahead, over the cabin.
    this.mesh.name = 'vrMenu'; this.mesh.position.set(0, -0.03, -0.85); this.mesh.renderOrder = 30; this.mesh.visible = false;
    /** @type {VrMenuContent | null} */ this.content = null;
    this.focus = 0; this.key = '';
  }

  /** Show `content` (null hides the menu). Focus returns to the first item when the menu changes.
   * @param {VrMenuContent | null} content */
  show(content) {
    const kind = content ? `${content.title}|${content.items.map(item => item.action).join(',')}` : '';
    if (kind !== (this.content ? `${this.content.title}|${this.content.items.map(item => item.action).join(',')}` : '')) this.focus = 0;
    this.content = content;
    this.mesh.visible = !!content;
    this.focus = Math.min(this.focus, Math.max(0, (content?.items.length ?? 1) - 1));
    this.draw();
  }

  /** @param {-1 | 0 | 1} step */
  move(step) {
    if (!this.content || !step) return;
    const count = this.content.items.length;
    this.focus = (this.focus + step + count) % count;
    this.draw();
  }

  /** @returns {VrMenuAction | null} */
  selected() { return this.content?.items[this.focus]?.action ?? null; }

  /** @private */
  draw() {
    const { ctx, texture, content } = this;
    const key = JSON.stringify([content, this.focus]);
    if (!ctx || !texture || key === this.key) return;
    this.key = key;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    if (!content) { texture.needsUpdate = true; return; }
    ctx.fillStyle = 'rgba(4, 12, 18, 0.93)'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = content.color; ctx.lineWidth = 6; ctx.strokeRect(3, 3, WIDTH - 6, HEIGHT - 6);
    ctx.textBaseline = 'top';
    ctx.font = 'bold 54px system-ui, sans-serif'; ctx.fillStyle = content.color; ctx.fillText(content.title, 40, 34);
    ctx.font = '32px system-ui, sans-serif'; ctx.fillStyle = '#c9e6ee';
    const lines = content.lines.slice(0, 5);
    lines.forEach((line, i) => ctx.fillText(line.length > 58 ? `${line.slice(0, 57)}…` : line, 40, 110 + i * 42));
    const top = 130 + Math.max(lines.length, 1) * 42;
    // Long menus sit closer together, clear of the hint at the bottom.
    const pitch = Math.min(78, (HEIGHT - 62 - top) / content.items.length), row = pitch - 12;
    content.items.forEach((item, i) => {
      const y = top + i * pitch, focused = i === this.focus;
      ctx.fillStyle = focused ? '#153443' : '#0b1d26'; ctx.fillRect(40, y, WIDTH - 80, row);
      ctx.fillStyle = focused ? '#ffb547' : '#46d8ee'; ctx.fillRect(40, y, 10, row);
      ctx.font = `${focused ? 'bold ' : ''}38px system-ui, sans-serif`; ctx.fillStyle = focused ? '#ffffff' : '#c9e6ee';
      ctx.fillText(item.label, 72, y + (row - 40) / 2);
    });
    ctx.font = '26px system-ui, sans-serif'; ctx.fillStyle = '#8fb6c3';
    ctx.fillText('Stick ↑ ↓ choose · Trigger or A select', 40, HEIGHT - 48);
    texture.needsUpdate = true;
  }
}
