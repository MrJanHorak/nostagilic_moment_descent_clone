import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import compileLevelDocument from '../core/levels/document/compileLevelDocument.js';
import buildArena from '../core/ArenaGeometry.js';
import { openingFrame, orient, portFrame, roomOutline, shear, toWorld } from '../core/levels/document/RoomMath.js';
import { WALL_THICKNESS } from '../core/levels/document/LevelContent.js';
import { billboardCenter, billboardsOf } from '../core/levels/document/Billboard.js';
import { billboardPlace } from '../core/Billboards.js';
import { overlappingRoomIds } from '../core/levels/document/RoomOverlap.js';
import validateSemantics from '../core/levels/document/validateSemantics.js';
import resizeRoom from './ResizeRoom.js';
import { boxCorners, BOX_FACES } from '../utils/BoxTopology.js';
import disposeObject from '../utils/disposeObject.js';
import { snappedAngles, toLocal } from './EditorPicking.js';
import { storyPlacements } from './StoryContent.js';

/** The outer shape of a room, for its outline and for picking it.
 * @param {import('../levelDocument.js').RoomDocument} room */
function roomGeometry(room) {
  const { points, faces } = roomOutline(room), corners = points.map(point => new THREE.Vector3(...shear(room, point)));
  const geometry = new THREE.BufferGeometry().setFromPoints(faces.flatMap(face => face.slice(2).flatMap((corner, i) => [corners[face[0]], corners[face[i + 1]], corners[corner]])));
  geometry.computeVertexNormals(); return geometry;
}

export default class EditorViewport {
  /** @param {HTMLElement} host @param {(id: string) => void} select
   * @param {(id: string, values: {position: number[], yaw: number, pitch: number, roll: number}) => void} commit
   * @param {{selectTarget?: (target: import('./EditorPicking.js').ViewportTarget) => void, context?: (target: import('./EditorPicking.js').ViewportTarget) => void, dismiss?: () => void, resize?: (id: string, size: number[]) => void, resizePreview?: (size: number[], error?: string) => void, moveContent?: (id: string, world: number[]) => void, contentPreview?: (id: string, world: number[]) => {world: number[], error: string, face?: import('../levelDocument.js').Face}, cancel?: () => void}} [interaction] */
  constructor(host, select, commit, interaction = {}) {
    this.host = host; this.select = select; this.commit = commit;
    /** The headset draws this scene now (VrBuilder), so the page must not. */ this.presenting = false;
    this.interaction = interaction;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.domElement.setAttribute('aria-label', '3D level viewport');
    this.renderer.domElement.tabIndex = 0;
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x101923);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.4)); // A lit workshop, brighter than the mine in play.
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 3000);
    this.camera.position.set(32, 28, 32);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxDistance = 1500; this.controls.minDistance = 3;
    this.controls.addEventListener('change', () => { this.interaction.dismiss?.(); this.cutAway(); this.render(); });
    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.setTranslationSnap(0.5); this.transform.setRotationSnap(Math.PI / 2);
    this.transform.showY = true;
    this.scene.add(this.transform.getHelper());
    this.resizePivot = new THREE.Object3D(); this.scene.add(this.resizePivot);
    this.contentPivot = new THREE.Object3D(); this.scene.add(this.contentPivot);
    this.transform.addEventListener('objectChange', () => { if (this.selectedContent) this.previewContentMove(); else if (this.mode === 'resize') this.previewResize(); });
    this.transform.addEventListener('change', () => this.render());
    this.transform.addEventListener('dragging-changed', event => { this.controls.enabled = !event.value; });
    this.transform.addEventListener('mouseUp', () => {
      const object = this.transform.object;
      if (object?.userData.contentId) { this.interaction.moveContent?.(String(object.userData.contentId), object.position.toArray()); return; }
      if (object && this.mode === 'resize') { const size = this.resizeDimensions(); if (size) this.interaction.resize?.(String(object.userData.roomId), size); return; }
      if (object) this.commit(String(object.userData.roomId), {
        position: object.position.toArray().map(value => { const steps = (this.document?.formatVersion ?? 1) >= 6 ? 4 : 2; return Math.round(value * steps) / steps; }),
        ...snappedAngles(object.quaternion, this.document?.rooms.find(room => room.id === object.userData.roomId)),
      });
    });
    this.world = new THREE.Group(); this.scene.add(this.world);
    /** @type {THREE.Group | null} */ this.arenaGroup = null;
    /** @type {Map<string, THREE.LineSegments>} */ this.passages = new Map();
    /** @type {THREE.Mesh[]} */ this.rooms = [];
    /** @type {THREE.Mesh[]} */ this.walls = [];
    /** @type {THREE.Mesh[]} */ this.markers = [];
    /** @type {import('../levelDocument.js').Face | null} */ this.selectedFace = null;
    this.selectedContent = ''; this.selectedConnection = '';
    /** Extra rooms or items selected with Shift/Ctrl-click, besides the primary selection. @type {Set<string>} */
    this.group = new Set();
    this.selectionOverlay = new THREE.Group(); this.scene.add(this.selectionOverlay);
    this.placementOverlay = new THREE.Group(); this.scene.add(this.placementOverlay);
    /** Rooms a build button would add. */ this.ghost = new THREE.Group(); this.scene.add(this.ghost);
    /** The wall under the mouse. */ this.hover = new THREE.Group(); this.hoverKey = ''; this.scene.add(this.hover);
    this.selected = '';
    this.mode = 'select';
    /** @type {'xray' | 'cutaway' | 'solid'} */ this.view = 'xray'; this.painting = false;
    /** @type {import('../levelDocument.js').LevelDocument | null} */ this.document = null;
    this.grid = new THREE.GridHelper(256, 128, 0x3a5b72, 0x203347); this.scene.add(this.grid);
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(host);
    this.events = new AbortController();
    /** @type {{x: number, y: number} | null} */ let down = null;
    let dragged = false;
    this.renderer.domElement.addEventListener('pointerdown', event => { this.interaction.dismiss?.(); down = { x: event.clientX, y: event.clientY }; dragged = false; }, { signal: this.events.signal });
    this.renderer.domElement.addEventListener('pointermove', event => { if (down && event.buttons && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) dragged = true; }, { signal: this.events.signal });
    let hovering = 0;
    this.renderer.domElement.addEventListener('pointermove', event => {
      if (event.buttons || event.pointerType === 'touch' || hovering) return;
      const { clientX, clientY } = event;
      hovering = requestAnimationFrame(() => { hovering = 0; if (!this.presenting && !this.events.signal.aborted) this.hoverAt(clientX, clientY); });
    }, { signal: this.events.signal });
    this.renderer.domElement.addEventListener('pointerleave', () => this.showHover('', null), { signal: this.events.signal });
    this.renderer.domElement.addEventListener('pointerup', event => {
      if (event.button === 2) {
        if (!dragged) { const target = this.pick(event.clientX, event.clientY); if (target) this.interaction.context?.(target); }
        down = null; return;
      }
      if (event.button !== 0 || !down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4 || this.transform.axis) return;
      const target = /** @type {import('./EditorPicking.js').ViewportTarget | null} */ (this.pick(event.clientX, event.clientY));
      if (target) {
        if (event.shiftKey || event.ctrlKey || event.metaKey) target.additive = true;
        if (this.interaction.selectTarget) this.interaction.selectTarget(target);
        else this.select(target.roomId);
      }
      down = null;
    }, { signal: this.events.signal });
    this.renderer.domElement.addEventListener('contextmenu', event => {
      event.preventDefault();
      // Native contextmenu may fire on mouse-down. Only pointer-up opens the
      // mouse menu, leaving the complete right-drag gesture available to pan.
      if (!event.clientX && !event.clientY) { const target = this.keyboardTarget(); if (target) this.interaction.context?.(target); }
    }, { signal: this.events.signal });
    this.renderer.domElement.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.transform.dragging) {
        event.preventDefault(); event.stopPropagation(); this.transform.reset(); this.transform.dragging = false; this.transform.axis = null; this.controls.enabled = true;
        if (this.document) this.show(this.document); this.interaction.cancel?.(); return;
      }
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); const target = this.keyboardTarget(); if (target) this.interaction.context?.(target); }
    }, { signal: this.events.signal });
    this.resize();
  }
  resize() {
    if (this.presenting) return;
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); this.render();
  }
  render() { if (!this.presenting) this.renderer.render(this.scene, this.camera); }
  previewContentMove() {
    const marker = this.markers.find(marker => marker.userData.contentId === this.selectedContent);
    if (!marker || this.transform.object !== this.contentPivot) return;
    const preview = this.interaction.contentPreview?.(this.selectedContent, this.contentPivot.position.toArray());
    if (preview) {
      const delta = new THREE.Vector3().fromArray(preview.world).sub(marker.position);
      marker.position.fromArray(preview.world); /** @type {THREE.MeshBasicMaterial} */ (marker.material).color.setHex(preview.error ? 0xff384b : 0xffffff);
      this.arenaGroup?.getObjectByName(this.selectedContent)?.position.fromArray(preview.world);
      this.turnBillboard(marker, preview.face, marker.userData.roomId);
      // Group members follow the primary item; the release validates them together.
      for (const other of this.markers) if (other !== marker && this.group.has(String(other.userData.contentId))) other.position.add(delta);
    }
    this.render();
  }
  /** Show a billboard's marker while it moves, facing out from the wall it would hang on.
   * @param {THREE.Object3D} marker @param {import('../levelDocument.js').Face} [face] @param {string} [roomId] */
  turnBillboard(marker, face, roomId) {
    const room = this.document?.rooms.find(room => room.id === roomId);
    if (!marker.userData.billboard || !(marker instanceof THREE.Mesh) || !room || !face) return;
    marker.material.visible = true; marker.rotation.y = billboardPlace(room, { face, offset: [0, 0] }).turn;
  }
  resizeDimensions() {
    const room = this.document?.rooms.find(room => room.id === this.resizePivot.userData.roomId);
    return room ? room.size.map((value, axis) => Math.max(4, Math.min(256, Math.round(value * this.resizePivot.scale.getComponent(axis) * 2) / 2))) : null;
  }
  previewResize() {
    const size = this.resizeDimensions(), room = this.document?.rooms.find(room => room.id === this.resizePivot.userData.roomId);
    const proxy = this.rooms.find(proxy => proxy.userData.roomId === room?.id);
    if (!size || !room || !proxy || !this.document) return;
    const candidate = /** @type {import('./DraftTypes.js').EditorLevelDocument} */ (structuredClone(this.document));
    const link = this.document?.connections.find(link => link.a.roomId === room.id || link.b.roomId === room.id);
    let error = '';
    try {
      resizeRoom(candidate, room.id, size, link?.id ?? 'center');
      if (candidate.rooms.some(room => room.position.some(value => Math.abs(value) > 4096))) throw new Error('Positions must stay within ±4096.');
      validateSemantics(candidate, (_path, _code, message) => { throw new Error(message); });
    } catch (reason) { error = reason instanceof Error ? reason.message : String(reason); }
    const resized = candidate.rooms.find(value => value.id === room.id); if (!resized) return;
    const geometry = roomGeometry(resized);
    proxy.geometry.dispose(); proxy.geometry = geometry;
    const edges = /** @type {THREE.LineSegments} */ (proxy.children[0]); edges.geometry.dispose(); edges.geometry = new THREE.EdgesGeometry(geometry);
    // Hide old solid walls while the snapped outlines, portals and content show
    // the proposed connected layout. Rebuild real geometry only on commit.
    if (this.arenaGroup) this.arenaGroup.visible = false;
    this.selectionOverlay.visible = false;
    const layout = error ? this.document : candidate, rooms = new Map(layout.rooms.map(room => [room.id, room]));
    for (const outline of this.rooms) {
      const source = outline === proxy ? resized : rooms.get(String(outline.userData.roomId)); if (!source) continue;
      outline.position.fromArray(source.position);
      const lines = /** @type {THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>} */ (outline.children[0]);
      lines.material.color.setHex(outline === proxy ? error ? 0xff5f69 : 0xffc16e : 0x7d9aaf);
    }
    for (const connection of layout.connections) {
      const source = rooms.get(connection.a.roomId); if (source) this.passages.get(connection.id)?.position.fromArray(openingFrame(source, connection.a).center);
    }
    for (const item of [{ ...layout.playerSpawn, id: '@spawn' }, ...layout.entities, ...(layout.formatVersion === 1 ? [] : layout.devices), ...storyPlacements(layout)]) {
      const source = rooms.get(item.roomId), marker = this.markers.find(marker => marker.userData.contentId === item.id);
      if (source && marker) marker.position.fromArray(toWorld(source, item.position));
    }
    for (const board of billboardsOf(layout)) {
      const source = rooms.get(board.roomId); if (source) this.markers.find(marker => marker.userData.contentId === board.id)?.position.fromArray(billboardCenter(source, board));
    }
    this.interaction.resizePreview?.(size, error || undefined); this.render();
  }
  /** @param {import('../levelDocument.js').LevelDocument} document */
  show(document) {
    this.document = document; this.transform.setTranslationSnap(document.formatVersion >= 6 ? 0.25 : 0.5);
    this.arenaGroup = null; this.passages.clear();
    this.transform.detach(); disposeObject(this.world); this.scene.remove(this.world);
    this.world = new THREE.Group(); this.scene.add(this.world); this.rooms = []; this.walls = []; this.markers = [];
    // Only the shared compiler generates walls/openings. Invalid drafts use
    // outlines until corrected; they never display stale valid-world geometry.
    try {
      const level = compileLevelDocument(document), arena = buildArena(level);
      arena.group.traverse(object => {
        if (object instanceof THREE.Mesh) {
          if (object.name.startsWith('@solid/')) {
            const [, roomId, face] = object.name.split('/'); object.userData.roomId = roomId; object.userData.face = face; this.walls.push(object);
          } else {
            const door = level.doors?.find(door => door.id === (object.userData.doorId ?? object.name)), connection = door && document.connections.find(connection => connection.id === door.connectionId);
            if (connection) { object.userData.roomId = connection.a.roomId; object.userData.face = connection.a.port; object.userData.connectionId = connection.id; this.walls.push(object); }
          }
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            if (material instanceof THREE.ShaderMaterial) continue;
            if (material.userData.poster) continue; // Adverts stay readable through the walls.
            material.transparent = this.view === 'xray'; material.opacity = this.view === 'xray' ? 0.22 : 1; material.depthWrite = this.view !== 'xray';
          }
        }
      });
      this.world.add(arena.group);
      this.arenaGroup = arena.group; this.cutAway();
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'LevelDocumentError') throw error;
    }
    const overlappingIds = overlappingRoomIds(document.rooms);
    for (const room of document.rooms) {
      const overlaps = overlappingIds.has(room.id);
      const box = roomGeometry(room);
      const proxy = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ visible: overlaps, color: 0xff384b, transparent: true, opacity: 0.22, depthWrite: false }));
      proxy.position.fromArray(room.position); proxy.rotation.set((room.pitch ?? 0) * Math.PI / 180, room.yaw * Math.PI / 180, (room.roll ?? 0) * Math.PI / 180, 'YXZ'); proxy.userData.roomId = room.id; proxy.userData.overlaps = overlaps;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: overlaps ? 0xff5f69 : room.id === this.selected ? 0xffc16e : 0x7d9aaf }));
      proxy.add(edges); this.world.add(proxy); this.rooms.push(proxy);
    }
    const rooms = new Map(document.rooms.map(room => [room.id, room]));
    for (const connection of document.connections) {
      const room = rooms.get(connection.a.roomId); if (!room) continue;
      const frame = openingFrame(room, connection.a);
      const size = [0.16, 0.16, 0.16]; size[frame.u] = connection.openingSize[0]; size[frame.v] = connection.openingSize[1];
      const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x48dbd2 }));
      geometry.dispose(); edges.position.fromArray(frame.center); this.world.add(edges);
      edges.userData.roomId = connection.a.roomId; edges.userData.face = connection.a.port; edges.userData.connectionId = connection.id;
      this.passages.set(connection.id, edges);
    }
    for (const placement of [
      { ...document.playerSpawn, id: '@spawn', kind: 'spawn' }, ...document.entities,
      ...(document.formatVersion !== 1 ? document.devices.map(device => ({ ...device, kind: device.kind ?? 'relay' })) : []),
      ...storyPlacements(document),
    ]) {
      const room = rooms.get(placement.roomId); if (!room) continue;
      const colors = { spawn: 0x60dbff, enemy: 0xff7171, pickup: 0x9be16a, exit: 0xffc16e, relay: 0xc29cff, reactor: 0xff843c, log: 0xffe36b, survivor: 0x6bffc4 };
      // Story collectibles get distinct shapes: a flat data slate and an upright miner.
      const geometry = placement.kind === 'log' ? new THREE.BoxGeometry(0.7, 0.18, 0.5) : placement.kind === 'survivor' ? new THREE.CapsuleGeometry(0.3, 0.8, 4, 8) : new THREE.OctahedronGeometry(0.65);
      const marker = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: colors[/** @type {keyof typeof colors} */ (placement.kind)] }));
      marker.position.fromArray(toWorld(room, placement.position)); marker.userData.roomId = room.id; marker.userData.contentId = placement.id;
      this.world.add(marker); this.markers.push(marker);
    }
    // Robot generators (format 16): a magenta ring. Edit them under Robot generators…;
    // clicking one selects its room.
    for (const generator of /** @type {any[]} */ (/** @type {any} */ (document).generators ?? [])) {
      const room = rooms.get(generator.roomId); if (!room) continue;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.16, 8, 20), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
      ring.position.fromArray(toWorld(room, generator.position)); ring.userData.roomId = room.id; ring.userData.generatorId = generator.id;
      ring.name = `generator:${generator.id}`;
      this.world.add(ring);
    }
    // A billboard is picked by its whole face. Its marker shows only when selected, or while it moves.
    for (const board of billboardsOf(document)) {
      const room = rooms.get(board.roomId); if (!room) continue;
      const marker = new THREE.Mesh(new THREE.BoxGeometry(board.width + 0.32, board.width / 2 + 0.32, 0.4).translate(0, 0, WALL_THICKNESS + 0.22), new THREE.MeshBasicMaterial({ visible: false, color: 0xffc16e, transparent: true, opacity: 0.45, depthWrite: false }));
      marker.add(new THREE.LineSegments(new THREE.EdgesGeometry(marker.geometry), new THREE.LineBasicMaterial({ color: 0xffc16e })));
      marker.position.fromArray(billboardCenter(room, board)); marker.rotation.y = billboardPlace(room, board).turn;
      Object.assign(marker.userData, { roomId: room.id, contentId: board.id, billboard: { roomId: room.id, face: board.face, reach: board.width / 4 } });
      this.world.add(marker); this.markers.push(marker);
    }
    this.cutAway(); this.showHover('', null); this.setSelection(this.selected); this.render();
  }
  /** Solid cutaway: take away the walls between the camera and each room, whichever side you look from,
   * so every wall can be reached by turning the view. */
  cutAway() {
    if (this.view !== 'cutaway' || this.presenting || !this.document) return;
    const rooms = new Map(this.document.rooms.map(room => [room.id, room])), eye = this.camera.position.toArray();
    /** @type {Map<string, boolean>} */ const hidden = new Map();
    for (const wall of this.walls) if (wall.name.startsWith('@solid/')) {
      const { roomId, face } = wall.userData, key = `${roomId}/${face}`, room = rooms.get(roomId); if (!room) continue;
      let cut = hidden.get(key);
      if (cut === undefined) { const { center, normal } = portFrame(room, face); cut = normal.reduce((sum, value, axis) => sum + value * (eye[axis] - center[axis]), 0) > 0; hidden.set(key, cut); }
      wall.visible = !cut;
    }
    for (const marker of this.markers) {
      const board = marker.userData.billboard; if (!board) continue;
      marker.visible = !hidden.get(`${board.roomId}/${board.face}`);
      const sign = this.arenaGroup?.children.find(child => child.userData.billboardId === marker.userData.contentId); if (sign) sign.visible = marker.visible;
    }
  }
  /** Outline rooms that a build button would add. @param {readonly import('../levelDocument.js').RoomDocument[]} rooms */
  showGhost(rooms) {
    if (!rooms.length && !this.ghost.children.length) return;
    disposeObject(this.ghost); this.ghost = new THREE.Group(); this.scene.add(this.ghost);
    for (const room of rooms) {
      const geometry = roomGeometry(room), body = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.14, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
      body.position.fromArray(room.position); body.rotation.set((room.pitch ?? 0) * Math.PI / 180, room.yaw * Math.PI / 180, (room.roll ?? 0) * Math.PI / 180, 'YXZ'); body.renderOrder = 15;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x7dffb0, transparent: true, depthTest: false })); edges.renderOrder = 16;
      body.add(edges); this.ghost.add(body);
    }
    this.render();
  }
  /** @param {number} clientX @param {number} clientY */
  hoverAt(clientX, clientY) {
    if (this.transform.dragging) return;
    const target = this.pick(clientX, clientY), wall = target?.face && !target.contentId;
    this.renderer.domElement.style.cursor = target ? 'pointer' : '';
    this.showHover(wall ? `${target.roomId}/${target.face}` : '', wall ? target : null);
  }
  /** Outline a wall. @param {string} key @param {{ roomId: string, face?: import('../levelDocument.js').Face } | null} target */
  showHover(key, target) {
    if (key === this.hoverKey) return;
    this.hoverKey = key; disposeObject(this.hover); this.hover = new THREE.Group(); this.scene.add(this.hover);
    const room = target && this.document?.rooms.find(room => room.id === target.roomId);
    if (room && target?.face) {
      const inward = new THREE.Vector3(...portFrame(room, target.face).normal).multiplyScalar(-0.55), corners = boxCorners([0, 0, 0], room.size);
      const points = BOX_FACES[target.face].map(index => new THREE.Vector3(...toWorld(room, corners[index])).add(inward));
      const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false }));
      outline.renderOrder = 14; this.hover.add(outline);
    }
    this.render();
  }
  /** How far back the camera must stand to see every room, looking at `center` from `away`.
   * @param {THREE.Vector3} center @param {THREE.Vector3} away */
  fitDistance(center, away) {
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), away).normalize(), up = new THREE.Vector3().crossVectors(away, right);
    const tall = Math.tan(this.camera.fov * Math.PI / 360) * 0.88, wide = tall * this.camera.aspect, point = new THREE.Vector3(); let far = 20;
    for (const room of this.rooms) {
      const { min, max } = new THREE.Box3().setFromObject(room);
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        point.set(x, y, z).sub(center);
        far = Math.max(far, point.dot(away) + Math.max(Math.abs(point.dot(right)) / wide, Math.abs(point.dot(up)) / tall));
      }
    }
    return far;
  }
  /** Bring a room into view if it is outside it. @param {string} id */
  reveal(id) {
    const proxy = this.rooms.find(room => room.userData.roomId === id); if (!proxy) return;
    this.scene.updateMatrixWorld(true); this.camera.updateMatrixWorld();
    const bounds = new THREE.Box3().setFromObject(proxy), { min, max } = bounds;
    const seen = [min.x, max.x].every(x => [min.y, max.y].every(y => [min.z, max.z].every(z => { const point = new THREE.Vector3(x, y, z).project(this.camera); return Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1; })));
    if (seen) return;
    // Keep the angle; step back until the whole mine shows.
    const all = new THREE.Box3(); for (const room of this.rooms) all.union(new THREE.Box3().setFromObject(room));
    const center = all.getCenter(new THREE.Vector3()), size = all.getSize(new THREE.Vector3()).length(), away = this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera.far = Math.max(3000, size * 8); this.camera.updateProjectionMatrix(); this.controls.maxDistance = Math.max(1500, size * 4);
    this.controls.target.copy(center); this.camera.position.copy(center).addScaledVector(away, this.fitDistance(center, away)); this.controls.update(); this.cutAway(); this.render();
  }
  /** While a wall is being painted: turn to face it if its inside cannot be seen well, and leave the
   * highlight's tint off so its colours are true. No face: just the tint.
   * @param {boolean} on @param {string} [id] @param {import('../levelDocument.js').Face | null} [face] */
  showPaint(on, id = '', face = null) {
    this.painting = on; this.drawSelection();
    const room = this.document?.rooms.find(room => room.id === id);
    if (on && room && face) {
      const frame = portFrame(room, face), center = new THREE.Vector3(...frame.center), inward = new THREE.Vector3(...frame.normal).negate();
      if (this.camera.position.clone().sub(center).normalize().dot(inward) < 0.45) {
        const side = new THREE.Vector3(0, 1, 0).cross(inward); if (side.lengthSq() < 0.01) side.set(1, 0, 0); else side.normalize();
        const away = inward.clone().multiplyScalar(1).addScaledVector(side, 0.45).addScaledVector(new THREE.Vector3(0, 1, 0), frame.axis === 1 ? 0 : 0.35).normalize(), far = Math.max(frame.width, frame.height) * 1.25 + 10;
        if (frame.axis === 1) away.add(new THREE.Vector3(0, 0, 0.3)).normalize();
        // The panel covers the left of the view, so the wall sits right of the middle.
        const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), away).normalize(), target = center.clone().addScaledVector(right, -far * 0.28);
        this.controls.target.copy(target); this.camera.position.copy(target).addScaledVector(away, far); this.controls.update(); this.cutAway();
      }
    }
    this.render();
  }
  /** @param {string} id */
  setSelection(id) {
    if (this.selected !== id) this.selectedFace = null;
    this.selected = id;
    this.transform.detach();
    for (const proxy of this.rooms) {
      const edges = /** @type {THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>} */ (proxy.children[0]);
      edges.material.color.setHex(proxy.userData.overlaps ? 0xff5f69 : proxy.userData.roomId === id ? 0xffc16e : 0x7d9aaf);
      if (proxy.userData.roomId === id && this.mode !== 'select' && !this.selectedContent) {
        if (this.mode === 'resize') { this.resizePivot.position.copy(proxy.position); this.resizePivot.quaternion.copy(proxy.quaternion); this.resizePivot.scale.set(1, 1, 1); this.resizePivot.userData.roomId = id; this.transform.attach(this.resizePivot); }
        else this.transform.attach(proxy);
      }
    }
    if (this.selectedContent && this.mode === 'translate') {
      const marker = this.markers.find(marker => marker.userData.contentId === this.selectedContent);
      if (marker) { this.contentPivot.position.copy(marker.position); this.contentPivot.quaternion.identity(); this.contentPivot.userData.contentId = this.selectedContent; this.transform.setTranslationSnap(null); this.transform.attach(this.contentPivot); }
    } else this.transform.setTranslationSnap((this.document?.formatVersion ?? 1) >= 6 ? 0.25 : 0.5);
    this.drawSelection();
    this.render();
  }
  /** @param {import('../levelDocument.js').Face | null} face @param {string} [contentId] @param {string} [connectionId] */
  setDetailSelection(face, contentId = '', connectionId = '') {
    this.selectedFace = face; this.selectedContent = contentId; this.selectedConnection = face ? connectionId : ''; this.setSelection(this.selected);
  }
  /** Highlight extra selected rooms or items. @param {Iterable<string>} ids */
  setGroup(ids) { this.group = new Set(ids); this.drawSelection(); this.render(); }
  drawSelection() {
    disposeObject(this.selectionOverlay); this.selectionOverlay = new THREE.Group(); this.scene.add(this.selectionOverlay);
    for (const marker of this.markers) if (marker.userData.billboard) marker.children[0].visible = !this.arenaGroup || marker.userData.contentId === this.selectedContent || this.group.has(String(marker.userData.contentId));
    else marker.scale.setScalar(marker.userData.contentId === this.selectedContent || this.group.has(String(marker.userData.contentId)) ? 1.5 : 1);
    for (const proxy of this.rooms) {
      const edges = /** @type {THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>} */ (proxy.children[0]);
      if (!proxy.userData.overlaps && proxy.userData.roomId !== this.selected) edges.material.color.setHex(this.group.has(String(proxy.userData.roomId)) ? 0xffd890 : 0x7d9aaf);
    }
    const room = this.document?.rooms.find(room => room.id === this.selected);
    if (!room || !this.selectedFace) return;
    const frame = portFrame(room, this.selectedFace);
    let geometry = /** @type {THREE.BufferGeometry} */ (new THREE.PlaneGeometry(frame.width - 1, frame.height - 1));
    if (room.endOffset) {
      geometry.dispose();
      const normalAxis = this.selectedFace.endsWith('X') ? 0 : this.selectedFace.endsWith('Y') ? 1 : 2;
      const corners = boxCorners([0, 0, 0], room.size.map((value, axis) => value - (axis === normalAxis ? 0 : 1)));
      const points = BOX_FACES[this.selectedFace].map(index => new THREE.Vector3(...toWorld(room, corners[index])).addScaledVector(new THREE.Vector3(...frame.normal), -0.51));
      geometry = new THREE.BufferGeometry().setFromPoints([points[0], points[1], points[2], points[0], points[2], points[3]]);
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x72e8f0, transparent: true, opacity: this.painting ? 0 : 0.16, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    // Highlight the actual wall panels, leaving portals visibly empty. A full
    // selection plane across a large opening otherwise looks like a closed wall.
    const panels = this.walls.filter(wall => wall.name.startsWith('@solid/') && wall.userData.roomId === room.id && wall.userData.face === this.selectedFace);
    if (panels.length && !this.painting) {
      mesh.material.visible = false;
      for (const panel of panels) {
        const highlight = new THREE.Mesh(panel.geometry.clone(), new THREE.MeshBasicMaterial({ color: 0x72e8f0, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false }));
        highlight.position.copy(panel.position); highlight.quaternion.copy(panel.quaternion); highlight.scale.copy(panel.scale); this.selectionOverlay.add(highlight);
      }
    }
    if (!room.endOffset) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...frame.normal));
      // PlaneGeometry's first axis follows the canonical opening U direction.
      if (frame.axis === 1) mesh.rotation.z += Math.PI;
      mesh.position.fromArray(frame.center).addScaledVector(new THREE.Vector3(...frame.normal), -0.51);
    }
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x72e8f0, depthTest: false })));
    this.selectionOverlay.add(mesh);
  }
  /** @param {number} clientX @param {number} clientY */
  pick(clientX, clientY) {
    if (!this.document) return null;
    const bounds = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); this.scene.updateMatrixWorld(true);
    ray.setFromCamera(new THREE.Vector2((clientX - bounds.left) / bounds.width * 2 - 1, -(clientY - bounds.top) / bounds.height * 2 + 1), this.camera);
    /** @param {THREE.Object3D} object */
    const visible = object => { for (let node = /** @type {THREE.Object3D | null} */ (object); node; node = node.parent) if (!node.visible) return false; return true; };
    ray.params.Line.threshold = 0.3;
    const hits = ray.intersectObjects([...this.walls.filter(visible), ...this.markers.filter(visible), ...this.passages.values()], false);
    const hit = (this.view === 'xray' ? hits.find(hit => hit.object.userData.contentId) : null) ?? hits[0];
    const fallback = hit ?? ray.intersectObjects(this.rooms, false)[0]; if (!fallback) return null;
    const roomId = String(fallback.object.userData.roomId), room = this.document.rooms.find(room => room.id === roomId); if (!room) return null;
    let point = fallback.point;
    if (!hit) {
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...orient([0, 1, 0], room)), new THREE.Vector3(...room.position));
      const centerPlane = ray.ray.intersectPlane(plane, new THREE.Vector3());
      if (centerPlane && toLocal(room, centerPlane.toArray()).every((value, axis) => Math.abs(value) < room.size[axis] / 2)) point = centerPlane;
    }
    return { roomId, localPoint: toLocal(room, point.toArray()), clientX, clientY,
      ...(hit?.object.userData.face ? { face: /** @type {import('../levelDocument.js').Face} */ (hit.object.userData.face) } : {}),
      ...(hit?.object.userData.contentId ? { contentId: String(hit.object.userData.contentId) } : {}),
      ...(hit?.object.userData.connectionId ? { connectionId: String(hit.object.userData.connectionId) } : {}) };
  }
  keyboardTarget() {
    if (!this.selected) return null;
    const bounds = this.renderer.domElement.getBoundingClientRect();
    const content = this.selectedContent === '@spawn' ? this.document?.playerSpawn : this.document?.entities.find(item => item.id === this.selectedContent) ?? (this.document?.formatVersion !== 1 ? this.document?.devices.find(item => item.id === this.selectedContent) : undefined)
      ?? (this.document ? storyPlacements(this.document).find(item => item.id === this.selectedContent) : undefined);
    return { roomId: this.selected, localPoint: content ? [...content.position] : [0, 0, 0], clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2, ...(this.selectedFace ? { face: this.selectedFace } : {}), ...(content ? { contentId: this.selectedContent } : {}), ...(this.selectedConnection ? { connectionId: this.selectedConnection } : {}) };
  }
  /** @param {string} roomId @param {number[] | null} point @param {boolean} [valid] */
  showPlacement(roomId, point, valid = true) {
    disposeObject(this.placementOverlay); this.placementOverlay = new THREE.Group(); this.scene.add(this.placementOverlay);
    const room = this.document?.rooms.find(room => room.id === roomId);
    if (room && point) {
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshBasicMaterial({ color: valid ? 0xffffff : 0xff4d66, depthTest: false, depthWrite: false }));
      marker.position.fromArray(toWorld(room, /** @type {[number, number, number]} */ (point))); this.placementOverlay.add(marker);
    }
    this.render();
  }
  /** @param {'select' | 'translate' | 'rotate' | 'resize'} mode */
  setMode(mode) {
    this.mode = mode;
    if (mode !== 'select') this.transform.setMode(mode === 'resize' ? 'scale' : mode);
    this.transform.setSpace(mode === 'resize' ? 'local' : 'world');
    this.transform.showX = true; this.transform.showY = true; this.transform.showZ = true;
    this.setSelection(this.selected);
  }
  /** @param {'xray' | 'cutaway' | 'solid'} view */
  setView(view) {
    this.view = view; this.grid.visible = view === 'xray';
    if (this.document) this.show(this.document);
  }
  /** @param {boolean} [selectedOnly] */
  /** Look at the whole mine from a fixed direction, keeping the frame-all distance.
   * @param {'iso' | 'top' | 'front' | 'side'} preset */
  viewFrom(preset) {
    const bounds = new THREE.Box3();
    for (const room of this.rooms) bounds.union(new THREE.Box3().setFromObject(room));
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3()).length();
    // A tiny offset keeps orbit controls stable when looking straight down.
    const direction = { iso: new THREE.Vector3(1, 0.85, 1), top: new THREE.Vector3(0, 1, 0.001), front: new THREE.Vector3(0, 0, 1), side: new THREE.Vector3(1, 0, 0) }[preset].normalize();
    this.camera.far = Math.max(3000, size * 8); this.camera.updateProjectionMatrix(); this.controls.maxDistance = Math.max(1500, size * 4);
    this.controls.target.copy(center); this.camera.position.copy(center).addScaledVector(direction, this.rooms.length > 1 ? this.fitDistance(center, direction) : Math.max(20, size * 1.1));
    this.controls.update(); this.render();
  }
  frame(selectedOnly = false) {
    const targets = selectedOnly ? this.selectedContent ? this.markers.filter(marker => marker.userData.contentId === this.selectedContent) : this.rooms.filter(room => room.userData.roomId === this.selected) : this.rooms;
    const bounds = new THREE.Box3();
    for (const room of targets) bounds.union(new THREE.Box3().setFromObject(room));
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3()).length();
    this.camera.far = Math.max(3000, size * 8); this.camera.updateProjectionMatrix(); this.controls.maxDistance = Math.max(1500, size * 4);
    const away = new THREE.Vector3(1, 0.85, 1).normalize();
    this.controls.target.copy(center); this.camera.position.copy(center).addScaledVector(away, targets.length > 1 ? this.fitDistance(center, away) : Math.max(20, size * 1.25));
    this.controls.update(); this.render();
  }
  dispose() {
    this.events.abort(); this.observer.disconnect(); this.transform.dispose(); this.controls.dispose();
    disposeObject(this.world); disposeObject(this.grid); disposeObject(this.selectionOverlay); disposeObject(this.placementOverlay); disposeObject(this.ghost); disposeObject(this.hover); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
