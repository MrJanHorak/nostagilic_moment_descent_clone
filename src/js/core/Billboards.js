import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WALL_THICKNESS } from './levels/document/LevelContent.js';
import { billboardsOf } from './levels/document/Billboard.js';
import { portFrame } from './levels/document/RoomMath.js';
import { posterCanvas } from './BillboardPosters.js';

/** Billboards on the walls: a rusted steel frame, a lamp and a poster. Everything stays closer to
 * the wall than a ship's radius, so there is nothing to collide with. The poster stands clear of
 * the ribs in a tunnel. Lamps only look lit; they add no light to the scene. */

/** @typedef {import('../levelDocument.js').BillboardDocument} BillboardDocument */

const FRAME = 0.16, FACE_DEPTH = 0.27, FRAME_DEPTH = 0.32, LAMP_DEPTH = 0.44;

/** Where a billboard hangs: the middle of its poster and the turn that faces it into the room.
 * @param {import('../levelDocument.js').RoomDocument} room @param {Pick<BillboardDocument, 'face' | 'offset'>} board
 * @returns {{ position: [number, number, number], turn: number }} */
export function billboardPlace(room, { face, offset }) {
  const frame = portFrame(room, face), position = /** @type {[number, number, number]} */ ([...frame.center]);
  position[frame.u] += offset[0]; position[frame.v] += offset[1]; position[frame.axis] -= frame.direction * WALL_THICKNESS;
  return { position, turn: frame.axis === 0 ? -frame.direction * Math.PI / 2 : frame.direction > 0 ? Math.PI : 0 };
}

/** Frame and lamp for a width, back flat on the wall at z = 0. @param {number} width */
function fittings(width) {
  const height = width / 2, box = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const hood = height / 2 + FRAME * 0.75, arms = width > 5 ? [-width / 4, width / 4] : [0];
  const steel = [box(width, height, FACE_DEPTH - 0.02, 0, 0, FACE_DEPTH / 2 - 0.01),
    ...[-1, 1].flatMap(side => [box(FRAME, height + FRAME * 2, FRAME_DEPTH, side * (width + FRAME) / 2, 0, FRAME_DEPTH / 2), box(width, FRAME, FRAME_DEPTH, 0, side * (height + FRAME) / 2, FRAME_DEPTH / 2)]),
    ...arms.map(x => box(width * 0.36, 0.07, 0.2, x, hood, LAMP_DEPTH - 0.1))];
  const lamps = arms.map(x => box(width * 0.32, 0.03, 0.12, x, hood - 0.05, LAMP_DEPTH - 0.08));
  const join = (/** @type {THREE.BufferGeometry[]} */ parts) => { const joined = mergeGeometries(parts, false); for (const part of parts) part.dispose(); return joined; };
  return { steel: join(steel), lamps: join(lamps) };
}

/** @param {import('./levels/document/Billboard.js').PosterId} poster */
function posterMaterial(poster) {
  const material = new THREE.MeshBasicMaterial({ color: 0xc9c4ba }); material.userData.poster = poster;
  const canvas = posterCanvas(poster); if (!canvas) return material; // The game server draws nothing.
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  material.map = texture; material.addEventListener('dispose', () => texture.dispose());
  return material;
}

/** Hang a level's billboards. Groups are named like the other fixtures, so a room out of sight hides its own.
 * @param {THREE.Group} root @param {import('../levelDocument.js').LevelDocument | null | undefined} level */
export default function buildBillboards(root, level) {
  const boards = billboardsOf(level); if (!level || !boards.length) return;
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a3a31, metalness: 0.55, roughness: 0.75 }), lamp = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  /** @type {Map<string, THREE.MeshBasicMaterial>} */ const posters = new Map();
  /** @type {Map<number, ReturnType<typeof fittings> & { face: THREE.PlaneGeometry }>} */ const sizes = new Map();
  for (const board of boards) {
    const room = level.rooms.find(room => room.id === board.roomId); if (!room) continue;
    let size = sizes.get(board.width); if (!size) { size = { ...fittings(board.width), face: new THREE.PlaneGeometry(board.width, board.width / 2) }; sizes.set(board.width, size); }
    let poster = posters.get(board.poster); if (!poster) { poster = posterMaterial(board.poster); posters.set(board.poster, poster); }
    const group = new THREE.Group(), place = billboardPlace(room, board); group.name = `@detail/${room.id}/billboard-${board.id}`; group.userData.billboardId = board.id;
    group.position.fromArray(place.position); group.rotation.y = place.turn;
    const face = new THREE.Mesh(size.face, poster); face.position.z = FACE_DEPTH;
    group.add(new THREE.Mesh(size.steel, steel), new THREE.Mesh(size.lamps, lamp), face); root.add(group);
  }
}
