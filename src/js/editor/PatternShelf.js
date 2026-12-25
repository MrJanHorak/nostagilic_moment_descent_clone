import { patternsOf, readPattern } from '../core/levels/document/CustomPattern.js';

/** Ready-made tiles to start from, and the patterns an author has drawn before. A level
 * carries its own copy of every pattern it uses; the shelf only saves drawing them again. */

/** @typedef {import('../levelDocument.js').PatternDocument} PatternDocument */
/** @typedef {Omit<PatternDocument, 'id'>} Drawing */

export const PATTERN_SHELF_KEY = 'descended.patterns.v1';
const SHELF_LIMIT = 24;

/** @param {(x: number, y: number) => number} cell */
const tile = cell => Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => cell(x, y)).join(''));
const ARROW = ['0000000110000000', '0000001111000000', '0000011111100000', '0000111111110000', '0001111001111000', '0011110000111100', '0111100000011110', '0111000000001110'];

/** Each works as it is, and is meant to be changed. @type {readonly Drawing[]} */
export const PATTERN_STARTS = Object.freeze([
  { name: 'Bricks', size: 4, colors: [0x2a2420, 0x9c5a41], tile: tile((x, y) => y % 4 === 3 || (x + (y >> 2) % 2 * 4) % 8 === 7 ? 1 : (x + (y >> 2) % 2 * 4 >> 3) % 2 === (y >> 2) % 3 % 2 ? 2 : 0) },
  { name: 'Tiles', size: 4, colors: [0x1c2a30, 0x4f8791], tile: tile((x, y) => x % 8 === 7 || y % 8 === 7 ? 1 : (x >> 3) === (y >> 3) ? 2 : 0) },
  { name: 'Bands', size: 8, colors: [0xd8a53a, 0x20282d], tile: tile((_x, y) => y === 5 || y === 10 ? 2 : y > 5 && y < 10 ? 1 : 0) },
  { name: 'Arrows', size: 4, colors: [0xf0c14b], tile: [...ARROW, ...ARROW] },
  { name: 'Circuit', size: 4, colors: [0x35e0d0, 0x14343a], glow: [1], tile: ['2222222222222222', '2000020000000002', '2011110000011112', '2010020000010002', '2010020000010002', '2010022222210002', '2010000000010002', '2010001110010002', '2011111011110002', '2000001110000002', '2000000100000002', '2000000100001112', '2011111100001012', '2010000000001112', '2010000000000102', '2222222222222122'] },
  { name: 'Lit windows', size: 8, colors: [0x1b2227, 0xffd27a, 0x3a4a55], glow: [2], tile: tile((x, y) => { const a = x % 8, b = y % 8; return a < 1 || a > 6 || b < 1 || b > 5 ? 0 : a === 1 || a === 6 || b === 1 || b === 5 ? 1 : (x >> 3) + (y >> 3) * 2 === 1 ? 3 : 2; }) },
  { name: 'Danger sign', size: 4, colors: [0xf2c230, 0x15181a], tile: ['0000000000000000', '0000000220000000', '0000002112000000', '0000002112000000', '0000021111200000', '0000021221200000', '0000211221120000', '0000211221120000', '0002111221112000', '0002111221112000', '0021111221111200', '0021111111111200', '0211111221111120', '0211111221111120', '0222222222222220', '0000000000000000'] },
  { name: 'Blank', size: 4, colors: [0xe8a13a, 0x2b3a44, 0x9fb4bf], tile: tile(() => 0) },
]);

/** @param {PatternDocument | Drawing} pattern */
export const sameDrawing = pattern => JSON.stringify([pattern.name, pattern.size, pattern.colors, pattern.glow ?? [], pattern.tile]);

export default class PatternShelf {
  /** @param {() => Pick<Storage, 'getItem' | 'setItem'> | undefined} [provider] */
  constructor(provider = () => globalThis.window?.localStorage) { this.provider = provider; }

  /** Newest first; anything unreadable is left out. @returns {PatternDocument[]} */
  list() {
    try {
      const saved = JSON.parse(this.provider()?.getItem(PATTERN_SHELF_KEY) ?? '{}');
      return saved?.version === 1 && Array.isArray(saved.patterns) ? saved.patterns.slice(0, SHELF_LIMIT).map((/** @type {unknown} */ entry) => readPattern(entry, () => {})).filter((/** @type {unknown} */ entry) => entry !== null) : [];
    } catch { return []; }
  }

  /** Those not already in this mine. @param {import('../levelDocument.js').LevelDocument} document */
  others(document) { const here = new Set(patternsOf(document).map(sameDrawing)); return this.list().filter(entry => !here.has(sameDrawing(entry))); }

  /** Keep a drawing for other mines. @param {Drawing} pattern @param {Drawing} [before] what it was before this change */
  keep(pattern, before) {
    const gone = new Set([sameDrawing(pattern), ...(before ? [sameDrawing(before)] : [])]);
    this.write([{ ...pattern, id: 'kept' }, ...this.list().filter(entry => !gone.has(sameDrawing(entry)))]);
  }

  /** @param {Drawing} pattern */
  forget(pattern) { const gone = sameDrawing(pattern); this.write(this.list().filter(entry => sameDrawing(entry) !== gone)); }

  /** @param {(PatternDocument | Drawing)[]} patterns */
  write(patterns) {
    try { this.provider()?.setItem(PATTERN_SHELF_KEY, JSON.stringify({ version: 1, patterns: patterns.slice(0, SHELF_LIMIT).map((entry, index) => ({ ...entry, id: `kept-${index + 1}` })) })); } catch { /* Saving is off: the mine still has its own copy. */ }
  }
}
