import * as THREE from 'three';
import mergeStaticMeshes from '../utils/mergeStaticMeshes.js';

/** Small deterministic surface maps; repeating parts share their material/texture.
 * @param {number} color @param {boolean} [metal] */
function finish(color, metal = false) {
  const size = 128, paint = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hash = ((x * 13 + y * 37) ^ (x * y * 3)) & 31;
    const scuff = (y === 13 || y === 111) && x > 11 && x < 51;
    const shade = metal ? 217 + (y * 7 % 19) + hash / 5 : scuff ? 247 : 229 + hash / 2;
    const index = (y * size + x) * 4;
    paint.set([shade, shade, shade, 255], index);
    const textureRoughness = metal ? 155 + y % 4 * 14 : scuff ? 148 : 210 + hash;
    rough.set([textureRoughness, textureRoughness, textureRoughness, 255], index);
  }
  const map = new THREE.DataTexture(paint, size, size), roughnessMap = new THREE.DataTexture(rough, size, size);
  for (const texture of [map, roughnessMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ color, map, roughnessMap, roughness: metal ? 0.65 : 0.95, metalness: metal ? 0.7 : 0.22 });
  material.addEventListener('dispose', () => { map.dispose(); roughnessMap.dispose(); });
  return material;
}

/** Shared hard-surface cabin parts. The cabin has no collision or input authority. */
export default class CockpitInterior {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'industrialCockpit';
    const shell = finish(0x555c5c);
    const edge = finish(0x8a9290, true);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x12191c, roughness: 0.95 });
    const recess = new THREE.MeshStandardMaterial({ color: 0x071015, roughness: 0.8 });
    const amber = new THREE.MeshBasicMaterial({ color: 0xb98c42 });
    const boxGeometry = new THREE.BoxGeometry();
    const boltGeometry = new THREE.CylinderGeometry(0.016, 0.016, 0.012, 6); boltGeometry.rotateX(Math.PI / 2);
    const box = (/** @type {number[]} */ size, /** @type {number[]} */ position, /** @type {THREE.Material} */ material = shell, parent = this.group) => {
      const mesh = new THREE.Mesh(boxGeometry, material); mesh.scale.fromArray(size); mesh.position.fromArray(position); parent.add(mesh); return mesh;
    };
    const beam = (/** @type {number[]} */ a, /** @type {number[]} */ b, width = 0.08, /** @type {THREE.Material} */ material = shell) => {
      const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
      const mesh = box([width, start.distanceTo(end), width * 1.4], start.clone().add(end).multiplyScalar(0.5).toArray(), material);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize()); return mesh;
    };
    const casework = (/** @type {number[][]} */ outline, depth = 0.18, material = shell, parent = this.group) => {
      const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.025, bevelThickness: 0.018 }), material);
      parent.add(mesh); return mesh;
    };
    const bolts = (/** @type {number[][]} */ points, parent = this.group) => {
      const mesh = new THREE.InstancedMesh(boltGeometry, edge, points.length), transform = new THREE.Object3D();
      points.forEach((p, i) => { transform.position.fromArray(p); transform.updateMatrix(); mesh.setMatrixAt(i, transform.matrix); }); parent.add(mesh);
    };
    // A continuous cowl, raised central binnacle and lower apron share one silhouette.
    const cowl = casework([[-1.84, -1.36], [-1.76, -0.55], [-0.47, -0.49], [-0.35, -0.37], [0.35, -0.37], [0.47, -0.49], [1.76, -0.55], [1.84, -1.36], [0.6, -1.47], [-0.6, -1.47]], 0.34);
    cowl.position.z = -2.25;
    const apron = casework([[-1.65, -1.28], [-0.53, -1.22], [0, -1.32], [0.53, -1.22], [1.65, -1.28], [1.46, -1.62], [-1.46, -1.62]], 0.16, rubber);
    apron.position.z = -1.48;
    for (const side of [-1, 1]) {
      // Inward lower pillars define a forward trapezoid and two triangular side panes.
      const a = [side * 1.17, -0.43, -1.94], b = [side * 2.65, 1.8, -2.6], outer = [side * 1.94, -0.48, -1.79];
      beam(a, b, 0.105, rubber); beam(a, b, 0.061, edge);
      beam(outer, b, 0.07, rubber); beam(a, outer, 0.065, shell);
      beam(b, [side * 0.68, 1.45, -1.9], 0.085);
      // Very faint glass only in the side facets; the central sight line stays clear.
      const glassGeometry = new THREE.BufferGeometry();
      glassGeometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...outer], 3));
      const glass = new THREE.Mesh(glassGeometry, new THREE.MeshBasicMaterial({ color: 0xa2c9d2, transparent: true, opacity: 0.025, depthWrite: false, side: THREE.DoubleSide }));
      this.group.add(glass);
      beam([side * 1.76, -0.48, -1.93], [side * 0.48, -0.43, -1.95], 0.065, rubber);
      box([0.26, 0.55, 0.9], [side * 1.64, -1.14, -1.26], shell);
      box([0.21, 0.028, 0.62], [side * 1.64, -0.85, -1.26], rubber);
      const vent = new THREE.InstancedMesh(boxGeometry, recess, 7), transform = new THREE.Object3D();
      for (let i = 0; i < 7; i++) {
        transform.position.set(side * 1.54, -0.58 - i * 0.038, -1.62); transform.scale.set(0.18, 0.014, 0.025); transform.updateMatrix(); vent.setMatrixAt(i, transform.matrix);
      }
      this.group.add(vent);
      // Small warning chevrons and exposed sill catches, rather than luminous rails.
      for (let i = 0; i < 3; i++) {
        const stripe = box([0.055, 0.018, 0.012], [side * (1.48 + i * 0.06), -0.53, -1.59], amber); stripe.rotation.z = -0.4;
      }
      box([0.15, 0.045, 0.08], [side * 1.48, -0.39, -1.92], edge);
      // Shallow overhangs shade the instrument recesses without covering the text.
      const hood = box([1.12, 0.045, 0.36], [side * 1.02, -0.36, -1.92], shell); hood.rotation.x = -0.12;
      box([1.06, 0.012, 0.3], [side * 1.02, -0.39, -1.92], rubber);
    }
    beam([-0.68, 1.45, -1.9], [0.68, 1.45, -1.9], 0.09);

    // Unequal instrument housings sit in the cowl, with recessed glass and fasteners.
    this.mounts = [-1, 1].map(side => {
      const frame = new THREE.Group(); frame.position.set(side * 1.02, -0.78, -1.72); frame.rotation.set(-0.12, -side * 0.16, 0); this.group.add(frame);
      casework([[-0.59, -0.4], [-0.6, 0.28], [-0.5, 0.4], [0.52, 0.4], [0.6, 0.3], [0.59, -0.4]], 0.09, shell, frame);
      box([1.08, 0.71, 0.025], [0, 0, 0.101], rubber, frame);
      bolts([[-0.54, 0.31, 0.11], [0.54, 0.31, 0.11], [-0.54, -0.33, 0.11], [0.54, -0.33, 0.11]], frame);
      return frame;
    });
    this.gauge = new THREE.Group(); this.gauge.position.set(0, -0.76, -1.57); this.gauge.rotation.x = -0.12; this.group.add(this.gauge);
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.43, 0.11, 12), shell); socket.rotation.x = Math.PI / 2; this.gauge.add(socket);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.354, 0.022, 4, 48), edge); rim.position.z = 0.07; this.gauge.add(rim);
    const seal = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.012, 4, 48), rubber); seal.position.z = 0.083; this.gauge.add(seal);
    bolts([[-0.27, 0.27, 0.09], [0.27, 0.27, 0.09], [-0.27, -0.27, 0.09], [0.27, -0.27, 0.09]], this.gauge);
    this.gauge.scale.setScalar(0.82);
    this.gauge.position.y = -0.8;

    // Painted labels and tactile switch banks keep the operator's scale visible.
    const labels = document.createElement('canvas'); labels.width = 512; labels.height = 96;
    const ctx = labels.getContext('2d');
    if (!ctx) throw new Error('Cockpit label canvas unavailable');
    ctx.fillStyle = '#252c2d'; ctx.fillRect(0, 0, 512, 96);
    ctx.font = '35px monospace'; ctx.fillStyle = '#c2c2aa'; ctx.fillText('D-07 / INTERCEPTOR', 24, 40);
    ctx.font = '23px monospace'; ctx.fillStyle = '#bc934d'; ctx.fillText('CAUTION / SIX AXIS THRUST', 24, 77);
    // Light scratches confined to paint; no windshield dirt obscures the mine.
    ctx.strokeStyle = '#71776b'; ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) { const x = 7 + i * 43; ctx.beginPath(); ctx.moveTo(x, 6 + i % 3 * 41); ctx.lineTo(x + 10, 3 + i % 3 * 41); ctx.stroke(); }
    const labelTexture = new THREE.CanvasTexture(labels); labelTexture.colorSpace = THREE.SRGBColorSpace;
    const placard = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.1), new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }));
    placard.position.set(0, -0.32, -1.89); this.group.add(placard);
    const switchBank = (/** @type {number} */ side) => {
      const bank = new THREE.Group(); bank.position.set(side * 1.84, -1.03, -1.68); bank.rotation.y = -side * 0.3; this.group.add(bank);
      box([0.22, 0.34, 0.06], [0, 0, 0], rubber, bank);
      for (let i = 0; i < 3; i++) {
        box([0.065, 0.04, 0.018], [0.035, 0.105 - i * 0.1, 0.043], edge, bank);
        const toggle = box([0.018, 0.055, 0.025], [0.035, 0.12 - i * 0.1, 0.07], edge, bank); toggle.rotation.x = -0.35;
      }
    };
    switchBank(-1); switchBank(1);
    // Status lamps: headlights, ammunition, shields, comms.
    this.lampMaterials = [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ color: 0x31413a, emissive: 0x85cf9e, emissiveIntensity: 0.3, roughness: 0.4 }));
    this.lampMaterials.forEach((material, i) => box([0.055, 0.024, 0.035], [(i - 1.5) * 0.1, -0.32, -1.66], material));
    // A guarded emergency switch and two real-looking hand controls occupy the lower corners.
    box([0.13, 0.075, 0.07], [-0.4, -0.42, -1.75], recess);
    box([0.045, 0.035, 0.04], [-0.4, -0.4, -1.7], new THREE.MeshStandardMaterial({ color: 0xb14b37 }));
    for (const x of [-0.47, -0.33]) box([0.018, 0.11, 0.08], [x, -0.4, -1.69], edge);
    box([0.16, 0.018, 0.08], [-0.4, -0.34, -1.69], edge);
    this.stick = new THREE.Group(); this.stick.position.set(1.66, -1.0, -1.5); this.group.add(this.stick);
    box([0.22, 0.09, 0.23], [0, 0, 0], rubber, this.stick);
    for (let i = 0; i < 4; i++) box([0.15 - i * 0.02, 0.025, 0.13 - i * 0.01], [0, 0.065 + i * 0.025, 0], rubber, this.stick);
    box([0.05, 0.23, 0.06], [0, 0.23, 0], edge, this.stick);
    const grip = casework([[-0.04, -0.1], [-0.06, -0.06], [-0.06, 0.07], [-0.025, 0.11], [0.05, 0.08], [0.06, -0.07], [0.025, -0.1]], 0.09, rubber, this.stick);
    grip.position.set(0, 0.37, -0.045); grip.rotation.x = -0.15;
    box([0.025, 0.055, 0.015], [0, 0.36, 0.08], edge, this.stick);
    box([0.055, 0.025, 0.045], [0, 0.48, -0.02], amber, this.stick);
    this.throttle = new THREE.Group(); this.throttle.position.set(-1.66, -0.80, -1.5); this.group.add(this.throttle);
    box([0.27, 0.05, 0.38], [0, -0.1, 0], rubber, this.throttle);
    box([0.035, 0.22, 0.045], [0, 0, 0], edge, this.throttle);
    box([0.22, 0.075, 0.12], [0, 0.13, 0], rubber, this.throttle);

    // The rest of the cabin: behind the desktop camera, so only VR shows it, where the
    // pilot can look round. Same units as above; the eyes are at the origin.
    /** Lighter than the cabin, so the wings stand out against a dark mine. */
    this.wingPaint = new THREE.MeshStandardMaterial({ color: 0x9aa7ae, roughness: 0.6, metalness: 0.2 });
    this.surround = new THREE.Group(); this.surround.name = 'cabinSurround'; this.surround.visible = false; this.group.add(this.surround);
    // Lighter panels than the dash: the key light comes from behind and misses these faces.
    const liner = new THREE.MeshStandardMaterial({ color: 0x87908f, roughness: 0.9 }), glow = new THREE.MeshBasicMaterial({ color: 0x86b3b0 });
    const part = (/** @type {number[]} */ size, /** @type {number[]} */ position, /** @type {THREE.Material} */ material = liner) => box(size, position, material, this.surround);
    const rail = (/** @type {number[]} */ a, /** @type {number[]} */ b, width = 0.08, /** @type {THREE.Material} */ material = shell) => { const mesh = beam(a, b, width, material); this.surround.add(mesh); return mesh; };
    part([4.1, 0.08, 4.1], [0, -3.2, -0.45], rubber); // floor
    for (let i = 0; i < 6; i++) part([1.5, 0.025, 0.05], [0, -3.15, -1.9 + i * 0.35], edge); // tread strips
    part([4.1, 1.95, 0.08], [0, -2.25, -2.42]); // footwell bulkhead under the dash
    for (const side of [-1, 1]) {
      part([0.1, 2.75, 4.05], [side * 2.02, -1.84, -0.42]); // hull side, floor to sill
      part([0.2, 0.1, 3.5], [side * 1.96, -0.47, -0.15], edge); // canopy sill
      part([0.05, 0.05, 3.3], [side * 1.86, -0.62, -0.15], amber);
      part([0.03, 0.03, 2.6], [side * 1.94, -0.75, 0.05], glow);
      // Console carrying on from the forward one, with a switch deck.
      part([0.52, 1.7, 2.2], [side * 1.72, -2.05, 0.3]);
      part([0.42, 0.03, 2.05], [side * 1.7, -1.185, 0.3], rubber);
      for (let i = 0; i < 5; i++) { part([0.07, 0.05, 0.07], [side * 1.62, -1.15, -0.5 + i * 0.16], edge); part([0.07, 0.03, 0.07], [side * 1.78, -1.155, -0.5 + i * 0.16], i % 2 ? amber : recess); }
      for (let i = 0; i < 4; i++) part([0.02, 0.9, 0.06], [side * 1.955, -1.15, -0.7 + i * 0.62], edge); // hull ribs
      // Canopy frame: a roof rail and two hoops, open between them so the mine stays in view.
      rail([side * 0.68, 1.45, -1.9], [side * 0.72, 1.62, 1.45], 0.085);
      for (const z of [-0.35, 1.45]) { rail([side * 1.96, -0.45, z], [side * 1.55, 0.95, z], 0.09); rail([side * 1.55, 0.95, z], [side * 0.72, 1.6, z], 0.09); }
      // A real wing, seen over the sill: about 2.5 m from the seat to the tip, swept back and
      // rising toward the tip so its top faces the pilot, with an engine housing at the root and a cannon beneath.
      const wing = new THREE.Group(); wing.position.set(side * 2.05, -0.95, 0); wing.rotation.z = side * 0.13; this.surround.add(wing);
      const skin = this.wingPaint;
      const slab = (/** @type {number[][]} */ outline, /** @type {number} */ thick, /** @type {number} */ y, /** @type {THREE.Material} */ material) => {
        const points = outline.map(([x, z]) => new THREE.Vector2(x * side, z)); if (side < 0) points.reverse();
        const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: thick, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.03, bevelThickness: 0.03 }), material);
        mesh.rotation.x = Math.PI / 2; mesh.position.y = y + thick; wing.add(mesh);
      };
      slab([[0, -1.5], [0.9, -1.25], [4.7, 0.55], [4.7, 1.55], [0, 1.9]], 0.16, -0.12, skin);
      slab([[0.9, -1.33], [4.72, 0.48], [4.72, 0.66], [0.9, -1.1]], 0.2, -0.14, edge); // leading edge
      slab([[1.1, 0.95], [4.4, 1.2], [4.4, 1.42], [1.1, 1.55]], 0.03, 0.08, liner); // flap
      slab([[1.7, -0.45], [2.7, 0.03], [2.7, 0.75], [1.7, 0.6]], 0.03, 0.08, shell); // panel
      for (const x of [1.4, 3.1]) box([0.03, 0.02, 1.7], [side * x, 0.1, 0.45 + (x - 1.4) * 0.22], recess, wing);
      for (let i = 0; i < 4; i++) box([0.16, 0.02, 0.34], [side * (3.35 + i * 0.3), 0.105, 0.28 + i * 0.14], i % 2 ? recess : amber, wing).rotation.y = -side * 0.5;
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 2.6, 14), skin); nacelle.rotation.x = Math.PI / 2; nacelle.position.set(side * 0.62, 0.05, 0.55); wing.add(nacelle);
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.43, 0.3, 14), edge); intake.rotation.x = -Math.PI / 2; intake.position.set(side * 0.62, 0.05, -0.85); wing.add(intake);
      const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), recess); mouth.rotation.y = Math.PI; mouth.position.set(side * 0.62, 0.05, -1.01); wing.add(mouth);
      box([0.2, 0.3, 1.2], [side * 2.6, -0.25, 0.1], edge, wing); box([0.17, 0.17, 2.3], [side * 2.6, -0.4, -0.55], shell, wing); box([0.1, 0.1, 0.9], [side * 2.6, -0.4, -2.0], recess, wing);
      const winglet = box([0.07, 0.75, 1.0], [side * 4.7, 0.3, 1.05], skin, wing); winglet.rotation.z = -side * 0.2;
      // Red to port, green to starboard, as on any ship.
      box([0.1, 0.1, 0.22], [side * 4.74, 0.02, 0.5], new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff4b3e : 0x4dff86 }), wing);
      part([0.3, 0.09, 0.42], [side * 0.42, -2.95, -2.05], edge).rotation.x = 0.6; // pedals
    }
    for (const z of [-0.35, 1.45]) rail([-0.72, 1.6, z], [0.72, 1.6, z], 0.09);
    // Rear bulkhead, tapering with the canopy, with an access hatch.
    const rear = casework([[-2.05, -3.2], [-2.05, -0.45], [-1.6, 0.95], [-0.74, 1.62], [0.74, 1.62], [1.6, 0.95], [2.05, -0.45], [2.05, -3.2]], 0.1, liner, this.surround); rear.position.z = 1.55;
    part([1.7, 1.15, 0.05], [0, 0.55, 1.52], rubber); part([1.5, 0.95, 0.05], [0, 0.55, 1.49]); part([0.5, 0.06, 0.06], [0, 0.2, 1.45], amber);
    for (const side of [-1, 1]) { part([0.32, 1.5, 0.22], [side * 1.45, -0.9, 1.42], recess); part([0.24, 0.05, 0.05], [side * 1.45, -0.35, 1.3], edge); }
    part([0.9, 0.04, 0.03], [0, 1.3, 1.48], glow);
    // Seat and headrest, behind and below the pilot's head.
    part([0.78, 0.5, 0.2], [0, -0.12, 0.98], rubber); part([1.35, 1.85, 0.26], [0, -1.35, 1.02], rubber).rotation.x = 0.08;
    part([1.35, 0.26, 1.5], [0, -2.32, 0.2], rubber); part([1.1, 0.75, 1.1], [0, -2.82, 0.3], recess);
    for (const side of [-1, 1]) { part([0.16, 1.7, 0.36], [side * 0.72, -1.4, 0.95]); part([0.16, 0.2, 1.45], [side * 0.74, -2.16, 0.2]); part([0.1, 1.3, 0.02], [side * 0.3, -1.1, 0.86], amber); }

    // The pilot, seen when looking down. A seated body in the same units (1 = 0.36 m): the
    // eyes are at the origin, shoulders below and behind them, hands on the controls.
    const suit = new THREE.MeshStandardMaterial({ color: 0x77805c, roughness: 0.95 }), glove = new THREE.MeshStandardMaterial({ color: 0x343c40, roughness: 0.9 });
    const limb = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ from, /** @type {number} */ to, material = suit, parent = this.surround) => {
      const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(to, from, start.distanceTo(end), 16, 1), material);
      mesh.position.copy(start).add(end).multiplyScalar(0.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize()); parent.add(mesh);
    };
    const joint = (/** @type {number[]} */ at, /** @type {number[]} */ size, material = suit, parent = this.surround) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), material); mesh.position.fromArray(at); mesh.scale.fromArray(size); parent.add(mesh);
    };
    joint([0, -1.12, 0.52], [0.56, 0.62, 0.33]); joint([0, -1.75, 0.5], [0.46, 0.5, 0.31]); // chest, belly
    joint([0, -0.62, 0.6], [0.24, 0.1, 0.22], glove); // collar
    part([0.86, 0.09, 0.05], [0, -1.86, 0.18], rubber); part([0.17, 0.15, 0.07], [0, -1.86, 0.15], edge); // lap belt
    for (const side of [-1, 1]) {
      const strap = rail([side * 0.27, -0.72, 0.3], [side * 0.1, -1.82, 0.17], 0.075, amber); strap.scale.z = 0.03;
      const shoulder = [side * 0.6, -0.86, 0.52], elbow = [side * 1.2, -1.32, -0.35], wrist = [side * 1.6, side > 0 ? -0.72 : -0.76, -1.3];
      joint(shoulder, [0.22, 0.22, 0.22]); limb(shoulder, elbow, 0.2, 0.155); joint(elbow, [0.16, 0.16, 0.16]); limb(elbow, wrist, 0.155, 0.105);
      const hip = [side * 0.27, -1.98, 0.45], knee = [side * 0.38, -1.84, -0.78], ankle = [side * 0.42, -2.82, -1.62];
      joint(hip, [0.28, 0.26, 0.28]); limb(hip, knee, 0.27, 0.2); joint(knee, [0.21, 0.21, 0.21]); limb(knee, ankle, 0.2, 0.14);
      // Straps, cuffs and a sleeve stripe, so it reads as a flight suit.
      const band = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ at, /** @type {number} */ width, /** @type {number} */ radius, /** @type {THREE.Material} */ material) => {
        const along = (/** @type {number} */ t) => a.map((value, i) => value + (b[i] - value) * t); limb(along(at), along(at + width), radius, radius, /** @type {any} */ (material));
      };
      band(shoulder, elbow, 0.45, 0.08, 0.19, amber); band(elbow, wrist, 0.3, 0.05, 0.15, rubber); band(elbow, wrist, 0.86, 0.12, 0.125, glove);
      band(hip, knee, 0.5, 0.07, 0.25, rubber); band(hip, knee, 0.72, 0.05, 0.235, rubber);
      part([0.24, 0.2, 0.05], [side * 0.38, -1.8, -0.98], rubber).rotation.x = -0.5; // knee pad
      limb([side * 0.41, -2.55, -1.4], ankle, 0.18, 0.17, glove); part([0.24, 0.17, 0.52], [side * 0.42, -2.87, -1.83], glove).rotation.x = 0.35; // boot
    }
    // Gloves belong to the stick and throttle, so they move with them.
    this.hands = [this.stick, this.throttle].map((control, right) => {
      const hand = new THREE.Group(); hand.visible = false; control.add(hand);
      const y = right ? 0.13 : 0.35, inward = right ? 1 : -1; // thumb side: toward the pilot's centre
      limb([0, y - 0.05, 0.24], [0, y, 0.1], 0.115, 0.1, glove, hand); // cuff
      joint([0, y, 0.07], [0.1, 0.09, 0.11], glove, hand); // palm
      for (let i = 0; i < 4; i++) {
        // Round the upright grip, or over the throttle bar.
        const at = right ? [-0.075 + i * 0.05, y + 0.045, -0.04] : [0.02, y + 0.07 - i * 0.045, -0.06];
        joint(at, right ? [0.026, 0.035, 0.09] : [0.085, 0.024, 0.045], glove, hand);
      }
      joint([inward * 0.09, y + 0.05, 0.0], [0.03, 0.035, 0.08], glove, hand);
      return hand;
    });

    // One mesh per material and moving part: the same picture in far fewer draw calls.
    const mounts = [this.stick, this.throttle, this.surround];
    mergeStaticMeshes(this.group, mounts);
    for (const mount of mounts) mergeStaticMeshes(mount, this.hands);
    for (const hand of this.hands) mergeStaticMeshes(hand);
    /** @type {Map<THREE.Material, THREE.Material>} */ this.simple = new Map();
  }

  /** Show what only a headset can see: the rest of the cabin and the pilot. @param {boolean} on */
  showSurround(on) { this.surround.visible = on; for (const hand of this.hands) hand.visible = on; }

  /** Simple diffuse materials for standalone headsets; the originals come back after.
   * @param {boolean} on */
  setLowPower(on) {
    this.group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const original = object.userData.fullMaterial ?? object.material;
      if (!on) { object.material = original; return; }
      if (!(original instanceof THREE.MeshStandardMaterial) || this.lampMaterials.includes(original)) return;
      let simple = this.simple.get(original);
      if (!simple) { simple = new THREE.MeshLambertMaterial({ color: original.color.clone().multiplyScalar(1 - original.metalness * 0.6), map: original.map }); this.simple.set(original, simple); }
      object.userData.fullMaterial = original; object.material = simple;
    });
  }
}
