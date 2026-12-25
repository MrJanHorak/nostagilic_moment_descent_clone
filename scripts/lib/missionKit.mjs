// Shared authoring kit for scripted missions (team missions, Act 2 and later).
import { writeFileSync } from 'node:fs';
import { portFrame, connectableFace } from '../../src/js/core/levels/document/RoomMath.js';
import { sharedOpening } from '../../src/js/editor/ConnectionTools.js';
import { validateLevelDocument } from '../../src/js/core/levels/document/validateLevelDocument.js';

export const FLOOR = { color: 0x46545d, pattern: 'grid' }, WALL = { color: 0x65727b, pattern: 'panels' }, HAZARD = { color: 0x9f7b36, pattern: 'hazard' };
export const WATER = { color: 0x217cba, pattern: 'water' }, LAVA = { color: 0xb53c12, pattern: 'lava' };

/** An authoring kit (rooms, passages, relays, doors, content) for one mission.
 * @param {any} [document] start from an existing level's parts */
export function kit(document = {}) {
  const { rooms = [], connections = [], devices = [], doors = [], entities = [], generators = [] } = structuredClone(document);
  const room = (id, label, position, size, materialPreset = 'industrial-blue', surfaces = {}) => {
    const value = { id, label, prefab: 'box-room', position, size, yaw: 0, materialPreset, surfaces: { negativeY: FLOOR, negativeZ: WALL, ...surfaces } };
    rooms.push(value); return value;
  };
  const face = (a, axis, sign) => ['negativeX', 'positiveX', 'negativeY', 'positiveY', 'negativeZ', 'positiveZ']
    .find(f => connectableFace(a, f) && portFrame(a, f).normal[axis] === sign);
  const join = (id, a, b, axis, sign, full = false, point = undefined) => { const link = { id, ...sharedOpening(a, face(a, axis, sign), b, face(b, axis, -sign), full, point) }; connections.push(link); return link; };
  const find = id => { const value = rooms.find(room => room.id === id); if (!value) throw new Error(`No room ${id}`); return value; };
  /** World size along each axis (straight corridors may be turned). */
  const span = value => { const [w, h, l] = value.size; return value.prefab === 'straight-corridor' ? value.pitch ? [w, l, h] : value.yaw ? [l, h, w] : value.size : value.size; };
  const bridge = (id, label, a, b, axis, materialPreset = a.materialPreset) => {
    const sign = Math.sign(b.position[axis] - a.position[axis]);
    const start = portFrame(a, face(a, axis, sign)).center[axis], end = portFrame(b, face(b, axis, -sign)).center[axis];
    // Across the tunnel it lines up with the smaller room, so a small room can open anywhere on a big hall's wall.
    const position = a.position.map((value, i) => span(a)[i] <= span(b)[i] ? value : b.position[i]); position[axis] = (start + end) / 2;
    const passage = { id, label, prefab: 'straight-corridor', position, size: [8, 8, Math.abs(end - start)], yaw: 0, materialPreset,
      ...(axis === 0 ? { yaw: 90 } : axis === 1 ? { pitch: 90 } : {}) };
    rooms.push(passage);
    join(`${id}-in`, a, passage, axis, sign, false, position); join(`${id}-out`, passage, b, axis, sign, false, position); return passage;
  };
  /** A straight sloping tunnel from `from` (a point on a's wall) to the middle of b's wall. */
  const ramp = (id, label, a, b, axis, { from = a.position, material = a.materialPreset } = {}) => {
    const sign = Math.sign(b.position[axis] - a.position[axis]), across = axis === 0 ? 2 : 0;
    const start = portFrame(a, face(a, axis, sign)).center[axis], end = portFrame(b, face(b, axis, -sign)).center[axis];
    const position = from.map((value, i) => i === axis ? (start + end) / 2 : (value + b.position[i]) / 2);
    const rise = b.position[1] - from[1], aside = b.position[across] - from[across];
    // Sideways is to the right of the way the tunnel runs.
    const right = axis === 2 ? -sign : sign;
    const value = { id, label, prefab: 'offset-corridor', position, size: [8, 8, Math.abs(end - start)], yaw: axis === 2 ? (sign > 0 ? 180 : 0) : (sign > 0 ? 270 : 90), materialPreset: material, endOffset: [aside * right, rise] };
    rooms.push(value);
    const near = [...from]; near[axis] = start; const far = [...b.position]; far[axis] = end;
    join(`${id}-in`, a, value, axis, sign, false, near); join(`${id}-out`, value, b, axis, sign, false, far); return value;
  };
  /** Two touching rooms with the whole shared wall open: together they are one irregular hall. */
  const merge = (id, a, b, axis) => join(id, a, b, axis, Math.sign(b.position[axis] - a.position[axis]), true);
  /** A hall around a pillar of solid rock: eight joined bays on a square. Returns them by compass name.
   * @param {string} id @param {string} label @param {number[]} center @param {number[]} bay width, height, depth */
  const ring = (id, label, center, bay, material, surfaces = {}) => {
    const names = { nw: [-1, -1], n: [0, -1], ne: [1, -1], w: [-1, 0], e: [1, 0], sw: [-1, 1], s: [0, 1], se: [1, 1] };
    const bays = Object.fromEntries(Object.entries(names).map(([key, [x, z]]) => [key, room(`${id}-${key}`, `${label}, ${{ nw: 'north-west', n: 'north', ne: 'north-east', w: 'west', e: 'east', sw: 'south-west', s: 'south', se: 'south-east' }[key]}`,
      [center[0] + x * bay[0], center[1], center[2] + z * bay[2]], bay, material, { negativeZ: undefined, ...surfaces })]));
    for (const bayRoom of Object.values(bays)) for (const [key, value] of Object.entries(bayRoom.surfaces)) if (!value) delete bayRoom.surfaces[key];
    for (const [a, b, axis] of [['nw', 'n', 0], ['n', 'ne', 0], ['sw', 's', 0], ['s', 'se', 0], ['nw', 'w', 2], ['w', 'sw', 2], ['ne', 'e', 2], ['e', 'se', 2]]) merge(`${id}-${a}-${b}`, bays[a], bays[b], axis);
    return bays;
  };
  /** A sealed bay on a room's wall that opens when a relay fires, with robots waiting inside.
   * @param {string} id @param {string} label @param {any} host @param {0 | 1 | 2} axis @param {1 | -1} sign @param {string} deviceId
   * @param {[string, string][]} robots id and type @param {{ at?: number[], size?: number[] }} [options] `at`: offset from the host's middle */
  const ambush = (id, label, host, axis, sign, deviceId, robots, { at = [0, 0, 0], size = [14, 10, 14] } = {}) => {
    const position = host.position.map((value, i) => i === axis ? value + sign * (span(host)[i] + size[i]) / 2 : value + at[i]);
    const bay = room(id, label, position, size, 'industrial-red', { negativeZ: HAZARD });
    join(`${id}-gate`, host, bay, axis, sign, false, position); door(`${id}-door`, `${id}-gate`, deviceId);
    const side = axis === 0 ? 2 : 0; robots.forEach(([robot, type], i) => { const local = [0, 0, 0]; local[side] = robots.length === 1 ? 0 : (i / (robots.length - 1) - 0.5) * (size[side] - 9); local[axis] = sign * 2; enemy(robot, type, id, local); });
    return bay;
  };
  const relay = (id, label, roomId, position) => { devices.push({ id, label, roomId, position }); return id; };
  const door = (id, connectionId, control, extra = {}) => doors.push({ id, connectionId, ...(control === '@shot' ? { activation: 'shot' } : { deviceId: control }), ...extra });
  const pickup = (id, type, roomId, position) => entities.push({ id, kind: 'pickup', type, roomId, position });
  const enemy = (id, type, roomId, position) => entities.push({ id, kind: 'enemy', type, roomId, position });
  const reactor = (id, label, roomId, position, health) => { devices.push({ id, label, roomId, position, kind: 'reactor', health }); return id; };
  const generator = (id, roomId, position, enemyType, count, intervalSeconds, maxAlive = 2) => generators.push({ id, roomId, position, enemyType, count, intervalSeconds, maxAlive });
  /** The authored parts of a level document. */
  const parts = () => ({ rooms, connections, devices, doors, entities, ...(generators.length ? { generators } : {}) });
  return { rooms, connections, devices, doors, entities, generators, find, room, bridge, ramp, merge, ring, ambush, join, relay, reactor, door, pickup, enemy, generator, parts };
}

export const V = 'Vey · Kestrel dispatch';
export const F = 'FOREMAN';
export const say = (prefix, id, speaker, text, trigger) => ({ id: `${prefix}:${id}`, speaker, text, trigger });

/** @param {any} document @param {string} file */
export function write(document, file) {
  const result = validateLevelDocument(document);
  if (!result.valid) throw new Error(`${document.id}:\n` + result.errors.map(error => `${error.path}: ${error.message}`).join('\n'));
  writeFileSync(new URL(`../../src/js/core/levels/documents/${file}`, import.meta.url), JSON.stringify(document, null, 2) + '\n');
  console.log(`${document.id}: ${document.rooms.length} spaces, ${document.connections.length} passages, ${document.connections.length - document.rooms.length + 1} loops`);
}

