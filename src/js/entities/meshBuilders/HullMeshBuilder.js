/** The hangar's ships as meshes: one silhouette per hull, painted from a Look.
 * HullFittings.js adds the plating and the bolted-on parts. Every model is about the stock Kestrel's size and faces -Z like it. The first child
 * is always the painted body (online play recolours `model.children[0]`).
 * Emblems need a canvas; without one (the headless game) they are left out. */
import * as THREE from 'three';
import { defaultLook } from '../../core/ShipCatalog.js';
import mergeStaticMeshes from '../../utils/mergeStaticMeshes.js';
import HullFittings, { faceted, hullPlating, hullShape } from './HullFittings.js';

/** @typedef {import('../../core/ShipCatalog.js').HullId} HullId */
/** @typedef {import('../../core/ShipCatalog.js').Look} Look */
/** Where patterns and emblems sit on each hull: top of the body, its length, and a wing spot. */
/** @typedef {{top: number, length: number, width: number, wing: [number, number, number], wingSpan: number}} Anchors */

const HAZARD_YELLOW = '#e8c547', HAZARD_DARK = '#1c1c20';

/** @param {string} color @param {{metal?: number, rough?: number}} [options] */
const paint = (color, { metal = 0.7, rough = 0.35 } = {}) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough });

/** @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {[number, number, number]} [position] @param {[number, number, number]} [rotation] @param {string} [name] */
function mesh(geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], name = '') {
  const result = new THREE.Mesh(geometry, material);
  result.position.set(...position); result.rotation.set(...rotation);
  if (name) result.name = name;
  return result;
}

/** A flat wing outline (in x/z, seen from above), extruded thin. @param {[number, number][]} points @param {number} [thickness] */
function wingGeometry(points, thickness = 0.04) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.rotateX(Math.PI / 2); // shape's y becomes z; extrusion goes down
  geometry.translate(0, thickness / 2, 0);
  return geometry;
}

/** Both wings from one outline of the right wing. @param {THREE.Group} model @param {[number, number][]} right @param {THREE.Material} material @param {number} y */
function wings(model, right, material, y) {
  model.add(mesh(wingGeometry(right), material, [0, y, 0], [0, 0, 0], 'wingRight'));
  model.add(mesh(wingGeometry(right.map(([x, z]) => /** @type {[number, number]} */ ([-x, z])).reverse()), material, [0, y, 0], [0, 0, 0], 'wingLeft'));
}

/** @param {THREE.Group} model @param {Look} look @param {HullFittings} kit @param {[number, number, number][]} positions @param {number} radius */
function engines(model, look, kit, positions, radius) {
  const glow = new THREE.MeshStandardMaterial({ color: look.trail, emissive: look.trail, emissiveIntensity: 1.4, transparent: true, opacity: 0.9 });
  const geometry = new THREE.CylinderGeometry(radius * 0.7, radius, 0.12, 16);
  for (const position of positions) { model.add(mesh(geometry, glow, position, [Math.PI / 2, 0, 0], 'engine')); kit.nozzle(position, radius); }
}

/** @param {Look} look */
const canopyMaterial = look => new THREE.MeshPhysicalMaterial({ color: look.canopy, transparent: true, opacity: 0.75, roughness: 0, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.1 });
const dome = () => new THREE.SphereGeometry(0.25, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);

/** A glass canopy and the ribs that hold it. @param {THREE.Group} model @param {Look} look @param {HullFittings} kit
 * @param {[number, number, number]} at @param {[number, number, number]} [scale] @param {[number, number, number]} [turn] */
function canopy(model, look, kit, at, scale = [1, 1, 1], turn = [0, 0, 0]) {
  const glass = mesh(dome(), canopyMaterial(look), at, turn); glass.scale.set(...scale); model.add(glass);
  kit.canopy(at, scale, turn);
}

/** @type {Record<HullId, (model: THREE.Group, look: Look, body: THREE.Material, trim: THREE.Material, kit: HullFittings) => Anchors>} */
const BUILDERS = {
  // The company workhorse: cut-corner hull, side engine pods, chin guns.
  kestrel(model, look, body, trim, kit) {
    model.add(mesh(hullShape([[-0.56, 0.2, 0.09, -0.1], [-0.4, 0.29, 0.125, -0.13], [0.34, 0.3, 0.125, -0.13], [0.5, 0.24, 0.1, -0.1]]), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    canopy(model, look, kit, [0, 0.12, -0.25], [0.8, 0.75, 1]);
    model.add(mesh(hullShape([[-0.92, 0.045, 0.02, -0.05], [-0.74, 0.13, 0.055, -0.08], [-0.54, 0.19, 0.085, -0.1]]), trim));
    wings(model, [[0.28, 0.0], [0.72, 0.22], [0.78, 0.44], [0.28, 0.44]], trim, -0.05);
    engines(model, look, kit, [[0, 0, 0.56], [-0.35, 0, 0.4], [0.35, 0, 0.4]], 0.1);
    kit.pair(side => {
      kit.drum('trim', 0.085, 0.12, 0.42, [side * 0.35, 0, 0.14], 8).drum('dark', 0.06, 0.07, 0.03, [side * 0.35, 0, -0.075], 8);
      kit.box('steel', [0.03, 0.03, 0.42], [side * 0.3, 0.1, -0.02]).box('body', [0.035, 0.12, 0.26], [side * 0.3, 0, -0.26]);
      kit.drum('dark', 0.022, 0.028, 0.34, [side * 0.12, -0.12, -0.66], 8).box('steel', [0.07, 0.06, 0.16], [side * 0.12, -0.11, -0.46]);
      kit.box('steel', [0.46, 0.05, 0.035], [side * 0.52, -0.05, 0.1], [0, side * -0.46, 0]).box('dark', [0.3, 0.05, 0.03], [side * 0.55, -0.045, 0.43]);
      kit.box('lamp', [0.05, 0.03, 0.02], [side * 0.13, 0.0, -0.685]);
    });
    kit.vent([0, 0.13, 0.36], 0.26, 0.16).box('dark', [0.3, 0.04, 0.6], [0, -0.14, 0]).box('steel', [0.012, 0.16, 0.012], [0.2, 0.2, 0.26]).lights(0.77, -0.04, 0.34);
    return { top: 0.125, length: 0.7, width: 0.4, wing: [0.56, -0.02, 0.32], wingSpan: 0.22 };
  },
  // A racer: needle nose, side intakes, one tall fin.
  wasp(model, look, body, trim, kit) {
    model.add(mesh(hullShape([[-0.52, 0.1, 0.06, -0.06], [-0.3, 0.16, 0.1, -0.09], [0.35, 0.18, 0.1, -0.11], [0.56, 0.17, 0.08, -0.08]]), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    canopy(model, look, kit, [0, 0.095, -0.15], [0.5, 0.6, 1.2]);
    model.add(mesh(hullShape([[-1.02, 0.015, 0.0, -0.03], [-0.76, 0.06, 0.035, -0.045], [-0.5, 0.1, 0.06, -0.06]]), trim));
    wings(model, [[0.15, -0.25], [0.75, 0.45], [0.7, 0.55], [0.15, 0.45]], trim, -0.03);
    model.add(mesh(wingGeometry([[0, 0.15], [0, 0.55], [0.28, 0.55]], 0.03), trim, [0, 0.1, 0], [0, 0, Math.PI / 2]));
    engines(model, look, kit, [[-0.1, 0, 0.62], [0.1, 0, 0.62]], 0.07);
    kit.pair(side => {
      kit.box('trim', [0.09, 0.13, 0.5], [side * 0.2, 0.0, 0.2]).box('dark', [0.065, 0.095, 0.02], [side * 0.2, 0.0, -0.055]).box('steel', [0.1, 0.02, 0.12], [side * 0.2, 0.07, 0.02]);
      kit.box('steel', [0.02, 0.05, 0.9], [side * 0.455, -0.03, 0.11], [0, side * 0.709, 0]).box('dark', [0.04, 0.06, 0.24], [side * 0.72, -0.03, 0.46]);
      kit.drum('dark', 0.016, 0.02, 0.36, [side * 0.12, -0.07, -0.5], 6).box('body', [0.02, 0.06, 0.3], [side * 0.17, 0.0, -0.2], [0, side * 0.1, 0]);
    });
    kit.vent([0, 0.105, 0.24], 0.14, 0.12, 2).box('steel', [0.045, 0.045, 0.16], [0, 0.375, 0.48]).box('dark', [0.14, 0.03, 0.5], [0, -0.115, 0.1]).lights(0.74, -0.03, 0.33);
    return { top: 0.1, length: 0.8, width: 0.24, wing: [0.45, -0.01, 0.35], wingSpan: 0.2 };
  },
  // A cargo tug: slab hull, missile pods, crash bars, crane rails.
  mule(model, look, body, trim, kit) {
    model.add(mesh(hullShape([[-0.52, 0.3, 0.13, -0.18], [-0.36, 0.35, 0.19, -0.2], [0.42, 0.35, 0.19, -0.2], [0.54, 0.3, 0.15, -0.16]], 0.24), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    model.add(mesh(hullShape([[-0.76, 0.2, 0.02, -0.14], [-0.66, 0.26, 0.08, -0.17], [-0.48, 0.27, 0.1, -0.18]], 0.24), trim));
    canopy(model, look, kit, [0, 0.185, -0.28], [0.85, 0.55, 0.75]);
    wings(model, [[0.58, 0.0], [0.82, 0.12], [0.82, 0.36], [0.58, 0.4]], trim, -0.08);
    engines(model, look, kit, [[-0.2, 0, 0.62], [0.2, 0, 0.62]], 0.14);
    kit.pair(side => {
      kit.add('trim', hullShape([[-0.4, 0.1, 0.1, -0.16], [-0.32, 0.115, 0.11, -0.18], [0.42, 0.115, 0.11, -0.18], [0.5, 0.08, 0.06, -0.12]], 0.3), [side * 0.5, 0, 0]);
      for (const x of [-0.045, 0.045]) for (const y of [-0.085, 0.02]) kit.drum('dark', 0.036, 0.036, 0.08, [side * 0.5 + x, y, -0.41], 8).drum('steel', 0.012, 0.026, 0.04, [side * 0.5 + x, y, -0.45], 6);
      kit.box('steel', [0.24, 0.02, 0.05], [side * 0.5, 0.115, -0.2]).box('steel', [0.24, 0.02, 0.05], [side * 0.5, 0.115, 0.3]).box('dark', [0.02, 0.1, 0.4], [side * 0.62, -0.03, 0.05]);
      kit.box('steel', [0.03, 0.045, 0.62], [side * 0.27, 0.2, 0.2]).box('body', [0.05, 0.3, 0.05], [side * 0.36, 0, -0.34]).box('steel', [0.035, 0.24, 0.035], [side * 0.17, -0.04, -0.78]);
      kit.box('lamp', [0.07, 0.04, 0.02], [side * 0.2, 0.115, -0.53]).box('dark', [0.1, 0.05, 0.3], [side * 0.25, -0.21, 0.1]);
    });
    kit.box('steel', [0.44, 0.035, 0.035], [0, 0.06, -0.78]).box('steel', [0.44, 0.035, 0.035], [0, -0.14, -0.78]).vent([0, 0.195, 0.44], 0.3, 0.1, 2).lights(0.82, -0.08, 0.24);
    return { top: 0.19, length: 0.75, width: 0.5, wing: [0.5, 0.1, 0.05], wingSpan: 0.18 };
  },
  // A rail-gun platform: banded barrel hull, swept-forward wings, two long guns.
  lancer(model, look, body, trim, kit) {
    model.add(mesh(new THREE.CylinderGeometry(0.17, 0.15, 1.35, 10), body, [0, 0, 0.05], [Math.PI / 2, 0, 0], 'hullBody'));
    model.add(mesh(new THREE.ConeGeometry(0.155, 0.4, 10), trim, [0, 0, -0.82], [-Math.PI / 2, 0, 0]));
    canopy(model, look, kit, [0, 0.11, -0.3], [0.55, 0.55, 1.05]);
    wings(model, [[0.14, 0.45], [0.72, -0.1], [0.75, 0.05], [0.14, 0.62]], trim, -0.04);
    model.add(mesh(wingGeometry([[0, 0.3], [0, 0.72], [0.3, 0.72]], 0.03), trim, [0, 0.15, 0], [0, 0, Math.PI / 2]));
    engines(model, look, kit, [[0, 0, 0.78]], 0.13);
    for (const z of [-0.615, 0.12, 0.5]) kit.drum('steel', 0.18, 0.183, 0.05, [0, 0, z], 10);
    kit.pair(side => {
      kit.drum('dark', 0.028, 0.034, 0.9, [side * 0.66, -0.04, -0.34], 8).drum('steel', 0.045, 0.045, 0.07, [side * 0.66, -0.04, -0.76], 8).drum('steel', 0.05, 0.05, 0.05, [side * 0.66, -0.04, -0.3], 8);
      kit.box('steel', [0.09, 0.09, 0.3], [side * 0.66, -0.04, 0.02]).box('dark', [0.05, 0.05, 0.12], [side * 0.66, -0.04, 0.2]);
      kit.box('trim', [0.09, 0.12, 0.5], [side * 0.18, -0.01, 0.32]).box('dark', [0.06, 0.08, 0.02], [side * 0.18, -0.01, 0.065]).box('steel', [0.02, 0.05, 0.66], [side * 0.42, -0.04, 0.17], [0, side * -0.81, 0]);
      kit.box('dark', [0.02, 0.05, 0.36], [side * 0.165, 0.03, -0.3]);
    });
    kit.box('dark', [0.09, 0.05, 0.9], [0, -0.165, 0]).box('steel', [0.05, 0.05, 0.2], [0, 0.44, 0.66]).lights(0.74, -0.04, 0.06);
    return { top: 0.2, length: 1.1, width: 0.3, wing: [0.45, -0.02, 0.28], wingSpan: 0.22 };
  },
  // A survey ship: beetle shell inside a sensor ring.
  magpie(model, look, body, trim, kit) {
    const hullBody = mesh(new THREE.SphereGeometry(0.5, 14, 9), body, [0, 0, 0], [0, 0, 0], 'hullBody'); hullBody.scale.set(0.62, 0.42, 1.15); model.add(hullBody);
    canopy(model, look, kit, [0, 0.12, -0.22], [0.95, 0.75, 1.1]);
    model.add(mesh(new THREE.TorusGeometry(0.48, 0.045, 6, 24), trim, [0, 0, 0.32], [0, 0, 0], 'ringWing'));
    for (const angle of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
      model.add(mesh(new THREE.BoxGeometry(0.04, 0.32, 0.07), trim, [Math.sin(angle) * 0.32, Math.cos(angle) * 0.32, 0.32], [0, 0, -angle]));
      kit.box('steel', [0.14, 0.11, 0.17], [Math.sin(angle) * 0.48, Math.cos(angle) * 0.48, 0.32], [0, 0, -angle]).box('dark', [0.09, 0.05, 0.19], [Math.sin(angle) * 0.51, Math.cos(angle) * 0.51, 0.32], [0, 0, -angle]);
    }
    for (let i = 0; i < 8; i++) { const angle = (i + 0.5) * Math.PI / 4 + Math.PI / 8; kit.box('dark', [0.05, 0.1, 0.12], [Math.sin(angle) * 0.48, Math.cos(angle) * 0.48, 0.32], [0, 0, -angle]); }
    engines(model, look, kit, [[0, 0, 0.6]], 0.13);
    kit.pair(side => {
      kit.box('steel', [0.05, 0.05, 0.5], [side * 0.3, 0, 0.0]).drum('dark', 0.02, 0.026, 0.3, [side * 0.22, -0.09, -0.46], 8).box('lamp', [0.05, 0.035, 0.03], [side * 0.12, 0.0, -0.545]);
      kit.box('trim', [0.12, 0.03, 0.3], [side * 0.13, 0.175, 0.22], [0.2, 0, side * -0.3]);
    });
    kit.box('dark', [0.2, 0.06, 0.5], [0, -0.2, 0]).drum('steel', 0.07, 0.09, 0.08, [0, -0.03, -0.56], 8).lights(0.535, 0, 0.32);
    return { top: 0.21, length: 0.8, width: 0.5, wing: [0.3, 0.18, 0.2], wingSpan: 0.18 };
  },
  // A crew shuttle: pressure cabin on four lift pods.
  ferry(model, look, body, trim, kit) {
    const cabin = mesh(new THREE.CapsuleGeometry(0.28, 0.42, 4, 12), body, [0, 0, 0.02], [Math.PI / 2, 0, 0], 'hullBody'); cabin.scale.set(1.15, 1, 0.85); model.add(cabin);
    canopy(model, look, kit, [0, 0.05, -0.36], [1, 0.55, 0.7], [-Math.PI / 2.6, 0, 0]);
    model.add(mesh(hullShape([[-0.22, 0.13, 0.05, -0.06], [-0.12, 0.17, 0.06, -0.06], [0.2, 0.17, 0.06, -0.06]]), trim, [0, 0.26, 0.12]));
    const glow = new THREE.MeshStandardMaterial({ color: look.trail, emissive: look.trail, emissiveIntensity: 1.4 });
    for (const x of [-1, 1]) for (const z of [-0.22, 0.3]) {
      model.add(mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), trim, [x * 0.33, -0.08, z]));
      model.add(mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.14, 10), trim, [x * 0.42, -0.12, z]));
      model.add(mesh(new THREE.CircleGeometry(0.07, 14), glow, [x * 0.42, -0.196, z], [Math.PI / 2, 0, 0], 'engine'));
      kit.add('steel', new THREE.TorusGeometry(0.09, 0.014, 4, 12), [x * 0.42, -0.18, z], [Math.PI / 2, 0, 0]).add('dark', new THREE.CylinderGeometry(0.05, 0.06, 0.03, 8), [x * 0.42, -0.04, z]);
    }
    engines(model, look, kit, [[0, -0.02, 0.56]], 0.11);
    for (const z of [-0.12, 0.22]) kit.add('steel', new THREE.TorusGeometry(0.283, 0.016, 4, 20), [0, 0, z], [0, 0, 0], [1.15, 0.85, 1]);
    kit.pair(side => {
      kit.box('trim', [0.03, 0.2, 0.2], [side * 0.32, 0.01, 0.05]).box('dark', [0.034, 0.07, 0.1], [side * 0.323, 0.05, 0.05]).box('steel', [0.05, 0.04, 0.7], [side * 0.27, -0.16, 0.04]);
      kit.box('lamp', [0.05, 0.03, 0.03], [side * 0.13, -0.09, -0.455]);
    });
    kit.vent([0, 0.325, 0.27], 0.22, 0.08, 2).box('steel', [0.012, 0.15, 0.012], [-0.1, 0.38, 0.1]).lights(0.34, 0.13, 0.05);
    return { top: 0.32, length: 0.28, width: 0.24, wing: [0.1, 0.29, 0.06], wingSpan: 0.18 };
  },
  // A gull-winged strike ship with a gun at each knee.
  heron(model, look, body, trim, kit) {
    model.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.05, 10), body, [0, 0, 0.05], [-Math.PI / 2, 0, 0], 'hullBody'));
    model.add(mesh(new THREE.ConeGeometry(0.12, 0.5, 10), body, [0, 0, -0.72], [-Math.PI / 2, 0, 0]));
    canopy(model, look, kit, [0, 0.1, -0.2], [0.45, 0.52, 1.1]);
    for (const z of [-0.47, 0.1, 0.5]) kit.drum('steel', 0.142 + z * 0.038, 0.142 + z * 0.038, 0.045, [0, 0, z], 10);
    for (const side of [-1, 1]) {
      // Gull wings: the inner panel dips to a knee, the outer panel climbs to the tip.
      model.add(mesh(new THREE.BoxGeometry(0.33, 0.035, 0.34), trim, [side * 0.27, -0.08, 0.16], [0, 0, side * -0.5]));
      model.add(mesh(new THREE.BoxGeometry(0.38, 0.03, 0.26), trim, [side * 0.58, -0.09, 0.2], [0, 0, side * 0.36]));
      kit.box('steel', [0.33, 0.045, 0.03], [side * 0.27, -0.08, 0.0], [0, 0, side * -0.5]).box('steel', [0.38, 0.04, 0.03], [side * 0.58, -0.09, 0.075], [0, 0, side * 0.36]);
      kit.box('dark', [0.3, 0.036, 0.04], [side * 0.58, -0.09, 0.325], [0, 0, side * 0.36]).box('trim', [0.09, 0.1, 0.4], [side * 0.42, -0.16, 0.16]);
      kit.drum('dark', 0.032, 0.036, 0.5, [side * 0.42, -0.17, -0.2], 8).drum('steel', 0.045, 0.045, 0.06, [side * 0.42, -0.17, -0.43], 8);
      kit.box('trim', [0.07, 0.1, 0.32], [side * 0.15, 0.02, 0.3]).box('dark', [0.05, 0.07, 0.02], [side * 0.15, 0.02, 0.135]);
    }
    model.add(mesh(wingGeometry([[0, 0.2], [0, 0.6], [0.32, 0.62], [0.2, 0.4]], 0.03), trim, [0, 0.12, 0], [0, 0, Math.PI / 2]));
    engines(model, look, kit, [[0, 0, 0.64]], 0.13);
    kit.box('dark', [0.08, 0.05, 0.7], [0, -0.15, 0.05]).box('steel', [0.045, 0.045, 0.14], [0, 0.44, 0.58]).lights(0.77, -0.02, 0.2);
    return { top: 0.16, length: 0.7, width: 0.22, wing: [0.58, -0.05, 0.2], wingSpan: 0.22 };
  },
  // A stealth wedge: faceted armor over a flat wing, canted fins.
  raven(model, look, body, trim, kit) {
    const outline = /** @type {[number, number][]} */ ([[0, -0.82], [0.62, 0.42], [0.44, 0.5], [0.16, 0.38], [-0.16, 0.38], [-0.44, 0.5], [-0.62, 0.42]]);
    model.add(mesh(wingGeometry(outline, 0.09), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    const hump = mesh(new THREE.ConeGeometry(0.2, 0.62, 4), canopyMaterial(look), [0, 0.05, -0.08], [-Math.PI / 2, Math.PI / 4, 0]); hump.scale.set(1.5, 1, 0.55); model.add(hump);
    for (const side of [-1, 1]) {
      model.add(mesh(wingGeometry([[0, 0.12], [0, 0.46], [0.24, 0.48]], 0.025), trim, [side * 0.3, 0.04, 0], [0, 0, Math.PI / 2 - side * 0.35]));
      kit.box('steel', [0.025, 0.1, 1.32], [side * 0.31, 0, -0.2], [0, side * 0.464, 0]).box('body', [0.13, 0.03, 0.44], [side * 0.21, 0.052, 0.1], [0, side * 0.3, 0]);
      kit.box('dark', [0.1, 0.03, 0.12], [side * 0.16, 0.065, 0.27]).box('dark', [0.2, 0.098, 0.03], [side * 0.5, 0, 0.445], [0, side * 0.42, 0]);
      kit.drum('dark', 0.02, 0.025, 0.34, [side * 0.16, -0.06, -0.42], 6).box('trim', [0.14, 0.03, 0.3], [side * 0.2, -0.055, 0.12]);
    }
    const glow = new THREE.MeshStandardMaterial({ color: look.trail, emissive: look.trail, emissiveIntensity: 1.6 });
    model.add(mesh(new THREE.BoxGeometry(0.3, 0.035, 0.03), glow, [0, 0, 0.4], [0, 0, 0], 'engine'));
    kit.box('dark', [0.34, 0.085, 0.05], [0, 0, 0.37]).box('steel', [0.28, 0.035, 0.12], [0, 0.055, 0.3]).box('dark', [0.02, 0.03, 0.5], [0, 0.05, -0.5]).lights(0.6, 0, 0.4);
    return { top: 0.045, length: 0.6, width: 0.34, wing: [0.4, 0.02, 0.24], wingSpan: 0.2 };
  },
  // A small freighter: bridge, cargo spine with solar panels, engine block.
  pathfinder(model, look, body, trim, kit) {
    model.add(mesh(hullShape([[-0.46, 0.09, 0.07, -0.07], [-0.4, 0.11, 0.09, -0.09], [0.56, 0.11, 0.09, -0.09]]), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    model.add(mesh(hullShape([[-0.7, 0.26, 0.03, -0.04], [-0.62, 0.36, 0.06, -0.06], [-0.44, 0.34, 0.055, -0.06]]), body));
    canopy(model, look, kit, [0, 0.05, -0.58], [0.8, 0.32, 0.5]);
    for (const z of [-0.16, 0.02, 0.2]) for (const side of [-1, 1]) {
      model.add(mesh(new THREE.BoxGeometry(0.34, 0.014, 0.12), trim, [side * 0.28, 0, z]));
      kit.box('steel', [0.36, 0.022, 0.012], [side * 0.28, 0, z - 0.06]).box('steel', [0.36, 0.022, 0.012], [side * 0.28, 0, z + 0.06]);
      for (const x of [0.2, 0.31, 0.42]) kit.box('dark', [0.01, 0.02, 0.11], [side * x, 0, z]);
      kit.box('dark', [0.05, 0.05, 0.05], [side * 0.12, 0, z]);
    }
    model.add(mesh(hullShape([[0.4, 0.16, 0.14, -0.1], [0.47, 0.21, 0.17, -0.13], [0.7, 0.2, 0.17, -0.13]], 0.24), trim));
    engines(model, look, kit, [[-0.12, -0.04, 0.76], [0.12, -0.04, 0.76], [0, 0.1, 0.76]], 0.075);
    for (const z of [-0.25, -0.07, 0.11, 0.29]) kit.box('steel', [0.24, 0.2, 0.022], [0, 0, z]);
    kit.pair(side => {
      kit.box('dark', [0.16, 0.03, 0.02], [side * 0.18, 0.0, -0.69], [0, side * -0.2, 0]).box('lamp', [0.03, 0.02, 0.02], [side * 0.29, -0.005, -0.67]).box('steel', [0.03, 0.12, 0.2], [side * 0.21, 0.02, 0.58]);
      kit.box('dark', [0.07, 0.03, 0.1], [side * 0.24, 0.065, -0.52]);
    });
    kit.box('steel', [0.01, 0.2, 0.01], [0.27, 0.15, -0.52]).add('steel', new THREE.CylinderGeometry(0.08, 0.02, 0.04, 10), [0, 0.21, 0.56], [0.5, 0, 0]).lights(0.36, 0, -0.56);
    return { top: 0.09, length: 0.75, width: 0.16, wing: [0.24, 0.03, -0.56], wingSpan: 0.18 };
  },
};

/** Thin decoration plates on top of the body and wings. @param {THREE.Group} model @param {Look} look @param {Anchors} at */
function addPattern(model, look, at) {
  const accent = paint(look.secondary, { metal: 0.5, rough: 0.4 });
  const plate = /** @param {number} w @param {number} d @param {[number, number, number]} p @param {number} [ry] @param {THREE.Material} [m] */ (w, d, p, ry = 0, m = accent) =>
    model.add(mesh(new THREE.BoxGeometry(w, 0.012, d), m, p, [0, ry, 0], 'pattern'));
  const y = at.top + 0.007;
  if (look.pattern === 'stripe') { plate(0.07, at.length, [-0.06, y, 0]); plate(0.07, at.length, [0.06, y, 0]); }
  if (look.pattern === 'split') plate(at.width / 2, at.length, [at.width / 4, y, 0]);
  if (look.pattern === 'chevrons') {
    for (let i = 0; i < 3; i++) {
      const z = -at.length * 0.3 + i * 0.14;
      for (const side of [-1, 1]) plate(0.05, Math.min(0.28, at.width * 0.6), [side * 0.07, y, z + 0.05], side * 0.8);
    }
  }
  if (look.pattern === 'hazard') {
    const yellow = paint(HAZARD_YELLOW, { metal: 0.3, rough: 0.5 }), dark = paint(HAZARD_DARK, { metal: 0.3, rough: 0.5 });
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) plate(0.06, at.wingSpan, [side * (at.wing[0] - 0.1 + i * 0.07), at.wing[1] + 0.03, at.wing[2]], 0, i % 2 ? dark : yellow);
  }
}

/** @param {string} emblem @param {string} color */
function emblemTexture(emblem, color) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const c = canvas.getContext?.('2d'); if (!c) return null;
  c.fillStyle = color; c.strokeStyle = color; c.lineWidth = 12; c.lineJoin = 'round'; c.lineCap = 'round';
  c.translate(64, 64);
  const polygon = /** @param {[number, number][]} points */ points => { c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  if (emblem === 'star') polygon(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 22 : 54, a = (i * Math.PI) / 5 - Math.PI / 2; return /** @type {[number, number]} */ ([Math.cos(a) * r, Math.sin(a) * r]); }));
  if (emblem === 'ring') { c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(0, 0, 14, 0, Math.PI * 2); c.fill(); }
  if (emblem === 'bolt') polygon([[10, -58], [-30, 6], [-2, 6], [-12, 58], [30, -8], [2, -8]]);
  if (emblem === 'wing') polygon([[-56, 20], [-10, -40], [56, -40], [30, -16], [44, -16], [16, 8], [26, 8], [0, 34]]);
  if (emblem === 'pick') { c.beginPath(); c.moveTo(-40, 48); c.lineTo(28, -20); c.stroke(); c.beginPath(); c.moveTo(-6, -50); c.quadraticCurveTo(40, -44, 50, 4); c.stroke(); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** @param {THREE.Group} model @param {Look} look @param {Anchors} at */
function addEmblem(model, look, at) {
  if (look.emblem === 'none') return;
  const light = new THREE.Color(look.secondary).getHSL({ h: 0, s: 0, l: 0 }).l < 0.5;
  const texture = emblemTexture(look.emblem, light ? '#f2f2f2' : '#151515');
  if (!texture) return;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const size = Math.max(0.2, at.wingSpan * 0.9);
  const geometry = new THREE.PlaneGeometry(size, size);
  for (const side of [-1, 1]) {
    const decal = mesh(geometry, material, [side * at.wing[0], at.wing[1] + 0.035, at.wing[2]], [-Math.PI / 2, 0, 0], 'emblem');
    model.add(decal);
  }
}

/** Build a painted ship. @param {HullId} hullId @param {Partial<Look>} [look] @returns {THREE.Group} */
export function buildHull(hullId, look = {}) {
  const id = /** @type {HullId} */ (hullId in BUILDERS ? hullId : 'kestrel');
  const finished = /** @type {Look} */ ({ ...defaultLook(id), ...look });
  const model = new THREE.Group();
  model.name = `hull-${id}`; model.userData.hullId = id;
  const body = paint(finished.primary, { metal: 0.35, rough: 0.5 }), trim = paint(finished.secondary, { metal: 0.35, rough: 0.55 }), kit = new HullFittings();
  body.map = trim.map = hullPlating();
  const anchors = BUILDERS[id](model, finished, body, trim, kit);
  for (const child of model.children) if (child instanceof THREE.Mesh && (child.material === body || child.material === trim)) {
    child.updateMatrix(); child.geometry = faceted(child.geometry, child.matrix);
  }
  kit.mount(model, body, trim);
  // One mesh per material, but the body stays first (online play recolours it) and engines apart (they flare).
  mergeStaticMeshes(model, model.children.filter((child, index) => index === 0 || child.name === 'engine'));
  addPattern(model, finished, anchors);
  addEmblem(model, finished, anchors);
  return model;
}
