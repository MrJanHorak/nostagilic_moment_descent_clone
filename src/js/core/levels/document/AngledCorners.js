import { FACES, MATERIALS, WALL_THICKNESS } from './LevelContent.js';
import { bevel, openingFrame, toLocal, toWorld, upAxis } from './RoomMath.js';

/** The far edge of a corner piece is not quite a point, so all its faces stay well defined. */
const TIP = 0.05;

/** Where a room's side walls are open: the stretch along the tunnel, and across the wall.
 * @param {import('../../../levelDocument.js').RoomDocument} room @param {NonNullable<ReturnType<typeof bevel>>} corners
 * @param {ReadonlyMap<string, readonly {size: readonly [number, number], offset: readonly [number, number]}[]>} openings */
export function sideOpenings(room, corners, openings) {
  const found = [];
  for (const port of FACES) {
    const axis = 'XYZ'.indexOf(port.slice(-1)), sign = port.startsWith('positive') ? 1 : -1;
    if (axis === corners.w) continue;
    const across = axis === corners.u ? corners.v : corners.u;
    for (const { size, offset } of openings.get(`${room.id}/${port}`) ?? []) {
      const frame = openingFrame(room, { roomId: room.id, port, offset });
      const [a, b] = [-1, 1].map(side => {
        const point = [...frame.center]; point[frame.u] += side * size[0] / 2; point[frame.v] += side * size[1] / 2;
        return toLocal(room, point);
      });
      found.push({ axis, sign, across, from: Math.min(a[corners.w], b[corners.w]), to: Math.max(a[corners.w], b[corners.w]),
        low: Math.min(a[across], b[across]), high: Math.max(a[across], b[across]) });
    }
  }
  return found;
}

/** The stretches of each angled corner, with gaps where a doorway in a side wall needs the space.
 * @param {import('../../../levelDocument.js').RoomDocument} room
 * @param {ReadonlyMap<string, readonly {size: readonly [number, number], offset: readonly [number, number]}[]>} openings
 * @returns {{su: number, sv: number, from: number, to: number}[]} */
export function cornerRuns(room, openings) {
  const corners = bevel(room); if (!corners) return [];
  const holes = sideOpenings(room, corners, openings), end = room.size[corners.w] / 2 - WALL_THICKNESS, runs = [];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const cuts = holes.filter(hole => {
      const [side, other, half] = hole.axis === corners.u ? [su, sv, corners.halfV] : [sv, su, corners.halfU];
      return hole.sign === side && (other > 0 ? hole.high : -hole.low) > half - corners.leg + 1e-6;
    }).sort((a, b) => a.from - b.from);
    let from = -end;
    for (const cut of cuts) { if (cut.from > from + 1e-6) runs.push({ su, sv, from, to: Math.min(end, cut.from) }); from = Math.max(from, cut.to); }
    if (from < end - 1e-6) runs.push({ su, sv, from, to: end });
  }
  return runs;
}

/** Solid wedges filling the four long corners, which turn a square tunnel into an eight-sided
 * one. The walls behind them, the doorways and the end walls stay as they are.
 * @param {import('../../../levelDocument.js').RoomDocument} room
 * @param {ReadonlyMap<string, readonly {size: readonly [number, number], offset: readonly [number, number]}[]>} openings
 * @returns {import('../../../levelDocument.js').SolidDefinition[]} */
export default function angledCorners(room, openings) {
  const corners = bevel(room); if (!corners) return [];
  const { u, v, w, halfU, halfV, leg } = corners, faceAxis = upAxis(room).axis === u ? v : u;
  return cornerRuns(room, openings).map(({ su, sv, from, to }, index) => {
    // The upright wall's paint carries on around the corner.
    const face = /** @type {import('../../../levelDocument.js').Face} */ (`${(faceAxis === u ? su : sv) > 0 ? 'positive' : 'negative'}${'XYZ'[faceAxis]}`), style = room.surfaces?.[face];
    const outline = [[halfU, halfV - leg], [halfU, halfV - TIP], [halfU - TIP, halfV], [halfU - leg, halfV]].map(([x, y]) => [su * x, sv * y]);
    if (su * sv < 0) outline.reverse(); // Mirrored: keep the faces turned outwards.
    const vertices = [from, to].flatMap(along => outline.map(([x, y]) => {
      const local = /** @type {[number, number, number]} */ ([0, 0, 0]); local[u] = x; local[v] = y; local[w] = along;
      return Object.freeze(toWorld(room, local));
    }));
    const min = [0, 1, 2].map(axis => Math.min(...vertices.map(point => point[axis]))), max = [0, 1, 2].map(axis => Math.max(...vertices.map(point => point[axis])));
    return Object.freeze({ id: `@solid/${room.id}/${face}/corner-${index}`, color: style?.color ?? MATERIALS[room.materialPreset].wall, ...(style ? { pattern: style.pattern } : {}),
      center: Object.freeze(/** @type {[number, number, number]} */ (min.map((value, axis) => (value + max[axis]) / 2))),
      size: Object.freeze(/** @type {[number, number, number]} */ (min.map((value, axis) => max[axis] - value))), vertices: Object.freeze(vertices) });
  });
}

/** Openings by room and face, as the compiler and the fixtures need them.
 * @param {import('../../../levelDocument.js').LevelDocument} document */
export function openingsByFace(document) {
  /** @type {Map<string, {size: readonly [number, number], offset: readonly [number, number]}[]>} */ const openings = new Map();
  for (const connection of document.connections) for (const endpoint of [connection.a, connection.b]) {
    const key = `${endpoint.roomId}/${endpoint.port}`, values = openings.get(key) ?? [];
    values.push({ size: connection.openingSize, offset: endpoint.offset ?? [0, 0] }); openings.set(key, values);
  }
  return openings;
}
