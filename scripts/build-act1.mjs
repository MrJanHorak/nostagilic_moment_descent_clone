/** Act 1, missions 1–4: the original mines with the places added on December 24, 2026.
 * Starts from the older square files (kept for tests), adds rooms, robots and story, gives
 * tunnels and caverns eight sides, and writes the .v18.json files the game loads.
 * Run: node scripts/build-act1.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { validateLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';
import { angleRooms } from './lib/angleRooms.mjs';
import { kit, say, V, F, HAZARD, LAVA, WATER } from './lib/missionKit.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../src/js/core/levels/documents/${name}.json`, import.meta.url), 'utf8'));
const BUILT = /control|reactor|vault|cache|locker|store|security|alcove|signal-hall|chamber|-bay$/;

/** @param {any} source @param {ReturnType<typeof kit>} k @param {{ mission?: any, combat?: any, spawn?: any, story: any, already?: string[] }} changes */
function finish(source, k, { mission = {}, combat = {}, story, already = [] }) {
  const document = { ...source, formatVersion: 18, ...k.parts(), mission: { ...source.mission, ...mission }, combat: { ...source.combat, ...combat }, story };
  const exit = document.entities.findIndex(entity => entity.kind === 'exit'); document.entities.push(...document.entities.splice(exit, 1)); // The exit stays last.
  const result = validateLevelDocument(document);
  if (!result.valid) throw new Error(`${document.id}:\n${result.errors.map(error => `${error.path}: ${error.message}`).join('\n')}`);
  const { document: angled, square } = angleRooms(document, room => already.includes(room.id) || room.prefab === 'box-room' && BUILT.test(room.id));
  writeFileSync(new URL(`../src/js/core/levels/documents/${source.id}.v18.json`, import.meta.url), `${JSON.stringify(angled, null, 2)}\n`);
  console.log(`${source.id}: ${angled.rooms.length} spaces, ${angled.connections.length - angled.rooms.length + 1} loops, ${angled.entities.filter(entity => entity.kind === 'enemy').length} robots${square.length ? `, square for want of space: ${square.join(', ')}` : ''}`);
}
/** Replace a message's text, keeping its trigger. */
const reword = (story, id, text) => { const message = story.messages.find(message => message.id === id); if (!message) throw new Error(`No message ${id}`); message.text = text; };
const moveExit = (k, room, position) => Object.assign(k.entities.find(entity => entity.kind === 'exit'), { roomId: room.id, position });

// ── Mission 01 · Signal Breach ──────────────────────────────────────────
// The first minutes stay gentle. Then the gate opens onto the drowned hall: the size of the place, seen at once.
{
  const source = read('signal-breach.v13'), k = kit(source), story = structuredClone(source.story), P = 'sb';
  // Its tunnels were given eight sides by hand.
  const HAND = { 'arrival-shaft': { size: [10, 10, 10], angledAlong: 'y' }, 'overhead-gallery': { position: [0, 22, -16], size: [10, 10, 40], angledAlong: 'z' }, 'hall-shaft': { size: [10, 10, 10], angledAlong: 'y' }, arrival: { angledAlong: 'z' },
    'entry-tunnel': { size: [10, 10, 12], angledAlong: 'z' }, maintenance: { angledAlong: 'z' }, 'return-tunnel': { size: [10, 10, 12], angledAlong: 'z' }, 'supply-bay': { angledAlong: 'z' }, extraction: { angledAlong: 'z' } };
  for (const [id, shape] of Object.entries(HAND)) Object.assign(k.find(id), shape);
  const gate = k.find('extraction'); gate.label = 'Signal gate';
  const hall = k.room('drowned-hall', 'Drowned hall', [0, -12, -112], [64, 44, 64], 'industrial-blue', { negativeY: WATER, negativeZ: undefined });
  delete hall.surfaces.negativeZ;
  const mast = k.room('mast-control', 'Ridge mast', [-54, -2, -112], [20, 14, 20], 'industrial-red');
  const lift = k.room('ridge-lift', 'Ridge lift', [54, -24, -112], [20, 14, 20], 'industrial-blue', { positiveX: HAZARD });
  const store = k.room('sunken-store', 'Sunken store', [0, -28, -160], [12, 8, 12], 'industrial-green');
  k.bridge('outfall', 'Outfall tunnel', gate, hall, 2); k.bridge('mast-walk', 'Mast walk', hall, mast, 0); k.bridge('lift-walk', 'Lift walk', hall, lift, 0); k.bridge('store-crawl', 'Store crawl', hall, store, 2, 'industrial-green');
  k.relay('relay-mast', 'Ridge mast', mast.id, [-4, 0, 0]);
  k.door('lift-door', 'lift-walk-in', 'relay-mast'); k.door('store-panel', 'store-crawl-in', '@shot', { concealed: true });
  k.enemy('hall-scout-high', 'scout', hall.id, [-18, 6, 14]); k.enemy('hall-scout-low', 'scout', hall.id, [16, -8, -16]); k.enemy('mast-fighter', 'fighter', mast.id, [2, 1, -5]);
  k.ambush('drone-bay', 'Drone bay', hall, 2, -1, 'relay-mast', [['bay-scout-1', 'scout'], ['bay-scout-2', 'scout']], { at: [20, 4, 0] });
  k.pickup('gate-health', 'health', gate.id, [6, 0, -5]); k.pickup('drowned-ammo', 'pulseAmmo', hall.id, [0, 6, 0]); k.pickup('mast-health', 'health', mast.id, [5, -2, 5]);
  k.pickup('store-ammo', 'pulseAmmo', store.id, [-2, 0, 0]); k.pickup('store-health', 'health', store.id, [2, 0, 0]);
  moveExit(k, lift, [3, 0, 0]);
  reword(story, `${P}:msg-uplink`, "Uplink's live, but it's weak, and the first thing it's relaying isn't telemetry. It's a distress loop from inside the mine. Sweep the side bays, then find the old ridge mast through that gate.");
  reword(story, `${P}:msg-extraction`, "Gate's clear. The survey says there's a pump hall past here. Mast on one side, lift on the other. How big can it be?");
  story.messages.push(
    say(P, 'msg-drowned', V, "...That big. That isn't a pump hall, Two, it's a flooded cathedral. Nobody told me the Ridge went down this far. Mast control is on your left, up high.", { on: 'enter', roomId: hall.id }),
    say(P, 'msg-mast', F, "RIDGE MAST ACTIVE. DRONE BAY OPEN. PLEASE LEAVE BY THE LIFT. PLEASE DO NOT COME BACK.", { on: 'device', deviceId: 'relay-mast' }),
    say(P, 'msg-mast-vey', V, "It said please. Two scouts coming out of the far wall. The lift is across the hall, low on the other side. Bring it home, then we talk about why a mining AI guards an empty relay.", { on: 'device', deviceId: 'relay-mast' }));
  finish(source, k, { story, mission: { requiredDeviceIds: ['relay-signal', 'relay-mast'] }, combat: { initialPulseAmmo: 80, maxPulseAmmo: 140 }, already: ['repair-alcove', 'signal-hall', ...Object.keys(HAND)] });
}

// ── Mission 02 · Vector Foundry ─────────────────────────────────────────
// The climb now ends above the casting hall: cross over the melt, tip the ladle, slide down the slag chute.
{
  const source = read('vector-foundry.v13'), k = kit(source), story = structuredClone(source.story), P = 'vf';
  const gantry = k.find('extraction'); gantry.label = 'Upper gantry';
  const casting = k.room('casting-hall', 'Casting hall', [72, 30, -36], [52, 40, 52], 'industrial-red', { negativeY: LAVA });
  const ladle = k.room('ladle-control', 'Ladle control', [72, 34, -92], [22, 14, 22], 'industrial-green');
  const slag = k.room('slag-gallery', 'Slag gallery', [138, 6, -36], [28, 16, 28], 'industrial-red');
  const freight = k.room('freight-lift', 'Freight lift', [138, 6, -84], [22, 14, 22], 'industrial-blue', { negativeZ: HAZARD });
  const crane = k.room('crane-cache', 'Crane cab', [72, 42, 6], [12, 10, 12], 'industrial-green');
  k.bridge('gantry-walk', 'Gantry walk', gantry, casting, 0); k.bridge('ladle-walk', 'Ladle walk', casting, ladle, 2, 'industrial-green'); k.bridge('crane-crawl', 'Crane crawl', casting, crane, 2, 'industrial-green');
  k.ramp('slag-chute', 'Slag chute', casting, slag, 0, { from: [72, 18, -36] }); k.bridge('freight-walk', 'Freight walk', slag, freight, 2);
  k.relay('relay-ladle', 'Ladle release', ladle.id, [0, 0, -5]);
  k.door('slag-door', 'slag-chute-in', 'relay-ladle', { kind: 'force-field' }); k.door('crane-panel', 'crane-crawl-in', '@shot', { concealed: true });
  k.enemy('casting-bomber', 'bomber', casting.id, [12, 6, 10]); k.enemy('casting-scout-1', 'scout', casting.id, [-10, 10, -16]); k.enemy('casting-scout-2', 'scout', casting.id, [16, 0, -14]);
  k.enemy('ladle-fighter', 'fighter', ladle.id, [-5, 1, 5]); k.enemy('freight-fighter', 'fighter', freight.id, [5, 0, -4]);
  k.ambush('mould-bay', 'Mould store', casting, 2, 1, 'relay-ladle', [['mould-fighter', 'fighter'], ['mould-scout', 'scout']], { at: [-14, -4, 0] });
  k.generator('slag-fab', slag.id, [9, 0, 9], 'scout', 3, 4, 2);
  k.pickup('gantry-health', 'health', gantry.id, [4, -2, -5]); k.pickup('casting-ammo', 'pulseAmmo', casting.id, [0, 10, 0]); k.pickup('ladle-health', 'health', ladle.id, [6, 0, 6]); k.pickup('ladle-ammo', 'pulseAmmo', ladle.id, [-6, 0, -5]);
  k.pickup('slag-ammo', 'pulseAmmo', slag.id, [-8, 0, -8]); k.pickup('crane-health', 'health', crane.id, [-2, 0, 0]); k.pickup('crane-ammo', 'pulseAmmo', crane.id, [2, 0, 0]);
  moveExit(k, freight, [0, 0, -4]);
  reword(story, `${P}:msg-start`, "Same mine, second contract. The Consortium wants the foundry lift running so their 'recovery team' can follow you up. Climb, cross the casting hall, leave by the freight lift. And keep an ear on that distress loop.");
  reword(story, `${P}:msg-gate`, "Gantry's open. 'Not down.' That memo said the lower works were being closed. I think FOREMAN read it too.");
  story.messages.push(
    say(P, 'msg-casting', V, "Look at that. The whole floor is melt, and it's still hot after nine days. Something is keeping it fed. Stay high, and watch the one that throws bombs: leave the marked circle.", { on: 'enter', roomId: casting.id }),
    say(P, 'msg-ladle', F, "THE LADLE FEEDS THE LOWER HEATERS. THEY ARE WARM BECAUSE OF IT. PLEASE RELEASE IT SLOWLY.", { on: 'enter', roomId: ladle.id }),
    say(P, 'msg-released', V, "'They'? Two, did it say 'they'? Never mind, company behind you. The chute field is down. Out across the melt and down the slope.", { on: 'device', deviceId: 'relay-ladle' }),
    say(P, 'msg-slag', F, "THE GALLERY PRINTERS ARE AUTOMATIC. I HAVE ASKED THEM TO STOP. THEY ANSWER TO SOMEONE ELSE.", { on: 'enter', roomId: slag.id }));
  finish(source, k, { story, mission: { requiredDeviceIds: ['relay-lift', 'relay-control', 'relay-ladle'] }, combat: { initialPulseAmmo: 100, maxPulseAmmo: 160 } });
}

// ── Mission 03 · Nightfall Reactor ──────────────────────────────────────
// Shutdown moved to where a shutdown belongs: beside the core, past a ring of halls round solid shielding. The run back is the mission.
{
  const source = read('nightfall-reactor.v13'), k = kit(source), story = structuredClone(source.story), P = 'nr';
  const upper = k.find('upper-control'), ring = k.ring('ring', 'Containment ring', [24, 54, -20], [20, 14, 20], 'industrial-green');
  const core = k.room('core-chamber', 'Core chamber', [24, 54, -84], [40, 26, 40], 'industrial-red', { negativeY: LAVA, negativeZ: HAZARD });
  k.bridge('rod-shaft', 'Rod shaft', upper, ring.s, 1, 'industrial-red'); k.bridge('core-walk', 'Core walk', ring.n, core, 2, 'industrial-red');
  k.relay('relay-rods', 'Control rod release', upper.id, [6, 0, 5]); Object.assign(k.devices.find(device => device.id === 'relay-reactor'), { roomId: core.id, position: [0, 0, -10] });
  k.devices.push(k.devices.splice(k.devices.findIndex(device => device.id === 'relay-reactor'), 1)[0]); // Listed in the order they are used.
  k.door('rod-field', 'rod-shaft-in', 'relay-rods', { kind: 'force-field' });
  k.enemy('ring-fighter', 'fighter', ring.w.id, [-4, 1, 0]); k.enemy('ring-scout', 'scout', ring.e.id, [4, 0, -4]); k.enemy('ring-bomber', 'bomber', ring.ne.id, [3, 2, -3]);
  k.enemy('core-fighter-west', 'fighter', core.id, [-12, 2, -6]); k.enemy('core-fighter-east', 'fighter', core.id, [12, 4, -10]);
  k.ambush('shield-bay-west', 'West shield bay', ring.w, 0, -1, 'relay-reactor', [['bay-fighter', 'fighter']]); k.ambush('shield-bay-east', 'East shield bay', ring.e, 0, 1, 'relay-reactor', [['bay-scout-1', 'scout'], ['bay-scout-2', 'scout']]);
  k.pickup('ring-ammo', 'pulseAmmo', ring.nw.id, [-3, -2, -3]); k.pickup('ring-health', 'health', ring.se.id, [4, -2, 4]); k.pickup('core-ammo', 'pulseAmmo', core.id, [-14, 2, 12]); k.pickup('core-health', 'health', core.id, [14, 2, 12]);
  reword(story, `${P}:msg-start`, "Nightfall powers half the Ridge. The Consortium wants it shut down 'for safe recovery'. Clear the guards, open the coolant bypass, get past the containment ring and trigger shutdown at the core. Then you have sixty seconds to get back here.");
  reword(story, `${P}:msg-run`, "Reactor's going critical and the failsafe is live. Sixty seconds. Back round the ring, down both shafts, then west. Go!");
  Object.assign(story.messages.find(message => message.id === `${P}:msg-foreman-failsafe`).trigger, { roomId: core.id });
  story.messages.push(
    say(P, 'msg-rods', V, "Upper control, but no shutdown here; only the control rods. Pull them and the field on that shaft drops. The core is further up than the plans say.", { on: 'enter', roomId: upper.id }),
    say(P, 'msg-ring', F, "THIS RING IS SHIELDING. THE STONE IN THE MIDDLE IS BETWEEN YOU AND THE CORE. IT WILL ALSO BE BETWEEN YOU AND WHATEVER FOLLOWS YOU.", { on: 'enter', roomId: ring.s.id }));
  finish(source, k, { story, mission: { requiredDeviceIds: ['relay-coolant', 'relay-rods', 'relay-reactor'], escape: { triggerDeviceId: 'relay-reactor', durationSeconds: 75 } }, combat: { initialPulseAmmo: 110, maxPulseAmmo: 180 } });
}

// ── Mission 04 · Asterion Deepworks ─────────────────────────────────────
// The map was already the best in the game; it was empty. Now the lower circuit bites and the way out is contested.
{
  const source = read('asterion-deepworks.v13'), k = kit(source), story = structuredClone(source.story), P = 'dw';
  for (const [id, type, room, position] of [['deck-fighter', 'fighter', 'observation-deck', [10, 1, -10]], ['deck-scout', 'scout', 'observation-deck', [-10, 0, 10]], ['reservoir-bomber', 'bomber', 'coolant-reservoir', [0, 3, 10]], ['power-scout', 'scout', 'power-control', [-4, 0, -4]],
    ['cargo-fighter', 'fighter', 'cargo-marshalling', [4, 1, 3]], ['overlook-fighter', 'fighter', 'reactor-overlook', [0, 4, 3]], ['lower-scout', 'scout', 'lower-freight', [-3, 0, 0]], ['quay-bomber', 'bomber', 'extraction-quay', [8, 2, -7]]]) k.enemy(id, type, room, position);
  // The first destroyer that must fall: the radio teaches the flank.
  k.enemy('vault-destroyer', 'destroyer', 'reactor-vault', [8, 0, -6]);
  story.messages.push(say(P, 'msg-vault-destroyer', V, "Another security frame, right by the core. The front plate shrugs off everything. It turns slowly, so get in close, circle it and hit the back.", { on: 'enter', roomId: 'reactor-vault' }));
  k.generator('vault-fab', 'reactor-vault', [11, 0, 6], 'scout', 4, 5, 2); k.generator('concourse-fab', 'observation-deck', [12, 0, 12], 'fighter', 2, 8, 1);
  reword(story, `${P}:msg-rupture`, "It's rupturing. Seventy-five seconds to the south quay, and the overhead hatch is your quickest way. They'll be waiting. Move!");
  finish(source, k, { story, mission: { requiredEnemyIds: [...source.mission.requiredEnemyIds, 'vault-destroyer'], escape: { triggerDeviceId: 'primary-reactor', durationSeconds: 75 } }, combat: { initialPulseAmmo: 140 } });
}
