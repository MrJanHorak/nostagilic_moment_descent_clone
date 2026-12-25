import { BILLBOARD_LIMIT, BILLBOARD_WIDTHS, POSTERS, POSTER_IDS, billboardsOf } from '../core/levels/document/Billboard.js';
import { posterCanvas } from '../core/BillboardPosters.js';
import { billboardSizes, roomName } from './QuickBuild.js';
import { faceLabel } from './EditorPicking.js';

/** Put up a billboard: press a poster and it hangs on the wall behind the panel. Pressing another
 * one, or a size, changes the same billboard. */

/** @typedef {import('../levelDocument.js').BillboardDocument} BillboardDocument */
/** @typedef {{ menu: import('./ViewportMenu.js').default, model: () => import('./EditorDocument.js').default, run: (action: () => void) => void }} BillboardContext `run` commits one edit, or throws */
/** @typedef {{ roomId: string, face: import('../levelDocument.js').Face, point?: readonly number[], id?: string }} BillboardTarget `point` is in the room's own coordinates; `id` is a billboard that already hangs */
const SIZE_NAMES = Object.freeze({ 4: 'Small', 6: 'Medium', 8: 'Large', 12: 'Huge' });

/** @param {BillboardContext} context @param {BillboardTarget} target @param {string} [focus] what to put the keyboard on again @param {BillboardDocument['width'] | 0} [wanted] a size picked before any poster */
export default function openBillboardPanel(context, target, focus = '', wanted = 0) {
  const { menu } = context, model = context.model(), known = billboardsOf(model.document).find(board => board.id === target.id);
  const { roomId, face } = known ?? target, room = model.room(roomId), { fits, usual, full } = billboardSizes(model, { roomId, face, point: target.point }, known);
  const width = known?.width ?? (wanted && fits.includes(wanted) ? wanted : usual);
  const root = menu.panel('Billboard', `${faceLabel(room, face)} · ${roomName(room)}. ${full ? `A mine holds ${BILLBOARD_LIMIT} billboards. Take one down first.` : !fits.length && !known ? 'There is no free space on this wall for a billboard.' : known ? 'Press another poster or size to change it.' : 'Press a poster to put it up.'}`, 'dialog');
  root.classList.add('paint-panel');
  /** @param {string} id @param {string} next */
  const again = (id, next) => openBillboardPanel(context, { ...target, id }, next, width);
  /** @param {() => string} action @param {string} next */
  const edit = (action, next) => { let id = ''; try { context.run(() => { id = action(); }); again(id, next); } catch (error) { menu.error(error); } };

  const sizes = document.createElement('div'); sizes.className = 'paint-row'; sizes.setAttribute('role', 'group'); sizes.setAttribute('aria-label', 'Size');
  for (const size of BILLBOARD_WIDTHS) {
    const button = document.createElement('button'), key = `size-${size}`; button.type = 'button'; button.textContent = SIZE_NAMES[size]; button.dataset.key = key;
    button.setAttribute('aria-pressed', String(size === width)); button.disabled = !fits.includes(size) && size !== width; button.title = button.disabled ? 'Too big for this wall' : `${size} by ${size / 2} units`;
    button.onclick = () => { if (known) edit(() => { context.model().updateBillboard(known.id, { width: size }); return known.id; }, key); else openBillboardPanel(context, target, key, size); };
    sizes.append(button);
  }
  const grid = document.createElement('div'); grid.className = 'paint-grid poster-grid'; grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Posters');
  for (const poster of POSTER_IDS) {
    const button = document.createElement('button'), canvas = document.createElement('canvas'), label = document.createElement('span'); button.type = 'button'; button.className = 'paint-swatch'; button.dataset.key = poster;
    canvas.width = 320; canvas.height = 160; const art = posterCanvas(poster); if (art) canvas.getContext('2d')?.drawImage(art, 0, 0, 320, 160); label.textContent = POSTERS[poster]; button.setAttribute('aria-pressed', String(known?.poster === poster)); button.disabled = !known && !fits.length;
    button.append(canvas, label); grid.append(button);
    button.onclick = () => edit(() => {
      if (!known) return !width ? '' : context.model().addBillboard(roomId, face, target.point, poster, width);
      context.model().updateBillboard(known.id, { poster }); return known.id;
    }, poster);
  }
  const buttons = document.createElement('div'); buttons.className = 'popover-buttons';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Done'; close.className = 'primary'; close.onclick = () => menu.close(true);
  if (known) { const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Take it down'; remove.onclick = () => edit(() => { context.model().deleteContent(known.id); return ''; }, ''); buttons.append(remove); }
  buttons.append(close); root.append(sizes, grid, buttons); menu.position();
  const to = (focus && root.querySelector(`[data-key="${CSS.escape(focus)}"]`)) || root.querySelector('.paint-swatch[aria-pressed="true"], .paint-swatch:not(:disabled)') || close;
  if (to instanceof HTMLElement) to.focus({ preventScroll: !focus });
}

