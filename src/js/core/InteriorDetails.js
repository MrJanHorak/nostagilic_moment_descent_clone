import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash32 } from './DailyChallenge.js';
import { MATERIALS, WALL_THICKNESS } from './levels/document/LevelContent.js';
import { bevel, upAxis } from './levels/document/RoomMath.js';
import { cornerRuns, openingsByFace, sideOpenings } from './levels/document/AngledCorners.js';

/** Eight-sided passages up to this wide get ribs, pipes and strip lights; larger rooms are caverns. */
const RIBBED_WIDTH = 12;
const RIB_SPACING = 4, RIB_DEPTH = 0.16, RIB_WIDTH = 0.4;
/** Old steel: mostly rust, here and there bare metal or worn paint. */
const STEEL = [0x9a5f3d, 0x7d4e36, 0xa87350, 0x6d6460, 0x8a7a68, 0x8f5432], CABLE = 0x2b2622;

/** The same mine always looks the same. @param {string} seed */
function sequence(seed) {
  let state = hash32(seed) || 1;
  return () => { state = Math.imul(state ^ state >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((state ^ state >>> 13) >>> 0) / 4294967296; };
}

/** What years of digging left in an eight-sided room: rusted ribs, pipes, sagging cables and
 * lights in tunnels, fallen rock along the floor everywhere. One shape per material. All of
 * it stands off the wall by less than the ship's radius, so it needs no collision.
 * @param {import('../levelDocument.js').RoomDocument} room
 * @param {ReturnType<typeof openingsByFace>} openings */
export function tunnelFittings(room, openings) {
  const corners = bevel(room);
  if (!corners) return null;
  const { u, v, w, halfU, halfV, leg } = corners, end = room.size[w] / 2 - WALL_THICKNESS, up = upAxis(room), random = sequence(room.id);
  const tunnel = Math.min(room.size[u], room.size[v]) <= RIBBED_WIDTH, shaft = up.axis === w;
  const basis = new THREE.Matrix4().makeBasis(...(/** @type {[THREE.Vector3, THREE.Vector3, THREE.Vector3]} */ ([u, v, w].map(axis => new THREE.Vector3().setComponent(axis, 1)))));
  /** @type {THREE.BufferGeometry[]} */ const steel = [];
  /** @type {THREE.BufferGeometry[]} */ const lights = [];
  /** @type {THREE.BufferGeometry[]} */ const rubble = [];
  /** @param {THREE.BufferGeometry[]} list @param {THREE.BufferGeometry} source @param {number} color @param {number} wear how much the color varies
   * @param {number} x @param {number} y @param {number} z @param {number} [turn] */
  const put = (list, source, color, wear, x, y, z, turn = 0) => {
    const geometry = source.index ? source.toNonIndexed() : source; if (geometry !== source) source.dispose();
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationZ(turn).setPosition(x, y, z).premultiply(basis)); geometry.computeVertexNormals();
    const points = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), base = new THREE.Color(color), colors = new Float32Array(points.count * 3), uv = new Float32Array(points.count * 2);
    /** @type {Map<string, number>} */ const shades = new Map(); // One shade per corner, so faces blend.
    for (let i = 0; i < points.count; i++) {
      const at = [points.getX(i), points.getY(i), points.getZ(i)], key = at.map(value => value.toFixed(2)).join();
      const shade = shades.get(key) ?? 1 - wear * random(); shades.set(key, shade);
      base.clone().multiplyScalar(shade).toArray(colors, i * 3);
      const normal = [normals.getX(i), normals.getY(i), normals.getZ(i)].map(Math.abs), flat = normal.indexOf(Math.max(...normal));
      uv[i * 2] = at[flat === 0 ? 2 : 0] / 4; uv[i * 2 + 1] = at[flat === 1 ? 2 : 1] / 4;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    list.push(geometry);
  };
  const holes = sideOpenings(room, corners, openings), slant = leg * Math.SQRT2, middle = [halfU - leg / 2, halfV - leg / 2], inset = Math.SQRT1_2;
  if (tunnel) {
    const count = Math.max(2, Math.round(2 * end / RIB_SPACING) + 1);
    for (let i = 0; i < count; i++) {
      const z = (i / (count - 1) * 2 - 1) * (end - RIB_WIDTH / 2), color = STEEL[Math.floor(random() * STEEL.length)];
      if (holes.some(hole => z > hole.from - RIB_WIDTH && z < hole.to + RIB_WIDTH)) continue; // Never across a doorway.
      for (const side of [-1, 1]) {
        put(steel, new THREE.BoxGeometry(RIB_DEPTH, 2 * (halfV - leg) + 0.1, RIB_WIDTH), color, 0.5, side * (halfU - RIB_DEPTH / 2), 0, z);
        put(steel, new THREE.BoxGeometry(2 * (halfU - leg) + 0.1, RIB_DEPTH, RIB_WIDTH), color, 0.5, 0, side * (halfV - RIB_DEPTH / 2), z);
        for (const other of [-1, 1]) {
          put(steel, new THREE.BoxGeometry(slant + 0.1, RIB_DEPTH, RIB_WIDTH), color, 0.5, side * (middle[0] - inset * RIB_DEPTH / 2), other * (middle[1] - inset * RIB_DEPTH / 2), z, -side * other * Math.PI / 4);
          // Plates bolted over the joints.
          put(steel, new THREE.BoxGeometry(0.24, 0.6, RIB_WIDTH + 0.16), STEEL[Math.floor(random() * STEEL.length)], 0.4, side * (halfU - 0.1), other * (halfV - leg), z, side * other * Math.PI / 8);
        }
      }
    }
  }
  for (const { su, sv, from, to } of cornerRuns(room, openings)) {
    const length = to - from, z = (from + to) / 2, high = (up.axis === u ? su : sv) * up.sign;
    if (length < 1.5) continue;
    if (!shaft && high < 0) {
      if (tunnel) for (const along of [-0.35, 0.35]) { // Pipes low down on both sides.
        const depth = 0.13 * inset, shift = along * inset;
        put(steel, new THREE.CylinderGeometry(0.13, 0.13, length, 8, Math.ceil(length / 2), true).rotateX(Math.PI / 2), STEEL[Math.floor(random() * STEEL.length)], 0.55, su * (middle[0] - depth + shift), sv * (middle[1] - depth - shift), z);
      }
      // Fallen rock where the slope meets the floor.
      const across = up.axis === u ? v : u, step = tunnel ? 1.5 : 1.1;
      for (let at = from + 0.6; at < to - 0.6; at += step * (0.5 + random())) {
        const size = (tunnel ? 0.16 : 0.2) + random() * (tunnel ? 0.18 : 0.22), out = (across === u ? halfU : halfV) - leg - 0.3 + random() * 0.7, side = across === u ? su : sv;
        if (holes.some(hole => hole.axis === up.axis && at > hole.from - 0.6 && at < hole.to + 0.6 && side * out > hole.low - 0.6 && side * out < hole.high + 0.6)) continue;
        const rock = new THREE.IcosahedronGeometry(size).rotateX(random() * 6).rotateY(random() * 6), level = -up.sign * (up.axis === u ? halfU : halfV); // Half buried.
        rock.scale(up.axis === u ? 1 : 1 + random() * 0.5, up.axis === u ? 1 + random() * 0.5 : 1, 1 + random() * 0.5); // Never taller.
        put(rubble, rock, MATERIALS[room.materialPreset].wall, 0.45, across === u ? side * out : level, across === u ? level : side * out, at);
      }
    } else if (tunnel && (!shaft || su === sv)) {
      put(lights, new THREE.BoxGeometry(0.16, 0.06, length - 1.2), 0xffffff, 0, su * (middle[0] - inset * 0.03), sv * (middle[1] - inset * 0.03), z, -su * sv * Math.PI / 4);
      if (shaft) continue;
      // A cable hung from rib to rib beside each light.
      const spans = Math.max(1, Math.round(length / RIB_SPACING)), points = [];
      for (let i = 0; i <= spans * 4; i++) {
        const sag = Math.sin(i % 4 / 4 * Math.PI) * 0.2, x = middle[0] + 0.5 - inset * 0.12, y = middle[1] - 0.5 - inset * 0.12;
        points.push(new THREE.Vector3(su * (up.axis === u ? y - sag : x), sv * (up.axis === u ? x : y - sag), -length / 2 + length * i / (spans * 4)));
      }
      put(steel, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), spans * 6, 0.045, 5), CABLE, 0.3, 0, 0, z);
    }
  }
  /** @param {THREE.BufferGeometry[]} parts */
  const join = parts => { const joined = parts.length ? mergeGeometries(parts, false) : null; for (const part of parts) part.dispose(); return joined; };
  return { steel: join(steel), lights: join(lights), rubble: join(rubble) };
}

/** Flush fixtures sit in the existing wall thickness, leaving flight clearance
 * and authored portals unchanged. Emission needs no per-room dynamic lights.
 * @param {THREE.Group} root @param {import('../levelDocument.js').ArenaLevel} level
 * @param {ReturnType<typeof import('./SurfaceMaterials.js').default>} materialFor */
export default function interiorDetails(root, level, materialFor) {
  const housing = new THREE.MeshStandardMaterial({ color: 0x253540, metalness: 0.65, roughness: 0.5 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xb8e7df });
  /** @param {'panels' | 'plain'} pattern */
  const worn = pattern => { const material = materialFor({ id: '', center: [0, 0, 0], size: [1, 1, 1], color: 0xffffff, pattern }); material.vertexColors = true; return material; };
  /** @type {THREE.Material | undefined} */ let steel;
  /** @type {THREE.Material | undefined} */ let rock;
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb765 }), openings = level.sourceDocument ? openingsByFace(level.sourceDocument) : new Map();
  let used = false, ribbed = false;
  for (const room of level.sourceDocument?.rooms ?? []) {
    const fittings = tunnelFittings(room, openings);
    if (room.prefab !== 'box-room' && !fittings) continue;
    const group = new THREE.Group(); group.name = `@detail/${room.id}/fixtures`;
    group.position.fromArray(room.position); group.rotation.set((room.pitch ?? 0) * Math.PI / 180, room.yaw * Math.PI / 180, (room.roll ?? 0) * Math.PI / 180, 'YXZ'); root.add(group);
    if (fittings) {
      if (fittings.steel) group.add(new THREE.Mesh(fittings.steel, steel ??= worn('panels')));
      if (fittings.lights) group.add(new THREE.Mesh(fittings.lights, amber));
      if (fittings.rubble) group.add(new THREE.Mesh(fittings.rubble, rock ??= worn('plain')));
      if (fittings.lights) { ribbed = true; continue; }
      if (room.prefab !== 'box-room') continue;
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
  if (!ribbed) amber.dispose();
}
