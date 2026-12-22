import * as THREE from 'three';
import { THEME_FONT } from '../ui/Theme.js';
import { drawExploration } from '../core/ExplorationMap.js';

const WIDTH = 640, HEIGHT = 480, STRIP = 52, REFRESH_MS = 250;

/** The explored-areas map as a panel to the left of the line of sight, so the way ahead
 * stays clear. The same survey as the desktop's M key; flight goes on underneath. */
export default class VrMap {
  constructor() {
    const canvas = typeof globalThis.document?.createElement === 'function' ? globalThis.document.createElement('canvas') : null;
    if (canvas) { canvas.width = WIDTH; canvas.height = HEIGHT; }
    this.ctx = canvas?.getContext?.('2d') ?? null;
    this.texture = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (this.texture) { this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.minFilter = THREE.LinearFilter; this.texture.generateMipmaps = false; }
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52 * HEIGHT / WIDTH),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0.94, toneMapped: false, depthTest: false }));
    this.mesh.name = 'vrMap'; this.mesh.position.set(-0.5, 0.06, -0.72); this.mesh.rotation.y = 0.6; this.mesh.renderOrder = 12; this.mesh.visible = false;
    this.open = false; this.drawnAt = -Infinity;
  }

  toggle() { this.open = !this.open; this.drawnAt = -Infinity; }

  reset() { this.open = false; this.mesh.visible = false; }

  /** @param {any} game @param {boolean} show @param {number} now real ms */
  update(game, show, now) {
    this.mesh.visible = this.open && show;
    if (!this.mesh.visible || now - this.drawnAt < REFRESH_MS || !this.ctx || !this.texture) return;
    this.drawnAt = now;
    const { ctx } = this, map = game.exploration, ship = game.spaceship.group;
    drawExploration(ctx, map, ship.position, new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion),
      game.levelManager.interaction?.closedConnections ?? new Set(), WIDTH, HEIGHT - STRIP);
    ctx.fillStyle = '#0b2430'; ctx.fillRect(0, HEIGHT - STRIP, WIDTH, STRIP);
    ctx.font = `500 26px ${THEME_FONT}`; ctx.textBaseline = 'middle'; ctx.fillStyle = '#c9e6ee';
    const room = map?.current?.replaceAll('-', ' ') ?? 'Uncharted space';
    ctx.fillText(`${map?.visited.size ?? 0} / ${map?.document.rooms.length ?? 0} rooms · ${room}`, 18, HEIGHT - STRIP / 2, WIDTH - 36);
    ctx.textBaseline = 'alphabetic';
    ctx.strokeStyle = '#45798a'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, WIDTH - 4, HEIGHT - 4);
    this.texture.needsUpdate = true;
  }
}
