import * as THREE from 'three';
import { POSTERS, POSTER_IDS, billboardWall, billboardsOf } from '../core/levels/document/Billboard.js';
import EnemyFactory, { AUTHORED_ROBOT_SCALE } from '../entities/EnemyFactory.js';
import { enemyTypes } from '../entities/EnemyTypes.js';
import UserSettings from '../core/UserSettings.js';
import { toLocal, toWorld } from '../core/levels/document/RoomMath.js';
import disposeObject from '../utils/disposeObject.js';
import mergeRooms from '../utils/mergeRooms.js';
import mergeStaticMeshes from '../utils/mergeStaticMeshes.js';
import VrMenu, { nextWorldSize } from '../xr/VrMenu.js';
import { XR_BUTTONS, XrButtonTracker, XrMenuStick, handPads, pressed, readXrFlight, stick } from '../xr/XrControllers.js';
import { VR_WORLD_SCALES } from '../xr/worldScale.js';
import { wrapText } from '../xr/wrapText.js';
import { roomShapes, shapeOf } from './RoomShape.js';
import { faceLabel, placementPosition } from './EditorPicking.js';
import { createDocument } from './EditorDocument.js';
import { DOORS, PLACEABLE, SIZE_STEPS, billboardSizes, build, closeDoorway, doorKind, doorwayAt, itemName, plainProblem, previewBuild, roomName, setDoorKind, stepSize, wallOptions, wallTitle } from './QuickBuild.js';
import { STARTER_WORLDS, worldSummary } from './StarterWorlds.js';
import { FINISH_NAMES, wallColor } from './PaintPanel.js';
import { patternRef, patternsOf } from '../core/levels/document/CustomPattern.js';
import { SURFACE_PATTERNS } from '../core/levels/document/LevelContent.js';

export { PLACEABLE, itemName };

/** Level building in a headset: float through the open mine at full size. The trigger acts on
 * what you point at: a wall opens a menu of hallways, rooms and doors, an item is carried.
 * A places robots and items. Every change goes through the designer's own model, so the
 * rules, undo steps and draft saving are the same as on the page.
 *
 * You always stay upright and turn in steps, and nothing moves unless you do. */

/** @typedef {import('./EditorPicking.js').PlacementKind} PlacementKind */
/** @typedef {import('../contracts.js').EnemyType} EnemyType */
/** @typedef {import('./EditorDocument.js').LevelDocument} LevelDocument */
/** @typedef {{ model: () => import('./EditorDocument.js').default, run: (action: () => void) => string,
 *   history: (kind: 'undo' | 'redo') => string, save: () => string, fly: () => string, open: (document: unknown) => string }} BuilderEdit `run` and `open` return the problem, or '' */
/** @typedef {'' | 'main' | 'add' | 'item' | 'wall' | 'door' | 'paint' | 'poster' | 'room' | 'worlds'} Page */
/** @typedef {{ id: string, distance: number, roomId: string, offset: THREE.Vector3, first: string, key: string, world: number[], error: string }} Carried
 * `offset` is from the ray to the item when it was picked up; `first` is the spot it started in. */

/** Metres per second at full stick, and how much faster with the stick held in. */
const FLY_SPEED = 6, FAST = 3;
const TURN_STEP = Math.PI / 6;
/** The ray ends here in open space, so things can be placed in mid-air. World units. */
const REACH = 16;
const MIN_CARRY = 1.5, MAX_CARRY = 60;
const NEAR = 0.05, FAR = 3000;

const capital = (/** @type {string} */ text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The room that holds a world point, the current one first where two touch.
 * @param {LevelDocument} document @param {number[]} world @param {string} [current] */
export function roomAt(document, world, current = '') {
  const inside = document.rooms.filter(room => toLocal(/** @type {any} */ (room), world).every((value, axis) => Math.abs(value) <= room.size[axis] / 2));
  return inside.find(room => room.id === current) ?? inside[0] ?? null;
}

/** The item a hand means: the closest to the ray, allowing for an unsteady hand, and not behind a wall.
 * @param {THREE.Ray} ray @param {readonly { id: string, position: THREE.Vector3, reach?: number }[]} items `reach` is how far a big one can be missed by @param {number} wall distance to the first wall */
export function aimedItem(ray, items, wall) {
  let best = null, bestMiss = Infinity;
  const to = new THREE.Vector3();
  for (const item of items) {
    const along = to.copy(item.position).sub(ray.origin).dot(ray.direction);
    if (along < 0 || along > wall + 1) continue;
    const miss = ray.distanceToPoint(item.position) / Math.max(item.reach ?? 0, 0.8 + along * 0.04);
    if (miss < 1 && miss < bestMiss) { best = { id: item.id, distance: Math.max(along, MIN_CARRY) }; bestMiss = miss; }
  }
  return best;
}

/** Where a carried item would settle: on the grid, inside the walls of the room it is held in.
 * @param {import('./EditorDocument.js').default} model @param {string} id @param {number[]} world @param {string} roomId the last room it was in */
export function carryTarget(model, id, world, roomId) {
  const content = /** @type {any} */ (model.content(id));
  const room = roomAt(model.document, world, roomId) ?? model.room(roomId);
  if (content.kind === 'billboard') return { roomId: room.id, world }; // It finds the nearest wall by itself.
  const exit = model.document.entities.find(entity => entity.kind === 'exit');
  const kind = content.kind === 'pickup' ? content.type : content.kind;
  const local = placementPosition(/** @type {any} */ (room), toLocal(/** @type {any} */ (room), world), kind, content.type, exit?.kind === 'exit' ? exit.radius : 1.5);
  return { roomId: room.id, world: toWorld(/** @type {any} */ (room), local) };
}

/** A small canvas sign. */
class Sign {
  /** @param {number} width metres @param {number} pixels wide @param {number} rows pixels high */
  constructor(width, pixels, rows) {
    this.canvas = document.createElement('canvas'); this.canvas.width = pixels; this.canvas.height = rows;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter; this.texture.generateMipmaps = false;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * rows / pixels),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, depthTest: false }));
    this.mesh.renderOrder = 25; this.key = '';
  }

  /** @param {string} title @param {string} color @param {readonly string[]} [lines] each wrapped to fit */
  write(title, color, lines = []) {
    const { ctx, canvas } = this, key = JSON.stringify([title, color, lines]);
    if (!ctx || key === this.key) return;
    this.key = key;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(4, 12, 18, 0.88)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    ctx.textBaseline = 'top'; ctx.fillStyle = color; ctx.font = 'bold 40px system-ui, sans-serif';
    let y = 20;
    for (const line of wrapText(ctx, title, canvas.width - 48, lines.length ? 3 : 1)) { ctx.fillText(line, 24, y); y += 46; }
    ctx.fillStyle = '#c9e6ee'; ctx.font = '31px system-ui, sans-serif'; y += 8;
    for (const text of lines) for (const line of wrapText(ctx, text, canvas.width - 48, 2)) { ctx.fillText(line, 24, y); y += 40; }
    this.texture.needsUpdate = true;
  }

  dispose() { this.texture.dispose(); disposeObject(this.mesh); }
}

const HELP = ['Trigger on a wall: hallway, room, door', 'Trigger on an item (hold): carry it', 'A: place a robot or item here', 'B: undo · X: redo · Y: menu', 'Left stick: fly · hold in: faster'];
const CARRY_HELP = ['Let go: place it here', 'Right stick ↑ ↓: push away, pull closer', 'B: put it back'];

export default class VrBuilder {
  /** @param {import('./EditorViewport.js').default} viewport @param {BuilderEdit} edit */
  constructor(viewport, edit) {
    this.viewport = viewport; this.edit = edit;
    /** @type {any} */ this.session = null;
    this.settings = new UserSettings();
    this.buttons = new XrButtonTracker(); this.menuStick = new XrMenuStick();
    /** The hand poses. @type {THREE.Object3D | null} */ this.pointer = null;
    /** @type {THREE.Object3D | null} */ this.wrist = null;
    /** @type {Carried | null} */ this.carried = null;
    /** What the right hand points at. @type {{ id: string, distance: number } | null} */ this.aim = null;
    /** Where the ray ends. */ this.tip = new THREE.Vector3();
    /** The wall the right hand points at, when no item is nearer. @type {{ roomId: string, face: import('../levelDocument.js').Face, point: number[], connectionId: string } | null} */ this.wall = null;
    /** @type {Page} */ this.page = '';
    /** What an open menu acts on. @type {{ id: string, point: number[], wall?: { roomId: string, face: import('../levelDocument.js').Face, point: number[], connectionId: string } | null }} */ this.subject = { id: '', point: [0, 0, 0] };
    /** The starter world waiting for a second press. */ this.confirming = '';
    this.status = ''; this.turned = false; this.lastAt = 0;
    /** The drawn level that has been dressed for VR. @type {THREE.Group | null} */ this.dressed = null;
    /** Robot models by item. @type {Map<string, THREE.Object3D>} */ this.robots = new Map();
    /** One model per robot type, shared. @type {Map<string, THREE.Object3D>} */ this.models = new Map();
  }

  get scale() { return VR_WORLD_SCALES[/** @type {keyof typeof VR_WORLD_SCALES} */ (this.settings.values.vrWorldSize)] ?? VR_WORLD_SCALES.large; }

  /** @param {any} [nav] */
  async supported(nav = globalThis.navigator) {
    try { return !!(await nav?.xr?.isSessionSupported?.('immersive-vr')); } catch { return false; }
  }

  async enter() {
    const xr = /** @type {any} */ (globalThis.navigator).xr, { renderer } = this.viewport;
    if (!xr || this.session) return;
    const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local'] });
    try {
      renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
      this.start(session);
      await renderer.xr.setSession(session);
      // Added after three.js's own listener: the page can only redraw once that has let go.
      session.addEventListener('end', () => this.end(), { once: true });
      renderer.setAnimationLoop(() => this.frame());
    } catch (error) { try { await session.end(); } catch { /* Already over. */ } this.end(); throw error; }
  }

  exit() { try { this.session?.end(); } catch { this.end(); } }

  /** @param {any} session */
  start(session) {
    const { viewport } = this;
    this.session = session;
    this.view = viewport.view; viewport.setMode('select'); viewport.presenting = true; viewport.setView('solid');
    this.settings = new UserSettings();
    this.camera = new THREE.PerspectiveCamera(80, viewport.camera.aspect, NEAR, FAR);
    // Everything held or worn is in metres; the rig's scale sets how big the mine feels.
    this.rig = new THREE.Group(); this.rig.scale.setScalar(this.scale); this.rig.add(this.camera);
    this.menu = new VrMenu(); this.rig.add(this.menu.mesh);
    this.help = new Sign(0.24, 640, 430); this.help.mesh.position.set(0, 0.1, -0.06); this.help.mesh.rotation.x = -0.5;
    this.tag = new Sign(1.3, 520, 150); this.tag.mesh.visible = false; viewport.scene.add(this.tag.mesh);
    this.beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x72e8f0, transparent: true, opacity: 0.7 }));
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0x72e8f0, depthTest: false, transparent: true })); this.dot.renderOrder = 20;
    this.beam.frustumCulled = false; viewport.scene.add(this.rig, this.beam, this.dot);
    this.hands = [0, 1].map(index => {
      const hand = viewport.renderer.xr.getController(index);
      const connected = (/** @type {any} */ event) => this.hold(event.data?.handedness, hand);
      const gone = () => { if (this.pointer === hand) this.pointer = null; if (this.wrist === hand) this.wrist = null; };
      hand.addEventListener('connected', connected); hand.addEventListener('disconnected', gone);
      this.rig?.add(hand);
      return { hand, release: () => { hand.removeEventListener('connected', connected); hand.removeEventListener('disconnected', gone); hand.removeFromParent(); } };
    });
    this.goToStart();
    this.buttons.reset(); this.menuStick.reset(); this.page = ''; this.carried = null; this.aim = null; this.wall = null; this.turned = false;
    this.status = 'Point at a wall and pull the trigger to build'; this.lastAt = 0;
  }

  /** Float at the player start, facing the way the flight begins. */
  goToStart() {
    const model = this.edit.model(), { playerSpawn } = model.document; if (!this.rig) return;
    this.rig.position.fromArray(toWorld(/** @type {any} */ (model.room(playerSpawn.roomId)), playerSpawn.position));
    this.rig.quaternion.fromArray(playerSpawn.rotation);
  }

  /** @param {string | undefined} side @param {THREE.Object3D} hand */
  hold(side, hand) {
    if (side === 'right') this.pointer = hand;
    if (side === 'left') { this.wrist = hand; if (this.help) hand.add(this.help.mesh); }
  }

  end() {
    if (!this.session) return;
    const { viewport } = this;
    this.session = null; this.carried = null;
    viewport.renderer.setAnimationLoop(null); viewport.renderer.xr.enabled = false;
    for (const { release } of this.hands ?? []) release();
    this.help?.dispose(); this.tag?.dispose(); this.menu?.texture?.dispose();
    disposeObject(this.beam); disposeObject(this.dot); disposeObject(this.rig);
    viewport.showGhost([]); viewport.showHover('', null);
    this.clearRobots(); for (const model of this.models.values()) disposeObject(model); this.models.clear();
    this.pointer = this.wrist = this.dressed = null;
    // The page takes over: a full rebuild also drops everything done for the headset.
    viewport.presenting = false; viewport.setView(this.view ?? 'cutaway'); viewport.resize();
  }

  clearRobots() { for (const robot of this.robots.values()) robot.removeFromParent(); this.robots.clear(); }

  /** After each change the designer redraws the level: join its walls and show real robots. */
  dress() {
    const { viewport } = this;
    if (this.dressed === viewport.world) return;
    this.dressed = viewport.world; this.clearRobots();
    /** @type {{ mesh: THREE.Mesh, rooms: string[] }[]} */ const bindings = [];
    viewport.arenaGroup?.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const plain = object.material instanceof THREE.MeshStandardMaterial || object.material instanceof THREE.MeshBasicMaterial;
      const source = object.name.startsWith('@solid/') ? object.name : object.parent?.name.startsWith('@detail/') ? object.parent.name : '';
      if (plain && source) bindings.push({ mesh: object, rooms: [source.split('/')[1]] });
    });
    mergeRooms(bindings);
    // Outlines help from outside the mine, not from inside; keep those that warn of an overlap.
    for (const outline of viewport.rooms) outline.visible = !!outline.userData.overlaps;
    for (const entity of viewport.document?.entities ?? []) if (entity.kind === 'enemy') {
      const marker = viewport.markers.find(marker => marker.userData.contentId === entity.id); if (!marker) continue;
      const robot = this.robotModel(entity.type).clone(); robot.position.copy(marker.position);
      viewport.scene.add(robot); this.robots.set(entity.id, robot); marker.visible = false;
    }
  }

  /** @param {EnemyType} type */
  robotModel(type) {
    let model = this.models.get(type);
    if (!model) {
      const definition = enemyTypes.find(enemy => enemy.name === type) ?? enemyTypes[0];
      model = new EnemyFactory(/** @type {any} */ (new THREE.Group())).createEnemy(/** @type {any} */ (definition), new THREE.Vector3(), null, { accentLights: false, scale: AUTHORED_ROBOT_SCALE }).mesh;
      mergeStaticMeshes(model); this.models.set(type, model);
    }
    return model;
  }

  readHands() {
    /** @type {import('../xr/XrControllers.js').XrHand[]} */ const hands = [];
    for (const source of this.session?.inputSources ?? []) hands.push({ handedness: source.handedness, gamepad: source.gamepad ?? null });
    return hands;
  }

  /** One headset frame. @param {number} [now] */
  frame(now = performance.now()) {
    if (!this.session || !this.rig || !this.camera) return;
    const delta = this.lastAt ? Math.min(0.1, (now - this.lastAt) / 1000) : 0; this.lastAt = now;
    const hands = this.readHands(), step = this.menuStick.move(hands, now);
    this.dress();
    if (!this.page) this.fly(hands, delta);
    this.rig.updateMatrixWorld(true);
    this.point();
    if (this.carried) this.carry(hands, delta);
    for (const action of this.buttons.presses(hands)) { this.act(action); if (!this.session) return; }
    if (this.page && step) { this.menu?.move(step); this.outline(); }
    this.dress(); this.label();
    this.viewport.renderer.render(this.viewport.scene, this.camera);
  }

  /** Left stick flies where you look; the right one turns in steps. @param {import('../xr/XrControllers.js').XrHand[]} hands @param {number} delta */
  fly(hands, delta) {
    const { rig, camera } = this; if (!rig || !camera) return;
    const flight = readXrFlight(hands, { roll: 'off' });
    const look = camera.getWorldQuaternion(new THREE.Quaternion());
    const move = new THREE.Vector3(flight.right - flight.left, 0, flight.backward - flight.forward).applyQuaternion(look);
    move.y += flight.up - flight.down;
    rig.position.addScaledVector(move.clampLength(0, 1), FLY_SPEED * this.scale * (flight.boost ? FAST : 1) * delta);
    const side = stick(handPads(hands).right).x;
    if (Math.abs(side) < 0.35) this.turned = false;
    else if (!this.turned && Math.abs(side) > 0.7) { this.turned = true; this.turn(side > 0 ? -TURN_STEP : TURN_STEP); }
  }

  /** Turn about the head, so the view swings without moving. @param {number} angle */
  turn(angle) {
    const { rig, camera } = this; if (!rig || !camera) return;
    rig.updateMatrixWorld(true);
    const head = camera.getWorldPosition(new THREE.Vector3()), turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    rig.position.sub(head).applyQuaternion(turn).add(head); rig.quaternion.premultiply(turn);
  }

  /** @returns {THREE.Ray | null} */
  ray() {
    if (!this.pointer) return null;
    const origin = this.pointer.getWorldPosition(new THREE.Vector3());
    return new THREE.Ray(origin, new THREE.Vector3(0, 0, -1).applyQuaternion(this.pointer.getWorldQuaternion(new THREE.Quaternion())));
  }

  /** What the right hand points at, and where its ray ends. */
  point() {
    const { viewport, beam, dot } = this, ray = this.ray(); if (!beam || !dot) return;
    beam.visible = dot.visible = !!ray && !this.page;
    this.aim = null; this.wall = null;
    if (!ray || this.page) { if (!this.page) viewport.showHover('', null); return; }
    const caster = new THREE.Raycaster(ray.origin, ray.direction, 0, 500); caster.params.Line.threshold = 0.4;
    const hit = caster.intersectObjects(viewport.walls, false)[0], wall = hit?.distance ?? Infinity;
    if (!this.carried) this.aim = aimedItem(ray, viewport.markers.map(marker => ({ id: String(marker.userData.contentId), position: marker.position, reach: marker.userData.billboard?.reach })), wall);
    if (hit && !this.carried && !this.aim) {
      // The frame of a doorway means the doorway, not the wall beyond it.
      const frame = caster.intersectObjects([...viewport.passages.values()], false).find(line => line.distance < wall + 0.6), { object, point } = frame ?? hit;
      const { roomId, face, connectionId = '' } = object.userData, room = this.edit.model().document.rooms.find(room => room.id === roomId);
      if (room && face) this.wall = { roomId, face, point: toLocal(/** @type {any} */ (room), point.toArray()), connectionId };
    }
    viewport.showHover(this.wall ? `${this.wall.roomId}/${this.wall.face}` : '', this.wall);
    ray.at(this.carried?.distance ?? this.aim?.distance ?? Math.min(wall, REACH), this.tip);
    beam.position.copy(ray.origin); beam.lookAt(ray.origin.clone().multiplyScalar(2).sub(this.tip)); beam.scale.setScalar(ray.origin.distanceTo(this.tip));
    dot.position.copy(this.tip); dot.scale.setScalar(Math.max(0.03, ray.origin.distanceTo(this.tip) * 0.008)); dot.visible = !this.carried;
  }

  /** @param {string} id @param {number[]} world @param {boolean} bad @param {{ roomId: string, face?: import('../levelDocument.js').Face }} [turn] the wall a billboard would hang on */
  showAt(id, world, bad, turn) {
    const marker = this.viewport.markers.find(marker => marker.userData.contentId === id), robot = this.robots.get(id);
    marker?.position.fromArray(world); robot?.position.fromArray(world);
    this.viewport.arenaGroup?.getObjectByName(id)?.position.fromArray(world);
    if (!marker) return;
    this.viewport.turnBillboard?.(marker, turn?.face, turn?.roomId);
    const material = /** @type {THREE.MeshBasicMaterial} */ (marker.material);
    marker.userData.color ??= material.color.getHex();
    material.color.setHex(bad ? 0xff384b : marker.userData.color);
    // A robot that does not fit shows its red marker instead.
    if (robot) { robot.visible = !bad; marker.visible = bad; }
  }

  /** @param {import('../xr/XrControllers.js').XrHand[]} hands @param {number} delta */
  carry(hands, delta) {
    const { carried } = this, pad = handPads(hands).right, ray = this.ray(), model = this.edit.model();
    if (!carried) return;
    // A hand that lost tracking lets nothing drop: the item goes back.
    if (!pad || !ray) { this.putBack('Lost the right controller. Nothing moved.'); return; }
    if (!pressed(pad, XR_BUTTONS.trigger)) { this.drop(); return; }
    carried.distance = THREE.MathUtils.clamp(carried.distance * Math.exp(-stick(pad).y * 1.6 * delta), MIN_CARRY, MAX_CARRY);
    try {
      const target = carryTarget(model, carried.id, ray.at(carried.distance, this.tip).add(carried.offset).toArray(), carried.roomId), key = `${target.roomId}|${target.world}`;
      if (key === carried.key) return;
      carried.first ||= key; // The first answer is where it already is.
      const preview = model.previewContentMove(carried.id, target.world, target.roomId);
      Object.assign(carried, { key, roomId: target.roomId, world: preview.world, error: preview.error, face: preview.face });
    } catch (error) { carried.error = error instanceof Error ? error.message : String(error); }
    this.showAt(carried.id, carried.world, !!carried.error, carried);
  }

  drop() {
    const { carried } = this; this.carried = null;
    if (!carried) return;
    if (carried.key === carried.first && !carried.error) { this.putBack('', carried.id); return; }
    if (carried.error) { this.putBack(carried.error, carried.id); return; }
    const name = itemName(this.edit.model().content(carried.id));
    this.status = this.edit.run(() => this.edit.model().moveContent(carried.id, carried.world, carried.roomId)) || `Moved: ${name}`;
  }

  /** @param {string} reason @param {string} [id] */
  putBack(reason, id = this.carried?.id) {
    this.carried = null; this.status = reason;
    if (!id) return;
    const model = this.edit.model(), content = model.content(id);
    this.showAt(id, toWorld(/** @type {any} */ (model.room(content.roomId)), content.position), false);
  }

  /** @param {import('../xr/XrControllers.js').XrAction} action */
  act(action) {
    if (this.page) {
      if (action === 'fire' || action === 'interact') this.choose(this.menu?.selected() ?? '');
      else if (action === 'weaponNext' && this.page === 'paint') this.open('wall');
      else if (action === 'weaponNext' && this.page === 'door' && !this.subject.wall?.connectionId) this.open('wall');
      else if (action === 'weaponNext' && (this.page === 'room' || this.page === 'worlds')) this.open('main');
      else if (action === 'weaponNext' || action === 'pause') this.open('');
      return;
    }
    if (this.carried) { if (action === 'weaponNext') this.putBack('Put back'); return; }
    if (action === 'fire' && this.aim) {
      const { id, distance } = this.aim, content = this.edit.model().content(id), ray = this.ray();
      const marker = this.viewport.markers.find(marker => marker.userData.contentId === id); if (!ray || !marker) return;
      this.carried = { id, distance, roomId: content.roomId, offset: marker.position.clone().sub(ray.at(distance, this.tip)), first: '', key: '', world: marker.position.toArray(), error: '' }; this.status = '';
    } else if (action === 'fire' && this.wall) {
      this.subject = { id: '', point: toWorld(/** @type {any} */ (this.edit.model().room(this.wall.roomId)), /** @type {[number, number, number]} */ (this.wall.point)), wall: this.wall }; this.open(this.wall.connectionId ? 'door' : 'wall');
    } else if (action === 'interact' && this.pointer) {
      this.subject = { id: this.aim?.id ?? '', point: this.tip.toArray() }; this.open(this.aim ? 'item' : 'add');
    } else if (action === 'weaponNext') this.status = this.edit.history('undo');
    else if (action === 'headlights') this.status = this.edit.history('redo');
    else if (action === 'pause') this.open('main');
  }

  /** @param {Page} page */
  open(page) {
    const { menu, rig, camera } = this; if (!menu || !rig || !camera) return;
    if (page && !this.page) {
      // In front of the face, level, and then it stays put.
      const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), aside = page === 'wall' || page === 'door' || page === 'paint' || page === 'poster' ? 0.42 : 0, yaw = Math.atan2(-facing.x, -facing.z) + aside; // To the left, so the wall stays in view.
      menu.mesh.position.set(0, -0.03, -0.85).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(camera.position); menu.mesh.rotation.y = yaw;
    }
    this.page = page; this.confirming = page === 'worlds' ? this.confirming : '';
    menu.show(page ? this.content(page) : null); this.outline();
  }

  /** Show where the chosen piece would go, before it is built. */
  outline() {
    const action = String(this.menu?.selected() ?? ''), { wall } = this.subject;
    this.viewport.showGhost(this.page === 'wall' && wall && action.startsWith('build:piece:') ? previewBuild(this.edit.model(), wall, action.slice(12)).rooms : []);
  }

  /** @param {Exclude<Page, ''>} page @returns {import('../xr/VrMenu.js').VrMenuContent} */
  content(page) {
    const model = this.edit.model(), color = '#22d3ee';
    if (page === 'add') return { title: 'ADD HERE', color, lines: [], items: PLACEABLE.map((entry, index) => ({ label: entry.label, action: /** @type {const} */ (`build:add:${index}`) })) };
    const { wall } = this.subject;
    if (page === 'wall' && wall) {
      const doorway = doorwayAt(model, wall, wall.connectionId), all = wallOptions(model, wall), full = all.length > 0 && all.every(option => option.problem), options = full && doorway ? [] : all;
      return { title: wallTitle(model, wall).toUpperCase(), color, lines: [!all.length ? 'Sloped sides stay solid. Build from either end.' : full ? all[0].problem : 'What goes behind it? The doorway is cut for you.'], items: [
        ...(doorway ? [{ label: `Doorway to ${roomName(model.room(doorway.other))}`, value: '›', action: /** @type {const} */ ('build:doorway'), detail: 'Add a door or a force field, hide it, or wall it up.' }] : []),
        ...options.map(option => ({ label: option.label, value: option.problem ? 'No space' : '', action: /** @type {const} */ (`build:piece:${option.key}`), detail: option.problem || option.detail })),
        { label: 'Paint it', value: '›', action: 'build:paint', detail: 'A pattern for this wall. Draw your own on the page.' },
        ...(billboardWall(model.room(wall.roomId), wall.face) ? [{ label: 'Put up a billboard', value: '›', action: /** @type {const} */ ('build:poster'), detail: 'A poster on this wall. Nothing collides with it.' }] : []),
        { label: 'Place a robot or item here', value: '›', action: 'build:place', detail: 'The A button does this too.' }, { label: 'Back', action: 'back' }] };
    }
    if (page === 'paint' && wall) {
      const now = model.room(wall.roomId).surfaces?.[wall.face]?.pattern ?? 'plain';
      return { title: 'PAINT', color, lines: [wallTitle(model, wall)], items: [
        ...[...patternsOf(model.document).map(pattern => ({ key: /** @type {string} */ (patternRef(pattern.id)), name: pattern.name })), ...SURFACE_PATTERNS.map(pattern => ({ key: /** @type {string} */ (pattern), name: FINISH_NAMES[pattern] }))]
          .map(({ key, name }) => ({ label: name, value: key === now ? 'Now' : '', action: /** @type {const} */ (`build:paint:${key}`) })),
        { label: 'Back', action: 'back' }] };
    }
    if (page === 'poster') {
      const known = this.billboard(), { usual, full } = !known && wall ? billboardSizes(model, wall) : { usual: 1, full: false };
      return { title: 'BILLBOARD', color, lines: [full ? 'This mine has all the billboards it can hold' : usual ? 'Choose a poster' : 'No free space on this wall'], items: [
        ...(usual ? POSTER_IDS.map(poster => ({ label: POSTERS[poster], value: known?.poster === poster ? 'Now' : '', action: /** @type {const} */ (`build:poster:${poster}`) })) : []),
        { label: 'Back', action: 'back' }] };
    }
    if (page === 'door' && wall) {
      const doorway = doorwayAt(model, wall, wall.connectionId), now = doorway ? doorKind(model, doorway.id) : '';
      return { title: 'DOORWAY', color, lines: doorway ? [`${roomName(model.room(wall.roomId))} to ${roomName(model.room(doorway.other))}`] : [], items: [
        ...DOORS.map(kind => ({ label: kind.label, value: kind.key === now ? 'Now' : '', detail: kind.detail, action: /** @type {const} */ (`build:door:${kind.key}`) })),
        { label: 'Wall it up', detail: 'Closes this doorway for good.', action: 'build:close' }, { label: 'Back', action: 'back' }] };
    }
    if (page === 'worlds') return { title: 'START FROM', color, lines: ['This replaces the mine you are in. Save it first if you want to keep it.'], items: [
      ...[...STARTER_WORLDS, { key: 'empty', name: 'Empty room', about: 'One room, a start and an exit.', document: createDocument() }].map(world => ({ label: this.confirming === world.key ? `Press again: ${world.name}` : world.name, value: worldSummary(/** @type {any} */ (world.document)), detail: world.about, action: /** @type {const} */ (`build:world:${world.key}`) })),
      { label: 'Back', action: 'build:main' }] };
    if (page === 'room') {
      const room = this.roomHere(); if (room) return { title: roomName(room).toUpperCase(), color, lines: [`${room.size.join(' × ')} units`, ...(this.status ? [this.status] : [])], items: [
        ...SIZE_STEPS.map(step => ({ label: step.label, action: /** @type {const} */ (`build:size:${step.key}`), detail: 'Rooms joined to this one move along with it.' })),
        { label: 'Shape', value: roomShapes(room).find(shape => shape.value === shapeOf(room))?.label ?? '', action: 'build:shape', detail: 'Square like a built room, or eight-sided like a dug one.' },
        { label: 'Delete this room', action: 'build:clear', detail: 'With everything in it. Undo brings it back.' }, { label: 'Back', action: 'build:main' }] };
    }
    if (page === 'item') {
      const item = /** @type {any} */ (model.content(this.subject.id)), fixed = item.kind === 'spawn' || item.kind === 'exit';
      return { title: itemName(item).toUpperCase(), color, lines: [`${item.id === '@spawn' ? '' : `${item.id} · `}${item.roomId}`], items: [
        ...(item.kind === 'enemy' ? [{ label: 'Must be destroyed', value: model.document.mission.requiredEnemyIds.includes(item.id) ? 'Yes' : 'No', action: /** @type {const} */ ('build:required') }] : []),
        ...(item.kind === 'spawn' ? [{ label: 'Face the way I am looking', action: /** @type {const} */ ('build:face') }] : []),
        ...(item.kind === 'billboard' ? [{ label: 'Change the poster', value: '›', action: /** @type {const} */ ('build:poster') }] : []),
        ...(fixed ? [] : [{ label: 'Delete', action: /** @type {const} */ ('build:delete') }]),
        { label: 'Back', action: 'back' }] };
    }
    const problems = model.validation.valid ? 0 : model.validation.errors.length, here = this.roomHere();
    return { title: model.document.name || 'LEVEL', color, lines: [problems ? `${problems} problem${problems === 1 ? '' : 's'} to fix on the page` : 'Ready to play', ...(this.status ? [this.status] : [])], items: [
      { label: 'Keep building', action: 'back' },
      ...(here ? [{ label: `Change ${roomName(here)}`, value: '›', action: /** @type {const} */ ('build:room'), detail: 'The room around you: size, shape, delete.' }] : []),
      { label: 'Undo', value: model.undoLabel || 'Nothing', action: 'build:undo' }, { label: 'Redo', value: model.redoLabel || 'Nothing', action: 'build:redo' },
      { label: 'Save to My Levels', action: 'build:save' },
      { label: 'Save and fly it', value: problems ? 'Fix problems first' : '', action: 'build:fly' },
      { label: 'World size', value: capital(this.settings.values.vrWorldSize ?? 'large'), action: 'world' }, { label: 'Start from another world', value: '›', action: 'build:worlds', detail: 'Five starter worlds, or an empty room.' }, { label: 'Leave VR', action: 'leave' }] };
  }

  /** @param {string} action */
  choose(action) {
    const { edit, subject } = this, model = edit.model();
    if (action === 'leave') { this.exit(); return; }
    if (action === 'back' || !action) { this.open(''); return; }
    if (action === 'world') {
      this.settings.update({ vrWorldSize: nextWorldSize(this.settings.values.vrWorldSize ?? 'large') });
      this.rescale();
    } else if (action === 'build:undo') this.status = edit.history('undo');
    else if (action === 'build:redo') this.status = edit.history('redo');
    else if (action === 'build:shape') this.reshape();
    else if (action === 'build:room' || action === 'build:worlds' || action === 'build:main') { this.status = ''; this.open(/** @type {Page} */ (action.slice(6))); return; }
    else if (action.startsWith('build:size:')) { const room = this.roomHere(); if (room) this.status = this.attempt(() => stepSize(model, room.id, action.slice(11))); }
    else if (action === 'build:clear') { const room = this.roomHere(); if (room) this.status = this.attempt(() => model.deleteRoom(room.id)) || `Deleted: ${roomName(room)}. B brings it back.`; this.open(''); return; }
    else if (action.startsWith('build:world:')) { this.startFrom(action.slice(12)); return; }
    else if (action === 'build:place') { this.open('add'); return; }
    else if (action === 'build:doorway') { this.open('door'); return; }
    else if (action === 'build:paint') { this.open('paint'); return; }
    else if (action === 'build:poster') { this.open('poster'); return; }
    else if (action.startsWith('build:poster:')) {
      const poster = /** @type {import('../core/levels/document/Billboard.js').PosterId} */ (action.slice(13)), known = this.billboard(), { wall } = subject;
      this.status = this.attempt(() => {
        if (known) { model.updateBillboard(known.id, { poster }); return; }
        const width = wall && billboardSizes(model, wall).usual; if (wall && width) model.addBillboard(wall.roomId, wall.face, wall.point, poster, width);
      }) || `${POSTERS[poster]}. B takes it back.`;
      this.open(''); return;
    }
    else if (action.startsWith('build:paint:') && subject.wall) {
      const { roomId, face } = subject.wall;
      this.status = this.attempt(() => model.setSurface(roomId, face, wallColor(model.room(roomId), face), /** @type {import('../levelDocument.js').SurfacePattern} */ (action.slice(12)))) || 'Painted. B takes it back.';
      this.open(''); return;
    }
    else if (subject.wall && /^build:(piece|door|close)/.test(action)) { this.construct(action, subject.wall); return; }
    else if (action === 'build:fly') this.status = model.validation.valid ? edit.fly() : 'This mine cannot be flown yet';
    else if (action === 'build:save') this.status = edit.save();
    else if (action.startsWith('build:add:')) { this.add(PLACEABLE[Number(action.slice(10))]); this.open(''); return; }
    else {
      const item = /** @type {any} */ (model.content(subject.id)), name = itemName(item);
      if (action === 'build:delete') { this.status = edit.run(() => model.deleteContent(item.id)) || `Deleted: ${name}. B brings it back.`; this.open(''); return; }
      if (action === 'build:required') this.status = edit.run(() => model.updateContent(item.id, item.roomId, item.position, !model.document.mission.requiredEnemyIds.includes(item.id)));
      if (action === 'build:face' && this.camera) {
        const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
        const yaw = (Math.round(Math.atan2(-facing.x, -facing.z) / (Math.PI / 2)) * 90 + 360) % 360;
        this.status = edit.run(() => model.updateContent('@spawn', item.roomId, item.position, false, yaw)) || 'The player start faces this way'; this.open(''); return;
      }
    }
    if (this.page) this.open(this.page);
  }

  /** The billboard a menu is about, if it is about one. */
  billboard() { return billboardsOf(this.edit.model().document).find(board => board.id === this.subject.id); }

  /** An edit, with its problem in plain words. @param {() => void} action */
  attempt(action) { const problem = this.edit.run(action); return problem ? plainProblem(problem) : ''; }

  /** @param {string} action @param {NonNullable<VrBuilder['subject']['wall']>} wall */
  construct(action, wall) {
    const model = this.edit.model(), doorway = doorwayAt(model, wall, wall.connectionId);
    if (action.startsWith('build:piece:')) {
      const key = action.slice(12), label = wallOptions(model, wall).find(option => option.key === key)?.label ?? 'Room';
      const problem = this.attempt(() => { build(model, wall, key); });
      this.status = problem || `Added: ${label}. Fly in and pull the trigger on its far wall to go on.`;
      if (problem) { this.open('wall'); this.menu?.focusOn(action); this.outline(); return; }
    } else if (doorway && action === 'build:close') this.status = this.attempt(() => closeDoorway(model, doorway.id)) || 'Walled up. B opens it again.';
    else if (doorway) {
      let relay = ''; const kind = action.slice(11);
      this.status = this.attempt(() => { relay = setDoorKind(model, doorway.id, kind); }) || `${DOORS.find(door => door.key === kind)?.label ?? 'Door'}${relay ? '. Its relay is in ' + roomName(model.room(model.content(relay).roomId)) : ''}`;
    }
    this.open('');
  }

  /** Swap in a starter world on the second press. @param {string} key */
  startFrom(key) {
    if (this.confirming !== key) { this.confirming = key; this.open('worlds'); this.menu?.focusOn(`build:world:${key}`); return; }
    const world = STARTER_WORLDS.find(world => world.key === key);
    this.status = this.edit.open(world?.document ?? createDocument()) || `${world?.name ?? 'Empty room'}: ready to fly, ready to change`;
    this.goToStart(); this.open('');
  }

  /** The room the builder is floating in. */
  roomHere() { return this.rig && this.camera ? roomAt(this.edit.model().document, this.camera.getWorldPosition(new THREE.Vector3()).toArray()) : null; }

  /** The next shape that fits the room around you. */
  reshape() {
    const model = this.edit.model(), room = this.roomHere(); if (!room) return;
    const shapes = roomShapes(room), now = shapes.findIndex(shape => shape.value === shapeOf(room)); let problem = 'Sloped corridors stay square';
    for (let step = 1; step < shapes.length; step++) {
      const shape = shapes[(now + step) % shapes.length]; let wider = 0;
      const refused = this.edit.run(() => { wider = model.setRoomShape(room.id, shape.value); });
      if (refused) { problem = refused; continue; }
      this.status = `${shape.label}${wider ? `, ${wider} wider for its doorways` : ''}`; return;
    }
    this.status = problem;
  }

  /** A new world size, with the head staying where it is in the mine. */
  rescale() {
    const { rig, camera } = this; if (!rig || !camera) return;
    rig.updateMatrixWorld(true);
    const head = camera.getWorldPosition(new THREE.Vector3());
    rig.position.sub(head).multiplyScalar(this.scale / rig.scale.x).add(head); rig.scale.setScalar(this.scale);
  }

  /** @param {typeof PLACEABLE[number]} entry */
  add(entry) {
    const model = this.edit.model(), room = roomAt(model.document, this.subject.point);
    if (!room) { this.status = 'Point inside a room to add something'; return; }
    this.status = this.edit.run(() => { model.placeAt(room.id, toLocal(/** @type {any} */ (room), this.subject.point), entry.kind, entry.type); })
      || (entry.kind === 'spawn' || entry.kind === 'exit' ? `Moved: ${itemName(entry)}` : `Added: ${entry.label}`);
  }

  /** The name over the item in question, and the sign on the left hand. */
  label() {
    const { tag, help, camera, carried } = this; if (!tag || !help || !camera) return;
    help.write(this.status || (carried?.error ? carried.error : 'Building'), carried?.error ? '#ff7a70' : '#22d3ee', carried ? CARRY_HELP : HELP);
    const id = carried?.id ?? this.aim?.id, marker = id ? this.viewport.markers.find(marker => marker.userData.contentId === id) : null;
    tag.mesh.visible = (!!marker || !!this.wall) && !this.page;
    if (!tag.mesh.visible) return;
    const eye = camera.getWorldPosition(new THREE.Vector3()), wall = this.wall, at = marker?.position ?? this.tip, size = Math.max(0.3, eye.distanceTo(at) * 0.26);
    if (marker && id) tag.write(carried?.error ? 'Does not fit here' : itemName(this.edit.model().content(id)), carried?.error ? '#ff7a70' : '#f59e0b', carried ? [] : ['Hold trigger: carry · A: change']);
    else if (wall) tag.write(wall.connectionId ? 'Doorway' : faceLabel(this.edit.model().room(wall.roomId), wall.face), '#22d3ee', [wall.connectionId ? 'Trigger: choose a door' : 'Trigger: build here']);
    tag.mesh.position.copy(at); tag.mesh.position.y += marker ? 1.1 + size * 0.15 : size * 0.3;
    tag.mesh.scale.setScalar(size); camera.getWorldQuaternion(tag.mesh.quaternion);
  }
}
