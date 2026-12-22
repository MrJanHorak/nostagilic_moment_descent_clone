/** Plating and fittings for the hangar's ships: what turns the hull builders' plain
 * solids into worn machines. Looks only; the hit radius never comes from the model.
 *
 * Fittings are collected per material and joined, so a ship stays a handful of meshes.
 * `body` pieces share the painted body's material, so recolouring it recolours them too. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** @typedef {'body' | 'trim' | 'steel' | 'dark' | 'lamp' | 'port' | 'starboard'} Role */
/** @typedef {[number, number, number]} Triple */
/** One slice through a hull: where along Z, half width, top and bottom. @typedef {[number, number, number, number]} Slice */

/** Ship units covered by one repeat of the plating. */
const PLATE_SIZE = 0.6;

/** Uneven plates with dark seams, bright worn edges, rivets, scratches and soot streaks.
 * @type {THREE.DataTexture | null} */
let plating = null;
export function hullPlating() {
  if (plating) return plating;
  const size = 128, pixels = new Uint8Array(size * size * 4);
  // x, y, width, height; together they cover the tile.
  const plates = [[0, 0, 72, 44], [72, 0, 56, 26], [72, 26, 56, 50], [0, 44, 40, 52], [40, 44, 32, 52], [0, 96, 72, 32], [72, 76, 28, 52], [100, 76, 28, 52]];
  plates.forEach(([left, top, width, height], index) => {
    const tone = 206 + (index * 53) % 34;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const px = left + x, py = top + y, edge = Math.min(x, y, width - 1 - x, height - 1 - y);
      const cx = Math.min(x, width - 1 - x), cy = Math.min(y, height - 1 - y);
      const noise = ((px * 13 + py * 37) ^ (px * py * 3)) & 15;
      let shade = tone + noise - 8 - 16 * Math.max(0, Math.sin(px * 0.55 + index)) * (y / height); // soot runs down the plate
      if (edge < 1.5) shade = 112; else if (edge < 2.5) shade = 250;
      if (Math.hypot(cx - 5.5, cy - 5.5) < 1.6) shade = 116;
      if ((px + py * 5) % 83 === 0 && x > 8 && x < width - 8) shade = 246;
      pixels.set([shade, shade, shade, 255], (py * size + px) * 4);
    }
  });
  plating = new THREE.DataTexture(pixels, size, size);
  plating.wrapS = plating.wrapT = THREE.RepeatWrapping; plating.colorSpace = THREE.SRGBColorSpace;
  plating.magFilter = THREE.LinearFilter; plating.minFilter = THREE.LinearMipmapLinearFilter;
  plating.generateMipmaps = true; plating.anisotropy = 4; plating.needsUpdate = true;
  return plating;
}

/** Hard facets, with the plating laid flat on each one at the same scale everywhere.
 * @param {THREE.BufferGeometry} source disposed when replaced @param {THREE.Matrix4} [toShip] */
export function faceted(source, toShip = new THREE.Matrix4()) {
  const geometry = source.index ? source.toNonIndexed() : source; if (geometry !== source) source.dispose();
  geometry.computeVertexNormals();
  const position = geometry.getAttribute('position'), count = position.count, uv = new Float32Array(count * 2);
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], normal = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, i + k).applyMatrix4(toShip));
    normal.subVectors(corners[1], corners[0]).cross(side.subVectors(corners[2], corners[0]));
    const x = Math.abs(normal.x), y = Math.abs(normal.y), z = Math.abs(normal.z);
    corners.forEach((corner, k) => {
      const [u, v] = z > x && z > y ? [corner.x, corner.y] : x > y ? [corner.z, corner.y] : [corner.x, corner.z];
      uv[(i + k) * 2] = u / PLATE_SIZE + 0.5; uv[(i + k) * 2 + 1] = v / PLATE_SIZE;
    });
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** A hull with cut-off corners through slices from nose to tail, closed at both ends.
 * @param {Slice[]} slices @param {number} [cut] corner size, as a part of the half width and height */
export function hullShape(slices, cut = 0.32) {
  const rings = slices.map(([z, half, top, bottom]) => {
    const middle = (top + bottom) / 2, rise = (top - bottom) / 2, x = half * (1 - cut), y = rise * (1 - cut * 1.4);
    return [[x, rise], [half, y], [half, -y], [x, -rise], [-x, -rise], [-half, -y], [-half, y], [-x, rise]].map(([px, py]) => [px, middle + py, z]);
  });
  /** @type {number[]} */ const positions = [];
  const triangle = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c) => positions.push(...a, ...b, ...c);
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, near = rings[r], far = rings[r + 1];
    triangle(near[i], far[i], far[j]); triangle(near[i], far[j], near[j]);
  }
  const nose = rings[0], tail = rings[rings.length - 1];
  for (let i = 1; i < 7; i++) { triangle(nose[0], nose[i], nose[i + 1]); triangle(tail[0], tail[i + 1], tail[i]); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

/** @type {Record<Exclude<Role, 'body' | 'trim'>, number>} */
const COLORS = { steel: 0x7d878f, dark: 0x23282d, lamp: 0xfff0c8, port: 0xff3b30, starboard: 0x3dff7a };

/** Collects a ship's fittings. Positions are in ship units, nose towards -Z. */
export default class HullFittings {
  constructor() { /** @type {Map<Role, THREE.BufferGeometry[]>} */ this.parts = new Map(); }

  /** @param {Role} role @param {THREE.BufferGeometry} source @param {Triple} at @param {Triple} [turn] @param {Triple} [scale] */
  add(role, source, at, turn = [0, 0, 0], scale = [1, 1, 1]) {
    const geometry = source.index ? source.toNonIndexed() : source; if (geometry !== source) source.dispose();
    geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale)));
    for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name);
    geometry.clearGroups();
    const list = this.parts.get(role); if (list) list.push(faceted(geometry)); else this.parts.set(role, [faceted(geometry)]);
    return this;
  }

  /** @param {Role} role @param {Triple} size @param {Triple} at @param {Triple} [turn] */
  box(role, size, at, turn) { return this.add(role, new THREE.BoxGeometry(...size), at, turn); }

  /** A drum along Z. @param {Role} role @param {number} front radius @param {number} back radius @param {number} length @param {Triple} at @param {number} [sides] */
  drum(role, front, back, length, at, sides = 10) {
    const geometry = new THREE.CylinderGeometry(back, front, length, sides); geometry.rotateX(Math.PI / 2);
    return this.add(role, geometry, at);
  }

  /** The same pieces on both sides. @param {(side: number) => void} build */
  pair(build) { build(-1); build(1); return this; }

  /** A raised hatch or vent on a flat face, with slats. @param {Triple} at @param {number} width @param {number} depth @param {number} [slats] */
  vent(at, width, depth, slats = 3) {
    this.box('steel', [width, 0.018, depth], at);
    for (let i = 0; i < slats; i++) this.box('dark', [width * 0.8, 0.012, depth / slats * 0.5], [at[0], at[1] + 0.012, at[2] + ((i + 0.5) / slats - 0.5) * depth * 0.86]);
    return this;
  }

  /** The ribs that hold a canopy: a sill, a hoop and a spine over a quarter-metre dome. @param {Triple} at @param {Triple} [scale] @param {Triple} [turn] */
  canopy(at, scale = [1, 1, 1], turn = [0, 0, 0]) {
    const ribs = [
      new THREE.TorusGeometry(0.252, 0.017, 4, 20).rotateX(Math.PI / 2),
      new THREE.TorusGeometry(0.252, 0.012, 4, 12, Math.PI),
      new THREE.TorusGeometry(0.252, 0.012, 4, 12, Math.PI).rotateY(Math.PI / 2),
    ];
    for (const rib of ribs) this.add('dark', rib, at, turn, scale);
    return this;
  }

  /** The housing round an engine's glow, whose middle is at `at`. @param {Triple} at @param {number} radius @param {number} [length] */
  nozzle(at, radius, length = 0.16) {
    this.drum('steel', radius * 1.02, radius * 1.2, length, [at[0], at[1], at[2] - length / 2 - 0.01], 12);
    return this.add('dark', new THREE.TorusGeometry(radius * 1.12, radius * 0.2, 5, 14), at);
  }

  /** Red to port, green to starboard. @param {number} x @param {number} y @param {number} z */
  lights(x, y, z) {
    this.box('port', [0.022, 0.022, 0.05], [-x, y, z]);
    return this.box('starboard', [0.022, 0.022, 0.05], [x, y, z]);
  }

  /** Join the pieces of each material and put them on the ship. @param {THREE.Group} model @param {THREE.Material} body @param {THREE.Material} trim */
  mount(model, body, trim) {
    for (const [role, pieces] of /** @type {[Role, THREE.BufferGeometry[]][]} */ ([...this.parts])) {
      const geometry = mergeGeometries(pieces, false); for (const piece of pieces) piece.dispose();
      if (!geometry) throw new Error('Ship fittings could not be joined');
      /** @type {THREE.Material} */
      const material = role === 'body' ? body : role === 'trim' ? trim
        : role === 'steel' || role === 'dark' ? new THREE.MeshStandardMaterial({ color: COLORS[role], map: hullPlating(), metalness: 0.45, roughness: 0.55 })
        : new THREE.MeshBasicMaterial({ color: COLORS[role] });
      const mesh = new THREE.Mesh(geometry, material); mesh.name = `fitting-${role}`; model.add(mesh);
    }
    this.parts.clear();
  }
}
