/** The hangar's ships as meshes: one silhouette per hull, painted from a Look.
 * Every model is about the stock Kestrel's size and faces -Z like it. The first child
 * is always the painted body (online play recolours `model.children[0]`).
 * Emblems need a canvas; without one (the headless game) they are left out. */
import * as THREE from 'three';
import { defaultLook } from '../../core/ShipCatalog.js';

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
  const geometry = wingGeometry(right);
  model.add(mesh(geometry, material, [0, y, 0], [0, 0, 0], 'wingRight'));
  const left = mesh(geometry, material, [0, y, 0], [0, 0, 0], 'wingLeft');
  left.scale.x = -1; model.add(left);
}

/** @param {THREE.Group} model @param {Look} look @param {[number, number, number][]} positions @param {number} radius */
function engines(model, look, positions, radius) {
  const glow = new THREE.MeshStandardMaterial({ color: look.trail, emissive: look.trail, emissiveIntensity: 1.4, transparent: true, opacity: 0.9 });
  const geometry = new THREE.CylinderGeometry(radius * 0.7, radius, 0.12, 16);
  for (const position of positions) model.add(mesh(geometry, glow, position, [Math.PI / 2, 0, 0], 'engine'));
}

/** @param {Look} look */
const canopyMaterial = look => new THREE.MeshPhysicalMaterial({ color: look.canopy, transparent: true, opacity: 0.75, roughness: 0, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.1 });
const dome = () => new THREE.SphereGeometry(0.25, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);

/** @type {Record<HullId, (model: THREE.Group, look: Look, body: THREE.Material, trim: THREE.Material) => Anchors>} */
const BUILDERS = {
  kestrel(model, look, body, trim) {
    model.add(mesh(new THREE.BoxGeometry(0.6, 0.25, 1), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    const canopy = mesh(dome(), canopyMaterial(look), [0, 0.125, -0.25]); model.add(canopy);
    model.add(mesh(new THREE.ConeGeometry(0.18, 0.4, 24), trim, [0, 0, -0.7], [-Math.PI / 2, 0, 0]));
    wings(model, [[0.3, 0.02], [0.72, 0.24], [0.72, 0.42], [0.3, 0.42]], trim, -0.05);
    engines(model, look, [[0, 0, 0.56], [-0.35, 0, 0.3], [0.35, 0, 0.3]], 0.1);
    return { top: 0.125, length: 0.9, width: 0.6, wing: [0.52, -0.02, 0.3], wingSpan: 0.24 };
  },
  wasp(model, look, body, trim) {
    model.add(mesh(new THREE.BoxGeometry(0.34, 0.2, 1.05), body, [0, 0, 0.05], [0, 0, 0], 'hullBody'));
    const canopy = mesh(dome(), canopyMaterial(look), [0, 0.1, -0.15]); canopy.scale.set(0.6, 0.7, 1.4); model.add(canopy);
    model.add(mesh(new THREE.ConeGeometry(0.12, 0.55, 16), trim, [0, 0, -0.75], [-Math.PI / 2, 0, 0]));
    wings(model, [[0.17, -0.25], [0.75, 0.45], [0.7, 0.55], [0.17, 0.45]], trim, -0.03);
    const fin = mesh(wingGeometry([[0, 0.15], [0, 0.55], [0.28, 0.55]], 0.03), trim, [0, 0.1, 0], [0, 0, Math.PI / 2]); model.add(fin);
    engines(model, look, [[-0.1, 0, 0.6], [0.1, 0, 0.6]], 0.07);
    return { top: 0.1, length: 0.9, width: 0.34, wing: [0.45, -0.01, 0.35], wingSpan: 0.2 };
  },
  mule(model, look, body, trim) {
    model.add(mesh(new THREE.BoxGeometry(0.7, 0.38, 1.05), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    model.add(mesh(new THREE.BoxGeometry(0.5, 0.26, 0.25), trim, [0, -0.04, -0.62]));
    const canopy = mesh(dome(), canopyMaterial(look), [0, 0.19, -0.3]); canopy.scale.set(0.9, 0.6, 0.8); model.add(canopy);
    for (const side of [-1, 1]) {
      model.add(mesh(new THREE.BoxGeometry(0.22, 0.26, 0.9), trim, [side * 0.5, -0.04, 0.05]));
      for (const dz of [-0.05, 0.08]) model.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10), paint(HAZARD_DARK, { metal: 0.3 }), [side * 0.5, -0.04 + dz, -0.44], [Math.PI / 2, 0, 0]));
    }
    wings(model, [[0.6, 0.0], [0.82, 0.12], [0.82, 0.36], [0.6, 0.4]], trim, -0.08);
    engines(model, look, [[-0.2, 0, 0.56], [0.2, 0, 0.56]], 0.14);
    return { top: 0.19, length: 0.95, width: 0.7, wing: [0.5, 0.1, 0.05], wingSpan: 0.18 };
  },
  lancer(model, look, body, trim) {
    model.add(mesh(new THREE.CylinderGeometry(0.17, 0.15, 1.35, 16), body, [0, 0, 0.05], [Math.PI / 2, 0, 0], 'hullBody'));
    model.add(mesh(new THREE.ConeGeometry(0.17, 0.4, 16), trim, [0, 0, -0.82], [-Math.PI / 2, 0, 0]));
    const canopy = mesh(dome(), canopyMaterial(look), [0, 0.12, -0.3]); canopy.scale.set(0.6, 0.6, 1.1); model.add(canopy);
    wings(model, [[0.18, 0.45], [0.72, -0.1], [0.75, 0.05], [0.18, 0.62]], trim, -0.04);
    const barrel = new THREE.CylinderGeometry(0.03, 0.035, 0.9, 10);
    for (const side of [-1, 1]) model.add(mesh(barrel, paint(HAZARD_DARK, { metal: 0.9, rough: 0.2 }), [side * 0.62, -0.04, -0.3], [Math.PI / 2, 0, 0]));
    model.add(mesh(wingGeometry([[0, 0.3], [0, 0.72], [0.3, 0.72]], 0.03), trim, [0, 0.15, 0], [0, 0, Math.PI / 2]));
    engines(model, look, [[0, 0, 0.74]], 0.13);
    return { top: 0.2, length: 1.1, width: 0.3, wing: [0.45, -0.02, 0.28], wingSpan: 0.22 };
  },
  magpie(model, look, body, trim) {
    const hullBody = mesh(new THREE.SphereGeometry(0.5, 24, 16), body, [0, 0, 0], [0, 0, 0], 'hullBody'); hullBody.scale.set(0.62, 0.42, 1.15); model.add(hullBody);
    const canopy = mesh(dome(), canopyMaterial(look), [0, 0.13, -0.22]); canopy.scale.set(1.1, 0.8, 1.2); model.add(canopy);
    model.add(mesh(new THREE.TorusGeometry(0.48, 0.045, 10, 40), trim, [0, 0, 0.32], [0, 0, 0], 'ringWing'));
    for (const angle of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
      const strut = mesh(new THREE.BoxGeometry(0.03, 0.3, 0.05), trim, [Math.sin(angle) * 0.32, Math.cos(angle) * 0.32, 0.32], [0, 0, -angle]); model.add(strut);
    }
    engines(model, look, [[0, 0, 0.58]], 0.13);
    return { top: 0.21, length: 0.8, width: 0.5, wing: [0.3, 0.18, 0.2], wingSpan: 0.18 };
  },
  ferry(model, look, body, trim) {
    const cabin = mesh(new THREE.CapsuleGeometry(0.28, 0.42, 6, 16), body, [0, 0, 0.02], [Math.PI / 2, 0, 0], 'hullBody'); cabin.scale.set(1.15, 1, 0.85); model.add(cabin);
    const window = mesh(dome(), canopyMaterial(look), [0, 0.05, -0.36], [-Math.PI / 2.6, 0, 0]); window.scale.set(1, 0.55, 0.7); model.add(window);
    model.add(mesh(new THREE.BoxGeometry(0.34, 0.12, 0.42), trim, [0, 0.26, 0.12]));
    const pod = new THREE.CylinderGeometry(0.075, 0.09, 0.14, 14);
    const glow = new THREE.MeshStandardMaterial({ color: look.trail, emissive: look.trail, emissiveIntensity: 1.4 });
    for (const x of [-1, 1]) for (const z of [-0.22, 0.3]) {
      model.add(mesh(new THREE.BoxGeometry(0.14, 0.04, 0.06), trim, [x * 0.3, -0.08, z]));
      model.add(mesh(pod, trim, [x * 0.4, -0.12, z]));
      model.add(mesh(new THREE.CircleGeometry(0.065, 14), glow, [x * 0.4, -0.195, z], [Math.PI / 2, 0, 0], 'engine'));
    }
    engines(model, look, [[0, -0.02, 0.5]], 0.11);
    return { top: 0.24, length: 0.55, width: 0.4, wing: [0.1, 0.29, 0.12], wingSpan: 0.18 };
  },
  heron(model, look, body, trim) {
    model.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.05, 16), body, [0, 0, 0.05], [Math.PI / 2, 0, 0], 'hullBody'));
    model.add(mesh(new THREE.ConeGeometry(0.12, 0.5, 16), body, [0, 0, -0.72], [-Math.PI / 2, 0, 0]));
    const canopy = mesh(dome(), canopyMaterial(look), [0, 0.11, -0.2]); canopy.scale.set(0.48, 0.55, 1.15); model.add(canopy);
    const cannon = new THREE.CylinderGeometry(0.035, 0.04, 0.6, 10), dark = paint(HAZARD_DARK, { metal: 0.9, rough: 0.2 });
    for (const side of [-1, 1]) {
      // Gull wings: the inner panel dips to a knee, the outer panel climbs to the tip.
      model.add(mesh(new THREE.BoxGeometry(0.33, 0.03, 0.34), trim, [side * 0.27, -0.08, 0.16], [0, 0, side * -0.5]));
      model.add(mesh(new THREE.BoxGeometry(0.38, 0.03, 0.26), trim, [side * 0.58, -0.09, 0.2], [0, 0, side * 0.36]));
      model.add(mesh(cannon, dark, [side * 0.42, -0.17, -0.04], [Math.PI / 2, 0, 0]));
    }
    model.add(mesh(wingGeometry([[0, 0.2], [0, 0.6], [0.32, 0.62], [0.2, 0.4]], 0.03), trim, [0, 0.12, 0], [0, 0, Math.PI / 2]));
    engines(model, look, [[0, 0, 0.6]], 0.13);
    return { top: 0.16, length: 0.7, width: 0.22, wing: [0.58, -0.03, 0.2], wingSpan: 0.22 };
  },
  raven(model, look, body, trim) {
    const outline = /** @type {[number, number][]} */ ([[0, -0.82], [0.62, 0.42], [0.44, 0.5], [0.16, 0.38], [-0.16, 0.38], [-0.44, 0.5], [-0.62, 0.42]]);
    model.add(mesh(wingGeometry(outline, 0.09), body, [0, 0, 0], [0, 0, 0], 'hullBody'));
    const hump = mesh(new THREE.ConeGeometry(0.2, 0.62, 4), canopyMaterial(look), [0, 0.05, -0.08], [-Math.PI / 2, Math.PI / 4, 0]); hump.scale.set(1.5, 1, 0.55); model.add(hump);
    for (const side of [-1, 1]) {
      const fin = mesh(wingGeometry([[0, 0.12], [0, 0.46], [0.24, 0.48]], 0.025), trim, [side * 0.3, 0.04, 0], [0, 0, Math.PI / 2 - side * 0.35]); model.add(fin);
    }
    const glow = new THREE.MeshStandardMaterial({ color: look.trail, emissive: look.trail, emissiveIntensity: 1.6 });
    model.add(mesh(new THREE.BoxGeometry(0.3, 0.035, 0.03), glow, [0, 0, 0.39], [0, 0, 0], 'engine'));
    return { top: 0.045, length: 0.6, width: 0.34, wing: [0.36, 0.0, 0.22], wingSpan: 0.22 };
  },
  pathfinder(model, look, body, trim) {
    model.add(mesh(new THREE.BoxGeometry(0.22, 0.18, 1.0), body, [0, 0, 0.05], [0, 0, 0], 'hullBody'));
    model.add(mesh(new THREE.BoxGeometry(0.72, 0.12, 0.24), body, [0, 0, -0.56]));
    const bridge = mesh(dome(), canopyMaterial(look), [0, 0.06, -0.58]); bridge.scale.set(1.1, 0.35, 0.6); model.add(bridge);
    model.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), trim, [0.22, 0.17, -0.6]));
    for (const z of [-0.16, 0.02, 0.2]) for (const side of [-1, 1]) model.add(mesh(new THREE.BoxGeometry(0.34, 0.014, 0.11), trim, [side * 0.28, 0, z]));
    model.add(mesh(new THREE.BoxGeometry(0.42, 0.3, 0.3), trim, [0, 0.02, 0.56]));
    engines(model, look, [[-0.12, -0.04, 0.72], [0.12, -0.04, 0.72], [0, 0.1, 0.72]], 0.08);
    return { top: 0.09, length: 0.8, width: 0.22, wing: [0.22, 0.03, -0.56], wingSpan: 0.2 };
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
  const anchors = BUILDERS[id](model, finished, paint(finished.primary, { metal: 0.35, rough: 0.45 }), paint(finished.secondary, { metal: 0.35, rough: 0.5 }));
  addPattern(model, finished, anchors);
  addEmblem(model, finished, anchors);
  return model;
}
