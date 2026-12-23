import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One geometry with only position, normal and uv, in the space of `toRoot`.
 * @param {THREE.BufferGeometry} source @param {THREE.Matrix4} matrix @param {THREE.Color | null} [color] @param {boolean} [keepColor] the vertices carry their own colors */
function bake(source, matrix, color = null, keepColor = false) {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv', ...(keepColor ? ['color'] : [])].includes(name)) geometry.deleteAttribute(name);
  const count = geometry.getAttribute('position').count;
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  if (!geometry.getAttribute('uv')) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  if (color) {
    // Vertices with their own colors are tinted, the rest painted.
    const colors = new Float32Array(count * 3), tint = color.toArray(), own = keepColor ? geometry.getAttribute('color') : null;
    for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) colors[i * 3 + c] = tint[c] * (own?.getComponent(i, c) ?? 1);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.clearGroups();
  return geometry.applyMatrix4(matrix);
}

/** Meshes that never move relative to `root`, joined into one geometry in its space.
 * The sources are left alone. Instanced meshes are expanded.
 * @param {THREE.Object3D} root @param {readonly THREE.Mesh[]} meshes
 * @param {((mesh: THREE.Mesh) => THREE.Color) | null} [colorOf] bake a vertex color per mesh */
export function mergedGeometry(root, meshes, colorOf = null) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), instance = new THREE.Matrix4();
  /** @type {THREE.BufferGeometry[]} */ const parts = [];
  for (const mesh of meshes) {
    const local = inverse.clone().multiply(mesh.matrixWorld), color = colorOf?.(mesh) ?? null, own = !Array.isArray(mesh.material) && mesh.material.vertexColors;
    if (mesh instanceof THREE.InstancedMesh) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, instance); parts.push(bake(mesh.geometry, local.clone().multiply(instance), color, own));
    } else parts.push(bake(mesh.geometry, local, color, own));
  }
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Static meshes could not be merged');
  merged.computeBoundingSphere();
  return merged;
}

/** Replace the opaque static meshes under `root` with one mesh per material. Looks the
 * same with far fewer draw calls. Emptied groups stay, so they can still hold children.
 * @param {THREE.Object3D} root @param {readonly THREE.Object3D[]} [moving] subtrees to leave alone */
export default function mergeStaticMeshes(root, moving = []) {
  /** @type {Map<THREE.Material, THREE.Mesh[]>} */ const byMaterial = new Map();
  const visit = (/** @type {THREE.Object3D} */ object) => {
    if (moving.includes(object)) return;
    if (object instanceof THREE.Mesh && !Array.isArray(object.material) && !object.material.transparent) {
      byMaterial.set(object.material, [...(byMaterial.get(object.material) ?? []), object]);
    }
    object.children.forEach(visit);
  };
  visit(root);
  /** @type {Set<THREE.BufferGeometry>} */ const replaced = new Set();
  for (const [material, meshes] of byMaterial) {
    if (meshes.length < 2 && !(meshes[0] instanceof THREE.InstancedMesh)) continue;
    const merged = new THREE.Mesh(mergedGeometry(root, meshes), material); merged.name = 'merged';
    for (const mesh of meshes) { replaced.add(mesh.geometry); mesh.removeFromParent(); if (mesh instanceof THREE.InstancedMesh) mesh.dispose(); }
    root.add(merged);
  }
  root.traverse(object => { if (object instanceof THREE.Mesh) replaced.delete(object.geometry); });
  for (const subtree of moving) subtree.traverse(object => { if (object instanceof THREE.Mesh) replaced.delete(object.geometry); });
  for (const geometry of replaced) geometry.dispose();
}
