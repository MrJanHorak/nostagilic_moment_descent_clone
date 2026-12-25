import EditorDocument from './EditorDocument.js';
import { faceLabel } from './EditorPicking.js';
import { connectableFace, openingFrame, portFrame, toLocal, toWorld } from '../core/levels/document/RoomMath.js';
import { BILLBOARD_LIMIT, BILLBOARD_WIDTHS, billboardSpot, billboardsOf } from '../core/levels/document/Billboard.js';
import { enemyTypes } from '../entities/EnemyTypes.js';

/** What can be built on the thing you picked, in plain words. The page's build bar and the
 * headset's menus both ask here, so they offer the same things and follow the same rules.
 * Nothing here draws or keeps state; every edit goes through EditorDocument as one undo step. */

/** @typedef {import('../levelDocument.js').Face} Face */
/** @typedef {import('./EditorPicking.js').PlacementKind} PlacementKind */
/** @typedef {import('../contracts.js').EnemyType} EnemyType */
/** @typedef {{ roomId: string, face: Face, point?: readonly number[] }} WallTarget `point` is in the room's own coordinates */
/** @typedef {{ key: string, label: string, detail: string, problem: string }} BuildOption `problem` says why it cannot be done here, or '' */
/** @typedef {{ prefab: 'box-room' | 'straight-corridor' | 'offset-corridor', offset?: number[], sizes: readonly (readonly number[])[], label: string, detail: string }} Piece */

const TUNNEL = [[8, 8, 16], [8, 8, 12], [8, 8, 8]], SLOPE = [[8, 8, 16]];
/** Each piece tries its sizes in turn, so it still fits when space is short. */
export const PIECES = /** @type {Readonly<Record<string, Piece>>} */ (Object.freeze({
  hallway: { prefab: 'straight-corridor', sizes: TUNNEL, label: 'Hallway', detail: 'A straight tunnel. Its doorway is cut into this wall for you.' },
  room: { prefab: 'box-room', sizes: [[16, 12, 16], [12, 10, 12], [8, 8, 8]], label: 'Room', detail: 'A room right behind this wall, joined by a doorway.' },
  cavern: { prefab: 'box-room', sizes: [[32, 20, 32], [24, 16, 24]], label: 'Cavern', detail: 'A big hall with space for a fight, joined by a doorway.' },
  'ramp-up': { prefab: 'offset-corridor', offset: [0, 8], sizes: SLOPE, label: 'Ramp up', detail: 'A tunnel that climbs 8 units.' },
  'ramp-down': { prefab: 'offset-corridor', offset: [0, -8], sizes: SLOPE, label: 'Ramp down', detail: 'A tunnel that drops 8 units.' },
  'bend-left': { prefab: 'offset-corridor', offset: [-8, 0], sizes: SLOPE, label: 'Bend left', detail: 'A tunnel that slants to the left.' },
  'bend-right': { prefab: 'offset-corridor', offset: [8, 0], sizes: SLOPE, label: 'Bend right', detail: 'A tunnel that slants to the right.' },
}));

export const DOORS = Object.freeze([
  { key: 'open', label: 'Open doorway', detail: 'No door: pilots fly straight through.' },
  { key: 'shot', label: 'Door: shoot to open', detail: 'A marked door that slides open when a pilot shoots it.' },
  { key: 'relay', label: 'Door: opens with a relay', detail: 'Locked until the pilot switches on a relay. A new relay appears near the start; move it where you like.' },
  { key: 'field', label: 'Force field with a relay', detail: 'You can see through it, but nothing passes until its relay is on.' },
  { key: 'hidden', label: 'Hidden door', detail: 'Looks like plain wall. Shooting it opens the way: good for secrets.' },
]);

const KIND_LABEL = /** @type {Record<string, string>} */ ({ spawn: 'Player start', exit: 'Exit', relay: 'Relay', reactor: 'Reactor', log: 'Data log', survivor: 'Trapped miner', billboard: 'Billboard', health: 'Health', pulseAmmo: 'Pulse ammo' });
const capital = (/** @type {string} */ text) => text.charAt(0).toUpperCase() + text.slice(1);

/** @param {any} content */
export function itemName(content) {
  if (content.kind === 'enemy') return capital(content.type);
  if (content.kind === 'pickup') return KIND_LABEL[content.type] ?? capital(content.type);
  return KIND_LABEL[content.kind] ?? content.kind;
}

/** What can be added inside a room, in menu order. @type {readonly { kind: PlacementKind, type?: EnemyType, label: string }[]} */
export const PLACEABLE = Object.freeze([
  ...enemyTypes.map(enemy => ({ kind: /** @type {const} */ ('enemy'), type: /** @type {EnemyType} */ (enemy.name), label: capital(enemy.name) })),
  ...(/** @type {const} */ (['health', 'pulseAmmo', 'relay', 'reactor', 'log', 'survivor'])).map(kind => ({ kind, label: KIND_LABEL[kind] })),
  { kind: 'spawn', label: 'Move the player start here' }, { kind: 'exit', label: 'Move the exit here' },
]);

/** @param {{ id: string, label?: string, prefab: string }} room */
export const roomName = room => room.label || `${room.prefab === 'box-room' ? 'Room' : 'Hallway'} ${room.id.replace(/^room-/, '')}`;

/** One short sentence for a person, from a validator or editor error. @param {unknown} error */
export function plainProblem(error) {
  const text = error instanceof Error ? error.message : String(error);
  if (/billboard would|billboard does not/.test(text)) return 'A billboard is in the way. Move it or take it down first.';
  if (/Rooms .+ overlap/.test(text)) return 'No space: it would run into another room.';
  if (/opening|passage overlaps|No clear space|angled corners|ports|clear area/i.test(text)) return 'No space on this wall. Make the room bigger, or use another wall.';
  if (/not connected|unreachable/i.test(text)) return 'That would cut part of the mine off from the start.';
  if (/Placement|overlaps/.test(text)) return 'Something is already there.';
  if (/does not fit|too large|must fit|intersects/i.test(text)) return 'It is too big for this spot.';
  return (text.split('\n')[0] ?? '').replace(/^\$[^:]*: /, '');
}

/** @param {EditorDocument} model */
function copyOf(model) { const trial = new EditorDocument(); trial.document = structuredClone(model.document); return trial; }

/** The face on the other side of a room. @param {Face} face @returns {Face} */
const across = face => /** @type {Face} */ (face.startsWith('negative') ? face.replace('negative', 'positive') : face.replace('positive', 'negative'));

/** Doorways go in the middle of a wall, so tunnels line up. Only walls wide enough for
 * several use the exact spot. @param {EditorDocument} model @param {WallTarget} target */
function doorwayPoint(model, { roomId, face, point }) {
  const room = model.room(roomId), frame = portFrame(room, face), world = [...frame.center];
  const picked = point ? toWorld(room, /** @type {[number, number, number]} */ ([...point])) : world;
  if (frame.width >= 24) world[frame.u] = picked[frame.u];
  if (frame.height >= 24) world[frame.v] = picked[frame.v];
  return toLocal(room, world);
}

/** Add a piece to a wall as one undo step. `end` is its far wall, ready for the next piece.
 * @param {EditorDocument} model @param {WallTarget} target @param {string} key a PIECES key, or `join:ROOM:FACE`
 * @returns {{ id: string, end: Face }} */
export function build(model, target, key) {
  const { roomId, face } = target;
  if (key.startsWith('join:')) {
    const at = key.lastIndexOf(':'), other = key.slice(5, at), port = /** @type {Face} */ (key.slice(at + 1));
    const gap = model.connectionTargets(roomId, face).find(option => option.roomId === other && option.face === port)?.gap ?? NaN;
    if (Math.abs(gap) < 1e-6) { model.connectFaces(roomId, face, other, port); return { id: other, end: across(port) }; }
    model.tunnelTo(roomId, face, other, port); return { id: other, end: across(port) };
  }
  const piece = PIECES[key]; if (!piece) throw new Error('Choose something to build.');
  const point = doorwayPoint(model, target);
  let problem = /** @type {unknown} */ (null);
  for (const size of piece.sizes) {
    // An occupied spot on a wide wall: look for the next free one.
    for (const place of [() => model.attachAt(roomId, face, point, piece.prefab, piece.offset, size), () => model.attachRoom(roomId, face, piece.prefab, piece.offset, undefined, size)]) {
      try {
        const id = place(), entry = model.document.connections.flatMap(link => [link.a, link.b]).find(end => end.roomId === id);
        return { id, end: across(/** @type {Face} */ (entry?.port ?? 'positiveZ')) };
      } catch (error) { problem ??= error; }
    }
  }
  throw new Error(plainProblem(problem));
}

/** Try a build on a copy. @param {EditorDocument} model @param {WallTarget} target @param {string} key
 * @returns {{ rooms: import('./DraftTypes.js').EditorRoom[], problem: string }} the rooms it would add */
export function previewBuild(model, target, key) {
  const trial = copyOf(model), before = new Set(model.document.rooms.map(room => room.id));
  try { build(trial, target, key); return { rooms: trial.document.rooms.filter(room => !before.has(room.id)), problem: '' }; }
  catch (error) { return { rooms: [], problem: plainProblem(error) }; }
}

/** Everything that can go on a wall, floor or ceiling, each checked against the mine.
 * @param {EditorDocument} model @param {WallTarget} target @returns {BuildOption[]} */
export function wallOptions(model, target) {
  const room = model.room(target.roomId);
  if (!connectableFace(room, target.face)) return [];
  const frame = portFrame(room, target.face), vertical = frame.axis === 1, below = frame.direction < 0;
  /** @type {BuildOption[]} */ const options = [];
  // Nearest walls that face this one: closing a loop is one press.
  const linked = new Set(model.document.connections.filter(link => [link.a, link.b].some(end => end.roomId === room.id && end.port === target.face)).flatMap(link => [link.a.roomId, link.b.roomId]));
  for (const { roomId, face, gap } of model.connectionTargets(room.id, target.face)) {
    if (options.length || linked.has(roomId) || gap > 0 && gap < 4 || gap < 0 || gap > 96) continue;
    const key = `join:${roomId}:${face}`;
    if (previewBuild(model, target, key).problem) continue;
    const name = roomName(model.room(roomId));
    options.push({ key, label: gap ? `Hallway to ${name}` : `Doorway to ${name}`, detail: gap ? `Digs straight across to ${name} and joins both rooms.` : `${name} is right behind this wall. This cuts a doorway through.`, problem: '' });
  }
  for (const [key, piece] of Object.entries(PIECES)) {
    if (vertical && piece.offset) continue;
    const label = !vertical ? piece.label : key === 'hallway' ? `Shaft ${below ? 'down' : 'up'}` : `${piece.label} ${below ? 'below' : 'above'}`;
    const detail = !vertical ? piece.detail : key === 'hallway' ? `A straight shaft. Its hatch is cut into this ${below ? 'floor' : 'ceiling'} for you.` : piece.detail.replace('right behind this wall', `right ${below ? 'under' : 'above'} this one`);
    options.push({ key, label, detail, problem: previewBuild(model, target, key).problem });
  }
  return options;
}

/** The doorway a wall point means: the nearest one on that wall.
 * @param {EditorDocument} model @param {WallTarget} target @param {string} [prefer] a connection id */
export function doorwayAt(model, { roomId, face, point }, prefer = '') {
  const room = model.room(roomId), world = point ? toWorld(room, /** @type {[number, number, number]} */ ([...point])) : null;
  const links = model.document.connections.flatMap(link => [link.a, link.b].filter(end => end.roomId === roomId && end.port === face).map(end => {
    const frame = openingFrame(room, end);
    return { id: link.id, other: link.a === end ? link.b.roomId : link.a.roomId, distance: world ? Math.hypot(world[frame.u] - frame.center[frame.u], world[frame.v] - frame.center[frame.v]) : 0 };
  }));
  return links.find(link => link.id === prefer) ?? links.sort((a, b) => a.distance - b.distance)[0] ?? null;
}

/** @param {EditorDocument} model @param {string} connectionId */
export function doorKind(model, connectionId) {
  const door = model.document.formatVersion === 1 ? undefined : model.document.doors.find(door => door.connectionId === connectionId);
  if (!door) return 'open';
  return door.kind === 'force-field' ? 'field' : door.concealed ? 'hidden' : door.activation === 'shot' ? 'shot' : 'relay';
}

/** @param {EditorDocument} model @param {string} connectionId @param {string} kind a DOORS key @returns {string} the relay that opens it, or '' */
export function setDoorKind(model, connectionId, kind) {
  const options = { sliding: true, concealed: kind === 'hidden', forceField: kind === 'field' };
  if (kind === 'open') { model.checked(candidate => candidate.setDoor(connectionId, '')); return ''; }
  if (kind === 'shot' || kind === 'hidden') { model.checked(candidate => candidate.setDoor(connectionId, '@shot', options)); return ''; }
  // Its own relay, else one that opens nothing yet, else a new one near the start.
  if (model.document.formatVersion !== 1) {
    const { doors, devices } = model.document, used = new Set(doors.map(door => door.deviceId)), own = doors.find(door => door.connectionId === connectionId)?.deviceId;
    for (const id of [own, ...devices.filter(device => device.kind !== 'reactor' && !used.has(device.id)).map(device => device.id)]) {
      if (!id) continue;
      try { model.checked(candidate => candidate.setDoor(connectionId, id, options)); return id; } catch { /* Behind this very door: try the next. */ }
    }
  }
  return model.createRelayDoor(connectionId, options);
}

/** Close a doorway for good. @param {EditorDocument} model @param {string} connectionId */
export function closeDoorway(model, connectionId) {
  try { model.checked(candidate => candidate.disconnect(connectionId)); } catch (error) { throw new Error(plainProblem(error), { cause: error }); }
}

/** Add something where the author pointed, or in the nearest free spot. Things that fly or are
 * flown through sit above a floor, not on it.
 * @param {EditorDocument} model @param {string} roomId @param {readonly number[]} point @param {PlacementKind} kind @param {EnemyType} [type] @returns {string} */
export function placeNear(model, roomId, point, kind, type = 'scout') {
  const room = model.room(roomId), world = toWorld(room, /** @type {[number, number, number]} */ ([...point]));
  if (kind === 'enemy' || kind === 'spawn' || kind === 'exit') { const floor = portFrame(room, /** @type {Face} */ (['negativeX', 'positiveX', 'negativeY', 'positiveY', 'negativeZ', 'positiveZ'].find(face => { const frame = portFrame(room, /** @type {Face} */ (face)); return frame.axis === 1 && frame.direction < 0; }))).center[1]; world[1] = Math.max(world[1], Math.min(room.position[1], floor + 4)); }
  let problem = /** @type {unknown} */ (null);
  for (const [x, z] of [[0, 0], ...[2.5, 5, 8].flatMap(far => [[far, 0], [-far, 0], [0, far], [0, -far], [far, far], [-far, -far], [far, -far], [-far, far]])]) {
    try { return model.placeAt(roomId, toLocal(room, [world[0] + x, world[1], world[2] + z]), kind, type); } catch (error) { problem ??= error; }
  }
  throw new Error(plainProblem(problem));
}

/** The billboard sizes a wall has space for near a point, and the one to start with: big enough to
 * read from across the room, small enough to leave wall around it. None at all: `usual` is 0.
 * @param {EditorDocument} model @param {WallTarget} target @param {import('../levelDocument.js').BillboardDocument} [known] the billboard being changed */
export function billboardSizes(model, { roomId, face, point }, known) {
  const near = known ? known.offset : model.wallOffset(roomId, face, point), full = !known && billboardsOf(model.document).length >= BILLBOARD_LIMIT;
  const fits = BILLBOARD_WIDTHS.filter(width => !full && billboardSpot(model.document, { roomId, face, width, ...(known ? { id: known.id } : {}) }, near));
  const usual = fits.filter(width => width <= 8 && width <= Math.max(4, portFrame(model.room(roomId), face).width / 2)).at(-1) ?? fits[0] ?? 0;
  return { fits, usual, full };
}

/** Resize steps for the room around you. @type {readonly { key: string, label: string, axis: 'across' | 'up' | 'along', by: number }[]} */
export const SIZE_STEPS = Object.freeze([
  { key: 'wider', label: 'Wider', axis: 'across', by: 4 }, { key: 'narrower', label: 'Narrower', axis: 'across', by: -4 },
  { key: 'longer', label: 'Longer', axis: 'along', by: 4 }, { key: 'shorter', label: 'Shorter', axis: 'along', by: -4 },
  { key: 'higher', label: 'Higher', axis: 'up', by: 4 }, { key: 'lower', label: 'Lower', axis: 'up', by: -4 },
]);

/** @param {EditorDocument} model @param {string} roomId @param {string} key a SIZE_STEPS key */
export function stepSize(model, roomId, key) {
  const step = SIZE_STEPS.find(step => step.key === key), room = model.room(roomId); if (!step) return;
  const up = ['X', 'Y', 'Z'].findIndex(axis => portFrame(room, /** @type {Face} */ (`positive${axis}`)).axis === 1);
  const flat = [0, 1, 2].filter(axis => axis !== up), axis = step.axis === 'up' ? up : flat[step.axis === 'across' ? 0 : 1];
  const size = room.size.map((value, index) => index === axis ? value + step.by : value);
  if (size[axis] < 4) throw new Error('A room cannot be smaller than 4 units.');
  try { model.resizeRoom(roomId, size); } catch (error) { throw new Error(plainProblem(error), { cause: error }); }
}

/** "Left wall of Pump hall". @param {EditorDocument} model @param {WallTarget} target */
export function wallTitle(model, { roomId, face }) { const room = model.room(roomId); return `${faceLabel(room, face)} · ${roomName(room)}`; }

