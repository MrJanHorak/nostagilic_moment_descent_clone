import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bevel } from './levels/document/RoomMath.js';
import { cornerRuns, openingsByFace, sideOpenings } from './levels/document/AngledCorners.js';

/** Eight-sided passages up to this wide get ribs, pipes and strip lights; larger rooms are caverns. */
const RIBBED_WIDTH = 12;
const RIB_SPACING = 4, RIB_DEPTH = 0.16, RIB_WIDTH = 0.4;

/** The supports of an eight-sided tunnel, as one shape for steel and one for lights. They
 * stand off the wall by less than the ship's radius, so they need no collision.
 * @param {import('../levelDocument.js').RoomDocument} room
 * @param {ReturnType<typeof openingsByFace>} openings */
export function tunnelFittings(room, openings) {
  const corners = bevel(room);
  if (!corners || Math.min(room.size[corners.u], room.size[corners.v]) > RIBBED_WIDTH) return null;
  const { u, v, w, halfU, halfV, leg } = corners, end = room.size[w] / 2 - 0.5;
  const basis = new THREE.Matrix4().makeBasis(...(/** @type {[THREE.Vector3, THREE.Vector3, THREE.Vector3]} */ ([u, v, w].map(axis => new THREE.Vector3().setComponent(axis, 1)))));
  /** @type {THREE.BufferGeometry[]} */ const steel = [];
  /** @type {THREE.BufferGeometry[]} */ const lights = [];
  /** @param {THREE.BufferGeometry[]} list @param {THREE.BufferGeometry} geometry @param {number} x @param {number} y @param {number} z @param {number} turn */
  const put = (list, geometry, x, y, z, turn) => list.push(geometry.applyMatrix4(new THREE.Matrix4().makeRotationZ(turn).setPosition(x, y, z).premultiply(basis)));
  const holes = sideOpenings(room, corners, openings), count = Math.max(2, Math.round(2 * end / RIB_SPACING) + 1), slant = leg * Math.SQRT2;
  const middle = [halfU - leg / 2, halfV - leg / 2], inset = Math.SQRT1_2;
  for (let i = 0; i < count; i++) {
    const z = (i / (count - 1) * 2 - 1) * (end - RIB_WIDTH / 2);
    if (holes.some(hole => z > hole.from - RIB_WIDTH && z < hole.to + RIB_WIDTH)) continue; // Never across a doorway.
    for (const side of [-1, 1]) {
      put(steel, new THREE.BoxGeometry(RIB_DEPTH, 2 * (halfV - leg) + 0.1, RIB_WIDTH), side * (halfU - RIB_DEPTH / 2), 0, z, 0);
      put(steel, new THREE.BoxGeometry(2 * (halfU - leg) + 0.1, RIB_DEPTH, RIB_WIDTH), 0, side * (halfV - RIB_DEPTH / 2), z, 0);
      for (const other of [-1, 1]) put(steel, new THREE.BoxGeometry(slant + 0.1, RIB_DEPTH, RIB_WIDTH), side * (middle[0] - inset * RIB_DEPTH / 2), other * (middle[1] - inset * RIB_DEPTH / 2), z, -side * other * Math.PI / 4);
    }
  }
  for (const { su, sv, from, to } of cornerRuns(room, openings)) {
    const length = to - from, z = (from + to) / 2, high = u === 1 ? su : sv;
    if (length < 1.5) continue;
    if (w !== 1 && high < 0) for (const along of [-0.35, 0.35]) { // Pipes low down on both sides.
      const depth = 0.13 * inset, shift = along * inset;
      put(steel, new THREE.CylinderGeometry(0.13, 0.13, length, 8, 1, true).rotateX(Math.PI / 2), su * (middle[0] - depth + shift), sv * (middle[1] - depth - shift), z, 0);
    }
    else if (w !== 1 || su === sv) put(lights, new THREE.BoxGeometry(0.16, 0.06, length - 1.2), su * (middle[0] - inset * 0.03), sv * (middle[1] - inset * 0.03), z, -su * sv * Math.PI / 4);
  }
  /** @param {THREE.BufferGeometry[]} parts */
  const join = parts => { const joined = parts.length ? mergeGeometries(parts, false) : null; for (const part of parts) part.dispose(); return joined; };
  return { steel: join(steel), lights: join(lights) };
}

/** Flush fixtures sit in the existing wall thickness, leaving flight clearance
 * and authored portals unchanged. Emission needs no per-room dynamic lights.
 * @param {THREE.Group} root @param {import('../levelDocument.js').ArenaLevel} level */
export default function interiorDetails(root, level) {
  const housing = new THREE.MeshStandardMaterial({ color: 0x253540, metalness: 0.65, roughness: 0.5 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xb8e7df });
  const steel = new THREE.MeshStandardMaterial({ color: 0x66757e, metalness: 0.35, roughness: 0.6 });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb765 }), openings = level.sourceDocument ? openingsByFace(level.sourceDocument) : new Map();
  let used = false, ribbed = false;
  for (const room of level.sourceDocument?.rooms ?? []) {
    const fittings = tunnelFittings(room, openings);
    if (room.prefab !== 'box-room' && !fittings) continue;
    const group = new THREE.Group(); group.name = `@detail/${room.id}/fixtures`;
    group.position.fromArray(room.position); group.rotation.set((room.pitch ?? 0) * Math.PI / 180, room.yaw * Math.PI / 180, (room.roll ?? 0) * Math.PI / 180, 'YXZ'); root.add(group);
    if (fittings) {
      if (fittings.steel) group.add(new THREE.Mesh(fittings.steel, steel));
      if (fittings.lights) group.add(new THREE.Mesh(fittings.lights, amber));
      ribbed = true; continue;
    }
    const length = Math.min(10, room.size[2] * 0.5);
    for (const side of [-1, 1]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, length + 0.4), housing);
      body.position.set(side * room.size[0] * 0.3, room.size[1] / 2 - 0.35, 0); group.add(body);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, length), lamp);
      strip.position.copy(body.position); strip.position.y -= 0.16; group.add(strip);
    }
    used = true;
  }
  if (!used) { housing.dispose(); lamp.dispose(); }
  if (!ribbed) { amber.dispose(); steel.dispose(); }
}
