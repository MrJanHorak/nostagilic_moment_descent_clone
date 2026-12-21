import * as THREE from 'three';

/** What other players see of a pilot flying in VR: a helmet above the canopy that
 * turns where that pilot looks, and a small "VR" badge over the name tag.
 * Cosmetic only; the ship still aims where its nose points. */

/** How much of the way to the latest head pose the helmet turns each frame. */
const FOLLOW = 0.25;

/** @param {THREE.Group} group the remote ship's root */
function buildMarker(group) {
  const marker = new THREE.Group(); marker.name = 'vrPilotMarker';
  const helmet = new THREE.Group(); helmet.name = 'vrHelmet';
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), new THREE.MeshStandardMaterial({ color: 0xd8dee2, roughness: 0.45, metalness: 0.2 }));
  // The headset visor faces forward (−Z), so it shows where the pilot looks.
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 0.06), new THREE.MeshStandardMaterial({ color: 0x0b1820, emissive: 0x46d8ee, emissiveIntensity: 0.9, roughness: 0.2 }));
  visor.position.set(0, 0.01, -0.11);
  helmet.add(shell, visor);
  helmet.position.set(0, 0.3, -0.15);
  marker.add(helmet);
  const canvas = typeof globalThis.document?.createElement === 'function' ? globalThis.document.createElement('canvas') : null;
  const ctx = canvas?.getContext?.('2d');
  if (canvas && ctx) {
    canvas.width = 128; canvas.height = 64;
    ctx.fillStyle = '#46d8ee'; ctx.fillRect(8, 8, 112, 48);
    ctx.fillStyle = '#04090e'; ctx.font = 'bold 36px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('VR', 64, 33);
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
    badge.name = 'vrBadge'; badge.scale.set(0.5, 0.25, 1); badge.position.set(0, 1.25, 0);
    marker.add(badge);
  }
  group.add(marker);
  return { marker, helmet };
}

/** Show or hide the VR marker on a remote ship and turn its helmet.
 * @param {{ group: THREE.Group }} ship @param {{ vr?: boolean, head?: readonly number[] | null }} state */
export function updateVrPilotMarker(ship, state) {
  let marker = /** @type {THREE.Group | undefined} */ (ship.group.getObjectByName('vrPilotMarker'));
  if (!state.vr) { if (marker) marker.visible = false; return; }
  const helmet = marker ? /** @type {THREE.Object3D} */ (marker.getObjectByName('vrHelmet')) : buildMarker(ship.group).helmet;
  marker = /** @type {THREE.Group} */ (ship.group.getObjectByName('vrPilotMarker'));
  marker.visible = true;
  if (state.head?.length === 4) helmet.quaternion.slerp(new THREE.Quaternion(state.head[0], state.head[1], state.head[2], state.head[3]), FOLLOW);
}
