import { portFrame } from '../core/levels/document/RoomMath.js';

/** @typedef {'' | 'x' | 'y' | 'z'} RoomShape The local axis an eight-sided room runs along, or '' for a square one. */

const DIRECTIONS = ['along X', 'up and down', 'along Z'];

/** The shapes a room can take, named by where they run in the world however the room is turned.
 * Sloped corridors stay square. @param {import('./DraftTypes.js').EditorRoom} room
 * @returns {{ value: RoomShape, label: string }[]} */
export function roomShapes(room) {
  /** @type {{ value: RoomShape, label: string }[]} */ const shapes = [{ value: '', label: 'Square' }];
  if (room.prefab === 'offset-corridor') return shapes;
  const angled = /** @type {const} */ ([['x', 'positiveX'], ['y', 'positiveY'], ['z', 'positiveZ']]).map(([value, face]) => ({ value, axis: portFrame(room, face).axis }));
  for (const { value, axis } of angled.sort((a, b) => a.axis - b.axis)) shapes.push({ value, label: `Eight-sided, ${DIRECTIONS[axis]}` });
  return shapes;
}

/** @param {import('./DraftTypes.js').EditorRoom} room @returns {RoomShape} */
export const shapeOf = room => room.angledAlong ?? '';
