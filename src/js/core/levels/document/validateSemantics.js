import { AUTHORED_PICKUPS, EXIT_MARKER_MARGIN, PLAYER_RADIUS, openingRules, enemyClearance } from './LevelContent.js';
import { bevel, connectableFace, distance, fitsInside, openingFrame, toLocal, toWorld } from './RoomMath.js';
import { overlappingPairs } from './RoomOverlap.js';
import validateRelaySemantics from './validateRelaySemantics.js';
import validateStorySemantics from './validateStorySemantics.js';
import { billboardProblem, billboardsOf } from './Billboard.js';

/** @param {import('../../../levelDocument.js').LevelDocument} document
 * @param {(path: string, code: string, message: string) => void} issue */
export default function validateSemantics(document, issue) {
  const ids = new Set([document.id]);
  for (const [key, values] of /** @type {const} */ ([['rooms', document.rooms], ['connections', document.connections], ['entities', document.entities]])) {
    for (const [index, value] of values.entries()) {
      if (ids.has(value.id)) issue(`$.${key}[${index}].id`, 'duplicate-id', `Duplicate ID: ${value.id}`);
      ids.add(value.id);
    }
  }
  const rooms = new Map(document.rooms.map(room => [room.id, room]));
  const graph = new Map(document.rooms.map(room => [room.id, new Set(/** @type {string[]} */ ([]))]));
  /** @type {Map<string, {u: number, v: number, width: number, height: number}[]>} */ const occupied = new Map();
  for (const [index, connection] of document.connections.entries()) {
    const path = `$.connections[${index}]`, a = rooms.get(connection.a.roomId), b = rooms.get(connection.b.roomId);
    for (const [side, endpoint] of /** @type {const} */ ([['a', connection.a], ['b', connection.b]])) {
      if (!rooms.has(endpoint.roomId)) issue(`${path}.${side}.roomId`, 'reference', `Unknown room: ${endpoint.roomId}`);
      const key = `${endpoint.roomId}/${endpoint.port}`;
      const existing = occupied.get(key) ?? [], [u, v] = endpoint.offset ?? [0, 0], [width, height] = connection.openingSize;
      if (document.formatVersion < 7 && existing.length) issue(`${path}.${side}`, 'occupied-port', `Port already connected: ${key}`);
      if (document.formatVersion >= 7 && existing.some(rect => Math.abs(rect.u - u) < (rect.width + width) / 2 - 1e-6 && Math.abs(rect.v - v) < (rect.height + height) / 2 - 1e-6)) issue(`${path}.${side}`, 'opening-overlap', `Passage overlaps another opening on ${key}`);
      if (existing.length >= 8) issue(`${path}.${side}`, 'occupied-port', `A wall supports at most 8 separate openings: ${key}`);
      existing.push({ u, v, width, height }); occupied.set(key, existing);
    }
    if (!a || !b) continue;
    if (!connectableFace(a, connection.a.port) || !connectableFace(b, connection.b.port)) { issue(path, 'shape-port', 'Sloped corridors connect through their local -Z/+Z end faces only'); continue; }
    if (a.id === b.id) { issue(path, 'connection', 'A connection must join two distinct rooms'); continue; }
    const frameA = openingFrame(a, connection.a), frameB = openingFrame(b, connection.b);
    if (distance(frameA.center, frameB.center) > 1e-6 || frameA.normal.some((value, axis) => value !== -frameB.normal[axis])) {
      issue(path, 'alignment', `Connection ${connection.id}: ports must meet at one plane with opposite normals`); continue;
    }
    const [width, height] = connection.openingSize;
    if ([frameA, frameB].some((frame, side) => {
      const offset = (side === 0 ? connection.a : connection.b).offset ?? [0, 0];
      return Math.abs(offset[0]) + width / 2 > frame.width / 2 - openingRules(document.formatVersion).margin || Math.abs(offset[1]) + height / 2 > frame.height / 2 - openingRules(document.formatVersion).margin;
    })) {
      issue(`${path}.openingSize`, 'clearance', 'Opening must fit both faces with wall/frame clearance'); continue;
    }
    if (/** @type {const} */ ([[a, connection.a, frameA], [b, connection.b, frameB]]).some(([room, endpoint, frame]) => {
      const corners = bevel(room); if (!corners || endpoint.port.slice(-1).toLowerCase() !== room.angledAlong) return false;
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([x, y]) => {
        const point = [...frame.center]; point[frame.u] += x * width / 2; point[frame.v] += y * height / 2;
        const local = toLocal(room, point); return Math.abs(local[corners.u]) + Math.abs(local[corners.v]) > corners.limit + 1e-6;
      });
    })) { issue(`${path}.openingSize`, 'clearance', 'Opening must stay clear of the angled corners at the end of an eight-sided room'); continue; }
    graph.get(a.id)?.add(b.id); graph.get(b.id)?.add(a.id);
  }
  for (const [i, j] of overlappingPairs(document.rooms)) issue(`$.rooms[${j}].position`, 'overlap', `Rooms ${document.rooms[i].id} and ${document.rooms[j].id} overlap`);
  const startRoom = rooms.get(document.playerSpawn.roomId);
  if (!startRoom) issue('$.playerSpawn.roomId', 'reference', `Unknown room: ${document.playerSpawn.roomId}`);
  else if (!fitsInside(startRoom, document.playerSpawn.position, PLAYER_RADIUS)) issue('$.playerSpawn.position', 'clearance', `Player spawn intersects ${startRoom.id}'s walls`);

  /** @type {Set<string>} */ const reachable = new Set();
  const pending = startRoom ? [startRoom.id] : [];
  while (pending.length) {
    const id = pending.pop(); if (id === undefined || reachable.has(id)) continue;
    reachable.add(id); for (const neighbor of graph.get(id) ?? []) if (!reachable.has(neighbor)) pending.push(neighbor);
  }
  for (const [index, room] of document.rooms.entries()) if (!reachable.has(room.id)) issue(`$.rooms[${index}]`, 'unreachable', `Room ${room.id} is not connected to the player spawn`);

  /** @type {{id: string, path: string, position: import('../../../levelDocument.js').Vec3, radius: number}[]} */
  const placements = startRoom ? [{ id: 'player spawn', path: '$.playerSpawn.position', position: toWorld(startRoom, document.playerSpawn.position), radius: PLAYER_RADIUS }] : [];
  for (const [index, entity] of document.entities.entries()) {
    const room = rooms.get(entity.roomId), path = `$.entities[${index}]`;
    if (!room) { issue(`${path}.roomId`, 'reference', `Unknown room: ${entity.roomId}`); continue; }
    const radius = entity.kind === 'enemy' ? enemyClearance(entity.type) : entity.kind === 'pickup' ? AUTHORED_PICKUPS[entity.type].size : entity.radius + EXIT_MARKER_MARGIN;
    if (!fitsInside(room, entity.position, radius)) issue(`${path}.position`, 'clearance', `Entity ${entity.id} does not fit inside ${room.id} with its clearance radius ${radius}`);
    if (!reachable.has(room.id)) issue(`${path}.roomId`, 'unreachable', `Entity ${entity.id} is unreachable from spawn`);
    placements.push({ id: entity.id, path: `${path}.position`, position: toWorld(room, entity.position), radius });
  }
  for (let i = 0; i < placements.length; i++) for (let j = i + 1; j < placements.length; j++) {
    const a = placements[i], b = placements[j];
    if (distance(a.position, b.position) < a.radius + b.radius - 1e-6) issue(b.path, 'placement-overlap', `Placement ${b.id} overlaps ${a.id}`);
  }
  const entities = new Map(document.entities.map(entity => [entity.id, entity]));
  /** @type {Set<string>} */ const required = new Set();
  for (const [index, id] of document.mission.requiredEnemyIds.entries()) {
    if (required.has(id)) issue(`$.mission.requiredEnemyIds[${index}]`, 'duplicate-id', `Required enemy repeated: ${id}`);
    required.add(id);
    if (entities.get(id)?.kind !== 'enemy') issue(`$.mission.requiredEnemyIds[${index}]`, 'reference', `Required enemy does not identify an enemy: ${id}`);
  }
  if (entities.get(document.mission.exitId)?.kind !== 'exit') issue('$.mission.exitId', 'reference', 'Mission exitId must identify an exit entity');
  if (document.entities.filter(entity => entity.kind === 'exit').length !== 1) issue('$.entities', 'exit', 'Exactly one exit is required');
  if (document.formatVersion !== 1) validateRelaySemantics(document, issue, ids, placements);
  if (document.formatVersion === 16 || document.formatVersion === 17 || document.formatVersion === 18 || document.formatVersion === 19 || document.formatVersion === 20) for (const [index, generator] of (document.generators ?? []).entries()) {
    if (!document.rooms.some(room => room.id === generator.roomId)) issue(`$.generators[${index}].roomId`, 'reference', `Unknown generator room: ${generator.roomId}`);
    if (document.entities.some(entity => entity.id === generator.id) || document.devices.some(device => device.id === generator.id) || (document.generators ?? []).some((other, j) => j < index && other.id === generator.id)) issue(`$.generators[${index}].id`, 'duplicate-id', `Generator id ${generator.id} is already used`);
  }
  if (document.formatVersion === 13 || document.formatVersion === 14 || document.formatVersion === 15 || document.formatVersion === 16 || document.formatVersion === 17 || document.formatVersion === 18 || document.formatVersion === 19 || document.formatVersion === 20) validateStorySemantics(document, issue, ids, placements, reachable);
  for (const [index, board] of billboardsOf(document).entries()) {
    if (ids.has(board.id)) issue(`$.billboards[${index}].id`, 'duplicate-id', `Duplicate ID: ${board.id}`);
    ids.add(board.id);
    const problem = billboardProblem(document, board); if (problem) issue(`$.billboards[${index}]`, 'billboard', problem);
  }
}
