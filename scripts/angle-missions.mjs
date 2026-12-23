/** Give the missions eight-sided tunnels and caverns (level format 18).
 *
 * Reads each mission's square version and writes a .v18.json beside it; run it again after
 * changing a source file: `node scripts/angle-missions.mjs`. Rooms people built (control
 * rooms, reactors, offices, stores) stay square. Tunnels too narrow for their doorways grow
 * where the mine has space. A room that cannot take the shape is left alone and listed.
 * Signal Breach was converted by hand. */
import { readFileSync, writeFileSync } from 'node:fs';
import { validateLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';

const SOURCES = ['vector-foundry.v13', 'nightfall-reactor.v13', 'asterion-deepworks.v13', 'the-seal.v14', 'witness.v16', 'fabricator.v16', 'moving-day.v16', 'dead-signal.v16',
  'breaker-yard.v16', 'core-of-the-matter.v17', 'team-twin-valves.v15', 'team-deep-freight.v15', 'foundry-ring.v14', 'fighter-proving-ground.v7', 'bomber-drill.v7', 'crossfire-relay.v7',
  'mine-link.v1', 'relay-gate.v2', 'deep-relay.v2'];
const BUILT = /control|reactor|vault|records|office|reception|suite|dorm|annex|locker|cache|store|security|switch-room|valve-room|pressure-core|fabricator-core|core-gallery|relay-gallery|gatehouse|depot|deep-relay|uplink/;
const file = name => new URL(`../src/js/core/levels/documents/${name}.json`, import.meta.url);

for (const source of SOURCES) {
  let document = JSON.parse(readFileSync(file(source), 'utf8'));
  if (document.formatVersion === 1) Object.assign(document, { devices: [], doors: [], mission: { ...document.mission, type: 'relay-clear-and-exit', requiredDeviceIds: [] } });
  document.formatVersion = 18;
  const start = validateLevelDocument(document); if (!start.valid) throw new Error(`${source}: ${JSON.stringify(start.errors)}`);
  const square = [], kept = [], wider = [];
  for (const { id } of document.rooms) {
    const original = document.rooms.find(room => room.id === id);
    if (original.endOffset || original.prefab === 'box-room' && BUILT.test(id)) { kept.push(id); continue; }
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
  const name = source.replace(/v\d+$/, 'v18');
  writeFileSync(file(name), `${JSON.stringify(document, null, 2)}\n`);
  console.log(`${name}: ${document.rooms.filter(room => room.angledAlong).length} of ${document.rooms.length} eight-sided, ${wider.length} widened (${[...new Set(wider.map(item => item.split(' ')[1]))].join(' ')}); built or sloped: ${kept.join(', ') || 'none'}${square.length ? `; NO SPACE: ${square.join(', ')}` : ''}`);
}
