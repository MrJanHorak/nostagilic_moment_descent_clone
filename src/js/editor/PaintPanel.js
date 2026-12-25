import { FACES, MATERIALS, SURFACE_PATTERNS } from '../core/levels/document/LevelContent.js';
import { PATTERN_LIMITS, findPattern, patternRef, patternUses, patternsOf } from '../core/levels/document/CustomPattern.js';
import { portFrame } from '../core/levels/document/RoomMath.js';
import { roomName } from './QuickBuild.js';
import { faceLabel } from './EditorPicking.js';
import { builtInPicture, drawnPicture } from './PatternPictures.js';
import openPatternBoard from './PatternBoard.js';

/** Colour and pattern for a wall: press a picture and the wall changes behind the panel. */

/** @typedef {import('../levelDocument.js').Face} Face */
/** @typedef {{ menu: import('./ViewportMenu.js').default, model: () => import('./EditorDocument.js').default, shelf: import('./PatternShelf.js').default,
 *   run: (action: () => void) => void }} PaintContext `run` commits one edit, or throws */
/** @typedef {{ roomId: string, face: Face | null }} PaintTarget no face means the whole room */
/** @typedef {'one' | 'walls' | 'all'} Reach */

/** @type {Readonly<Record<import('../levelDocument.js').BuiltInPattern, string>>} */
export const FINISH_NAMES = Object.freeze({ plain: 'Bare rock', panels: 'Metal plates', grid: 'Deck plates', hazard: 'Hazard stripes', lava: 'Lava', water: 'Water' });

/** The colour a wall shows now. @param {import('./DraftTypes.js').EditorRoom} room @param {Face} face */
export function wallColor(room, face) {
  const frame = portFrame(room, face), preset = MATERIALS[room.materialPreset];
  return room.surfaces?.[face]?.color ?? (frame.axis === 1 ? frame.direction < 0 ? preset.floor : preset.ceiling : preset.wall);
}

/** @param {PaintContext} context @param {PaintTarget} target @param {Reach} [reach] @param {string} [focus] what to put the keyboard on again */
export default function openPaintPanel(context, target, reach = target.face ? 'one' : 'walls', focus = '') {
  const { menu, shelf } = context, model = context.model(), room = model.room(target.roomId);
  const face = target.face ?? /** @type {Face} */ (FACES.find(entry => portFrame(room, entry).axis !== 1)), style = room.surfaces?.[face], color = wallColor(room, face), now = style?.pattern ?? 'plain';
  const root = menu.panel('Paint', `${target.face ? `${faceLabel(room, face)} · ` : ''}${roomName(room)}. Press a picture to put it on the wall.`, 'dialog');
  root.classList.add('paint-panel');
  const again = (/** @type {string} */ next) => openPaintPanel(context, target, reach, next);
  /** @param {() => void} action @param {string} next */
  const edit = (action, next) => { try { context.run(action); again(next); } catch (error) { menu.error(error); } };
  const where = () => reach === 'one' ? face : reach;
  /** @param {import('../levelDocument.js').SurfacePattern} pattern @param {number} [tint] */
  const paint = (pattern, tint = color) => context.model().setSurface(room.id, where(), tint, pattern);

  const places = document.createElement('div'); places.className = 'paint-row'; places.setAttribute('role', 'group'); places.setAttribute('aria-label', 'Paint what');
  for (const [key, label] of /** @type {[Reach, string][]} */ ([...(target.face ? [['one', `This ${portFrame(room, face).axis === 1 ? portFrame(room, face).direction < 0 ? 'floor' : 'ceiling' : 'wall'}`]] : []), ['walls', 'All walls'], ['all', 'Whole room']])) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.setAttribute('aria-pressed', String(reach === key)); button.dataset.key = `reach-${key}`;
    button.onclick = () => openPaintPanel(context, target, key, `reach-${key}`); places.append(button);
  }
  const tint = document.createElement('label'), well = document.createElement('input'); tint.className = 'paint-tint'; tint.textContent = 'Wall colour'; well.type = 'color'; well.value = `#${color.toString(16).padStart(6, '0')}`; well.dataset.key = 'color';
  well.onchange = () => edit(() => paint(now, Number.parseInt(well.value.slice(1), 16)), 'color'); tint.append(well); places.append(tint);
  root.append(places);

  /** @param {string} title */
  const section = title => { const box = document.createElement('div'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', title); box.className = 'paint-group'; const head = document.createElement('p'); head.className = 'menu-section'; head.textContent = title; const grid = document.createElement('div'); grid.className = 'paint-grid'; box.append(head, grid); root.append(box); return grid; };
  /** @param {HTMLElement} grid @param {string} name @param {string} key @param {boolean | null} current @param {(canvas: HTMLCanvasElement) => void} draw @param {() => void} action */
  const swatch = (grid, name, key, current, draw, action) => {
    const button = document.createElement('button'), canvas = document.createElement('canvas'), label = document.createElement('span'); button.type = 'button'; button.className = 'paint-swatch'; button.dataset.key = key;
    canvas.width = 84; canvas.height = 56; draw(canvas); label.textContent = name; if (current !== null) button.setAttribute('aria-pressed', String(current));
    button.append(canvas, label); button.onclick = action; grid.append(button); return button;
  };
  const board = (/** @type {import('./PatternShelf.js').Drawing & {id?: string}} */ drawing) => {
    const known = drawing.id && findPattern(patternsOf(model.document), patternRef(drawing.id)), uses = known ? patternUses(model.document, known.id) : 0;
    openPatternBoard({ drawing, wall: color, uses, save: made => {
      const before = known ? /** @type {any} */ (known) : undefined;
      context.run(() => model.batch(candidate => { const id = candidate.savePattern({ ...made, ...(known ? { id: known.id } : {}) }); if (!known) candidate.setSurface(room.id, where(), color, patternRef(id)); }));
      shelf.keep(made, before); again('');
    } });
  };

  const own = patternsOf(model.document), mine = section('Your patterns');
  for (const pattern of own) swatch(mine, pattern.name, `own-${pattern.id}`, now === patternRef(pattern.id), canvas => drawnPicture(canvas, pattern, color, pattern.size * 1.5), () => edit(() => paint(patternRef(pattern.id)), `own-${pattern.id}`));
  const full = own.length >= PATTERN_LIMITS.patterns;
  const draw = document.createElement('button'); draw.type = 'button'; draw.className = 'paint-new'; draw.textContent = full ? `${PATTERN_LIMITS.patterns} is the most a mine holds` : 'Draw your own…'; draw.disabled = full; draw.dataset.key = 'new'; draw.onclick = () => board({ name: '', size: 4, colors: [0xe8a13a, 0x2b3a44, 0x9fb4bf], tile: Array(16).fill('0'.repeat(16)) }); mine.append(draw);
  const picked = findPattern(own, now);
  if (picked) {
    const row = document.createElement('div'); row.className = 'popover-buttons';
    const change = document.createElement('button'); change.type = 'button'; change.textContent = `Change ${picked.name}…`; change.onclick = () => board({ ...picked });
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = `Delete ${picked.name}`; remove.onclick = () => edit(() => context.model().deletePattern(picked.id), 'new');
    row.append(change, remove); mine.after(row);
  }
  const finishes = section('Ready made');
  for (const pattern of /** @type {import('../levelDocument.js').BuiltInPattern[]} */ (['plain', 'panels', 'grid', 'hazard', 'water', 'lava'])) if (SURFACE_PATTERNS.includes(pattern)) {
    swatch(finishes, FINISH_NAMES[pattern], pattern, now === pattern, canvas => builtInPicture(canvas, pattern, color), () => edit(() => paint(pattern), pattern));
  }
  const kept = shelf.others(model.document);
  if (kept.length && !full) {
    const others = section('From your other mines');
    for (const pattern of kept) swatch(others, pattern.name, `kept-${pattern.id}`, null, canvas => drawnPicture(canvas, pattern, color, pattern.size * 1.5), () => {
      edit(() => model.batch(candidate => candidate.setSurface(room.id, where(), color, patternRef(candidate.savePattern({ ...pattern, id: undefined })))), 'new');
    });
  }
  const buttons = document.createElement('div'); buttons.className = 'popover-buttons';
  const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Back to the original'; reset.disabled = !style && reach === 'one'; reset.onclick = () => edit(() => context.model().resetSurface(room.id, where()), 'plain');
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Done'; close.className = 'primary'; close.onclick = () => menu.close(true);
  buttons.append(reset, close); root.append(buttons);
  menu.position();
  const to = (focus && root.querySelector(`[data-key="${CSS.escape(focus)}"]`)) || root.querySelector('.paint-swatch[aria-pressed="true"]') || draw;
  if (to instanceof HTMLElement) to.focus({ preventScroll: !focus });
}
