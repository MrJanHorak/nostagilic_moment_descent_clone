import { validateLevelDocument } from '../../src/js/core/levels/document/validateLevelDocument.js';

/** Give a valid format-18 document's rooms eight sides, except those `keep` names and sloped tunnels.
 * Tunnels too narrow for their doorways grow where the mine has space; a room that cannot take the
 * shape stays square. @param {any} document @param {(room: any) => boolean} keep */
export function angleRooms(document, keep) {
  const start = validateLevelDocument(document); if (!start.valid) throw new Error(`${document.id}: ${JSON.stringify(start.errors)}`);
  const square = [], kept = [], wider = [];
  for (const { id } of document.rooms) {
    const original = document.rooms.find(room => room.id === id);
    if (original.endOffset || keep(original)) { kept.push(id); continue; }
    const ends = document.connections.flatMap(link => [link.a, link.b]).filter(end => end.roomId === id).map(end => end.port);
    // A small room open above and below is a shaft; otherwise along the corridor, or the longer way.
    const along = original.prefab === 'box-room' ? original.size[0] < 12 && ends.length && ends.every(port => port.endsWith('Y')) ? 1 : original.size[0] > original.size[2] ? 0 : 2 : 2;
    const across = [0, 1, 2].filter(axis => axis !== along);
    const done = [0, 0.5, 1, 1.5, 2].some(extra => {
      const next = structuredClone(document), room = next.rooms.find(room => room.id === id);
      room.angledAlong = 'xyz'[along];
      if (extra) for (const axis of across) if (room.size[axis] < 12) room.size[axis] += extra;
      if (!validateLevelDocument(next).valid) return false;
      document = next; if (extra) wider.push(`${id} +${extra}`); return true;
    });
    if (!done) square.push(id);
  }
  return { document, square, kept, wider };
}
