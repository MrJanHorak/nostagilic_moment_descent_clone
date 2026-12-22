import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The robots' visible hulls: plated machines in place of the builders' plain solids.
 *
 * Looks only. A robot's hit box is measured from its meshes, so every reshaped part keeps
 * the box of the solid it replaces and every added part measures as nothing. Named parts
 * stay the same objects, so animations and attack cues work on them as before.
 * Shapes are in units of the robot's size and face +Z, like the builders. */

/** @typedef {import('../../contracts.js').EnemyType} EnemyType */
/** Worn paint per type; the pure type color is kept for the glow. */
const PAINT = /** @type {Record<EnemyType, number>} */ ({ scout: 0xb5342a, fighter: 0xc9641f, bomber: 0xc99c26, destroyer: 0x3f7a48, boss: 0x3a4db0 });
const STEEL = 0x77818a, DARK = 0x23282d, AMBER = 0xffb23e;
const STANDARD = { roughness: 0.62, metalness: 0.35 };

/** Each face gets a dark seam, corner rivets and scuffs. @type {THREE.DataTexture | null} */
let plate = null;
function plateTexture() {
  if (plate) return plate;
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const edge = Math.min(x, y, size - 1 - x, size - 1 - y), cx = Math.min(x, size - 1 - x), cy = Math.min(y, size - 1 - y);
    const noise = ((x * 13 + y * 37) ^ (x * y * 3)) & 31;
    let shade = 214 + noise * 0.7;
    if (edge < 2) shade = 96; else if (edge < 4) shade = 250; // seam, then a worn bright edge
    if (Math.hypot(cx - 8, cy - 8) < 2.2) shade = 120;
    if ((x + y * 3) % 47 === 0 && x > 14 && x < 44) shade = 245;
    pixels.set([shade, shade, shade, 255], (y * size + x) * 4);
  }
  plate = new THREE.DataTexture(pixels, size, size);
  plate.colorSpace = THREE.SRGBColorSpace; plate.magFilter = THREE.LinearFilter; plate.minFilter = THREE.LinearMipmapLinearFilter;
  plate.generateMipmaps = true; plate.needsUpdate = true;
  return plate;
}

/** Collects flat-shaded pieces with their colors into one geometry. */
class Kit {
  constructor() {
    /** @type {THREE.BufferGeometry[]} */
    this.parts = [];
  }

  /** @param {THREE.BufferGeometry} source @param {number} color @param {number[]} at @param {number[]} [turn] @param {number[]} [scale] */
  add(source, color, at, turn = [0, 0, 0], scale = [1, 1, 1]) {
    const geometry = source.index ? source.toNonIndexed() : source; if (geometry !== source) source.dispose();
    geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2])), new THREE.Vector3(...scale)));
    geometry.computeVertexNormals();
    const tint = new THREE.Color(color), count = geometry.getAttribute('position').count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geometry.clearGroups();
    this.parts.push(geometry); return this;
  }

  /** @param {number[]} size @param {number[]} at @param {number} color @param {number[]} [turn] */
  box(size, at, color, turn) { return this.add(new THREE.BoxGeometry(...size), color, at, turn); }

  /** A drum or cone along Z. @param {number} front radius @param {number} back radius @param {number} length @param {number} sides @param {number[]} at @param {number} color @param {number} [flat] height over width */
  drum(front, back, length, sides, at, color, flat = 1) {
    const geometry = new THREE.CylinderGeometry(front, back, length, sides); geometry.rotateY(Math.PI / sides); geometry.rotateX(Math.PI / 2);
    return this.add(geometry, color, at, [0, 0, 0], [1, flat, 1]);
  }

  /** The same piece on both sides. @param {(side: number) => void} build */
  pair(build) { build(-1); build(1); return this; }

  /** Both wings from the right one's outline, seen from above. @param {number[][]} outline [x, z] @param {number} thick @param {number} y @param {number} color */
  wings(outline, thick, y, color) {
    return this.pair(side => {
      const points = outline.map(([x, z]) => new THREE.Vector2(x * side, z)); if (side < 0) points.reverse();
      const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: thick, bevelEnabled: false });
      geometry.rotateX(Math.PI / 2); this.add(geometry, color, [0, y + thick / 2, 0]);
    });
  }

  finish() {
    const merged = mergeGeometries(this.parts, false); for (const part of this.parts) part.dispose();
    if (!merged) throw new Error('Robot parts could not be joined');
    return merged;
  }
}

/** Per type: new shapes for named parts, plus `extra` plating and `glow` lights. `on` hangs pieces on a moving part.
 * @type {Record<EnemyType, (paint: number, light: number) => { shapes: Record<string, Kit>, extra?: Kit, glow?: Kit, on?: Record<string, { extra: Kit, glow: Kit }> }>} */
const DESIGNS = {
  // A darting wasp: slim hull, swept blades, twin thrusters, a chin gun.
  scout: (paint, light) => ({
    shapes: {
      scout_body: new Kit().drum(0.13, 0.4, 1.3, 6, [0, 0, 0.08], paint, 0.75).drum(0.43, 0.43, 0.16, 6, [0, 0, -0.4], STEEL, 0.75)
        .box([0.1, 0.14, 0.75], [0, 0.27, -0.25], STEEL, [-0.12, 0, 0]).box([0.46, 0.05, 0.24], [0, 0.35, 0.08], paint, [0.25, 0, 0])
        .drum(0.045, 0.06, 0.75, 8, [0, -0.2, 0.42], DARK).box([0.14, 0.12, 0.3], [0, -0.19, 0.1], STEEL),
      scout_wings: new Kit().wings([[0.2, 0.22], [0.5, 0.12], [1.25, -0.32], [1.25, -0.46], [0.72, -0.42], [0.2, -0.46]], 0.06, 0, paint)
        .wings([[0.5, 0.17], [1.25, -0.27], [1.25, -0.33], [0.5, 0.1]], 0.08, 0, STEEL),
    },
    extra: twin(new Kit(), (kit, side) => kit.drum(0.17, 0.13, 0.36, 8, [side * 0.24, 0, -0.62], DARK).box([0.04, 0.34, 0.3], [side * 0.26, 0.32, -0.5], paint, [0.3, 0, -side * 0.35])
      .box([0.05, 0.1, 0.4], [side * 1.22, 0, -0.34], DARK).box([0.03, 0.2, 0.34], [side * 0.28, -0.02, 0.18], STEEL, [0, -side * 0.18, 0])),
    glow: twin(new Kit(), (kit, side) => kit.drum(0.1, 0.1, 0.03, 8, [side * 0.24, 0, -0.81], AMBER).box([0.06, 0.05, 0.05], [side * 1.22, 0, -0.12], light)),
  }),
  // A gunship: intakes, canted tails, wing cannons and a visor slit.
  fighter: (paint, light) => ({
    shapes: {
      fighter_body: new Kit().drum(0.38, 0.6, 1.75, 8, [0, 0, -0.05], paint, 0.85).drum(0.2, 0.4, 0.3, 8, [0, 0, 0.95], STEEL, 0.85).drum(0.64, 0.64, 0.14, 8, [0, 0, -0.35], STEEL, 0.85)
        .box([0.24, 0.2, 1.15], [0, 0.5, -0.25], STEEL, [0.1, 0, 0]).box([0.3, 0.14, 1.1], [0, -0.5, -0.1], DARK).box([0.52, 0.18, 0.34], [0, 0.32, 0.62], DARK, [0.3, 0, 0]).drum(0.42, 0.36, 0.26, 10, [0, 0, -1.0], DARK),
      fighter_wing_0: new Kit().wings([[0.55, 0.42], [1.2, 0.02], [1.2, -0.34], [0.55, -0.55]], 0.09, 0, paint).wings([[0.55, 0.48], [1.2, 0.08], [1.2, 0], [0.55, 0.4]], 0.12, 0, STEEL),
      fighter_wing_1: twin(new Kit(), (kit, side) => kit.drum(0.06, 0.09, 1.15, 8, [side * 1.18, -0.02, 0.18], DARK).box([0.16, 0.22, 0.5], [side * 1.18, 0, -0.18], STEEL)),
    },
    extra: twin(new Kit(), (kit, side) => kit.box([0.3, 0.44, 1.05], [side * 0.66, 0, -0.2], paint).box([0.22, 0.34, 0.06], [side * 0.66, 0, 0.34], DARK).box([0.34, 0.06, 0.5], [side * 0.66, 0.24, -0.3], STEEL)
      .box([0.05, 0.55, 0.42], [side * 0.55, 0.52, -0.72], paint, [0.35, 0, -side * 0.35]).box([0.06, 0.12, 0.44], [side * 0.63, 0.74, -0.8], STEEL, [0.35, 0, -side * 0.35])),
    glow: twin(new Kit(), (kit, side) => kit.box([0.2, 0.05, 0.05], [side * 0.13, 0.33, 0.8], light, [0.3, 0, 0]).box([0.16, 0.03, 0.04], [side * 0.66, 0.08, 0.38], AMBER).box([0.16, 0.03, 0.04], [side * 0.66, -0.08, 0.38], AMBER)),
  }),
  // A fat minelayer: banded barrel hull, plated pods, a glowing bay underneath.
  bomber: (paint, light) => ({
    shapes: {
      bomber_body: new Kit().drum(0.45, 0.74, 0.42, 10, [0, 0, 0.62], paint).drum(0.74, 0.74, 0.84, 10, [0, 0, 0], paint).drum(0.74, 0.5, 0.42, 10, [0, 0, -0.62], paint)
        .drum(0.79, 0.79, 0.1, 10, [0, 0, 0.36], STEEL).drum(0.79, 0.79, 0.1, 10, [0, 0, -0.36], STEEL).drum(0.33, 0.4, 0.14, 12, [0, 0, 0.86], DARK)
        .box([0.46, 0.34, 0.8], [0, 0.82, -0.08], paint).box([0.3, 0.2, 0.5], [0, 1.02, -0.05], STEEL).box([0.62, 0.3, 0.95], [0, -0.8, 0], DARK).box([0.72, 0.1, 0.2], [0, -0.9, 0.42], STEEL),
      bomber_left_pod: pod(-1, paint), bomber_right_pod: pod(1, paint),
    },
    extra: twin(new Kit(), (kit, side) => {
      for (let i = 0; i < 4; i++) kit.box([0.1, 0.03, 0.5], [side * (0.42 + i * 0.13), 0.415, 0], i % 2 ? DARK : 0xe0c04a, [0, 0.5, 0]);
      kit.box([0.3, 0.14, 0.5], [side * 0.62, -0.32, 0], STEEL);
    }),
    glow: new Kit().drum(0.2, 0.2, 0.04, 12, [0, 0, 0.94], light).box([0.42, 0.03, 0.7], [0, -0.96, 0], AMBER).box([0.2, 0.05, 0.03], [0, 0.86, 0.33], light),
  }),
  // A flying tank: ram bow, slabbed flanks, missile cells beside the main gun.
  destroyer: (paint, light) => ({
    shapes: {},
    extra: twin(new Kit().box([1.25, 0.4, 0.42], [0, -0.02, 1.4], STEEL).box([0.9, 0.24, 0.4], [0, 0.16, 1.28], paint, [0.45, 0, 0]).box([1.3, 0.12, 1.5], [0, 0.33, -0.2], paint)
      .box([0.5, 0.3, 0.55], [0, 0.45, -0.1], paint).box([1.1, 0.16, 1.7], [0, -0.35, 0.1], DARK), (kit, side) => {
      for (let i = 0; i < 3; i++) kit.box([0.12, 0.72, 0.5], [side * 1.42, 0, -0.42 + i * 0.55], i === 1 ? STEEL : paint).box([0.34, 0.06, 0.4], [side * 1.05, 0.56, -0.42 + i * 0.55], i === 1 ? paint : STEEL);
      for (const x of [0.88, 1.16]) for (const y of [-0.16, 0.14]) kit.drum(0.115, 0.115, 0.2, 8, [side * x, y, 1.08], DARK).drum(0.05, 0.08, 0.08, 6, [side * x, y, 1.17], 0xb0462e);
      kit.box([0.08, 0.3, 1.2], [side * 0.62, 0.32, -0.3], STEEL, [0, 0, side * 0.4]);
    }),
    glow: twin(new Kit().box([0.34, 0.05, 0.03], [0, 0.5, 0.19], light), (kit, side) => {
      for (let i = 0; i < 3; i++) kit.box([0.03, 0.05, 0.3], [side * 1.485, 0.2, -0.42 + i * 0.55], light);
      kit.box([0.16, 0.05, 0.03], [side * 0.42, 0.02, 1.62], AMBER);
    }),
  }),
  // The Fabricator's guardian: an armored eye inside turning, toothed rings.
  boss: (paint, light) => ({
    shapes: {},
    extra: (() => {
      const kit = new Kit().drum(0.42, 0.5, 0.22, 12, [0, 0, 0.72], DARK).drum(0.5, 0.5, 0.08, 12, [0, 0, 0.7], STEEL);
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) kit.add(new THREE.OctahedronGeometry(0.3), z > 0 ? paint : STEEL, [x * 0.44, y * 0.44, z * 0.44], [0.6 * y, 0.6 * x, 0], [1, 1, 0.7]);
      return kit;
    })(),
    glow: new Kit().drum(0.24, 0.3, 0.06, 12, [0, 0, 0.85], 0xff4a3a),
    on: { boss_outer_ring: teeth(1.2, 16, paint, light), boss_second_ring: teeth(1.0, 12, paint, light) },
  }),
};

/** @param {Kit} kit @param {(kit: Kit, side: number) => unknown} build */
function twin(kit, build) { return kit.pair(side => { build(kit, side); }); }

/** @param {number} side @param {number} paint */
function pod(side, paint) {
  return new Kit().drum(0.36, 0.44, 0.9, 8, [side * 0.8, 0.02, 0], paint).drum(0.47, 0.47, 0.1, 8, [side * 0.8, 0.02, 0.2], STEEL).drum(0.47, 0.47, 0.1, 8, [side * 0.8, 0.02, -0.25], STEEL)
    .drum(0.2, 0.26, 0.1, 8, [side * 0.8, 0.02, 0.48], DARK).box([0.12, 0.5, 0.5], [side * 1.2, 0.02, 0], STEEL);
}

/** Armor blocks and lights round a ring lying in its own XY plane. @param {number} radius @param {number} count @param {number} paint @param {number} light */
function teeth(radius, count, paint, light) {
  const extra = new Kit(), glow = new Kit();
  for (let i = 0; i < count; i++) {
    const angle = i / count * Math.PI * 2, at = [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
    extra.box([0.3, 0.24, 0.34], at, i % 2 ? STEEL : paint, [0, 0, angle]);
    if (i % 2) glow.box([0.02, 0.14, 0.08], [at[0] * (1 - 0.155 / radius), at[1] * (1 - 0.155 / radius), 0], light, [0, 0, angle]);
  }
  return { extra, glow };
}

/** @typedef {{ shapes: Map<string, THREE.BufferGeometry>, extras: { on: string, extra: THREE.BufferGeometry, glow: THREE.BufferGeometry | null }[] }} Finished */
/** Built once per type and shared: only materials belong to one robot. @type {Map<string, Finished>} */
const finished = new Map();

/** @param {import('../../combatContracts.js').EnemyDefinition} type @returns {Finished} */
function design(type) {
  let result = finished.get(type.name);
  if (!result) {
    const { shapes, extra, glow, on = {} } = DESIGNS[type.name](PAINT[type.name], type.color);
    result = { shapes: new Map(Object.entries(shapes).map(([name, kit]) => [name, kit.finish()])), extras: [] };
    if (extra) result.extras.push({ on: '', extra: extra.finish(), glow: glow?.finish() ?? null });
    for (const [name, kits] of Object.entries(on)) result.extras.push({ on: name, extra: kits.extra.finish(), glow: kits.glow.finish() });
    finished.set(type.name, result);
  }
  return result;
}

/** Plate a freshly built robot. Call before measuring it; its measured boxes do not change.
 * @param {THREE.Group} body @param {import('../../combatContracts.js').EnemyDefinition} type */
export default function addRobotDetail(body, type) {
  const { shapes, extras } = design(type), size = type.size;
  const plating = () => new THREE.MeshStandardMaterial({ ...STANDARD, map: plateTexture(), vertexColors: true, emissive: type.color, emissiveIntensity: 0.1 });
  const shared = plating();
  // The builders' remaining solids get the same plating, in worn paint or bare metal.
  const paint = new THREE.Color(PAINT[type.name]), metal = new THREE.Color(DARK), hsl = { h: 0, s: 0, l: 0 };
  /** Faceted, with white vertex colors: these parts then share the plating's one shader program.
   * @type {Map<THREE.BufferGeometry, THREE.BufferGeometry>} */
  const faceted = new Map();
  body.traverse(child => {
    if (!(child instanceof THREE.Mesh) || shapes.has(child.name) || child.name.includes('eye')) return;
    const material = child.material;
    if (!(material instanceof THREE.MeshStandardMaterial) || material.transparent) return;
    material.color.getHSL(hsl); material.color.copy(hsl.s > 0.3 ? paint : metal.clone().lerp(material.color, 0.5));
    material.map = plateTexture(); material.roughness = STANDARD.roughness; material.metalness = STANDARD.metalness;
    material.vertexColors = true;
    let geometry = faceted.get(child.geometry);
    if (!geometry) {
      const old = /** @type {THREE.BufferGeometry} */ (child.geometry);
      geometry = old.index ? old.toNonIndexed() : old.clone(); geometry.computeVertexNormals();
      geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(1), 3));
      faceted.set(old, geometry); old.dispose();
    }
    child.geometry = geometry;
    if (hsl.s > 0.3) { material.emissive.set(type.color); material.emissiveIntensity = 0.1; }
  });
  for (const [name, shape] of shapes) {
    const mesh = body.getObjectByName(name); if (!(mesh instanceof THREE.Mesh)) continue;
    mesh.geometry.computeBoundingBox();
    // three.js measures an object's own box in preference to its geometry's.
    const box = mesh.geometry.boundingBox.clone();
    mesh.updateMatrix(); mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    mesh.geometry = shape.clone().applyMatrix4(mesh.matrix.clone().invert().multiply(new THREE.Matrix4().makeScale(size, size, size)));
    mesh.material = plating(); /** @type {any} */ (mesh).boundingBox = box;
  }
  for (const { on, extra, glow } of extras) {
    const parent = on ? body.getObjectByName(on) : body; if (!parent) continue;
    /** @type {[THREE.BufferGeometry, THREE.Material][]} */ const added = [[extra, shared]];
    if (glow) added.push([glow, new THREE.MeshBasicMaterial({ vertexColors: true })]);
    for (const [geometry, material] of added) {
      const mesh = new THREE.Mesh(geometry.clone(), material); mesh.name = 'robot_detail'; mesh.scale.setScalar(size);
      /** @type {any} */ (mesh).boundingBox = new THREE.Box3(); // Empty: adds nothing to the hit box.
      parent.add(mesh);
    }
  }
}
