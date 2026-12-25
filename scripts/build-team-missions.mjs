// Team missions (Phase 4 step 5): reproducible authoring script for the co-op
// missions built around linked relays. The runtime loads the
// validated JSON snapshots it writes. Run: node scripts/build-team-missions.mjs
import { kit, write, say, V, F, HAZARD } from './lib/missionKit.mjs';

// ── Team 01 · Twin Valves ────────────────────────────────────────────────
// A pump station whose pressure core opens only when both valves turn together.
// West and east wings split the team; the core joins them; the drop is the exit.
{
  const k = kit();
  const drop = k.room('kestrel-drop', 'Kestrel drop', [0, 0, 0], [28, 14, 28], 'industrial-blue', { negativeZ: HAZARD });
  const westPumps = k.room('west-pumphouse', 'West pumphouse', [-60, 0, 0], [28, 16, 28], 'industrial-green', { negativeY: { color: 0x217cba, pattern: 'water' } });
  const eastPumps = k.room('east-pumphouse', 'East pumphouse', [60, 0, 0], [28, 16, 28], 'industrial-green', { negativeY: { color: 0x217cba, pattern: 'water' } });
  const westValve = k.room('west-valve-room', 'West valve room', [-66, 0, -64], [20, 12, 20]);
  const eastValve = k.room('east-valve-room', 'East valve room', [66, 0, -64], [20, 12, 20]);
  const core = k.room('pressure-core', 'Pressure core', [0, 0, -64], [44, 32, 44], 'industrial-red', { negativeZ: HAZARD });
  // The second pair pulls the team apart again, this time up and down.
  const upper = k.room('upper-bleed-room', 'Upper bleed', [0, 46, -64], [20, 14, 20], 'industrial-green');
  const lower = k.room('lower-bleed-room', 'Lower bleed', [0, -46, -64], [20, 14, 20], 'industrial-green', { negativeY: { color: 0x217cba, pattern: 'water' } });
  const release = k.room('release-chamber', 'Release chamber', [0, 0, -124], [32, 18, 32], 'industrial-red', { negativeZ: HAZARD });
  k.bridge('west-walk', 'West walk', drop, westPumps, 0);
  k.bridge('east-walk', 'East walk', drop, eastPumps, 0);
  k.bridge('west-riser', 'West riser', westPumps, westValve, 2, 'industrial-green');
  k.bridge('east-riser', 'East riser', eastPumps, eastValve, 2, 'industrial-green');
  k.bridge('west-core-line', 'West core line', westValve, core, 0, 'industrial-red');
  k.bridge('east-core-line', 'East core line', core, eastValve, 0, 'industrial-red');
  k.bridge('upper-pipe', 'Upper pipe', core, upper, 1, 'industrial-green'); k.bridge('lower-pipe', 'Lower pipe', core, lower, 1, 'industrial-green');
  k.bridge('release-walk', 'Release walk', core, release, 2, 'industrial-red');
  k.bridge('core-return', 'Core return', core, drop, 2, 'industrial-red');

  k.relay('west-valve', 'West valve', westValve.id, [-4, 0, -4]);
  k.relay('east-valve', 'East valve', eastValve.id, [4, 0, -4]);
  k.relay('upper-bleed', 'Upper bleed valve', upper.id, [4, 0, -4]);
  k.relay('lower-bleed', 'Lower bleed valve', lower.id, [-4, 0, -4]);
  k.relay('core-release', 'Pressure release', release.id, [0, 0, -9]);
  k.door('west-core-gate', 'west-core-line-in', 'west-valve');
  k.door('east-core-gate', 'east-core-line-out', 'east-valve');
  k.door('release-gate', 'release-walk-in', 'upper-bleed');
  k.door('return-gate', 'core-return-in', 'core-release', { kind: 'force-field' });

  k.enemy('west-scout', 'scout', westPumps.id, [8, 0, -8]); k.enemy('west-bomber', 'bomber', westPumps.id, [-7, 2, 6]);
  k.enemy('east-scout', 'scout', eastPumps.id, [-8, 0, -8]); k.enemy('east-bomber', 'bomber', eastPumps.id, [7, 2, 6]);
  k.enemy('west-guard', 'fighter', westValve.id, [4, 1, 4]);
  k.enemy('east-guard', 'fighter', eastValve.id, [-4, 1, 4]);
  k.enemy('core-bomber', 'bomber', core.id, [-14, 6, 12]);
  k.enemy('core-warden', 'destroyer', core.id, [12, 0, 2]); k.enemy('core-warden-high', 'destroyer', core.id, [-12, 6, -12]);
  k.enemy('upper-guard', 'fighter', upper.id, [-4, 0, 4]); k.enemy('lower-guard', 'fighter', lower.id, [4, 1, 4]);
  k.enemy('release-destroyer', 'destroyer', release.id, [8, 0, 4]);
  k.generator('core-fab', core.id, [17, -8, 17], 'scout', 6, 6, 2); k.generator('release-fab', release.id, [-11, 0, 11], 'fighter', 4, 7, 2);
  k.ambush('west-pump-bay', 'West pump bay', westPumps, 0, -1, 'west-valve', [['west-bay-scout-1', 'scout'], ['west-bay-scout-2', 'scout']]);
  k.ambush('east-pump-bay', 'East pump bay', eastPumps, 0, 1, 'east-valve', [['east-bay-scout-1', 'scout'], ['east-bay-scout-2', 'scout']]);
  k.ambush('drop-bay', 'Steam bay', core, 0, 1, 'core-release', [['steam-fighter-1', 'fighter'], ['steam-fighter-2', 'fighter']], { at: [0, -10, 0], size: [14, 9, 16] });

  k.pickup('drop-ammo', 'pulseAmmo', drop.id, [-8, 0, 8]); k.pickup('drop-repair', 'health', drop.id, [8, 0, 8]);
  k.pickup('west-ammo', 'pulseAmmo', westPumps.id, [-6, 0, 10]); k.pickup('east-ammo', 'pulseAmmo', eastPumps.id, [6, 0, 10]);
  k.pickup('west-repair', 'health', westValve.id, [-6, 0, 6]); k.pickup('east-repair', 'health', eastValve.id, [6, 0, 6]);
  k.pickup('core-repair', 'health', core.id, [-16, 0, -16]); k.pickup('core-ammo', 'pulseAmmo', core.id, [16, 0, -16]); k.pickup('core-repair-2', 'health', core.id, [-16, 0, 16]);
  k.pickup('upper-ammo', 'pulseAmmo', upper.id, [-5, 0, -5]); k.pickup('lower-ammo', 'pulseAmmo', lower.id, [5, 0, -5]);
  k.pickup('release-repair', 'health', release.id, [11, 0, 11]); k.pickup('release-ammo', 'pulseAmmo', release.id, [-11, 0, -11]);
  k.entities.push({ id: 'drop-exit', kind: 'exit', roomId: drop.id, position: [0, 0, 10], radius: 2 });

  const P = 'tv';
  const story = {
    messages: [
      say(P, 'msg-start', V, "Side job while the Seal survivors recover: Asterion's west pump station is leaking pressure into the lower works. The core only vents if both valves turn together. Split up: one of you west, one east.", { on: 'start' }),
      say(P, 'msg-west', F, "WEST VALVE. IT WILL HOLD FOR TWELVE SECONDS. THE EAST VALVE MUST TURN BEFORE IT LETS GO.", { on: 'enter', roomId: westValve.id }),
      say(P, 'msg-east', F, "EAST VALVE. THE CONSORTIUM BUILT THIS STATION SO NO ONE PILOT COULD OPEN IT. THEY DID NOT EXPECT FRIENDS.", { on: 'enter', roomId: eastValve.id }),
      say(P, 'msg-linked', V, "Both valves are open, and so are the core lines. Meet in the middle.", { on: 'device', deviceId: 'east-valve' }),
      say(P, 'msg-core', V, "Two heavies in the pressure core. One of you hold its eye, the other get behind it. Then two bleed valves: one straight up, one straight down.", { on: 'enter', roomId: core.id }),
      say(P, 'msg-release', F, "PRESSURE VENTING. THE CORE WILL FLOOD WITH STEAM IN FIFTY SECONDS. THE RETURN LINE IS OPEN. GO HOME.", { on: 'device', deviceId: 'core-release' }),
      say(P, 'msg-bleed', F, "UPPER BLEED. SOMEONE MUST TURN THE LOWER ONE. ONE HUNDRED METRES BELOW YOU. TEN SECONDS. TRUST EACH OTHER.", { on: 'enter', roomId: upper.id }),
      say(P, 'msg-chamber', V, "Release chamber's open. One heavy, one fabricator. Whoever's hurt stays back; whoever isn't, circle.", { on: 'device', deviceId: 'lower-bleed' }),
    ],
    logs: [
      { id: `${P}:log-design`, roomId: westPumps.id, position: [6, 0, 6], title: 'Station design note',
        text: "Two-valve interlock per Consortium safety standard 12: no single operator may vent the core. Valves must be turned within twelve seconds of each other. Lone technicians: request a partner or don't touch it." },
      { id: `${P}:log-shift`, roomId: eastValve.id, position: [6, 0, 0], title: 'Shift note',
        text: "Mara's on west, I'm on east, radio check every five minutes. If FOREMAN shuts the station again we turn them together and walk out through the core. — D." },
    ],
    survivors: [{ id: `${P}:miner-dario`, roomId: eastPumps.id, position: [-6, 0, 6], name: 'Dario Mensah' }],
  };
  write({ formatVersion: 16, id: 'team-twin-valves', name: 'Twin Valves', rooms: k.rooms, connections: k.connections, devices: k.devices, doors: k.doors, entities: k.entities, generators: k.generators,
    playerSpawn: { roomId: drop.id, position: [0, 0, 6], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['core-warden', 'core-warden-high', 'release-destroyer'], requiredDeviceIds: ['west-valve', 'east-valve', 'upper-bleed', 'lower-bleed', 'core-release'], exitId: 'drop-exit',
      escape: { triggerDeviceId: 'core-release', durationSeconds: 50 }, linkedRelays: [{ ids: ['west-valve', 'east-valve'], windowSeconds: 12 }, { ids: ['upper-bleed', 'lower-bleed'], windowSeconds: 10 }] },
    combat: { pulseDamage: 10, initialPulseAmmo: 200, maxPulseAmmo: 320 }, story }, 'team-twin-valves.v16.json');
}

// ── Team 02 · Deep Freight ───────────────────────────────────────────────
// Where Asset Protection came in. Two cranes (north and south) lower the freight
// shaft together; two rail switches (west and east) unlock the deep line; the line
// release starts a 75-second escape up the maintenance lift to the dock.
{
  const k = kit();
  const dock = k.room('freight-dock', 'Freight dock', [0, 0, 0], [32, 16, 32], 'industrial-blue', { negativeZ: HAZARD });
  const north = k.room('north-crane', 'North crane', [0, 0, -52], [24, 14, 24], 'industrial-green');
  const south = k.room('south-crane', 'South crane', [0, 0, 52], [24, 14, 24], 'industrial-green');
  const hold = k.room('cargo-hold', 'Cargo hold', [0, -44, 0], [32, 16, 32], 'industrial-red');
  const rail = k.room('rail-control', 'Rail control', [-52, -44, 0], [20, 14, 20], 'industrial-red');
  const switches = k.room('switch-room', 'Switch room', [52, -44, 0], [20, 14, 20], 'industrial-red', { negativeY: { color: 0xb53c12, pattern: 'lava' } });
  const line = k.room('deep-line', 'Deep freight line', [0, -44, -52], [24, 16, 32], 'industrial-blue', { negativeZ: HAZARD });
  k.bridge('north-gantry', 'North gantry', dock, north, 2);
  k.bridge('south-gantry', 'South gantry', dock, south, 2);
  k.bridge('freight-shaft', 'Freight shaft', dock, hold, 1);
  k.bridge('rail-walk', 'Rail walk', hold, rail, 0, 'industrial-red');
  k.bridge('switch-walk', 'Switch walk', hold, switches, 0, 'industrial-red');
  k.bridge('freight-lock', 'Freight lock', hold, line, 2, 'industrial-red');
  k.bridge('maintenance-lift', 'Maintenance lift', line, north, 1, 'industrial-green');
  // The end of the line: a marshalling yard, and what the Consortium parked in it.
  const yard = k.room('line-yard', 'Marshalling yard', [0, -40, -116], [56, 34, 48], 'industrial-red', { negativeZ: HAZARD });
  const westSiding = k.room('west-siding', 'West siding', [-40, -44, -116], [24, 18, 28], 'industrial-red'), eastSiding = k.room('east-siding', 'East siding', [40, -44, -116], [24, 18, 28], 'industrial-red');
  k.bridge('yard-lead', 'Yard lead', line, yard, 2, 'industrial-red'); k.merge('west-points', yard, westSiding, 0); k.merge('east-points', yard, eastSiding, 0);

  k.relay('crane-north', 'North crane', north.id, [0, 0, -6]);
  k.relay('crane-south', 'South crane', south.id, [0, 0, 6]);
  k.relay('rail-west', 'West rail switch', rail.id, [-4, 0, 4]);
  k.relay('rail-east', 'East rail switch', switches.id, [4, 0, 4]);
  k.relay('line-release', 'Line release', yard.id, [0, -4, -18]);
  k.door('dock-door', 'north-gantry-in', '@shot');
  k.door('shaft-field', 'freight-shaft-in', 'crane-north', { kind: 'force-field' });
  k.door('lock-door', 'freight-lock-in', 'rail-west');
  k.door('lift-field', 'maintenance-lift-in', 'line-release', { kind: 'force-field' });

  k.enemy('freight-hauler', 'boss', yard.id, [0, 4, -8]); k.enemy('siding-guard', 'fighter', westSiding.id, [-3, 0, -6]);
  k.generator('hold-fab', hold.id, [0, 0, 11], 'scout', 3, 12, 1); k.generator('siding-fab', eastSiding.id, [4, 0, 8], 'scout', 4, 9, 1);
  k.ambush('dock-hold', 'Dock hold', dock, 0, 1, 'line-release', [['hold-bay-fighter', 'fighter'], ['hold-bay-scout', 'scout']]);
  k.ambush('crane-hold', 'Crane hold', north, 0, -1, 'line-release', [['crane-bay-scout-1', 'scout'], ['crane-bay-scout-2', 'scout']]);
  k.enemy('north-scout', 'scout', north.id, [6, 0, 4]);
  k.enemy('south-bomber', 'bomber', south.id, [-6, 2, -4]);
  k.enemy('hold-fighter-west', 'fighter', hold.id, [-8, 0, -8]);
  k.enemy('hold-fighter-east', 'fighter', hold.id, [8, 2, -8]);
  k.enemy('rail-scout', 'scout', rail.id, [4, 0, -4]);
  k.enemy('switch-fighter', 'fighter', switches.id, [-4, 2, -4]);
  k.enemy('line-destroyer', 'destroyer', line.id, [0, 0, -4]);
  k.enemy('line-bomber', 'bomber', line.id, [-6, 3, -11]);

  k.pickup('dock-ammo', 'pulseAmmo', dock.id, [-8, 0, 8]); k.pickup('dock-repair', 'health', dock.id, [8, 0, 8]);
  k.pickup('north-ammo', 'pulseAmmo', north.id, [-6, 0, 6]); k.pickup('south-repair', 'health', south.id, [6, 0, -6]);
  k.pickup('hold-ammo', 'pulseAmmo', hold.id, [-10, 0, 10]); k.pickup('hold-repair', 'health', hold.id, [10, 0, 10]); k.pickup('hold-repair-2', 'health', hold.id, [-12, 0, 0]);
  k.pickup('rail-repair', 'health', rail.id, [-6, 0, -6]); k.pickup('switch-repair', 'health', switches.id, [6, 3, 0]); k.pickup('switch-ammo', 'pulseAmmo', switches.id, [6, 3, -6]);
  for (const [id, room, x, kind] of [['yard-repair-west', westSiding, -6, 'health'], ['yard-ammo-west', westSiding, 5, 'pulseAmmo'], ['yard-repair-east', eastSiding, 6, 'health'], ['yard-ammo-east', eastSiding, -5, 'pulseAmmo']]) k.pickup(id, kind, room.id, [x, -4, -10]);
  k.pickup('yard-repair-gate', 'health', yard.id, [12, -8, 18]);
  k.pickup('line-ammo', 'pulseAmmo', line.id, [-8, 0, 10]);
  k.pickup('line-repair', 'health', line.id, [8, 0, 10]); k.pickup('line-repair-2', 'health', line.id, [8, 0, -8]);
  k.entities.push({ id: 'dock-exit', kind: 'exit', roomId: dock.id, position: [-10, 0, -2], radius: 2 });

  const P = 'df';
  const story = {
    messages: [
      say(P, 'msg-start', V, "This is where Asset Protection got in: the deep freight line. Close it for good. The cranes lower the freight shaft, but only both at once. Someone take north, someone take south.", { on: 'start' }),
      say(P, 'msg-shaft', F, "SHAFT LOWERED. THE CARGO HOLD IS STILL THEIRS.", { on: 'device', deviceId: 'crane-north' }),
      say(P, 'msg-hold', V, "Two rail switches, west and east. Same trick: together, inside eight seconds. The switch room floor is slag, so mind your shields.", { on: 'enter', roomId: hold.id }),
      say(P, 'msg-lock', F, "FREIGHT LOCK OPEN. THE DEEP LINE RUNS STRAIGHT TO THE CONSORTIUM YARD. I HAVE NEVER SEEN THE OTHER END.", { on: 'device', deviceId: 'rail-west' }),
      say(P, 'msg-line', V, "Far end of this hall is the marshalling yard. The release is in there, and so is whatever they shipped last.", { on: 'enter', roomId: line.id }),
      say(P, 'msg-release', F, "LINE SEALING. THE YARD WILL VENT THE TUNNEL IN SEVENTY-FIVE SECONDS. THE LIFT IS OPEN. TAKE YOUR FRIENDS.", { on: 'device', deviceId: 'line-release' }),
      say(P, 'msg-destroyer', V, "That was their heavy unit. They'll know we're here now.", { on: 'defeat', enemyId: 'line-destroyer' }),
      say(P, 'msg-yard', F, "FREIGHT HAULER. IT CARRIED SIX SECURITY FRAMES HERE. IT IS NOT CARRYING ANYTHING NOW. SPREAD OUT. IT CAN ONLY LOOK AT ONE OF YOU.", { on: 'enter', roomId: yard.id }),
      say(P, 'msg-hauler', V, "Hauler's scrap. Line release is on the back wall.", { on: 'defeat', enemyId: 'freight-hauler' }),
    ],
    logs: [
      { id: `${P}:log-manifest`, roomId: hold.id, position: [12, 0, 0], title: 'Freight manifest AC-77-14',
        text: "Cargo: 6 × Asset Protection units (fighter), 1 × heavy (destroyer), reservoir release charges. Destination: Asterion lower works. Authority: Closure Order AC-77. Note: site AI not to be informed." },
      { id: `${P}:log-yard`, roomId: line.id, position: [8, 0, -10], title: 'Yard dispatcher, private channel',
        text: "If anyone asks, the line was never here. If the Kestrel pilots come through it, we seal the yard end and they can find their own way home." },
    ],
    survivors: [
      { id: `${P}:miner-ilse`, roomId: rail.id, position: [6, 0, 6], name: 'Ilse Varga' },
      { id: `${P}:miner-tomas`, roomId: south.id, position: [-6, 0, 6], name: 'Tomas Reyes' },
    ],
  };
  write({ formatVersion: 16, id: 'team-deep-freight', name: 'Deep Freight', rooms: k.rooms, connections: k.connections, devices: k.devices, doors: k.doors, entities: k.entities, generators: k.generators,
    playerSpawn: { roomId: dock.id, position: [0, 0, 8], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['hold-fighter-west', 'hold-fighter-east', 'line-destroyer', 'freight-hauler'],
      requiredDeviceIds: ['crane-north', 'crane-south', 'rail-west', 'rail-east', 'line-release'], exitId: 'dock-exit',
      escape: { triggerDeviceId: 'line-release', durationSeconds: 75 },
      linkedRelays: [{ ids: ['crane-north', 'crane-south'], windowSeconds: 12 }, { ids: ['rail-west', 'rail-east'], windowSeconds: 8 }] },
    combat: { pulseDamage: 10, initialPulseAmmo: 220, maxPulseAmmo: 360 }, story }, 'team-deep-freight.v16.json');
}
