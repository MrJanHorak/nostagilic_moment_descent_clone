import * as THREE from 'three';
import { mergedGeometry } from '../utils/mergeStaticMeshes.js';

const centre = new THREE.Vector3(), probe = new THREE.Vector3();
const REACH = [[0, 0, 0], [1.6, 0, 0], [-1.6, 0, 0], [0, 1.6, 0], [0, -1.6, 0], [0, 0, 1.6], [0, 0, -1.6]].map(offset => new THREE.Vector3(...offset));

/** Cheaper drawing for standalone headsets, whose phone-class GPU draws everything
 * twice. The first Quest flight ran at 75-80 frames a second in a small mine; this leaves
 * room for bigger ones. That mine was some 270 draw calls per eye, with 184 materials
 * and a bump-mapped, physically based shader lit by two spotlights. Presentation only: collision, doors and visibility are the same.
 *
 * - Each room's fixed walls and fixtures become one mesh per surface pattern, with their
 *   colors in the vertices and a simple diffuse material.
 * - Robots, pickups, miners and logs in rooms that cannot be seen are skipped.
 * - One headlight at double strength replaces the pair.
 * - Robots lose their accent lights.
 * Everything is put back on leaving VR. */
export default class VrLowPower {
  /** @param {any} game */
  constructor(game) {
    this.game = game; this.active = false;
    /** The world that is merged now. @type {any} */ this.visibility = null;
    /** @type {any[]} */ this.bindings = [];
    /** @type {THREE.Mesh[]} */ this.hidden = [];
    /** @type {THREE.Mesh[]} */ this.merged = [];
    /** @type {THREE.Material[]} */ this.materials = [];
    /** @type {THREE.Light[]} */ this.trimmed = [];
    /** Contents skipped for this frame only. @type {THREE.Object3D[]} */ this.skipped = [];
    /** @type {{ lamp: THREE.SpotLight, x: number, intensity: number } | null} */ this.headlight = null;
  }

  /** Once per frame: follow the setting, and merge a newly loaded mine. @param {boolean} on */
  sync(on) {
    if (on !== this.active) { this.active = on; if (on) this.trimLights(); else { this.restoreWorld(); this.restoreLights(); } }
    if (this.active && this.game.levelManager?.visibility !== this.visibility) { this.restoreWorld(); this.mergeWorld(); }
  }

  trimLights() {
    for (const enemy of this.game.enemyManager?.enemies ?? []) enemy.mesh?.traverse((/** @type {THREE.Object3D} */ child) => {
      if (child instanceof THREE.Light && child.visible) { child.visible = false; this.trimmed.push(child); }
    });
    const [lamp, spare] = (this.game.shipView?.lights.children ?? []).filter((/** @type {any} */ child) => child instanceof THREE.SpotLight);
    if (!lamp || !spare) return;
    this.headlight = { lamp, x: lamp.position.x, intensity: lamp.intensity };
    lamp.position.x = lamp.target.position.x = 0; lamp.intensity *= 2;
    spare.visible = false; this.trimmed.push(spare);
  }

  restoreLights() {
    for (const light of this.trimmed) light.visible = true;
    this.trimmed = [];
    if (!this.headlight) return;
    const { lamp, x, intensity } = this.headlight;
    lamp.position.x = lamp.target.position.x = x; lamp.intensity = intensity; this.headlight = null;
  }

  mergeWorld() {
    const { levelManager } = this.game, visibility = levelManager?.visibility ?? null;
    this.visibility = visibility;
    if (!visibility) return; // Levels without rooms (training, endless) draw as before.
    // Lava and water animate their own materials.
    const animated = new Set((levelManager.environment?.surfaces ?? []).map((/** @type {any} */ surface) => surface.material));
    /** @type {Map<string, { room: string, root: THREE.Object3D, source: any, meshes: THREE.Mesh[] }>} */ const batches = new Map();
    for (const { mesh, rooms } of visibility.bindings) {
      const material = mesh.material, detail = mesh.parent?.name.startsWith('@detail/');
      if (rooms.length !== 1 || !(detail || mesh.name.startsWith('@solid/')) || Array.isArray(material) || material.transparent || animated.has(material)) continue;
      const lit = material instanceof THREE.MeshStandardMaterial, key = `${rooms[0]}|${lit}|${material.map?.uuid ?? ''}`;
      const root = detail ? mesh.parent.parent : mesh.parent;
      if (!root) continue;
      const batch = batches.get(key);
      if (batch) batch.meshes.push(mesh); else batches.set(key, { room: rooms[0], root, source: material, meshes: [mesh] });
    }
    /** @type {Map<string, THREE.Material>} */ const shared = new Map();
    const joined = new Set(), added = [];
    for (const { room, root, source, meshes } of batches.values()) {
      const lit = source instanceof THREE.MeshStandardMaterial, kind = `${lit}|${source.map?.uuid ?? ''}`;
      let material = shared.get(kind);
      if (!material) {
        material = lit ? new THREE.MeshLambertMaterial({ map: source.map, vertexColors: true }) : new THREE.MeshBasicMaterial({ map: source.map, vertexColors: true });
        shared.set(kind, material); this.materials.push(material);
      }
      const mesh = new THREE.Mesh(mergedGeometry(root, meshes, part => {
        const from = /** @type {any} */ (part.material);
        // Metal scatters less light; keep the surface about as bright as it was.
        return from.color.clone().multiplyScalar(lit ? 1 - from.metalness * 0.8 : 1);
      }), material);
      mesh.name = `@merged/${room}`; mesh.matrixAutoUpdate = false;
      root.add(mesh); mesh.updateMatrixWorld(true);
      this.merged.push(mesh); added.push({ mesh, rooms: [room] });
      for (const part of meshes) { part.visible = false; joined.add(part); this.hidden.push(part); }
    }
    this.bindings = visibility.bindings;
    visibility.bindings = [...visibility.bindings.filter((/** @type {any} */ binding) => !joined.has(binding.mesh)), ...added];
  }

  /** After room visibility is known, before the world is drawn. */
  skipUnseen() {
    const { visibility } = this;
    if (!this.active || !visibility) return;
    const { enemyManager, powerUpManager, scene } = this.game;
    for (const enemy of enemyManager?.enemies ?? []) this.skipIfUnseen(enemy.mesh);
    for (const powerup of powerUpManager?.powerups ?? []) this.skipIfUnseen(powerup.mesh);
    for (const item of scene?.getObjectByName('story-content')?.children ?? []) this.skipIfUnseen(item);
  }

  /** @param {THREE.Object3D | undefined} object */
  skipIfUnseen(object) {
    if (!object?.visible) return;
    const { navigation, visibleRooms } = this.visibility;
    object.getWorldPosition(centre);
    // Something in a doorway shows in both rooms, so look a body's width around it too.
    for (const offset of REACH) {
      const room = navigation.roomAt(probe.copy(centre).add(offset));
      if (room === null ? offset === REACH[0] : visibleRooms.has(room)) return;
    }
    object.visible = false; this.skipped.push(object);
  }

  /** End of frame: the game only ever sees its own visibility flags. */
  showSkipped() { for (const object of this.skipped) object.visible = true; this.skipped.length = 0; }

  restoreWorld() {
    if (this.visibility && this.bindings.length) this.visibility.bindings = this.bindings;
    for (const mesh of this.hidden) mesh.visible = true;
    for (const mesh of this.merged) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    for (const material of this.materials) material.dispose(); // Textures belong to the mine.
    this.visibility = null; this.bindings = []; this.hidden = []; this.merged = []; this.materials = [];
  }
}
