import { openingFrame } from '../core/levels/document/RoomMath.js';

/** How far the pilot can see. Haze hides the end of a tunnel, but in a hall sixty units
 * long the same haze hid the hall itself. The air clears with the longest side of the
 * space the ship is in, so a big hall reads as big and a corridor stays close. */
export const HAZE = 0.03;
/** Optical depth across the longest side of a large space: about 45% of a far wall shows through. */
const DEPTH = 0.9;
/** Seconds to settle after flying through a doorway: the hall opens up in front of you. */
const SETTLE = 0.7;

/** @param {import('../levelDocument.js').LevelDocument | null | undefined} document @returns {Map<string, number>} haze by room id */
export function roomHaze(document) {
  const rooms = new Map((document?.rooms ?? []).map(room => [room.id, room])), group = new Map([...rooms.keys()].map(id => [id, id]));
  /** @param {string} id @returns {string} */
  const root = id => { let at = id; while (group.get(at) !== at) at = /** @type {string} */ (group.get(at)); return at; };
  // Spaces joined by an opening nearly as big as the wall are one space to the eye.
  for (const link of document?.connections ?? []) {
    const a = rooms.get(link.a.roomId), b = rooms.get(link.b.roomId); if (!a || !b) continue;
    const frame = openingFrame(a, link.a), [width, height] = link.openingSize ?? [frame.width, frame.height];
    const smaller = Math.min(...[a, b].map(room => [...room.size].sort((x, y) => x - y)).map(size => size[1]));
    if (Math.min(width, height) >= 14 && Math.max(width, height) >= smaller * 0.75) group.set(root(a.id), root(b.id));
  }
  /** @type {Map<string, {low: number[], high: number[]}>} */ const spans = new Map();
  for (const room of rooms.values()) {
    const span = spans.get(root(room.id)) ?? { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] };
    // Tilted corridors are never part of a large space, so the unturned size is close enough.
    for (let axis = 0; axis < 3; axis++) { span.low[axis] = Math.min(span.low[axis], room.position[axis] - room.size[axis] / 2); span.high[axis] = Math.max(span.high[axis], room.position[axis] + room.size[axis] / 2); }
    spans.set(root(room.id), span);
  }
  return new Map([...rooms.values()].map(room => {
    const span = /** @type {{low: number[], high: number[]}} */ (spans.get(root(room.id))), sides = span.high.map((high, axis) => high - span.low[axis]).sort((a, b) => a - b);
    // A tunnel is long but narrow: only a space that is wide as well clears.
    return [room.id, sides[1] < 20 ? HAZE : Math.min(HAZE, DEPTH / sides[2])];
  }));
}

export default class RoomAir {
  /** @param {import('../levelDocument.js').LevelDocument | null | undefined} document */
  constructor(document) { this.haze = roomHaze(document); this.density = HAZE; }
  /** @param {string | null | undefined} roomId @param {number} delta seconds @returns {number} the haze to draw this frame */
  update(roomId, delta) {
    const goal = this.haze.get(roomId ?? '') ?? (roomId ? HAZE : this.density);
    this.density += (goal - this.density) * (1 - Math.exp(-delta / SETTLE));
    return this.density;
  }
}
