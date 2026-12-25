import { WALL_THICKNESS } from './LevelContent.js';
import { bevel, portFrame, toLocal } from './RoomMath.js';

/** Billboards on the walls (format 20). A billboard names one of the game's own posters, never an
 * image file or a link, so a shared level cannot bring in a picture nobody has looked at. They hang
 * nearer the wall than a ship can fly: nothing collides with them and they never change a flight. */

/** @typedef {import('../../../levelDocument.js').BillboardDocument} BillboardDocument */
/** @typedef {import('../../../levelDocument.js').LevelDocument} LevelDocument */
/** @typedef {import('../../../levelDocument.js').Face} Face */

/** Every poster, in the order the designer shows them. Drawn by core/BillboardPosters.js. */
export const POSTERS = Object.freeze({
  consortium: 'We dig deeper', safety: 'Safety first', air: 'Air Plus', overtime: 'Try overtime', store: 'Company Store',
  housing: 'Bunk living', coffee: 'Black Seam coffee', security: 'Asset Protection', silence: 'Quiet please', kestrel: 'Kestrel Salvage',
  vacant: 'Your ad here', insurance: 'Life cover', foreman: 'FOREMAN knows best', ration: 'Nutrition Block', employee: 'Employee of the month',
  credit: 'Asterion Credit', letters: 'Write home', boots: 'Deep Boots', surface: 'See the surface', meetings: 'Two is company',
});
/** @typedef {keyof typeof POSTERS} PosterId */
export const POSTER_IDS = /** @type {readonly PosterId[]} */ (Object.freeze(Object.keys(POSTERS)));
/** Widths in units; a billboard is half as high as it is wide. */
export const BILLBOARD_WIDTHS = /** @type {const} */ ([4, 6, 8, 12]);
export const BILLBOARD_LIMIT = 24;
export const BILLBOARD_GRID = 0.25;
/** Bare wall kept around a billboard, which also leaves room for its frame. */
const MARGIN = 0.25;

/** @param {LevelDocument | null | undefined} document @returns {readonly BillboardDocument[]} */
export const billboardsOf = document => /** @type {any} */ (document)?.billboards ?? [];

/** @param {Pick<BillboardDocument, 'offset' | 'width'>} a @param {{offset: readonly [number, number], size: readonly [number, number]}} b */
const touches = (a, { offset: [u, v], size: [width, height] }) =>
  Math.abs(a.offset[0] - u) < (a.width + width) / 2 + MARGIN - 1e-6 && Math.abs(a.offset[1] - v) < (a.width / 2 + height) / 2 + MARGIN - 1e-6;

/** Walls a billboard can hang on. @param {import('../../../levelDocument.js').RoomDocument} room @param {Face} face */
export const billboardWall = (room, face) => portFrame(room, face).axis !== 1 && (!room.endOffset || face.endsWith('Z'));

/** The middle of a billboard, in the plane of its wall. @param {import('../../../levelDocument.js').RoomDocument} room @param {Pick<BillboardDocument, 'face' | 'offset'>} board */
export function billboardCenter(room, { face, offset }) {
  const frame = portFrame(room, face), center = [...frame.center]; center[frame.u] += offset[0]; center[frame.v] += offset[1];
  return /** @type {[number, number, number]} */ (center);
}

/** The offset on a wall that a point in the world means. @param {import('../../../levelDocument.js').RoomDocument} room @param {Face} face @param {readonly number[]} world @returns {[number, number]} */
export function billboardOffset(room, face, world) {
  const { center, u, v } = portFrame(room, face);
  return /** @type {[number, number]} */ ([u, v].map(axis => Math.round((world[axis] - center[axis]) / BILLBOARD_GRID) * BILLBOARD_GRID + 0));
}

/** Why a billboard cannot hang where it is, or '' when it can.
 * @param {LevelDocument} document @param {Omit<BillboardDocument, 'id' | 'poster'> & { id?: string }} board */
export function billboardProblem(document, board) {
  const room = document.rooms.find(room => room.id === board.roomId);
  if (!room) return `Unknown room: ${board.roomId}`;
  const frame = portFrame(room, board.face);
  if (frame.axis === 1) return 'Billboards hang on upright walls, not on a floor or ceiling.';
  if (room.endOffset && !board.face.endsWith('Z')) return 'Billboards cannot hang on a sloped wall.';
  const inside = [...frame.center], corners = bevel(room); inside[frame.axis] -= frame.direction * WALL_THICKNESS;
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const across = board.offset[0] + x * (board.width / 2 + MARGIN), up = board.offset[1] + y * (board.width / 4 + MARGIN), point = [...inside];
    if (Math.abs(across) > frame.width / 2 - WALL_THICKNESS + 1e-6 || Math.abs(up) > frame.height / 2 - WALL_THICKNESS + 1e-6) return 'The billboard does not fit on this wall.';
    point[frame.u] += across; point[frame.v] += up;
    const local = toLocal(room, point);
    if (corners && Math.abs(local[corners.u]) + Math.abs(local[corners.v]) > corners.limit + 1e-6) return 'The billboard does not fit between the angled corners.';
  }
  for (const link of document.connections) for (const end of [link.a, link.b]) {
    if (end.roomId === room.id && end.port === board.face && touches(board, { offset: end.offset ?? [0, 0], size: link.openingSize })) return 'The billboard would cover a doorway.';
  }
  for (const other of billboardsOf(document)) {
    if (other.id !== board.id && other.roomId === room.id && other.face === board.face && touches(board, { offset: other.offset, size: [other.width, other.width / 2] })) return `The billboard would cover another one (${other.id}).`;
  }
  return '';
}

/** The free spot on a wall nearest to a point, or null when that size fits nowhere.
 * @param {LevelDocument} document @param {{ roomId: string, face: Face, width: BillboardDocument['width'], id?: string }} board
 * @param {readonly [number, number]} [near] offset from the middle of the wall @returns {[number, number] | null} */
export function billboardSpot(document, board, near = [0, 0]) {
  const room = document.rooms.find(room => room.id === board.roomId); if (!room) return null;
  const frame = portFrame(room, board.face), step = 0.5;
  const snap = (/** @type {number} */ value) => Math.round(value / BILLBOARD_GRID) * BILLBOARD_GRID;
  /** @type {[number, number][]} */ const spots = [[snap(near[0]), snap(near[1])]];
  for (let u = -Math.floor(frame.width / 2 / step); u <= frame.width / 2 / step; u++) for (let v = -Math.floor(frame.height / 2 / step); v <= frame.height / 2 / step; v++) spots.push([u * step, v * step]);
  const far = (/** @type {[number, number]} */ [u, v]) => Math.hypot(u - near[0], v - near[1]);
  return spots.sort((a, b) => far(a) - far(b)).find(offset => !billboardProblem(document, { ...board, offset })) ?? null;
}
