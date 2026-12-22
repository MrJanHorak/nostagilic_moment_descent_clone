import * as THREE from 'three';
import { mergedGeometry } from './mergeStaticMeshes.js';

/** Each room's fixed walls and fixtures as one mesh per surface pattern, colors in the
 * vertices, with a simple diffuse material. The originals are hidden, not removed, so they
 * still collide, answer raycasts and can be shown again.
 * @param {readonly { mesh: any, rooms: readonly string[] }[]} bindings
 * @param {ReadonlySet<THREE.Material>} [animated] materials to leave alone */
export default function mergeRooms(bindings, animated = new Set()) {
  /** @type {Map<string, { room: string, root: THREE.Object3D, source: any, meshes: THREE.Mesh[] }>} */ const batches = new Map();
  for (const { mesh, rooms } of bindings) {
    const material = mesh.material, detail = mesh.parent?.name.startsWith('@detail/');
    if (rooms.length !== 1 || !(detail || mesh.name.startsWith('@solid/')) || Array.isArray(material) || material.transparent || animated.has(material)) continue;
    const lit = material instanceof THREE.MeshStandardMaterial, key = `${rooms[0]}|${lit}|${material.map?.uuid ?? ''}`;
    const root = detail ? mesh.parent.parent : mesh.parent;
    if (!root) continue;
    const batch = batches.get(key);
    if (batch) batch.meshes.push(mesh); else batches.set(key, { room: rooms[0], root, source: material, meshes: [mesh] });
  }
  /** @type {Map<string, THREE.Material>} */ const shared = new Map();
  /** @type {{ mesh: THREE.Mesh, room: string }[]} */ const merged = [];
  /** @type {THREE.Mesh[]} */ const hidden = [];
  /** @type {THREE.Material[]} */ const materials = [];
  for (const { room, root, source, meshes } of batches.values()) {
    const lit = source instanceof THREE.MeshStandardMaterial, kind = `${lit}|${source.map?.uuid ?? ''}`;
    let material = shared.get(kind);
    if (!material) {
      material = lit ? new THREE.MeshLambertMaterial({ map: source.map, vertexColors: true }) : new THREE.MeshBasicMaterial({ map: source.map, vertexColors: true });
      shared.set(kind, material); materials.push(material);
    }
    const mesh = new THREE.Mesh(mergedGeometry(root, meshes, part => {
      const from = /** @type {any} */ (part.material);
      // Metal scatters less light; keep the surface about as bright as it was.
      return from.color.clone().multiplyScalar(lit ? 1 - from.metalness * 0.8 : 1);
    }), material);
    mesh.name = `@merged/${room}`; mesh.matrixAutoUpdate = false;
    root.add(mesh); mesh.updateMatrixWorld(true);
    merged.push({ mesh, room });
    for (const part of meshes) { part.visible = false; hidden.push(part); }
  }
  return { merged, hidden, materials };
}
