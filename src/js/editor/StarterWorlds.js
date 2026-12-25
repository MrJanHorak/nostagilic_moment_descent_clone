import firstDig from './starters/first-dig.json' with { type: 'json' };
import ringRun from './starters/ring-run.json' with { type: 'json' };
import theShaft from './starters/the-shaft.json' with { type: 'json' };
import crossroads from './starters/crossroads.json' with { type: 'json' };
import reactorRun from './starters/reactor-run.json' with { type: 'json' };
import { parseLevelDocument, serializeLevelDocument } from '../core/levels/document/validateLevelDocument.js';
import { worldSize } from '../core/levels/document/RoomMath.js';
import { MATERIALS } from '../core/levels/document/LevelContent.js';

/** Small mines that already work, to change and grow. Built by scripts/build-starter-worlds.mjs. */

/** @typedef {import('../levelDocument.js').LevelDocument} LevelDocument */
/** @typedef {{ key: string, name: string, about: string, ideas: string, document: LevelDocument }} StarterWorld */

const load = (/** @type {unknown} */ source) => parseLevelDocument(JSON.stringify(source));

export const STARTER_WORLDS = /** @type {readonly StarterWorld[]} */ (Object.freeze([
  { key: 'first-dig', name: 'First Dig', about: 'One straight run: start, cavern, locked door, exit. The easiest one to learn from.',
    ideas: 'Add a hallway and a room to the Old cavern · swap a scout for a fighter · put a surprise in the Hidden store', document: load(firstDig) },
  { key: 'ring-run', name: 'Ring Run', about: 'Four halls in a loop around solid rock. Good for chases and for flying with friends.',
    ideas: 'Dig a shortcut across the middle · put a cavern outside one bend · add a shaft to a second level', document: load(ringRun) },
  { key: 'the-shaft', name: 'The Shaft', about: 'Three levels on one vertical shaft, with a force field and an underground lake.',
    ideas: 'Add side rooms to the Middle gallery · go deeper from the lake · turn the Pump room into an ambush', document: load(theShaft) },
  { key: 'crossroads', name: 'Crossroads', about: 'A great hall with three wings to clear in any order. The easiest one to keep adding to.',
    ideas: 'Grow any wing with more rooms · join two wings to make a loop · guard the Great hall with something bigger', document: load(crossroads) },
  { key: 'reactor-run', name: 'Reactor Run', about: 'Open the vault, blow up the reactor and race home before the mine goes with it.',
    ideas: 'Make the escape route longer · put robots along it · change the countdown under Escape…', document: load(reactorRun) },
]));

/** "7 rooms · 2 robots". @param {LevelDocument} document */
export function worldSummary(document) {
  const halls = document.rooms.filter(room => room.prefab === 'box-room').length, robots = document.entities.filter(entity => entity.kind === 'enemy').length;
  return `${halls} room${halls === 1 ? '' : 's'} · ${robots ? `${robots} robot${robots === 1 ? '' : 's'}` : 'no robots yet'}`;
}

/** @param {number} color @param {number} light */
const shade = (color, light) => `rgb(${[16, 8, 0].map(shift => Math.min(255, Math.round((color >> shift & 255) * light + 26))).join(',')})`;

/** A small drawing of a mine as blocks seen from above and one side. Pure SVG text.
 * @param {LevelDocument} document @returns {string} */
export function worldPicture(document) {
  const flat = (/** @type {number[]} */ [x, y, z]) => [(x - z) * 0.866, (x + z) * 0.5 - y];
  const blocks = document.rooms.map(room => {
    const half = worldSize(room).map(value => value / 2), [x, y, z] = room.position, color = MATERIALS[room.materialPreset].wall;
    const corner = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => flat([x + a * half[0], y + b * half[1], z + c * half[2]]);
    return { depth: x + y + z, faces: [
      { points: [corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1)], fill: shade(color, 1.35) },
      { points: [corner(-1, 1, 1), corner(1, 1, 1), corner(1, -1, 1), corner(-1, -1, 1)], fill: shade(color, 0.95) },
      { points: [corner(1, 1, 1), corner(1, 1, -1), corner(1, -1, -1), corner(1, -1, 1)], fill: shade(color, 0.62) }] };
  }).sort((a, b) => a.depth - b.depth);
  const every = blocks.flatMap(block => block.faces.flatMap(face => face.points)), xs = every.map(point => point[0]), ys = every.map(point => point[1]);
  const left = Math.min(...xs), top = Math.min(...ys), width = Math.max(...xs) - left, height = Math.max(...ys) - top, pad = Math.max(width, height) * 0.05;
  const text = (/** @type {number} */ value) => value.toFixed(1);
  const pin = (/** @type {string} */ roomId, /** @type {string} */ color, /** @type {number} */ aside) => {
    const room = document.rooms.find(room => room.id === roomId); if (!room) return '';
    const [x, y] = flat([room.position[0], room.position[1] + worldSize(room)[1] / 2, room.position[2]]);
    return `<circle cx="${text(x + aside * Math.max(width, height) * 0.026)}" cy="${text(y)}" r="${text(Math.max(width, height) * 0.022)}" fill="${color}" stroke="#0b1218" stroke-width="${text(pad * 0.12)}"/>`;
  };
  const exit = document.entities.find(entity => entity.kind === 'exit')?.roomId ?? '', start = document.playerSpawn.roomId;
  const shared = exit === start ? 1 : 0; // Both in one room: side by side.
  return `<svg viewBox="${[left - pad, top - pad, width + 2 * pad, height + 2 * pad].map(text).join(' ')}" aria-hidden="true" focusable="false">${blocks.map(block => block.faces.map(face => `<polygon points="${face.points.map(point => point.map(text).join(',')).join(' ')}" fill="${face.fill}" stroke="#0b1218" stroke-width="${text(pad * 0.08)}"/>`).join('')).join('')}${pin(start, '#60dbff', -shared)}${pin(exit, '#ffc16e', shared)}</svg>`;
}

/** Whether a mine is a starter nobody has changed yet. @param {LevelDocument} document */
export function untouchedStarter(document) {
  const text = serializeLevelDocument(document);
  return STARTER_WORLDS.some(world => serializeLevelDocument(world.document) === text);
}
