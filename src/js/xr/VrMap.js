import * as THREE from 'three';
import { THEME_FONT } from '../ui/Theme.js';
import { openingFrame, toWorld } from '../core/levels/document/RoomMath.js';
import { handPads, stick } from './XrControllers.js';

const WIDTH = 640, HEIGHT = 148, REFRESH_MS = 250;
/** Where the model floats and how big it is, in metres around the seated head. In flight it
 * keeps to the left, so the way ahead stays clear; to study it, it takes the middle. */
const PLACES = Object.freeze({
  flight: Object.freeze({ centre: new THREE.Vector3(-0.42, 0.03, -0.7), radius: 0.17, caption: 0.34, shade: 0.45 }),
  study: Object.freeze({ centre: new THREE.Vector3(0, 0.1, -0.8), radius: 0.3, caption: 0.54, shade: 0.8 }),
});
/** Half the thickness of a room's edge, of a doorway's frame and of a marker, metres. */
const EDGE = 0.0007, FRAME = 0.0014, MARKER = 0.008;
/** A lone small room does not fill the whole model: world units. */
const MIN_RADIUS = 14;
const TURN_RATE = 1.8, ZOOM_RATE = 1.3, MAX_TILT = Math.PI / 2, START_TILT = 0.55, EASE = 7;
/** In flight the model leans towards the pilot: seen edge-on, a flat mine would be a line. */
const LEAN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), START_TILT);
export const VR_MAP_ZOOM = Object.freeze({ min: 0.7, max: 4 });

const COLORS = Object.freeze({ room: '#3c86a0', current: '#7dffb8', open: '#8fe6ff', locked: '#ffae58', field: '#c79bff', clear: '#45ff96', reactor: '#ff6f61', ship: '#ffffff' });

/** Triangles whose corners sit at a place in the mine plus an offset in metres, so lines and
 * markers keep their thickness at every zoom. One material draws all of it. */
class Hologram {
  constructor() {
    /** @type {number[]} */ this.position = [];
    /** @type {number[]} */ this.offset = [];
    /** @type {number[]} */ this.tint = [];
    /** @type {number[]} */ this.index = [];
  }

  /** @param {readonly number[]} at @param {readonly number[]} offset @param {THREE.Color} color @param {number} alpha */
  vertex(at, offset, color, alpha) {
    this.position.push(at[0], at[1], at[2]); this.offset.push(offset[0], offset[1], offset[2]); this.tint.push(color.r, color.g, color.b, alpha);
    return this.position.length / 3 - 1;
  }

  /** @param {readonly number[]} a @param {readonly number[]} b @param {number} half @param {THREE.Color} color @param {number} alpha */
  line(a, b, half, color, alpha) {
    const along = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const side = new THREE.Vector3(Math.abs(along.y) > 0.9 ? 1 : 0, Math.abs(along.y) > 0.9 ? 0 : 1, 0).cross(along).normalize();
    const up = new THREE.Vector3().crossVectors(along, side);
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => side.clone().multiplyScalar(x * half).addScaledVector(up, y * half).toArray());
    const start = ring.map(offset => this.vertex(a, offset, color, alpha)), end = ring.map(offset => this.vertex(b, offset, color, alpha));
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.index.push(start[i], start[j], end[j], start[i], end[j], end[i]); }
  }

  /** @param {readonly number[][]} corners in order around the face @param {THREE.Color} color @param {number} alpha */
  face(corners, color, alpha) {
    const [a, b, c, d] = corners.map(corner => this.vertex(corner, [0, 0, 0], color, alpha));
    this.index.push(a, b, c, a, c, d);
  }

  /** A small eight-sided diamond. @param {readonly number[]} at @param {number} size @param {THREE.Color} color */
  marker(at, size, color) {
    const [px, nx, py, ny, pz, nz] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(axis => this.vertex(at, axis.map(value => value * size), color, 0.85));
    for (const y of [py, ny]) for (const x of [px, nx]) for (const z of [pz, nz]) this.index.push(y, x, z);
  }

  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('offset', new THREE.Float32BufferAttribute(this.offset, 3));
    geometry.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 4));
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** The ship: an arrowhead in metres, nose along -Z like the ship itself. */
function arrowGeometry() {
  const shape = new Hologram(), color = new THREE.Color(COLORS.ship), at = [0, 0, 0];
  const [nose, left, right, tail, top] = [[0, 0, -0.017], [-0.009, 0, 0.009], [0.009, 0, 0.009], [0, 0, 0.004], [0, 0.005, 0.003]].map(offset => shape.vertex(at, offset, color, 1));
  shape.index.push(nose, left, top, nose, top, right, left, tail, top, tail, right, top, nose, tail, left, nose, right, tail);
  return shape.geometry();
}

/** The corners of a doorway. @param {ReturnType<typeof openingFrame>} frame @param {readonly number[]} size */
function doorway(frame, size) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const corner = [...frame.center]; corner[frame.u] += x * size[0] / 2; corner[frame.v] += y * size[1] / 2; return corner; });
}

/** The explored mine as a glowing model you can lean around. It discloses what the desktop's
 * M key does: entered rooms, passages between them, their force fields, relays and reactors.
 *
 * In flight it turns with the ship, so ahead on the model is ahead of you, leaning in so its floor plan shows. While paused it can
 * be studied: larger, level, and turned and zoomed with the sticks. */
export default class VrMap {
  constructor() {
    this.mesh = new THREE.Group(); this.mesh.name = 'vrMap'; this.mesh.visible = false;
    this.material = new THREE.ShaderMaterial({
      uniforms: { unit: { value: 1 }, centre: { value: new THREE.Vector3() }, reach: { value: 1 } },
      vertexShader: `attribute vec3 offset; attribute vec4 tint; uniform float unit; uniform vec3 centre; varying vec4 vTint; varying vec3 vFrom;
        void main() { vec4 world = modelMatrix * vec4(position + offset * unit, 1.0); vTint = tint; vFrom = world.xyz - centre; gl_Position = projectionMatrix * viewMatrix * world; }`,
      // Zoomed in, the mine fades out at the edge of the model instead of reaching the pilot's face.
      fragmentShader: `uniform float reach; varying vec4 vTint; varying vec3 vFrom;
        void main() { float fade = 1.0 - smoothstep(reach * 1.02, reach * 1.2, length(vFrom)); if (fade <= 0.0) discard; gl_FragColor = vec4(vTint.rgb, vTint.a * fade);
        #include <colorspace_fragment>
        }`,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    /** Turned and scaled about the model's middle; the mine inside is in world units. */
    this.model = new THREE.Group(); this.mine = new THREE.Group(); this.model.add(this.mine);
    this.rooms = new THREE.Mesh(new THREE.BufferGeometry(), this.material); this.ship = new THREE.Mesh(arrowGeometry(), this.material);
    for (const part of [this.rooms, this.ship]) { part.frustumCulled = false; part.renderOrder = 12; this.mine.add(part); }
    this.ship.renderOrder = 13;
    /** Dims what is behind the model, so its colors read against bright walls. */
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x02080c, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.shade.renderOrder = 11;
    const canvas = typeof globalThis.document?.createElement === 'function' ? globalThis.document.createElement('canvas') : null;
    if (canvas) { canvas.width = WIDTH; canvas.height = HEIGHT; }
    this.ctx = canvas?.getContext?.('2d') ?? null;
    this.texture = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (this.texture) { this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.minFilter = THREE.LinearFilter; this.texture.generateMipmaps = false; }
    this.caption = new THREE.Mesh(new THREE.PlaneGeometry(1, HEIGHT / WIDTH), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, depthTest: false }));
    this.caption.renderOrder = 14; this.mesh.add(this.shade, this.model, this.caption);
    /** Shown in flight and beside the pause menu. */ this.open = false;
    /** Large, in place of the pause menu. */ this.studying = false;
    this.turn = 0; this.tilt = START_TILT; this.zoom = 1;
    /** Middle and radius of the explored mine, world units. */ this.middle = new THREE.Vector3(); this.radius = MIN_RADIUS;
    this.focus = new THREE.Vector3(); this.scale = 0; this.settled = false;
    this.key = ''; this.checkedAt = -Infinity; this.captionKey = ''; this.updatedAt = 0;
    /** @type {any} */ this.survey = null;
  }

  toggle() { this.open = !this.open; this.settled = false; this.checkedAt = -Infinity; }

  /** @param {boolean} on @param {THREE.Quaternion} [heading] the ship's, so the model starts facing the same way */
  study(on, heading) {
    this.studying = on; this.settled = false; this.checkedAt = -Infinity;
    if (!on) return;
    this.tilt = START_TILT; this.zoom = 1;
    const nose = heading ? new THREE.Vector3(0, 0, -1).applyQuaternion(heading) : new THREE.Vector3(0, 0, -1);
    this.turn = Math.hypot(nose.x, nose.z) > 0.05 ? -Math.atan2(-nose.x, -nose.z) : 0;
  }

  reset() { this.open = this.studying = false; this.mesh.visible = false; this.settled = false; }

  /** Right stick turns and tilts the model, left stick zooms. @param {readonly import('./XrControllers.js').XrHand[]} hands @param {number} delta seconds */
  steer(hands, delta) {
    const { left, right } = handPads(hands), look = stick(right), step = Math.min(delta, 0.1);
    this.turn += look.x * TURN_RATE * step;
    this.tilt = THREE.MathUtils.clamp(this.tilt + look.y * TURN_RATE * step, -MAX_TILT, MAX_TILT);
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(-stick(left).y * ZOOM_RATE * step), VR_MAP_ZOOM.min, VR_MAP_ZOOM.max);
  }

  /** @param {any} game @param {boolean} show @param {number} now real ms */
  update(game, show, now) {
    this.mesh.visible = show && (this.open || this.studying);
    if (!this.mesh.visible) { this.settled = false; return; }
    const map = game.exploration ?? null, ship = game.spaceship.group;
    if (map !== this.survey) { this.survey = map; this.key = ''; this.settled = false; this.checkedAt = -Infinity; }
    if (now - this.checkedAt >= REFRESH_MS) {
      this.checkedAt = now;
      this.build(map, game.levelManager?.interaction?.closedConnections ?? new Set());
      this.drawCaption(map);
    }
    const place = this.studying ? PLACES.study : PLACES.flight, zoom = this.studying ? this.zoom : 1;
    const ease = this.settled ? 1 - Math.exp(-Math.min(0.1, Math.max(0, now - this.updatedAt) / 1000) * EASE) : 1;
    this.updatedAt = now; this.settled = true;
    // Zooming in closes on the ship; zoomed out, the whole explored mine is in the middle.
    this.focus.lerp(this.middle.clone().lerp(ship.position, THREE.MathUtils.clamp((zoom - 1) / 1.5, 0, 1)), ease);
    this.scale += (place.radius / this.radius * zoom - this.scale) * ease;
    this.model.position.copy(place.centre); this.model.scale.setScalar(this.scale); this.mine.position.copy(this.focus).negate();
    if (this.studying) this.model.quaternion.setFromEuler(new THREE.Euler(this.tilt, this.turn, 0, 'XYZ'));
    else this.model.quaternion.copy(ship.quaternion).invert().premultiply(LEAN);
    this.ship.position.copy(ship.position); this.ship.quaternion.copy(ship.quaternion); this.ship.visible = this.rooms.visible = !!map?.visited.size;
    const { unit, centre, reach } = this.material.uniforms;
    unit.value = 1 / this.scale; centre.value.copy(place.centre); reach.value = place.radius;
    this.caption.scale.setScalar(place.caption); this.caption.position.copy(place.centre); this.caption.position.y -= place.radius + place.caption * HEIGHT / WIDTH / 2 + 0.008;
    this.shade.position.copy(place.centre).multiplyScalar(1 + place.radius / place.centre.length()); this.shade.scale.setScalar(place.radius * 1.45); this.shade.lookAt(0, 0, 0); this.shade.material.opacity = place.shade;
    this.caption.rotation.y = this.studying ? 0 : 0.5;
  }

  /** Rebuild the model when something new is known. @param {import('../core/ExplorationMap.js').default | null} map @param {ReadonlySet<string>} closed */
  build(map, closed) {
    const key = map ? JSON.stringify([[...map.visited], map.current, [...closed], [...map.completedDevices]]) : '';
    if (key === this.key) return;
    this.key = key;
    const shape = new Hologram(), tint = (/** @type {keyof typeof COLORS} */ name) => new THREE.Color(COLORS[name]);
    const bounds = new THREE.Box3(), document = map?.document;
    if (map && document) {
      for (const id of map.visited) {
        const corners = map.outlines.get(id) ?? [], here = id === map.current, color = tint(here ? 'current' : 'room');
        for (const corner of corners) bounds.expandByPoint(new THREE.Vector3(...corner));
        for (let i = 0; i < corners.length; i++) for (const bit of [1, 2, 4]) if (!(i & bit)) shape.line(corners[i], corners[i | bit], here ? EDGE * 1.6 : EDGE, color, here ? 0.95 : 0.6);
        if (corners.length === 8) for (const [a, b] of [[1, 2], [2, 4], [4, 1]]) for (const side of [0, 7 - a - b]) {
          shape.face([side, side | a, side | a | b, side | b].map(i => corners[i]), color, here ? 0.09 : 0.03);
        }
      }
      const doors = document.formatVersion === 1 ? [] : document.doors, fields = doors.filter(door => door.kind === 'force-field');
      for (const link of document.connections) {
        const a = map.navigation.rooms.get(link.a.roomId)?.room, known = [link.a.roomId, link.b.roomId].filter(id => map.visited.has(id)).length;
        const field = fields.some(door => door.connectionId === link.id), shut = closed.has(link.id);
        // A visited room shows its force field, but never an unopened way on.
        if (!a || known < (field ? 1 : 2)) continue;
        const color = tint(field ? shut ? 'field' : 'clear' : shut ? 'locked' : 'open'), corners = doorway(openingFrame(a, link.a), link.openingSize);
        corners.forEach((corner, i) => shape.line(corner, corners[(i + 1) % 4], FRAME, color, 0.9));
        if (shut) shape.face(corners, color, 0.35);
      }
      for (const device of document.formatVersion === 1 ? [] : document.devices) {
        const controlled = fields.filter(field => field.deviceId === device.id), room = map.navigation.rooms.get(device.roomId)?.room;
        if ((!controlled.length && device.kind !== 'reactor') || !room || !map.visited.has(device.roomId)) continue;
        const reactor = device.kind === 'reactor', done = reactor ? map.completedDevices.has(device.id) : !controlled.some(field => closed.has(field.connectionId));
        shape.marker(toWorld(room, device.position), reactor ? MARKER * 1.4 : MARKER, tint(done ? 'clear' : reactor ? 'reactor' : 'field'));
      }
    }
    if (!bounds.isEmpty()) { bounds.getCenter(this.middle); this.radius = Math.max(MIN_RADIUS, bounds.getSize(new THREE.Vector3()).length() / 2); }
    this.rooms.geometry.dispose(); this.rooms.geometry = shape.geometry();
  }

  /** @param {import('../core/ExplorationMap.js').default | null} map */
  drawCaption(map) {
    const { ctx, texture } = this;
    const name = map?.current?.replaceAll('-', ' ') ?? 'uncharted space';
    const title = map ? `${map.visited.size} / ${map.document.rooms.length} rooms · ${name}` : 'No map of this place';
    const key = `${title}|${this.studying}`;
    if (!ctx || !texture || key === this.captionKey) return;
    this.captionKey = key;
    ctx.clearRect(0, 0, WIDTH, HEIGHT); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(4, 12, 18, 0.82)'; ctx.fillRect(0, 0, WIDTH, this.studying ? HEIGHT : 52);
    ctx.font = `600 30px ${THEME_FONT}`; ctx.fillStyle = '#e2f6fb'; ctx.fillText(title, WIDTH / 2, 27, WIDTH - 36);
    if (this.studying) {
      ctx.font = `500 23px ${THEME_FONT}`;
      const legend = /** @type {const} */ ([['You are here', 'current'], ['Open', 'open'], ['Shut', 'locked'], ['Force field', 'field'], ['Reactor', 'reactor']]);
      let x = 18; ctx.textAlign = 'left';
      for (const [label, color] of legend) { ctx.fillStyle = COLORS[color]; ctx.fillRect(x, 66, 14, 14); ctx.fillText(label, x + 20, 74); x += 20 + (ctx.measureText(label).width || 80) + 15; }
      ctx.textAlign = 'center'; ctx.fillStyle = '#8fb6c3'; ctx.fillText('Right stick turn · Left stick zoom · B back · Y resume', WIDTH / 2, 118, WIDTH - 36);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    texture.needsUpdate = true;
  }
}
