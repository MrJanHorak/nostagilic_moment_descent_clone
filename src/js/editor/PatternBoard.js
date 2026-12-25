import { PATTERN_CELLS as CELLS, PATTERN_LIMITS, PATTERN_SIZES } from '../core/levels/document/CustomPattern.js';
import { PATTERN_STARTS } from './PatternShelf.js';
import { drawnPicture } from './PatternPictures.js';

/** The drawing board for a wall pattern: a 16 by 16 tile, a few colours, and a live view of
 * how it repeats. Works with a mouse, a finger or the keyboard. */

/** @typedef {import('./PatternShelf.js').Drawing} Drawing */
/** @typedef {{ drawing: Drawing, wall: number, uses: number, save: (drawing: Drawing) => void }} BoardOptions */
/** @typedef {{ cells: number[], colors: number[], glow: number[], size: 2 | 4 | 8 }} Sheet */

const PIXELS = 24, SIZE_NAMES = { 2: 'Small', 4: 'Medium', 8: 'Large' };
const hex = (/** @type {number} */ color) => `#${color.toString(16).padStart(6, '0')}`;
const cellsOf = (/** @type {readonly string[]} */ tile) => [...tile.join('')].map(Number);

/** Every touching cell of the same colour, across the tile's edges, because the wall repeats.
 * @param {readonly number[]} cells @param {number} from @param {number} color */
export function floodFill(cells, from, color) {
  const next = [...cells], old = cells[from]; if (old === color) return next;
  const waiting = [from]; next[from] = color;
  while (waiting.length) {
    const at = /** @type {number} */ (waiting.pop()), x = at % CELLS, y = Math.floor(at / CELLS);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const to = (y + dy + CELLS) % CELLS * CELLS + (x + dx + CELLS) % CELLS; if (next[to] === old) { next[to] = color; waiting.push(to); } }
  }
  return next;
}
/** The cells between two points of a stroke, so a quick stroke leaves no gaps. @param {number} from @param {number} to */
export function strokeCells(from, to) {
  const x0 = from % CELLS, y0 = Math.floor(from / CELLS), dx = to % CELLS - x0, dy = Math.floor(to / CELLS) - y0, steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  return Array.from({ length: steps + 1 }, (_, i) => Math.round(y0 + dy * i / steps) * CELLS + Math.round(x0 + dx * i / steps));
}
/** Move the whole tile, wrapping round. @param {readonly number[]} cells @param {number} dx @param {number} dy */
export const shiftCells = (cells, dx, dy) => cells.map((_, at) => cells[((Math.floor(at / CELLS) - dy + CELLS) % CELLS) * CELLS + (at % CELLS - dx + CELLS) % CELLS]);

/** @param {string} tag @param {string} [className] @param {string} [text] */
function node(tag, className = '', text = '') { const value = document.createElement(tag); if (className) value.className = className; if (text) value.textContent = text; return value; }

/** @param {BoardOptions} options */
export default function openPatternBoard({ drawing, wall, uses, save }) {
  /** @type {Sheet} */ let sheet = { cells: cellsOf(drawing.tile), colors: [...drawing.colors], glow: [...drawing.glow ?? []], size: drawing.size };
  /** @type {string[]} */ const past = [];
  /** @type {string[]} */ const future = [];
  let color = 1, tool = 'pen', mirror = false, cursor = CELLS * 7 + 7, stroke = -1, showCursor = false;
  const opener = document.activeElement, original = JSON.stringify(sheet), fresh = !drawing.name;
  const root = /** @type {HTMLDialogElement} */ (node('dialog', 'pattern-board')); root.setAttribute('aria-labelledby', 'pattern-title');
  const title = node('h2', '', fresh ? 'Draw a wall pattern' : `Change ${drawing.name}`); title.id = 'pattern-title';
  const about = node('p', 'board-about', uses > 1 ? `This tile repeats across the wall. ${uses} walls use it, and all of them will change.` : 'This tile repeats across the wall. Paint squares with the colour you pick.');

  /** Take back one step at a time. */
  const remember = () => { past.push(JSON.stringify(sheet)); if (past.length > 200) past.shift(); future.length = 0; };
  const step = (/** @type {string[]} */ from, /** @type {string[]} */ to) => { const saved = from.pop(); if (!saved) return; to.push(JSON.stringify(sheet)); sheet = JSON.parse(saved); if (color > sheet.colors.length) color = sheet.colors.length; render(); };
  /** @param {() => void} action */
  const edit = action => { remember(); action(); if (past.at(-1) === JSON.stringify(sheet)) past.pop(); render(); };

  const grid = /** @type {HTMLCanvasElement} */ (node('canvas', 'board-grid')); grid.width = grid.height = CELLS * PIXELS; grid.tabIndex = 0;
  grid.setAttribute('role', 'application'); grid.setAttribute('aria-label', 'Tile, 16 by 16 squares. Arrow keys move, Space paints, 0 to 5 pick a colour.');
  const spoken = node('p', 'visually-hidden'); spoken.setAttribute('role', 'status');
  const colorName = (/** @type {number} */ index) => index ? `colour ${index}` : 'wall colour';
  const paintAt = (/** @type {readonly number[]} */ at) => { for (const cell of at) { sheet.cells[cell] = color; if (mirror) sheet.cells[Math.floor(cell / CELLS) * CELLS + CELLS - 1 - cell % CELLS] = color; } };
  const cellAt = (/** @type {PointerEvent} */ event) => { const box = grid.getBoundingClientRect(), at = (/** @type {number} */ value, /** @type {number} */ length) => Math.min(CELLS - 1, Math.max(0, Math.floor(value / length * CELLS))); return at(event.clientY - box.top, box.height) * CELLS + at(event.clientX - box.left, box.width); };
  const use = (/** @type {number} */ at) => {
    if (tool === 'fill') edit(() => { sheet.cells = floodFill(sheet.cells, at, color); if (mirror) sheet.cells = floodFill(sheet.cells, Math.floor(at / CELLS) * CELLS + CELLS - 1 - at % CELLS, color); });
    else edit(() => paintAt([at]));
  };
  grid.onpointerdown = event => {
    if (event.button > 0) { if (event.button === 2) { color = sheet.cells[cellAt(event)]; render(); } return; }
    event.preventDefault(); grid.focus({ preventScroll: true }); showCursor = false; cursor = cellAt(event);
    if (tool === 'fill') { use(cursor); return; }
    grid.setPointerCapture(event.pointerId); remember(); stroke = cursor; paintAt([cursor]); render();
  };
  grid.onpointermove = event => { if (stroke < 0) return; const at = cellAt(event); if (at === stroke) return; paintAt(strokeCells(stroke, at)); stroke = cursor = at; render(); };
  grid.onpointerup = grid.onpointercancel = () => { if (stroke < 0) return; stroke = -1; if (past.at(-1) === JSON.stringify(sheet)) past.pop(); render(); };
  grid.oncontextmenu = event => event.preventDefault();
  grid.onkeydown = event => {
    const move = /** @type {Record<string, number[]>} */ ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] })[event.key];
    if (move) { cursor = (Math.floor(cursor / CELLS) + move[1] + CELLS) % CELLS * CELLS + (cursor % CELLS + move[0] + CELLS) % CELLS; showCursor = true; render(); }
    else if (event.key === ' ' || event.key === 'Enter') { showCursor = true; use(cursor); }
    else if (!event.ctrlKey && !event.metaKey && /^[0-5]$/.test(event.key) && Number(event.key) <= sheet.colors.length) { color = Number(event.key); render(); }
    else return;
    event.preventDefault(); spoken.textContent = `Row ${Math.floor(cursor / CELLS) + 1}, square ${cursor % CELLS + 1}: ${colorName(sheet.cells[cursor])}. Painting with ${colorName(color)}.`;
  };

  const palette = node('div', 'board-colors'); palette.setAttribute('role', 'group'); palette.setAttribute('aria-label', 'Colours');
  const adjust = node('div', 'board-row');
  const well = /** @type {HTMLInputElement} */ (node('input')); well.type = 'color'; const wellLabel = node('label', '', 'Change this colour '); wellLabel.append(well);
  const glow = /** @type {HTMLInputElement} */ (node('input')); glow.type = 'checkbox'; const glowLabel = node('label'); glowLabel.append(glow, ' Glows in the dark');
  well.onchange = () => edit(() => { sheet.colors[color - 1] = Number.parseInt(well.value.slice(1), 16); });
  glow.onchange = () => edit(() => { sheet.glow = glow.checked ? [...sheet.glow, color].sort((a, b) => a - b) : sheet.glow.filter(index => index !== color); });
  const fixed = node('span', 'board-note', 'Shows whatever colour the wall has.'); adjust.append(wellLabel, glowLabel, fixed);

  const tools = node('div', 'board-row'); tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', 'Tools');
  /** @param {HTMLElement} host @param {string} text @param {() => void} action @param {string} [label] */
  const button = (host, text, action, label = '') => { const value = /** @type {HTMLButtonElement} */ (node('button', '', text)); value.type = 'button'; if (label) { value.setAttribute('aria-label', label); value.title = label; } value.onclick = action; host.append(value); return value; };
  const pen = button(tools, 'Pen', () => { tool = 'pen'; render(); }), fill = button(tools, 'Fill', () => { tool = 'fill'; render(); });
  const twin = button(tools, 'Mirror', () => { mirror = !mirror; render(); }, 'Mirror: paint both halves at once');
  const undo = button(tools, 'Undo', () => step(past, future)), redo = button(tools, 'Redo', () => step(future, past));
  const shifts = node('div', 'board-row'); shifts.setAttribute('role', 'group'); shifts.setAttribute('aria-label', 'Move the drawing'); shifts.append(node('span', 'board-note', 'Move'));
  for (const [text, dx, dy, label] of /** @type {[string, number, number, string][]} */ ([['←', -1, 0, 'Move left'], ['→', 1, 0, 'Move right'], ['↑', 0, -1, 'Move up'], ['↓', 0, 1, 'Move down']])) button(shifts, text, () => edit(() => { sheet.cells = shiftCells(sheet.cells, dx, dy); }), label);
  button(shifts, 'Clear', () => edit(() => { sheet.cells = sheet.cells.map(() => 0); }));

  const starts = node('div', 'board-starts'); starts.setAttribute('role', 'group'); starts.setAttribute('aria-label', 'Start from');
  const name = /** @type {HTMLInputElement} */ (node('input')); name.type = 'text'; name.maxLength = PATTERN_LIMITS.name; name.required = true; name.value = drawing.name; name.placeholder = 'Loading bay';
  for (const start of PATTERN_STARTS.filter(entry => entry.name !== 'Blank')) {
    const pick = button(starts, '', () => { edit(() => { sheet = { cells: cellsOf(start.tile), colors: [...start.colors], glow: [...start.glow ?? []], size: start.size }; color = 1; }); if (!name.value || PATTERN_STARTS.some(entry => entry.name === name.value)) name.value = start.name; }, `Start from ${start.name}`);
    const canvas = /** @type {HTMLCanvasElement} */ (node('canvas')); canvas.width = 48; canvas.height = 48; drawnPicture(canvas, start, wall); pick.append(canvas, node('span', '', start.name));
  }
  const size = /** @type {HTMLSelectElement} */ (node('select')); for (const value of PATTERN_SIZES) size.add(new Option(`${SIZE_NAMES[value]} (${value} units)`, String(value)));
  size.onchange = () => edit(() => { sheet.size = /** @type {2 | 4 | 8} */ (Number(size.value)); });
  const view = /** @type {HTMLCanvasElement} */ (node('canvas', 'board-view')); view.width = 288; view.height = 144; view.setAttribute('role', 'img'); view.setAttribute('aria-label', 'The pattern on a wall 16 units wide');
  const nameLabel = node('label', '', 'Name '), sizeLabel = node('label', '', 'Tile size '), facts = node('div', 'board-facts'); nameLabel.append(name); sizeLabel.append(size); facts.append(nameLabel, sizeLabel);
  const error = node('p', 'popover-error'); error.setAttribute('role', 'alert');

  const result = () => /** @type {Drawing} */ ({ name: name.value.trim(), size: sheet.size, colors: sheet.colors, ...(sheet.glow.length ? { glow: sheet.glow } : {}), tile: Array.from({ length: CELLS }, (_, y) => sheet.cells.slice(y * CELLS, (y + 1) * CELLS).join('')) });
  function render() {
    const ctx = /** @type {CanvasRenderingContext2D} */ (grid.getContext('2d')), paints = [wall, ...sheet.colors];
    for (const [at, index] of sheet.cells.entries()) { ctx.fillStyle = hex(paints[index]); ctx.fillRect(at % CELLS * PIXELS, Math.floor(at / CELLS) * PIXELS, PIXELS, PIXELS); }
    ctx.lineWidth = 1;
    for (let i = 1; i < CELLS; i++) { ctx.strokeStyle = i % 4 ? '#ffffff1c' : '#ffffff4a'; ctx.beginPath(); ctx.moveTo(i * PIXELS + 0.5, 0); ctx.lineTo(i * PIXELS + 0.5, grid.height); ctx.moveTo(0, i * PIXELS + 0.5); ctx.lineTo(grid.width, i * PIXELS + 0.5); ctx.stroke(); }
    if (mirror) { ctx.strokeStyle = '#ffc16e'; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(grid.width / 2, 0); ctx.lineTo(grid.width / 2, grid.height); ctx.stroke(); ctx.setLineDash([]); }
    if (showCursor) { const x = cursor % CELLS * PIXELS, y = Math.floor(cursor / CELLS) * PIXELS; ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.strokeRect(x + 2, y + 2, PIXELS - 4, PIXELS - 4); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.strokeRect(x + 2, y + 2, PIXELS - 4, PIXELS - 4); }
    const held = palette.contains(document.activeElement);
    palette.replaceChildren();
    for (const [index, paint] of paints.entries()) {
      const chip = button(palette, '', () => { color = index; render(); }, `${index ? `Colour ${index}` : 'Wall colour'}${sheet.glow.includes(index) ? ', glows' : ''}`);
      chip.className = 'board-chip'; chip.setAttribute('aria-pressed', String(color === index)); const dot = node('i', sheet.glow.includes(index) ? 'lit' : ''); dot.style.background = hex(paint); chip.append(dot, node('span', '', index ? String(index) : 'Wall'));
    }
    if (sheet.colors.length < PATTERN_LIMITS.colors) button(palette, '+', () => edit(() => { sheet.colors.push(0xd9e2e8); color = sheet.colors.length; }), 'Add a colour');
    if (held) /** @type {HTMLElement | null} */ (palette.querySelector('[aria-pressed="true"]'))?.focus();
    wellLabel.hidden = glowLabel.hidden = !color; fixed.hidden = !!color; if (color) { well.value = hex(sheet.colors[color - 1]); glow.checked = sheet.glow.includes(color); }
    pen.setAttribute('aria-pressed', String(tool === 'pen')); fill.setAttribute('aria-pressed', String(tool === 'fill')); twin.setAttribute('aria-pressed', String(mirror));
    undo.disabled = !past.length; redo.disabled = !future.length; size.value = String(sheet.size);
    if (stroke < 0) drawnPicture(view, result(), wall, 16);
  }

  const close = () => { root.close(); };
  const changed = () => JSON.stringify(sheet) !== original || name.value.trim() !== drawing.name;
  const leave = () => { if (!changed() || window.confirm('Throw this drawing away?')) close(); };
  root.addEventListener('cancel', event => { event.preventDefault(); leave(); });
  root.addEventListener('close', () => { root.remove(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); });
  root.addEventListener('keydown', event => {
    event.stopPropagation(); if (event.target === name || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase(); if (key !== 'z' && key !== 'y') return;
    event.preventDefault(); if (key === 'y' || event.shiftKey) step(future, past); else step(past, future);
  });
  root.addEventListener('pointerdown', event => event.stopPropagation()); // The paint panel underneath stays open.

  const form = /** @type {HTMLFormElement} */ (node('form', 'board-form')); form.noValidate = true;
  const left = node('div', 'board-left'), right = node('div', 'board-right'), actions = node('div', 'popover-buttons');
  const done = /** @type {HTMLButtonElement} */ (node('button', 'primary', fresh ? 'Put it on the wall' : 'Save pattern')); done.type = 'submit'; actions.append(done); button(actions, 'Cancel', leave);
  left.append(grid, tools, shifts); right.append(node('h3', '', 'Start from'), starts, node('h3', '', 'Colours'), palette, adjust, node('h3', '', 'On the wall'), view, facts, error, actions);
  form.append(left, right); root.append(title, about, form, spoken);
  form.onsubmit = event => {
    event.preventDefault();
    if (!name.value.trim()) { error.textContent = 'Give it a name, so you can find it again.'; name.focus(); return; }
    try { save(result()); close(); } catch (problem) { error.textContent = problem instanceof Error ? problem.message : String(problem); }
  };
  document.body.append(root); render(); root.showModal(); grid.focus();
}
