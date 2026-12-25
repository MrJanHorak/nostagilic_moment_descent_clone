import * as THREE from 'three';
import { HEADING_FONT, THEME_FONT } from '../ui/Theme.js';
import { wrapText } from './wrapText.js';
import { VR_COMFORT_LEVELS, VR_ROLL_SPEEDS, VR_TURNS, VR_WORLD_SIZES } from '../core/UserSettings.js';

/** The in-headset menu for pause, mission end and failure. HTML menus cannot be seen
 * in VR, so these choices are drawn on a panel in the cockpit and picked with a stick
 * and the trigger. The desktop screens still open underneath for after VR. */

/** @typedef {'resume' | 'map' | 'restart' | 'next' | 'comfort' | 'world' | 'roll' | 'level' | 'leave' | 'back' | 'difficulty' | 'builder' | 'turn' | 'daily'
 *   | `page:${import('./VrPages.js').VrPage}` | `mission:${number}` | `hull:${string}` | `bay:${string}` | `part:${string}` | `upgrade:${string}` | `build:${string}` | `own:${string}`} VrMenuAction */
/** `value` is drawn at the right; `detail` explains the item while it is in focus.
 * @typedef {{ label: string, action: VrMenuAction, value?: string, detail?: string }} VrMenuItem */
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

const TURN_LABEL = /** @type {const} */ ({ smooth: 'Smooth', snap: 'Snap 30°' });

/** The other way of turning. @param {'smooth' | 'snap'} turn */
export function nextTurn(turn) { return VR_TURNS[(VR_TURNS.indexOf(turn) + 1) % VR_TURNS.length]; }

/** @param {number} ms */
function clock(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The comfort page: each choice steps through its settings.
 * @param {{ vrComfort?: 'off' | 'gentle' | 'strong', vrRoll?: 'slow' | 'normal' | 'off', vrTurn?: 'smooth' | 'snap', vrAutoLevel?: boolean, vrWorldSize?: 'large' | 'medium' | 'small' }} values
 * @returns {VrMenuContent} */
export function vrComfortContent({ vrComfort = 'gentle', vrRoll = 'slow', vrTurn = 'smooth', vrAutoLevel = true, vrWorldSize = 'large' }) {
  return { title: 'COMFORT', color: '#22d3ee', lines: [], items: [
    { label: 'Vignette', value: COMFORT_LABEL[vrComfort], action: 'comfort', detail: 'Darkens the edge of view while the ship turns or rolls.' },
    { label: 'Turning', value: TURN_LABEL[vrTurn], action: 'turn', detail: 'Snap turns left and right in quick steps, so the mine never sweeps past. Up and down stay smooth.' },
    { label: 'Roll', value: ROLL_LABEL[vrRoll], action: 'roll', detail: 'How fast the ship rolls. Off: the right grip does nothing.' },
    { label: 'Auto-level', value: vrAutoLevel ? 'On' : 'Off', action: 'level', detail: 'Rolls the ship slowly upright when you let go of the controls.' },
    { label: 'World size', value: WORLD_LABEL[vrWorldSize], action: 'world', detail: 'How big the mine feels around you.' },
    { label: 'Back', action: 'back' }] };
}

/** The first screen for a session phase, or null while flying.
 * Online, the server runs the match: there is no restart, next mission, mission select
 * or hangar, and the match keeps going while this pilot is paused.
 * @param {{ phase: string, objective?: string, hasNext?: boolean, leaving?: boolean, online?: string | null,
 *   rating?: { medal?: string | null, timeMs?: number } | null, debrief?: readonly string[] | null, credits?: { earned: number, total: number, haul?: string } | null, failure?: string | null }} state
 * @returns {VrMenuContent | null} */
export function vrMenuContent({ phase, objective = '', hasNext = false, leaving = false, online = null, rating = null, debrief = null, credits = null, failure = null }) {
  /** @type {VrMenuItem} */ const comfort = { label: 'Comfort', action: 'page:comfort' };
  /** @type {VrMenuItem} */ const leave = { label: 'Leave VR', action: 'leave' };
  /** @type {VrMenuItem[]} */ const base = [{ label: 'Select mission', action: 'page:missions' }, { label: 'Hangar', action: 'page:hangar' },
    { label: leaving ? 'Press again to leave' : 'Level builder', action: 'builder', detail: 'Leaves this mission and opens the level designer page. Press the big Build in VR button there.' }];
  if (online) {
    const room = `ONLINE · Room ${online}`;
    if (phase === 'paused') return { title: 'PAUSED', color: '#f59e0b', lines: [`${room} · The match keeps running`, ...(objective ? [objective] : [])],
      items: [{ label: 'Resume', action: 'resume' }, { label: 'Mine map', action: 'map' }, comfort, leave] };
    if (phase === 'completed' || phase === 'dead') return { title: phase === 'completed' ? 'MISSION COMPLETE' : 'MISSION FAILED', color: phase === 'completed' ? '#45ff96' : '#ff5d55',
      lines: [room, 'The next round starts automatically'], items: [leave] };
  }
  if (phase === 'paused') return { title: 'PAUSED', color: '#f59e0b', lines: objective ? [objective] : [],
    items: [{ label: 'Resume', action: 'resume' }, { label: 'Restart mission', action: 'restart' },
      { label: 'Mine map', action: 'map', detail: 'The mine so far as a model you can turn and zoom. In flight, click the right stick for a small one.' }, ...base, comfort, leave] };
  if (phase === 'completed') {
    const medal = rating?.medal ? ` · ${rating.medal.toUpperCase()}` : '';
    const time = typeof rating?.timeMs === 'number' ? [`Time ${clock(rating.timeMs)}`] : [];
    return { title: `MISSION COMPLETE${medal}`, color: '#45ff96', lines: [[...time, ...(credits ? [`+${credits.earned} credits (${credits.total} in all)`] : [])].join(' · '), ...(credits?.haul ? [credits.haul] : []), ...(debrief ?? []).slice(0, credits?.haul ? 3 : 4)].filter(Boolean),
      items: [...(hasNext ? [{ label: 'Next mission', action: /** @type {const} */ ('next') }] : []), { label: 'Fly it again', action: 'restart' }, ...base, leave] };
  }
  if (phase === 'dead') return { title: 'SHIP LOST', color: '#ff5d55', lines: failure ? [failure] : [],
    items: [{ label: 'Try again', action: 'restart' }, ...base, leave] };
  if (phase === 'error') return { title: 'SOMETHING WENT WRONG', color: '#ff5d55', lines: ['The desktop screen has the details.'], items: [leave] };
  return null;
}

const WIDTH = 1024, HEIGHT = 720;

/** Which items fit in `height` pixels, keeping the focused one in view.
 * @param {number} count @param {number} focus @param {number} height */
export function menuWindow(count, focus, height) {
  const visible = Math.max(1, Math.min(count, Math.floor(height / 60))), pitch = Math.min(78, height / visible);
  return { visible, pitch, first: Math.max(0, Math.min(count - visible, focus - Math.floor(visible / 2))) };
}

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

  /** Put an item in focus by its action, if it is on this page. @param {string} action */
  focusOn(action) {
    const index = this.content?.items.findIndex(item => item.action === action) ?? -1;
    if (index >= 0) { this.focus = index; this.draw(); }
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
    ctx.font = `54px ${HEADING_FONT}`; ctx.fillStyle = content.color; ctx.fillText(content.title, 40, 34, WIDTH - 260);
    ctx.font = `500 32px ${THEME_FONT}`; ctx.fillStyle = '#c9e6ee';
    const lines = content.lines.slice(0, 5);
    lines.forEach((line, i) => ctx.fillText(line, 40, 110 + i * 42, WIDTH - 80));
    // The focused item's explanation keeps a fixed place above the hint; long lists scroll.
    const count = content.items.length, top = 118 + lines.length * 42, detail = content.items.some(item => item.detail) ? 92 : 0;
    const { first, visible, pitch } = menuWindow(count, this.focus, HEIGHT - 62 - detail - top), row = pitch - 12;
    content.items.slice(first, first + visible).forEach((item, i) => {
      const y = top + i * pitch, focused = first + i === this.focus, text = y + (row - 40) / 2;
      ctx.fillStyle = focused ? '#153443' : '#0b1d26'; ctx.fillRect(40, y, WIDTH - 80, row);
      ctx.fillStyle = focused ? '#f59e0b' : '#22d3ee'; ctx.fillRect(40, y, 10, row);
      let room = WIDTH - 150;
      if (item.value) {
        ctx.font = `500 32px ${THEME_FONT}`; ctx.fillStyle = focused ? '#ffd08a' : '#8fb6c3'; ctx.textAlign = 'right';
        ctx.fillText(item.value, WIDTH - 60, text + 4); ctx.textAlign = 'left'; room -= ctx.measureText(item.value).width + 24;
      }
      ctx.font = `${focused ? 700 : 500} 36px ${THEME_FONT}`; ctx.fillStyle = focused ? '#ffffff' : '#c9e6ee';
      ctx.fillText(item.label, 72, text, room);
    });
    if (detail) {
      ctx.font = `500 29px ${THEME_FONT}`; ctx.fillStyle = '#c9e6ee';
      wrapText(ctx, content.items[this.focus]?.detail ?? '', WIDTH - 80, 2).forEach((line, i) => ctx.fillText(line, 40, HEIGHT - 62 - detail + 6 + i * 38));
    }
    if (count > visible) {
      ctx.font = `500 30px ${THEME_FONT}`; ctx.fillStyle = '#8fb6c3'; ctx.textAlign = 'right';
      ctx.fillText(`${first > 0 ? '▲ ' : ''}${this.focus + 1} / ${count}${first + visible < count ? ' ▼' : ''}`, WIDTH - 40, 48); ctx.textAlign = 'left';
    }
    ctx.font = `500 26px ${THEME_FONT}`; ctx.fillStyle = '#8fb6c3';
    ctx.fillText('Stick ↑ ↓ choose · Trigger or A select · B back', 40, HEIGHT - 48);
    texture.needsUpdate = true;
  }
}
