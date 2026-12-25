import { portFrame } from './levels/document/RoomMath.js';
import { findPattern, patternsOf } from './levels/document/CustomPattern.js';

/** Where a drawn pattern sits on a wall. Built-in finishes repeat from the world's own
 * zero, which suits rust and rock. A drawn arrow or sign must read the right way round from
 * inside the room, and look centred, so its tiles are laid out from the wall instead. */

/** @typedef {import('../levelDocument.js').LevelDocument} LevelDocument */
/** @typedef {{ axis: number, u: number, v: number, signU: number, signV: number, startU: number, startV: number }} WallLayout */

/** Arena UVs count one per this many metres. */
export const UV_METRES = 4;

/** A tile edge placed so both ends of the wall look alike, measured the way the wall is read.
 * @param {number} center @param {number} length @param {number} tile */
const start = (center, length, tile) => center - Math.max(1, Math.round(length / tile)) * tile / 2;

/** @param {import('../levelDocument.js').RoomDocument} room @param {import('../levelDocument.js').Face} face @param {number} tile metres @returns {WallLayout} */
export function wallLayout(room, face, tile) {
  const { axis, u, v, direction, center, width, height } = portFrame(room, face);
  // Seen from inside: which way along the world's axes is right, and which is up. Floors and ceilings read facing -Z.
  const signU = axis === 0 ? (direction > 0 ? 1 : -1) : axis === 2 ? (direction < 0 ? 1 : -1) : 1, signV = axis === 1 && direction < 0 ? -1 : 1;
  return { axis, u, v, signU, signV, startU: start(signU * center[u], width, tile), startV: start(signV * center[v], height, tile) };
}

/** @param {LevelDocument | null | undefined} document @returns {(id: string) => WallLayout | null} the layout of a wall's solid, if its pattern was drawn */
export function wallLayouts(document) {
  const patterns = patternsOf(document), rooms = new Map((document?.rooms ?? []).map(room => [room.id, room]));
  return id => {
    if (!patterns.length || !id.startsWith('@solid/')) return null;
    const [, roomId, face] = id.split('/'), room = rooms.get(roomId), pattern = findPattern(patterns, room?.surfaces?.[/** @type {import('../levelDocument.js').Face} */ (face)]?.pattern);
    return room && pattern ? wallLayout(room, /** @type {import('../levelDocument.js').Face} */ (face), pattern.size) : null;
  };
}

/** Both sides of a hidden door, which must carry on the wall it is cut from.
 * @param {LevelDocument | null | undefined} document @param {{connectionId?: string, concealed?: boolean}} door
 * @returns {{ front: WallLayout | null, back: WallLayout | null }} */
export function doorLayouts(document, door) {
  const link = door.concealed ? document?.connections.find(link => link.id === door.connectionId) : undefined, layout = wallLayouts(document);
  return { front: link ? layout(`@solid/${link.a.roomId}/${link.a.port}/`) : null, back: link ? layout(`@solid/${link.b.roomId}/${link.b.port}/`) : null };
}

/** Lay a wall's faces out again. The slab's thin edges keep their own mapping.
 * @param {import('three').BufferGeometry} geometry @param {readonly number[]} offset from geometry to world @param {WallLayout} layout @param {number} [side] only faces pointing this way along the wall's axis */
export function layOut(geometry, offset, { axis, u, v, signU, signV, startU, startV }, side = 0) {
  const points = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const facing = normals.getComponent(i, axis); if (Math.abs(facing) < 0.4 || side && facing * side < 0) continue;
    uv.setXY(i, (signU * (points.getComponent(i, u) + offset[u]) - startU) / UV_METRES, (signV * (points.getComponent(i, v) + offset[v]) - startV) / UV_METRES);
  }
}
