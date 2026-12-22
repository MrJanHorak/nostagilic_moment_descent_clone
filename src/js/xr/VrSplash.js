import * as THREE from 'three';

/** The title card in the headset: it covers the first seconds of VR, while the graphics
 * for both eyes are prepared and frames are uneven. The mission waits, paused, behind it.
 * A trigger or A skips it. Without a page (tests, servers) it never shows. */

const FADE = 0.4, WIDTH = 1344, HEIGHT = 756;
/** Seconds of steady frames to show the card for. */
export const VR_SPLASH_SECONDS = 2.5;
/** One slow frame counts for no more than this, so a long hitch stays covered. */
const LONGEST_FRAME = 0.05;

/** The card with soft edges, so it floats in the dark instead of ending in a hard frame.
 * @param {CanvasRenderingContext2D} ctx @param {CanvasImageSource} image */
function drawCard(ctx, image) {
  ctx.drawImage(image, 0, 0, WIDTH, HEIGHT);
  ctx.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[WIDTH, 0], [0, HEIGHT]]) {
    const fade = ctx.createLinearGradient(0, 0, x, y);
    fade.addColorStop(0, 'transparent'); fade.addColorStop(0.18, '#000'); fade.addColorStop(0.82, '#000'); fade.addColorStop(1, 'transparent');
    ctx.fillStyle = fade; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  ctx.globalCompositeOperation = 'source-over';
}

export default class VrSplash {
  constructor() {
    this.left = 0;
    this.group = new THREE.Group(); this.group.name = 'vrSplash'; this.group.visible = false;
    const flat = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false };
    this.cover = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ ...flat, color: 0x0d0f12, side: THREE.BackSide }));
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8 * HEIGHT / WIDTH), new THREE.MeshBasicMaterial({ ...flat }));
    // Over everything, including the menu (30); straight ahead at a restful distance.
    this.cover.renderOrder = 40; this.card.renderOrder = 41; this.card.position.set(0, 0, -2.2); this.card.visible = false;
    this.group.add(this.cover, this.card);
  }

  /** Fetch the card ahead of time, once a headset is found. */
  prepare() {
    if (this.image || typeof globalThis.document?.createElement !== 'function' || typeof Image !== 'function') return;
    const image = this.image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = HEIGHT;
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      drawCard(ctx, image);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false;
      this.card.material.map = texture; this.card.material.needsUpdate = true; this.card.visible = true;
    };
    image.src = '/brand/title-card.webp';
  }

  get active() { return this.left > 0; }

  show() { if (this.image) { this.left = VR_SPLASH_SECONDS + FADE; this.pose(); } }

  skip() { this.left = Math.min(this.left, FADE); }

  hide() { this.left = 0; this.pose(); }

  /** @param {number} delta seconds since the last frame @returns {boolean} still covering the view */
  update(delta) {
    if (!this.active) return false;
    this.left = Math.max(0, this.left - Math.min(delta, LONGEST_FRAME)); this.pose();
    return this.active;
  }

  /** @private */
  pose() {
    this.group.visible = this.active;
    this.cover.material.opacity = this.card.material.opacity = Math.min(1, this.left / FADE);
  }
}
