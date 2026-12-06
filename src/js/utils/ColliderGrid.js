/** A broad phase for the level's solid colliders: a uniform grid, built lazily
 * per collider list and rebuilt when the list changes length or its last entry
 * changes (a reactor or door removed, a level loaded). The grid is found by the
 * list's first collider, so a copy of the list (`[...colliders]`) reuses it. Colliders that move at
 * run time (sliding door panels) are flagged `dynamic` and are always returned.
 *
 * `nearbyColliders` returns every collider whose box could overlap the query box,
 * in the list's own order, so callers that resolve ties by order behave exactly
 * as if they had walked the whole list. Small lists skip the grid entirely. */

/** Grid cell size in world units. */
export const CELL_SIZE = 4;
/** Below this many colliders the plain list is faster than the grid. */
export const GRID_MIN_COLLIDERS = 48;
/** A collider covering more cells than this is treated as always nearby. */
const MAX_CELLS_PER_COLLIDER = 2048;
/** A query covering more cells than this just returns the whole list. */
const MAX_QUERY_CELLS = 1024;

/** @typedef {import('../contracts.js').SolidCollider} SolidCollider */
/** @typedef {{length: number, last: SolidCollider | undefined, middle: SolidCollider | undefined, cells: Map<number, number[]>, always: number[], marks: Uint32Array, stamp: number}} Grid */

let enabled = true;
/** Turn the grid off (tests compare results with and without it). @param {boolean} value */
export function setGridEnabled(value) { enabled = value; }

/** Keyed by the list's first collider. @type {WeakMap<object, Grid>} */
const grids = new WeakMap();

/** @param {SolidCollider} collider @returns {import('three').Box3} */
export function colliderBox(collider) {
  const any = /** @type {any} */ (collider);
  return any.convex ? any.convex.box : ('box' in any ? any.box : any);
}

/** Mark a collider whose box will move, and drop any grid that indexed it.
 * @param {SolidCollider} collider @param {readonly SolidCollider[] | null} [colliders] */
export function markDynamic(collider, colliders = null) {
  /** @type {any} */ (collider).dynamic = true;
  if (colliders?.[0]) grids.delete(/** @type {object} */ (colliders[0]));
}

const cell = /** @param {number} value */ value => Math.floor(value / CELL_SIZE);
const key = /** @param {number} x @param {number} y @param {number} z */ (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0;

/** @param {readonly SolidCollider[]} colliders @returns {Grid} */
function build(colliders) {
  /** @type {Map<number, number[]>} */ const cells = new Map();
  /** @type {number[]} */ const always = [];
  colliders.forEach((collider, index) => {
    const box = colliderBox(collider);
    if (/** @type {any} */ (collider).dynamic || !box || box.isEmpty()) { always.push(index); return; }
    const x0 = cell(box.min.x), y0 = cell(box.min.y), z0 = cell(box.min.z), x1 = cell(box.max.x), y1 = cell(box.max.y), z1 = cell(box.max.z);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > MAX_CELLS_PER_COLLIDER) { always.push(index); return; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const k = key(x, y, z), list = cells.get(k);
      if (list) list.push(index); else cells.set(k, [index]);
    }
  });
  return { length: colliders.length, last: colliders.at(-1), middle: colliders[colliders.length >> 1], cells, always, marks: new Uint32Array(colliders.length), stamp: 0 };
}

/** Colliders that may overlap the box [min, max], in list order.
 * @param {readonly SolidCollider[]} colliders
 * @param {number} minX @param {number} minY @param {number} minZ @param {number} maxX @param {number} maxY @param {number} maxZ
 * @returns {readonly SolidCollider[]} */
export function nearbyColliders(colliders, minX, minY, minZ, maxX, maxY, maxZ) {
  if (!colliders || !enabled || colliders.length < GRID_MIN_COLLIDERS) return colliders ?? [];
  if (![minX, minY, minZ, maxX, maxY, maxZ].every(Number.isFinite)) return colliders;
  const x0 = cell(minX), y0 = cell(minY), z0 = cell(minZ), x1 = cell(maxX), y1 = cell(maxY), z1 = cell(maxZ);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > MAX_QUERY_CELLS) return colliders;
  const first = /** @type {object} */ (colliders[0]);
  let grid = grids.get(first);
  if (!grid || grid.length !== colliders.length || grid.last !== colliders.at(-1) || grid.middle !== colliders[colliders.length >> 1]) { grid = build(colliders); grids.set(first, grid); }
  grid.stamp = (grid.stamp + 1) >>> 0;
  if (grid.stamp === 0) { grid.marks.fill(0); grid.stamp = 1; }
  const { marks, stamp } = grid;
  /** @type {number[]} */ const found = [];
  for (const index of grid.always) { marks[index] = stamp; found.push(index); }
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const list = grid.cells.get(key(x, y, z));
    if (!list) continue;
    for (const index of list) if (marks[index] !== stamp) { marks[index] = stamp; found.push(index); }
  }
  found.sort((a, b) => a - b);
  return found.map(index => colliders[index]);
}
