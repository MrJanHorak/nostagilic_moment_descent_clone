/** Wall patterns drawn by level authors (format 19). A pattern is a square tile of cells,
 * each a digit: 0 shows the wall's own colour, 1 to 5 one of the pattern's colours. It is
 * plain text inside the level, so it travels with a shared level and needs no image files. */

/** @typedef {import('../../../levelDocument.js').PatternDocument} PatternDocument */

export const PATTERN_CELLS = 16;
export const PATTERN_LIMITS = Object.freeze({ patterns: 12, colors: 5, name: 32 });
/** How many metres one tile covers. */
export const PATTERN_SIZES = /** @type {const} */ ([2, 4, 8]);
export const MARK = '@';

/** What a wall's `pattern` says when it uses a drawn one. @param {string} id @returns {`@${string}`} */
export const patternRef = id => `${MARK}${id}`;
/** @param {unknown} pattern @returns {pattern is `@${string}`} */
export const isCustomPattern = pattern => typeof pattern === 'string' && pattern.startsWith(MARK);
/** @param {readonly PatternDocument[] | undefined} patterns @param {unknown} pattern @returns {PatternDocument | null} */
export const findPattern = (patterns, pattern) => isCustomPattern(pattern) ? patterns?.find(entry => entry.id === pattern.slice(1)) ?? null : null;

/** @param {import('../../../levelDocument.js').LevelDocument | undefined | null} document @returns {readonly PatternDocument[]} */
export const patternsOf = document => /** @type {any} */ (document)?.patterns ?? [];

/** Every wall that uses a pattern. @param {import('../../../levelDocument.js').LevelDocument} document @param {string} id */
export function patternUses(document, id) {
  return document.rooms.reduce((sum, room) => sum + Object.values(room.surfaces ?? {}).filter(style => style?.pattern === patternRef(id)).length, 0);
}

/** Check one pattern, in words an author can act on. Used for levels, and for patterns kept
 * in this browser. @param {any} value @param {(field: string, message: string) => void} issue @returns {PatternDocument | null} */
export function readPattern(value, issue) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) { issue('', 'Expected a pattern'); return null; }
  let good = true; const fail = (/** @type {string} */ field, /** @type {string} */ message) => { good = false; issue(field, message); };
  for (const key of Object.keys(value)) if (!['id', 'name', 'size', 'colors', 'glow', 'tile'].includes(key)) fail(`.${key.slice(0, 40)}`, 'Unknown field in a pattern');
  if (typeof value.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(value.id)) fail('.id', 'Expected a 1–32 character pattern ID');
  if (typeof value.name !== 'string' || !value.name || value.name.trim() !== value.name || value.name.length > PATTERN_LIMITS.name) fail('.name', `Expected a pattern name of 1–${PATTERN_LIMITS.name} characters`);
  if (!PATTERN_SIZES.includes(value.size)) fail('.size', `Expected one of: ${PATTERN_SIZES.join(', ')}`);
  const colors = Array.isArray(value.colors) ? value.colors : [];
  if (!colors.length || colors.length > PATTERN_LIMITS.colors || !colors.every((/** @type {unknown} */ color) => Number.isInteger(color) && Number(color) >= 0 && Number(color) <= 0xffffff)) fail('.colors', `Expected 1–${PATTERN_LIMITS.colors} colours`);
  const glow = value.glow ?? [];
  if (!Array.isArray(glow) || glow.length > colors.length || new Set(glow).size !== glow.length || !glow.every((/** @type {unknown} */ index) => Number.isInteger(index) && Number(index) >= 1 && Number(index) <= colors.length)) fail('.glow', 'Glowing colours must be numbers of this pattern\'s colours');
  const row = new RegExp(`^[0-${Math.min(PATTERN_LIMITS.colors, colors.length)}]{${PATTERN_CELLS}}$`);
  if (!Array.isArray(value.tile) || value.tile.length !== PATTERN_CELLS || !value.tile.every((/** @type {unknown} */ line) => typeof line === 'string' && row.test(line))) fail('.tile', `Expected ${PATTERN_CELLS} rows of ${PATTERN_CELLS} colour numbers`);
  if (!good) return null;
  return { id: value.id, name: value.name, size: value.size, colors: [...colors], ...(glow.length ? { glow: [...glow].sort((a, b) => a - b) } : {}), tile: [...value.tile] };
}
