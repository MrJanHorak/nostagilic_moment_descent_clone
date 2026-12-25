/** The starter worlds of the level designer: small mines that already work, with room left to build.
 * Run `node scripts/build-starter-worlds.mjs` after changing one; the designer loads the JSON it writes.
 * Every starter must be flyable from start to exit as it is (tests/starter-worlds.test.mjs). */
import { writeFileSync } from 'node:fs';
import { serializeLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';
import { kit, HAZARD, LAVA, WATER } from './lib/missionKit.mjs';
import { angleRooms } from './lib/angleRooms.mjs';

/** @param {string} key @param {string} name @param {ReturnType<typeof kit>} k @param {any} rest @param {string[]} [built] rooms that stay square */
function starter(key, name, k, { spawn, required = [], devices = [], ...mission }, built = []) {
  const { document } = angleRooms({
    formatVersion: 18, id: 'custom-mine', name, rooms: k.rooms, connections: k.connections, devices: k.devices, doors: k.doors, entities: k.entities, ...(k.generators.length ? { generators: k.generators } : {}),
    playerSpawn: { roomId: spawn[0], position: spawn[1], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: required, requiredDeviceIds: devices, exitId: 'exit', ...mission },
    combat: { pulseDamage: 10, initialPulseAmmo: 100, maxPulseAmmo: 250 },
  }, room => built.includes(room.id));
  writeFileSync(new URL(`../src/js/editor/starters/${key}.json`, import.meta.url), `${JSON.stringify(JSON.parse(serializeLevelDocument(document)), null, 1)}\n`);
  console.log(`${key}: ${document.rooms.length} spaces, ${document.entities.filter(entity => entity.kind === 'enemy').length} robots, ${document.rooms.filter(room => room.angledAlong).length} eight-sided`);
}
const exit = (k, room, position) => k.entities.push({ id: 'exit', kind: 'exit', roomId: room.id, position, radius: 1.5 });

{ // One line: start, cavern, locked door, exit. A hidden store shows how secrets work.
  const k = kit();
  const dock = k.room('dock', 'Landing dock', [0, 0, 0], [20, 12, 20]);
  const cavern = k.room('cavern', 'Old cavern', [0, 0, -44], [28, 16, 28], 'industrial-green');
  const way = k.room('way-out', 'Way out', [0, 0, -86], [20, 12, 20], 'industrial-blue', { negativeZ: HAZARD });
  const store = k.room('hidden-store', 'Hidden store', [36, 0, -44], [12, 10, 12], 'industrial-green');
  k.bridge('entry-tunnel', 'Entry tunnel', dock, cavern, 2); k.bridge('exit-tunnel', 'Exit tunnel', cavern, way, 2); k.bridge('store-tunnel', 'Store tunnel', cavern, store, 0);
  k.relay('cavern-relay', 'Exit door power', cavern.id, [-9, 0, -6]);
  k.door('exit-door', 'exit-tunnel-in', 'cavern-relay'); k.door('store-door', 'store-tunnel-in', '@shot', { concealed: true });
  k.enemy('cavern-scout', 'scout', cavern.id, [6, 1, -6]); k.enemy('way-scout', 'scout', way.id, [5, 0, -5]);
  k.pickup('dock-ammo', 'pulseAmmo', dock.id, [5, -3, 3]); k.pickup('store-health', 'health', store.id, [0, 0, 0]);
  exit(k, way, [0, 0, -5]);
  starter('first-dig', 'First Dig', k, { spawn: [dock.id, [0, 0, 5]], devices: ['cavern-relay'] }, [store.id]);
}
{ // A loop round solid rock, so a chase never ends in a dead end.
  const k = kit(), size = [22, 14, 22];
  const south = k.room('south-hall', 'South hall', [0, 0, 0], [26, 14, 26]);
  const west = k.room('west-hall', 'West hall', [-46, 0, -46], size, 'industrial-green'), east = k.room('east-hall', 'East hall', [46, 0, -46], size, 'industrial-red');
  const north = k.room('north-hall', 'North hall', [0, 0, -92], [26, 14, 26]);
  const sw = k.room('south-west-bend', 'South-west bend', [-46, 0, 0], [14, 12, 14]), se = k.room('south-east-bend', 'South-east bend', [46, 0, 0], [14, 12, 14]);
  const nw = k.room('north-west-bend', 'North-west bend', [-46, 0, -92], [14, 12, 14]), ne = k.room('north-east-bend', 'North-east bend', [46, 0, -92], [14, 12, 14]);
  k.bridge('ring-1', 'Ring tunnel 1', south, sw, 0); k.bridge('ring-2', 'Ring tunnel 2', sw, west, 2); k.bridge('ring-3', 'Ring tunnel 3', west, nw, 2); k.bridge('ring-4', 'Ring tunnel 4', nw, north, 0);
  k.bridge('ring-5', 'Ring tunnel 5', north, ne, 0); k.bridge('ring-6', 'Ring tunnel 6', ne, east, 2); k.bridge('ring-7', 'Ring tunnel 7', east, se, 2); k.bridge('ring-8', 'Ring tunnel 8', se, south, 0);
  k.relay('west-relay', 'West ring power', west.id, [0, 0, 0]); k.relay('east-relay', 'East ring power', east.id, [0, 0, 0]);
  k.enemy('west-scout', 'scout', west.id, [-6, 1, -5]); k.enemy('east-fighter', 'fighter', east.id, [6, 1, -5]); k.enemy('north-scout', 'scout', north.id, [0, 1, 0]);
  k.pickup('south-ammo', 'pulseAmmo', south.id, [8, -3, -6]); k.pickup('north-health', 'health', north.id, [-8, -3, 6]); k.pickup('north-ammo', 'pulseAmmo', north.id, [8, -3, 6]);
  exit(k, south, [0, 0, -8]);
  starter('ring-run', 'Ring Run', k, { spawn: [south.id, [0, 0, 6]], devices: ['west-relay', 'east-relay'] });
}
{ // Straight down: three levels on one shaft.
  const k = kit();
  const top = k.room('top-landing', 'Top landing', [0, 0, 0], [22, 12, 22], 'industrial-blue', { negativeY: HAZARD });
  const gallery = k.room('middle-gallery', 'Middle gallery', [0, -40, 0], [30, 14, 30], 'industrial-green');
  const pumps = k.room('pump-room', 'Pump room', [44, -40, 0], [18, 12, 18]);
  const lake = k.room('underground-lake', 'Underground lake', [0, -84, 0], [32, 18, 32], 'industrial-green', { negativeY: WATER });
  const lift = k.room('lift-bay', 'Lift bay', [0, -84, -46], [18, 12, 18], 'industrial-blue', { negativeZ: HAZARD });
  k.bridge('upper-shaft', 'Upper shaft', top, gallery, 1); k.bridge('pump-tunnel', 'Pump tunnel', gallery, pumps, 0); k.bridge('lower-shaft', 'Lower shaft', gallery, lake, 1); k.bridge('lift-tunnel', 'Lift tunnel', lake, lift, 2);
  k.relay('pump-relay', 'Shaft field switch', pumps.id, [4, 0, 0]); k.door('shaft-field', 'lower-shaft-in', 'pump-relay', { kind: 'force-field' });
  k.enemy('gallery-scout', 'scout', gallery.id, [-9, 1, -9]); k.enemy('pump-scout', 'scout', pumps.id, [-3, 1, -5]); k.enemy('lake-bomber', 'bomber', lake.id, [9, 2, -9]);
  k.pickup('gallery-ammo', 'pulseAmmo', gallery.id, [-9, -3, 9]); k.pickup('lake-health', 'health', lake.id, [-10, -2, 8]);
  exit(k, lift, [0, 0, -4]);
  starter('the-shaft', 'The Shaft', k, { spawn: [top.id, [0, 0, 7]], devices: ['pump-relay'] }, [pumps.id, lift.id]);
}
{ // One big hall, three wings: fly them in any order.
  const k = kit();
  const hall = k.room('great-hall', 'Great hall', [0, 0, 0], [40, 22, 40], 'industrial-blue');
  const gate = k.room('gate', 'Gate', [0, 0, 46], [18, 12, 18], 'industrial-blue', { positiveZ: HAZARD });
  const west = k.room('west-wing', 'West wing', [-52, 0, 0], [22, 14, 22], 'industrial-green'), east = k.room('east-wing', 'East wing', [52, 0, 0], [22, 14, 22], 'industrial-red');
  const north = k.room('north-wing', 'North wing', [0, 0, -52], [22, 14, 22]);
  const loft = k.room('loft', 'Loft', [0, 34, 0], [18, 12, 18], 'industrial-green');
  k.bridge('gate-tunnel', 'Gate tunnel', gate, hall, 2); k.bridge('west-tunnel', 'West tunnel', hall, west, 0); k.bridge('east-tunnel', 'East tunnel', hall, east, 0); k.bridge('north-tunnel', 'North tunnel', hall, north, 2); k.bridge('loft-shaft', 'Loft shaft', hall, loft, 1);
  k.relay('west-relay', 'West wing power', west.id, [-5, 0, 0]); k.relay('east-relay', 'East wing power', east.id, [5, 0, 0]); k.relay('north-relay', 'North wing power', north.id, [0, 0, -5]);
  k.door('north-door', 'north-tunnel-in', '@shot');
  k.enemy('west-scout', 'scout', west.id, [0, 2, -6]); k.enemy('east-fighter', 'fighter', east.id, [0, 1, 6]); k.enemy('north-bomber', 'bomber', north.id, [-6, 1, 5]); k.enemy('hall-scout', 'scout', hall.id, [-12, 4, -12]);
  k.pickup('hall-ammo', 'pulseAmmo', hall.id, [12, -6, 12]); k.pickup('loft-health', 'health', loft.id, [0, 0, 0]); k.pickup('north-ammo', 'pulseAmmo', north.id, [6, -3, 6]);
  exit(k, gate, [0, 0, -4]);
  starter('crossroads', 'Crossroads', k, { spawn: [gate.id, [0, 0, 5]], devices: ['west-relay', 'east-relay', 'north-relay'] }, [gate.id]);
}
{ // Blow the reactor, then race home by the way that opens.
  const k = kit();
  const pad = k.room('launch-pad', 'Launch pad', [0, 0, 0], [22, 12, 22], 'industrial-blue');
  const foundry = k.room('foundry', 'Foundry', [0, 0, -48], [30, 18, 30], 'industrial-red', { negativeY: LAVA });
  const control = k.room('control-room', 'Control room', [-46, 0, -48], [16, 10, 16]);
  const vault = k.room('reactor-vault', 'Reactor vault', [0, 0, -100], [28, 18, 28], 'industrial-red', { negativeZ: HAZARD });
  const turn = k.room('far-turn', 'Far turn', [46, 0, -100], [14, 12, 14], 'industrial-green'), near = k.room('near-turn', 'Near turn', [46, 0, 0], [14, 12, 14], 'industrial-green');
  k.bridge('foundry-tunnel', 'Foundry tunnel', pad, foundry, 2); k.bridge('control-tunnel', 'Control tunnel', foundry, control, 0); k.bridge('vault-tunnel', 'Vault tunnel', foundry, vault, 2);
  k.bridge('escape-1', 'Escape tunnel 1', vault, turn, 0); k.bridge('escape-2', 'Escape tunnel 2', turn, near, 2); k.bridge('escape-3', 'Escape tunnel 3', near, pad, 0);
  k.relay('vault-relay', 'Vault door switch', control.id, [-3, 0, 0]); k.reactor('reactor', 'Destroy the reactor', vault.id, [0, 0, -5], 100);
  k.door('vault-door', 'vault-tunnel-in', 'vault-relay'); k.door('escape-door', 'escape-1-in', 'reactor');
  k.enemy('foundry-scout', 'scout', foundry.id, [9, 2, -9]); k.enemy('control-scout', 'scout', control.id, [2, 0, -4]); k.enemy('vault-fighter', 'fighter', vault.id, [-8, 2, 4]);
  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [6, -3, -4]); k.pickup('control-health', 'health', control.id, [2, 0, 4]); k.pickup('vault-ammo', 'pulseAmmo', vault.id, [8, 0, 8]);
  exit(k, pad, [-6, 0, 0]);
  starter('reactor-run', 'Reactor Run', k, { spawn: [pad.id, [0, 0, 6]], devices: ['vault-relay', 'reactor'], escape: { triggerDeviceId: 'reactor', durationSeconds: 75 } }, [control.id, vault.id]);
}
