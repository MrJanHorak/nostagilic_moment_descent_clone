import * as THREE from 'three';

/** The personal-best ghost as a faint, pulsing wireframe diamond. Presentation only:
 * it has no collider and never touches the simulation. */
export default class GhostMarker {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    const material = new THREE.MeshBasicMaterial({ color: 0x8ff3ff, wireframe: true, transparent: true, opacity: 0.55, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), material);
    this.mesh.name = 'personal-best-ghost'; this.mesh.visible = false; this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  /** @param {[number, number, number] | null} position @param {number} timeMs */
  update(position, timeMs) {
    this.mesh.visible = !!position;
    if (!position) return;
    this.mesh.position.set(position[0], position[1], position[2]);
    this.mesh.rotation.y = timeMs / 600;
    /** @type {THREE.MeshBasicMaterial} */ (this.mesh.material).opacity = 0.4 + 0.2 * Math.sin(timeMs / 250);
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose(); /** @type {THREE.Material} */ (this.mesh.material).dispose();
  }
}
