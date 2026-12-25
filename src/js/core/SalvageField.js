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
/** Credits' worth of ore in each vein. */
export const ORE_VALUE = 9;
export const MAX_VEINS = 8;
/** Shots to break a vein, and how near its middle they must land (metres). */
const VEIN_HITS = 2, VEIN_REACH = 0.85;
const PIECES = 3, TAKE_RANGE = 1.1, PULL_RANGE = 3.6, PULL_SPEED = 9, SPREAD_SECONDS = 0.5, SPOT_RANGE = 9;

/** @typedef {{ position: THREE.Vector3, normal: THREE.Vector3, room: string }} Vein */

/** Where a mine's ore shows: at most one vein a room, on a wall of bare rock, clear of
 * relays, pickups and billboards. The same mine always has the same veins.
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
  /** @type {(Vein & { order: number })[]} */ const found = [];
  for (const room of rooms) {
    const middle = new THREE.Vector3().fromArray(room.position);
    /** @type {(Vein & { order: number })[]} */ const spots = [];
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
  return found.sort((a, b) => a.order - b.order).slice(0, count).map(({ position, normal, room }) => ({ position, normal, room }));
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
/** A vein, standing out of a wall along +Z. */
const veinShape = () => shape([
  [new THREE.DodecahedronGeometry(0.5), ROCK, [0, 0, -0.12], [0.4, 0.2, 0], [1.25, 0.9, 0.55]],
  [new THREE.DodecahedronGeometry(0.3), ROCK, [0.42, -0.24, -0.06], [0.1, 0.9, 0.3], [1, 1, 0.6]],
  ...[[0, 0.06, 0.2, 0.2], [-0.27, 0.16, 0.12, 0.14], [0.26, 0.17, 0.12, 0.15], [-0.17, -0.2, 0.13, 0.15], [0.2, -0.16, 0.15, 0.13], [0.5, -0.2, 0.1, 0.1], [-0.46, -0.04, 0.06, 0.1]]
    .map(([x, y, z, size], i) => /** @type {[THREE.BufferGeometry, number, [number, number, number], [number, number, number], [number, number, number]]} */ (
      [new THREE.OctahedronGeometry(size), i % 3 ? GOLD : PALE, [x, y, z], [i, i * 2, i * 0.7], [0.8, 0.8, 1.35]])),
]);
const oreShape = () => shape([[new THREE.OctahedronGeometry(0.16), GOLD, [0, 0, 0], [0.3, 0, 0], [0.9, 1.3, 0.9]], [new THREE.OctahedronGeometry(0.1), PALE, [0.12, -0.05, 0.05], [0, 0.6, 0.8]], [new THREE.DodecahedronGeometry(0.09), ROCK, [-0.11, -0.08, 0], [0, 0, 0]]]);
const scrapShape = () => shape([
  [new THREE.BoxGeometry(0.34, 0.03, 0.2), STEEL, [0, 0, 0], [0.2, 0, 0.3]], [new THREE.BoxGeometry(0.2, 0.03, 0.16), RUST, [0.16, 0.08, 0.02], [0.2, 0.3, 1]],
  [new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6), STEEL, [-0.05, 0.03, 0.05], [1.2, 0, 0.4]], [new THREE.CylinderGeometry(0.08, 0.08, 0.05, 8), GOLD, [-0.08, -0.05, -0.04], [0.7, 0.2, 0]],
]);

export default class SalvageField {
  /** @param {{ scene: THREE.Scene, level: import('../levelDocument.js').ArenaLevel, colliders: () => readonly any[],
   * onTake?: (kind: 'scrap' | 'ore', value: number, aboard: number) => void, onBreak?: (position: THREE.Vector3) => void, onSpot?: (() => void) | null }} options `onSpot` is called once, near the first vein in view */
  constructor({ scene, level, colliders, onTake = () => {}, onBreak = () => {}, onSpot = null }) {
    this.colliders = colliders; this.onTake = onTake; this.onBreak = onBreak; this.onSpot = onSpot;
    /** Credits' worth aboard, paid only when the mission is finished. */ this.aboard = 0;
    this.group = new THREE.Group(); this.group.name = 'salvage'; scene.add(this.group);
    // Glows a little in its own colors, so it reads in a dark mine without a light of its own.
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4, emissive: 0x4a3512, emissiveIntensity: 1 });
    this.shapes = { vein: veinShape(), ore: oreShape(), scrap: scrapShape() };
    /** @type {{ mesh: THREE.Mesh, hits: number, normal: THREE.Vector3 }[]} */
    this.veins = veinsFor(level).map(({ position, normal, room }) => {
      const mesh = new THREE.Mesh(this.shapes.vein, this.material); mesh.name = `vein:${room}`;
      mesh.position.copy(position); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal); this.group.add(mesh);
      return { mesh, hits: 0, normal };
    });
    /** @type {{ mesh: THREE.Mesh, kind: 'scrap' | 'ore', value: number, from: THREE.Vector3, to: THREE.Vector3, age: number }[]} */ this.pieces = [];
  }

  /** Loose pieces that drift apart, worth `total` together. @param {'scrap' | 'ore'} kind @param {THREE.Vector3} at @param {number} total @param {THREE.Vector3} [out] away from the wall */
  scatter(kind, at, total, out) {
    for (let i = 0; i < PIECES; i++) {
      const mesh = new THREE.Mesh(this.shapes[kind], this.material), angle = i / PIECES * Math.PI * 2 + 0.6; mesh.name = `salvage-${kind}`;
      // Beside the wreck's own ammunition and fuel, not inside them.
      const drift = new THREE.Vector3(Math.cos(angle) * 0.75, Math.sin(angle) * 0.35 - (out ? 0 : 0.35), Math.sin(angle) * 0.75);
      if (out) drift.addScaledVector(out, 1.1 - drift.dot(out));
      const to = at.clone().add(drift); if (!hasLineOfSight(at, to, this.colliders())) to.copy(at);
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
    const vein = this.veins[index];
    if (++vein.hits < VEIN_HITS) { vein.mesh.scale.setScalar(0.86); return true; }
    this.veins.splice(index, 1); vein.mesh.removeFromParent();
    const at = vein.mesh.position.clone().addScaledVector(vein.normal, 0.3);
    this.scatter('ore', at, ORE_VALUE, vein.normal); this.onBreak(at);
    return true;
  }

  /** One simulation step. @param {number} delta @param {THREE.Vector3} ship @param {number} [reach] the salvage magnet's multiplier */
  update(delta, ship, reach = 1) {
    if (this.onSpot && this.veins.some(({ mesh, normal }) => mesh.position.distanceTo(ship) < SPOT_RANGE && hasLineOfSight(ship, mesh.position.clone().addScaledVector(normal, 0.4), this.colliders()))) {
      const spot = this.onSpot; this.onSpot = null; spot();
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const piece = this.pieces[i], { mesh } = piece; piece.age += delta;
      mesh.rotation.y += delta * 1.3; mesh.rotation.x += delta * 0.6;
      const spread = Math.min(1, piece.age / SPREAD_SECONDS);
      if (spread < 1) { mesh.position.lerpVectors(piece.from, piece.to, 1 - (1 - spread) ** 2); continue; }
      const distance = mesh.position.distanceTo(ship);
      if (distance > PULL_RANGE * reach || !hasLineOfSight(ship, mesh.position, this.colliders())) continue;
      if (distance > TAKE_RANGE) mesh.position.lerp(ship, Math.min(1, PULL_SPEED * delta / distance));
      else { mesh.removeFromParent(); this.pieces.splice(i, 1); this.aboard += piece.value; this.onTake(piece.kind, piece.value, this.aboard); }
    }
  }

  dispose() {
    this.group.removeFromParent(); this.group.clear(); this.veins = []; this.pieces = [];
    for (const geometry of Object.values(this.shapes)) geometry.dispose();
    this.material.dispose();
  }
}
