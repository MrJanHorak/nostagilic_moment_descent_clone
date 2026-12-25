/** Salvage for credits: scrap from wrecks, and ore veins in the bare rock walls that
 * break loose when shot. Fly close to take it aboard; it is paid at the mission's end.
 *
 * It only watches the simulation. It never blocks a shot, draws a session random number
 * or changes the ship, so recorded runs replay the same with or without it. */
import * as THREE from 'three';
import { hasLineOfSight } from '../utils/combatTrace.js';
import { hash32 } from './DailyChallenge.js';
import { billboardCenter, billboardsOf } from './levels/document/Billboard.js';
import { portFrame } from './levels/document/RoomMath.js';

/** Credits' worth of scrap in each wreck. @type {Readonly<Record<import('../contracts.js').EnemyType, number>>} */
export const SCRAP_VALUE = Object.freeze({ scout: 4, fighter: 6, bomber: 8, destroyer: 12, boss: 30 });
/** @typedef {'copper' | 'gold' | 'cobalt' | 'iridium' | 'blackSeam'} OreId */
/** What is in the rock: shots to break a vein, its credits, and the color of its burst.
 * @type {Readonly<Record<OreId, Readonly<{ label: string, hits: number, value: number, color: number }>>>} */
export const ORES = Object.freeze({
  copper: Object.freeze({ label: 'Copper', hits: 1, value: 5, color: 0xe0793a }),
  gold: Object.freeze({ label: 'Gold', hits: 2, value: 9, color: 0xffc23d }),
  cobalt: Object.freeze({ label: 'Cobalt', hits: 3, value: 15, color: 0x3f7dff }),
  iridium: Object.freeze({ label: 'Iridium', hits: 5, value: 30, color: 0xdff6ff }),
  blackSeam: Object.freeze({ label: 'Black Seam', hits: 4, value: 45, color: 0xa25bff }),
});
export const ORE_IDS = /** @type {readonly OreId[]} */ (Object.freeze(Object.keys(ORES)));
export const MAX_VEINS = 8;
/** What the veins of a mine hold besides its one iridium vein, in turn: by act. Mines outside
 * the campaign are like Act 2. @type {readonly (readonly OreId[])[]} */
const MIXES = [
  ['gold', 'copper', 'copper', 'gold', 'copper', 'gold', 'copper'],
  ['gold', 'copper', 'cobalt', 'gold', 'cobalt', 'copper', 'gold'],
  ['gold', 'blackSeam', 'copper', 'cobalt', 'gold', 'cobalt', 'copper'],
];
/** How near a vein's middle a shot must land (metres). */
const VEIN_REACH = 0.85;
/** Black Seam broken with the ship nearer than this throws its pieces across the room (metres). */
export const BURST_RANGE = 6;
const PIECES = 3, TAKE_RANGE = 1.1, PULL_RANGE = 3.6, PULL_SPEED = 9, SPREAD_SECONDS = 0.5, SPOT_RANGE = 9;

/** @typedef {{ position: THREE.Vector3, normal: THREE.Vector3, room: string, ore: OreId }} Vein */
/** @typedef {Omit<Vein, 'ore'> & { order: number }} Spot */

/** How out of the way each room is: 1000 when it can only be reached through a hidden passage,
 * 100 less for every way in, 150 less where the mission sends you anyway, and a little more the farther it is from the start.
 * @param {import('../levelDocument.js').ArenaLevel} level @returns {Map<string, number>} */
function seclusion(level) {
  const { rooms = [], connections = [], devices = [], playerSpawn } = /** @type {Partial<import('../levelDocument.js').LevelDocument> & { devices?: readonly { roomId: string }[] }} */ (level.sourceDocument ?? {});
  const secret = new Set((level.doors ?? []).filter(door => door.concealed && door.activation === 'shot').map(door => door.connectionId));
  /** @type {Map<string, [string, string][]>} */ const links = new Map(rooms.map(room => [room.id, []]));
  for (const { id, a, b } of connections) { links.get(a.roomId)?.push([b.roomId, id]); links.get(b.roomId)?.push([a.roomId, id]); }
  const steps = /** @param {boolean} secrets */ secrets => {
    const seen = new Map(playerSpawn ? [[playerSpawn.roomId, 0]] : []);
    for (const [id, count] of seen) for (const [to, by] of links.get(id) ?? []) if (!seen.has(to) && (secrets || !secret.has(by))) seen.set(to, count + 1);
    return seen;
  };
  const errands = new Set(devices.map(device => device.roomId)), open = steps(false), all = steps(true);
  return new Map(rooms.map(({ id }) => [id, id === playerSpawn?.roomId ? -Infinity : (open.has(id) ? 0 : 1000) - 100 * (links.get(id)?.length ?? 0) - (errands.has(id) ? 150 : 0) + (all.get(id) ?? 0)]));
}


/** Where a mine's ore shows: at most one vein a room, on a wall of bare rock, clear of
 * relays, pickups and billboards. The most secluded one is iridium; the rest depend on how
 * far into the campaign the mine is. The same mine always has the same veins.
 * @param {import('../levelDocument.js').ArenaLevel} level @returns {Vein[]} */
export function veinsFor(level) {
  const rooms = level.sourceDocument?.rooms ?? [], busy = [...(level.devices ?? []).map(device => device.position), level.spawn, ...(level.sourceDocument?.entities ?? []).map(entity => /** @type {any} */ (entity).position)]
    .filter(Array.isArray).map(position => new THREE.Vector3().fromArray(position));
  const solids = [...level.solids, ...(level.doors ?? []).map(door => door.solid)];
  const boxes = solids.map(solid => ({ solid, box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3().fromArray(solid.center), new THREE.Vector3().fromArray(solid.size)) }));
  const signs = billboardsOf(level.sourceDocument).flatMap(board => {
    const room = rooms.find(room => room.id === board.roomId); if (!room) return [];
    const { u, v } = portFrame(room, board.face); return [{ wall: `@solid/${room.id}/${board.face}/`, u, v, at: billboardCenter(room, board), width: board.width / 2 + 0.9, height: board.width / 4 + 0.9 }];
  });
  /** @type {Spot[]} */ const found = [];
  for (const room of rooms) {
    const middle = new THREE.Vector3().fromArray(room.position);
    /** @type {Spot[]} */ const spots = [];
    for (const solid of level.solids) {
      if (!solid.id.startsWith(`@solid/${room.id}/`) || solid.vertices || solid.pattern && solid.pattern !== 'plain') continue;
      const thin = solid.size.indexOf(Math.min(...solid.size));
      if (thin === 1) continue; // Floors carry deck plates and ceilings carry lamps.
      const along = thin === 0 ? 2 : 0;
      if (solid.size[along] < 3 || solid.size[1] < 3) continue;
      const seed = hash32(`${level.id}:${solid.id}`), inward = Math.sign(middle.getComponent(thin) - solid.center[thin]);
      if (!inward) continue;
      const position = new THREE.Vector3().fromArray(solid.center), normal = new THREE.Vector3().setComponent(thin, inward);
      position.setComponent(thin, solid.center[thin] + inward * solid.size[thin] / 2);
      position.setComponent(along, solid.center[along] + ((seed & 255) / 255 - 0.5) * (solid.size[along] - 2.4));
      position.y += ((seed >>> 8 & 255) / 255 - 0.5) * (solid.size[1] - 2.4);
      if (signs.some(sign => solid.id.startsWith(sign.wall) && Math.abs(position.getComponent(sign.u) - sign.at[sign.u]) < sign.width && Math.abs(position.getComponent(sign.v) - sign.at[sign.v]) < sign.height)) continue;
      const front = position.clone().addScaledVector(normal, 0.7);
      if (busy.some(point => point.distanceTo(front) < 2) || boxes.some(({ solid: other, box }) => other !== solid && box.distanceToPoint(front) < 0.55)) continue;
      spots.push({ position, normal, room: room.id, order: seed });
    }
    spots.sort((a, b) => a.order - b.order);
    if (spots[0]) found.push(spots[0]);
  }
  const count = Math.min(MAX_VEINS, Math.max(2, Math.round(rooms.length * 0.5)));
  if (!found.length) return [];
  const quiet = seclusion(level), rank = /** @param {Spot} spot */ spot => quiet.get(spot.room) ?? 0;
  found.sort((a, b) => a.order - b.order);
  const rare = found.reduce((best, spot) => rank(spot) > rank(best) ? spot : best);
  const { campaignOrder: order } = /** @type {{ campaignOrder?: number }} */ (level), act = !order ? 1 : order < 5 ? 0 : order < 9 ? 1 : 2;
  return [rare, ...found.filter(spot => spot !== rare).slice(0, count - 1)]
    .map(({ position, normal, room }, i) => ({ position, normal, room, ore: i ? MIXES[act][(i - 1) % MIXES[act].length] : 'iridium' }));
}

/** Join colored pieces into one flat-shaded shape.
 * @param {[THREE.BufferGeometry, number, [number, number, number], [number, number, number], [number, number, number]?][]} pieces shape, color, place, turn, scale */
function shape(pieces) {
  /** @type {number[]} */ const positions = [], colors = [], tint = new THREE.Color(), point = new THREE.Vector3(), matrix = new THREE.Matrix4();
  for (const [source, color, at, turn, scale = [1, 1, 1]] of pieces) {
    const flat = source.index ? source.toNonIndexed() : source, from = flat.getAttribute('position'); tint.set(color);
    matrix.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale));
    for (let i = 0; i < from.count; i++) { positions.push(...point.fromBufferAttribute(from, i).applyMatrix4(matrix).toArray()); colors.push(tint.r, tint.g, tint.b); }
    flat.dispose(); source.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const ROCK = 0x4a4440, GOLD = 0xffc23d, PALE = 0xffe39a, STEEL = 0x8b959d, RUST = 0x9a5a32;
/** @typedef {[THREE.BufferGeometry, number, [number, number, number], [number, number, number], [number, number, number]?]} Piece */
/** One lump of each ore, so they differ in shape as well as color. `size` is about its radius.
 * @type {Record<OreId, (size: number, i: number, at: [number, number, number]) => Piece[]>} */
const LUMPS = {
  // Round nuggets, some gone green.
  copper: (size, i, at) => [[new THREE.IcosahedronGeometry(size, 1), i % 3 === 1 ? 0x4fae8c : i % 3 ? 0xd9682c : 0xf09a5c, at, [i, i * 2, 0], [1.1, 0.85, 0.9]]],
  gold: (size, i, at) => [[new THREE.OctahedronGeometry(size), i % 3 ? GOLD : PALE, at, [i, i * 2, i * 0.7], [0.8, 0.8, 1.35]]],
  // Square-cut cubes.
  cobalt: (size, i, at) => [[new THREE.BoxGeometry(size * 1.5, size * 1.5, size * 1.5), i % 3 ? 0x2458e6 : 0x7fb0ff, at, [i * 0.5, i * 0.8, i * 0.3]]],
  // Long needles.
  iridium: (size, i, at) => [[new THREE.OctahedronGeometry(size), i % 3 ? 0xd3ecf5 : 0xffffff, at, [Math.sin(i * 2) * 0.5, Math.cos(i * 3) * 0.5, i], [0.45, 0.45, 2.7]]],
  // Dark plates over a violet glow.
  blackSeam: (size, i, at) => [[new THREE.CylinderGeometry(size * 1.35, size * 1.35, size * 0.5, 6), 0x17131f, at, [1.2 + i * 0.3, 0, i * 0.4]], [new THREE.OctahedronGeometry(size * 0.95), i % 2 ? 0xb06cff : 0xe0c2ff, [at[0] + size * 0.3, at[1] + size * 0.45, at[2] + size * 0.2], [i, i, 0]]],
};
/** A vein, standing out of a wall along +Z. @param {OreId} ore */
const veinShape = ore => shape([
  [new THREE.DodecahedronGeometry(0.5), ROCK, [0, 0, -0.12], [0.4, 0.2, 0], [1.25, 0.9, 0.55]],
  [new THREE.DodecahedronGeometry(0.3), ROCK, [0.42, -0.24, -0.06], [0.1, 0.9, 0.3], [1, 1, 0.6]],
  ...[[0, 0.06, 0.2, 0.2], [-0.27, 0.16, 0.12, 0.14], [0.26, 0.17, 0.12, 0.15], [-0.17, -0.2, 0.13, 0.15], [0.2, -0.16, 0.15, 0.13], [0.5, -0.2, 0.1, 0.1], [-0.46, -0.04, 0.06, 0.1]]
    .flatMap(([x, y, z, size], i) => LUMPS[ore](size, i, [x, y, z])),
]);
/** @param {OreId} ore */
const oreShape = ore => shape([...LUMPS[ore](0.16, 1, [0, 0, 0]), ...LUMPS[ore](0.1, 3, [0.14, -0.05, 0.05]), [new THREE.DodecahedronGeometry(0.09), ROCK, [-0.12, -0.08, 0], [0, 0, 0]]]);
const scrapShape = () => shape([
  [new THREE.BoxGeometry(0.34, 0.03, 0.2), STEEL, [0, 0, 0], [0.2, 0, 0.3]], [new THREE.BoxGeometry(0.2, 0.03, 0.16), RUST, [0.16, 0.08, 0.02], [0.2, 0.3, 1]],
  [new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6), STEEL, [-0.05, 0.03, 0.05], [1.2, 0, 0.4]], [new THREE.CylinderGeometry(0.08, 0.08, 0.05, 8), GOLD, [-0.08, -0.05, -0.04], [0.7, 0.2, 0]],
]);

export default class SalvageField {
  /** @param {{ scene: THREE.Scene, level: import('../levelDocument.js').ArenaLevel, colliders: () => readonly any[],
   * onTake?: (kind: 'scrap' | OreId, value: number, aboard: number) => void, onBreak?: (position: THREE.Vector3, ore: OreId, burst: boolean) => void, onSpot?: ((ore: OreId) => void) | null }} options `onSpot` is called once for each kind of ore, near its first vein in view */
  constructor({ scene, level, colliders, onTake = () => {}, onBreak = () => {}, onSpot = null }) {
    this.colliders = colliders; this.onTake = onTake; this.onBreak = onBreak; this.onSpot = onSpot;
    /** Credits' worth aboard, paid only when the mission is finished. */ this.aboard = 0;
    /** Pieces of each ore aboard. @type {Partial<Record<OreId, number>>} */ this.haul = {};
    /** @type {Set<OreId>} */ this.spotted = new Set();
    /** Where the ship was last. @type {THREE.Vector3 | null} */ this.ship = null;
    this.group = new THREE.Group(); this.group.name = 'salvage'; scene.add(this.group);
    const kinds = /** @type {const} */ (['scrap', ...ORE_IDS]);
    // Everything glows a little in its own colors, so it reads in a dark mine without a light of its own.
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25, emissive: 0xffffff, emissiveIntensity: 0.4 });
    this.material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
    this.shapes = /** @type {Record<'scrap' | OreId, THREE.BufferGeometry>} */ (Object.fromEntries(kinds.map(kind => [kind, kind === 'scrap' ? scrapShape() : oreShape(kind)])));
    const veins = veinsFor(level);
    /** @type {Partial<Record<OreId, THREE.BufferGeometry>>} */ this.veinShapes = Object.fromEntries([...new Set(veins.map(vein => vein.ore))].map(ore => [ore, veinShape(ore)]));
    /** @type {{ mesh: THREE.Mesh, hits: number, normal: THREE.Vector3, ore: OreId }[]} */
    this.veins = veins.map(({ position, normal, room, ore }) => {
      const mesh = new THREE.Mesh(this.veinShapes[ore], this.material); mesh.name = `vein:${room}`;
      mesh.position.copy(position); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal); this.group.add(mesh);
      return { mesh, hits: 0, normal, ore };
    });
    /** @type {{ mesh: THREE.Mesh, kind: 'scrap' | OreId, value: number, from: THREE.Vector3, to: THREE.Vector3, age: number }[]} */ this.pieces = [];
  }

  /** Loose pieces that drift apart, worth `total` together. @param {'scrap' | OreId} kind @param {THREE.Vector3} at @param {number} total
   * @param {THREE.Vector3} [out] away from the wall @param {boolean} [burst] thrown across the room */
  scatter(kind, at, total, out, burst = false) {
    for (let i = 0; i < PIECES; i++) {
      const mesh = new THREE.Mesh(this.shapes[kind], this.material), angle = i / PIECES * Math.PI * 2 + 0.6; mesh.name = `salvage-${kind}`;
      // Beside the wreck's own ammunition and fuel, not inside them.
      const drift = new THREE.Vector3(Math.cos(angle) * 0.75, Math.sin(angle) * 0.35 - (out ? 0 : 0.35), Math.sin(angle) * 0.75);
      if (out) {
        if (burst) drift.set(Math.cos(angle), Math.sin(angle), Math.cos(angle)).multiplyScalar(5);
        drift.addScaledVector(out, (burst ? 3.5 : 1.1) - drift.dot(out));
      }
      const to = at.clone().add(drift);
      // Thrown pieces stop short of whatever is in the way.
      for (const reach of burst ? [0.6, 0.35, 0.2] : []) if (!hasLineOfSight(at, to, this.colliders())) to.copy(at).addScaledVector(drift, reach);
      if (!hasLineOfSight(at, to, this.colliders())) to.copy(at);
      mesh.position.copy(at); mesh.rotation.set(i, i * 2, 0); this.group.add(mesh);
      this.pieces.push({ mesh, kind, value: Math.floor(total / PIECES) + (i < total % PIECES ? 1 : 0), from: at.clone(), to, age: 0 });
    }
  }

  /** A robot was destroyed. @param {import('../contracts.js').EnemyType} type @param {THREE.Vector3} position */
  wreck(type, position) { this.scatter('scrap', position, SCRAP_VALUE[type] ?? 0); }

  /** A shot of the pilot's struck a wall here. True when it hit ore. @param {THREE.Vector3} point */
  shotAt(point) {
    const index = this.veins.findIndex(vein => vein.mesh.position.distanceTo(point) < VEIN_REACH);
    if (index === -1) return false;
    const vein = this.veins[index], { hits, value } = ORES[vein.ore];
    if (++vein.hits < hits) { vein.mesh.scale.setScalar(1 - 0.28 * vein.hits / hits); return true; }
    this.veins.splice(index, 1); vein.mesh.removeFromParent();
    const at = vein.mesh.position.clone().addScaledVector(vein.normal, 0.3);
    // It only throws the ore about: hurting the ship would change recorded runs.
    const burst = vein.ore === 'blackSeam' && !!this.ship && this.ship.distanceTo(at) < BURST_RANGE;
    this.scatter(vein.ore, at, value, vein.normal, burst); this.onBreak(at, vein.ore, burst);
    return true;
  }

  /** One simulation step. @param {number} delta @param {THREE.Vector3} ship @param {number} [reach] the salvage magnet's multiplier */
  update(delta, ship, reach = 1) {
    (this.ship ??= new THREE.Vector3()).copy(ship);
    if (this.onSpot) for (const { mesh, normal, ore } of this.veins) {
      if (this.spotted.has(ore) || mesh.position.distanceTo(ship) >= SPOT_RANGE || !hasLineOfSight(ship, mesh.position.clone().addScaledVector(normal, 0.4), this.colliders())) continue;
      this.spotted.add(ore); this.onSpot(ore);
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const piece = this.pieces[i], { mesh, kind } = piece; piece.age += delta;
      mesh.rotation.y += delta * 1.3; mesh.rotation.x += delta * 0.6;
      const spread = Math.min(1, piece.age / SPREAD_SECONDS);
      if (spread < 1) { mesh.position.lerpVectors(piece.from, piece.to, 1 - (1 - spread) ** 2); continue; }
      const distance = mesh.position.distanceTo(ship);
      if (distance > PULL_RANGE * reach || !hasLineOfSight(ship, mesh.position, this.colliders())) continue;
      if (distance > TAKE_RANGE) { mesh.position.lerp(ship, Math.min(1, PULL_SPEED * delta / distance)); continue; }
      mesh.removeFromParent(); this.pieces.splice(i, 1); this.aboard += piece.value;
      if (kind !== 'scrap') this.haul[kind] = (this.haul[kind] ?? 0) + 1;
      this.onTake(kind, piece.value, this.aboard);
    }
  }

  dispose() {
    this.group.removeFromParent(); this.group.clear(); this.veins = []; this.pieces = [];
    for (const thing of [...Object.values(this.shapes), ...Object.values(this.veinShapes), this.material]) thing.dispose();
  }
}

/** The ore a mission brought home, dearest first: "Ore hauled: iridium 3 · gold 6". Empty without any.
 * @param {Partial<Record<OreId, number>>} haul */
export function haulLine(haul) {
  const parts = ORE_IDS.filter(ore => haul[ore]).sort((a, b) => ORES[b].value - ORES[a].value).map(ore => `${ORES[ore].label.toLowerCase()} ${haul[ore]}`);
  return parts.length ? `Ore hauled: ${parts.join(' · ')}` : '';
}
