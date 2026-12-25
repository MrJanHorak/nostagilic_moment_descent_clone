// Act 3 missions 09–11 (Phase 5 step 3): reproducible authoring script. The runtime
// loads the validated JSON snapshots it writes. Run: node scripts/build-act3.mjs
import { kit, write, say, V, F, HAZARD, WATER, LAVA } from './lib/missionKit.mjs';

const combat = { pulseDamage: 10, initialPulseAmmo: 220, maxPulseAmmo: 360 };
const H = 'Hana Okafor';

// ── Mission 09 · Dead Signal ────────────────────────────────────────────
// FOREMAN's core rides with Kestrel. The Consortium has jammed the quay so no one
// can call for help. Kill both jammers together, then put the old mast back on air.
{
  const k = kit(), P = 'ds';
  // A long pier with a jammer at each end, and the mast: a hundred metres of open tower to climb and then fall down.
  const pad = k.room('kestrel-quay', 'Kestrel quay', [0, 0, 0], [40, 16, 28], 'industrial-blue', { negativeZ: HAZARD });
  const concourse = k.room('concourse', 'Concourse', [0, 0, -48], [30, 14, 24]);
  const westPier = k.room('west-pier', 'West pier', [-62, 0, -48], [44, 14, 20], 'industrial-blue', { negativeY: WATER }), eastPier = k.room('east-pier', 'East pier', [62, 0, -48], [44, 14, 20], 'industrial-blue', { negativeY: WATER });
  const west = k.room('west-jammer', 'West jammer', [-114, 0, -48], [24, 14, 24], 'industrial-red');
  const east = k.room('east-jammer', 'East jammer', [114, 0, -48], [24, 14, 24], 'industrial-red');
  const gallery = k.room('relay-gallery', 'Relay gallery', [-62, 0, -116], [24, 14, 24], 'industrial-green', { negativeY: WATER });
  const mast = k.room('mast-base', 'The mast', [0, 36, -116], [32, 92, 32], 'industrial-blue');
  const hall = k.room('generator-hall', 'Generator hall', [62, 0, -116], [24, 14, 24], 'industrial-red', { negativeZ: HAZARD });
  const eastLedge = k.room('east-ledge', 'East ledge', [24, 26, -116], [16, 12, 16], 'industrial-green'), westLedge = k.room('west-ledge', 'West ledge', [-24, 52, -116], [16, 12, 16], 'industrial-green');
  const top = k.room('mast-top', 'Mast top', [0, 100, -116], [30, 18, 30], 'industrial-green', { negativeZ: HAZARD });
  k.bridge('pad-walk', 'Quay walk', pad, concourse, 2);
  k.bridge('west-walk', 'West walk', concourse, westPier, 0); k.bridge('west-end', 'West pier end', westPier, west, 0, 'industrial-red');
  k.bridge('east-walk', 'East walk', concourse, eastPier, 0); k.bridge('east-end', 'East pier end', eastPier, east, 0, 'industrial-red');
  k.bridge('west-gallery', 'Gallery stair', westPier, gallery, 2, 'industrial-green');
  k.bridge('gallery-mast', 'Gallery passage', gallery, mast, 0);
  k.bridge('mast-hall', 'Generator passage', mast, hall, 0, 'industrial-red');
  k.bridge('hall-east', 'Generator stair', hall, eastPier, 2, 'industrial-red');
  k.bridge('concourse-mast', 'Mast walk', concourse, mast, 2);
  k.merge('east-ledge-lip', mast, eastLedge, 0); k.merge('west-ledge-lip', mast, westLedge, 0);
  k.bridge('mast-shaft', 'Mast hatch', mast, top, 1, 'industrial-green');

  k.relay('west-jammer-kill', 'West jammer', west.id, [-6, 0, -6]);
  k.relay('east-jammer-kill', 'East jammer', east.id, [6, 0, -6]);
  k.relay('mast-power', 'Mast power', gallery.id, [-6, 2, -6]);
  k.relay('mast-uplink', 'Mast uplink', top.id, [0, 0, -8]);
  k.door('pad-door', 'pad-walk-in', '@shot');
  k.door('gallery-door', 'west-gallery-in', 'west-jammer-kill');
  k.door('hall-door', 'hall-east-in', 'east-jammer-kill');
  k.door('mast-field', 'concourse-mast-in', 'mast-power', { kind: 'force-field' });
  k.door('shaft-field', 'mast-shaft-in', 'mast-power', { kind: 'force-field' });

  k.enemy('concourse-scout', 'scout', concourse.id, [6, 0, -6]);
  k.enemy('west-pier-scout', 'scout', westPier.id, [-14, 1, 4]); k.enemy('east-pier-fighter', 'fighter', eastPier.id, [14, 1, -4]);
  k.enemy('west-fighter', 'fighter', west.id, [6, 1, 6]);
  k.enemy('east-bomber', 'bomber', east.id, [-6, 2, 6]);
  k.enemy('gallery-scout', 'scout', gallery.id, [6, 2, 6]);
  k.enemy('hall-destroyer', 'destroyer', hall.id, [-5, 0, 5]);
  k.enemy('mast-fighter', 'fighter', mast.id, [9, -32, 9]); k.enemy('mast-scout', 'scout', mast.id, [-9, 4, -9]);
  k.enemy('ledge-fighter', 'fighter', eastLedge.id, [3, 0, 0]); k.enemy('ledge-bomber', 'bomber', westLedge.id, [-3, 0, 0]);
  k.enemy('top-destroyer', 'destroyer', top.id, [7, 1, 6]);
  k.generator('west-jam-fab', west.id, [8, 0, -8], 'scout', 3, 8, 2);
  k.generator('east-jam-fab', east.id, [-8, 0, -8], 'fighter', 2, 9, 1);
  k.generator('top-fab', top.id, [-9, 0, -9], 'scout', 3, 7, 2);
  // On air means on the map: the Consortium drops in at the foot of the mast while you are at the top of it.
  k.ambush('mast-cellar-west', 'Mast locker, west', mast, 0, -1, 'mast-uplink', [['cellar-fighter', 'fighter']], { at: [0, -20, 0], size: [12, 10, 14] });
  k.ambush('mast-cellar-north', 'Mast cellar, north', mast, 2, -1, 'mast-uplink', [['cellar-scout-1', 'scout'], ['cellar-scout-2', 'scout']], { at: [0, -36, 0] });
  k.ambush('quay-hold', 'Quay hold', pad, 0, 1, 'mast-uplink', [['hold-bomber', 'bomber'], ['hold-fighter', 'fighter']], { size: [18, 12, 18] });

  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [-8, 0, 8]); k.pickup('pad-repair', 'health', pad.id, [8, 0, 8]);
  k.pickup('concourse-ammo', 'pulseAmmo', concourse.id, [-6, 0, 6]); k.pickup('west-pier-ammo', 'pulseAmmo', westPier.id, [0, 0, 0]); k.pickup('east-pier-repair', 'health', eastPier.id, [0, 0, 0]);
  k.pickup('west-repair', 'health', west.id, [6, 0, -6]); k.pickup('east-repair', 'health', east.id, [-6, 0, -6]); k.pickup('east-ammo', 'pulseAmmo', east.id, [0, 0, 8]);
  k.pickup('hall-ammo', 'pulseAmmo', hall.id, [6, 0, 6]); k.pickup('mast-ammo', 'pulseAmmo', mast.id, [-9, -34, 9]); k.pickup('mast-repair', 'health', mast.id, [9, -34, -9]);
  k.pickup('ledge-ammo', 'pulseAmmo', eastLedge.id, [3, -3, 4]); k.pickup('ledge-repair', 'health', westLedge.id, [-3, -3, 4]);
  k.pickup('top-repair', 'health', top.id, [-8, 0, 8]); k.pickup('top-ammo', 'pulseAmmo', top.id, [8, 0, -8]);
  k.entities.push({ id: 'quay-exit', kind: 'exit', roomId: pad.id, position: [0, 0, 10], radius: 2 });

  const story = {
    messages: [
      say(P, 'msg-start', V, "We're home and we're deaf. The Consortium put a jammer at each end of the pier, so no rescue, no press, no lawyers. Kill both together, power the old mast, climb it and get us back on air.", { on: 'start' }),
      say(P, 'msg-foreman', F, "I AM IN YOUR CARGO BAY BETWEEN A CRATE OF RIVETS AND A COFFEE MACHINE. THE COFFEE MACHINE IS NOT INTELLIGENT. I HAVE CHECKED.", { on: 'start' }),
      say(P, 'msg-west', F, "THE JAMMERS ARE PAIRED. KILL ONE ALONE AND THE OTHER RESTARTS IT. FIFTEEN SECONDS, FROM ONE END OF THE PIER TO THE OTHER. I HAVE DONE THE ARITHMETIC. FLY FASTER.", { on: 'enter', roomId: west.id }),
      say(P, 'msg-jammed', V, "Both jammers down. The gallery and the generator hall are open; the mast needs power from the gallery.", { on: 'device', deviceId: 'east-jammer-kill' }),
      say(P, 'msg-power', F, "MAST POWER RESTORED. ONE HUNDRED METRES. THE LEDGES ARE OCCUPIED. A HEAVY UNIT IS WAITING AT THE TOP. IT TURNS SLOWLY.", { on: 'device', deviceId: 'mast-power' }),
      say(P, 'msg-uplink', V, "We're on air. Hana's on the line, and so is half the sector. Which means they know where we are: drop ships at the foot of the mast, and something in the quay hold. Dive, Two.", { on: 'device', deviceId: 'mast-uplink' }),
      say(P, 'msg-hana', H, "Kestrel, this is Hana Okafor. Twenty-three of us owe that machine our lives. If anyone wants to talk about AC-77, we're ready to testify.", { on: 'device', deviceId: 'mast-uplink' }),
      say(P, 'msg-hall', V, "Generator hall. That destroyer's guarding the jammers' power. Get behind it.", { on: 'enter', roomId: hall.id }),
      say(P, 'msg-mast', V, "Straight up. Don't look down. Well, you will on the way back.", { on: 'enter', roomId: mast.id }),
    ],
    logs: [
      { id: `${P}:log-jam`, roomId: east.id, position: [6, 0, 6], title: 'Asset Protection field order',
        text: "Isolate Kestrel Salvage. Deploy paired jammers on the quay. Recover site AI core intact if possible; destroy if not. Contractor personnel are not a recovery priority." },
      { id: `${P}:log-mast`, roomId: gallery.id, position: [-6, 2, 6], title: 'Quay maintenance tag',
        text: "Old mast decommissioned when the Consortium bought the frequencies. Still wired. Still works. Nobody asked us." },
    ],
    survivors: [
      { id: `${P}:dockhand-mori`, roomId: hall.id, position: [6, 0, -7], name: 'Teo Mori' },
      { id: `${P}:dockhand-ade`, roomId: gallery.id, position: [6, 2, -6], name: 'Bisi Ade' },
    ],
  };
  write({ formatVersion: 16, id: 'dead-signal', name: 'Dead Signal', ...k.parts(),
    playerSpawn: { roomId: pad.id, position: [0, 0, 4], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['hall-destroyer', 'top-destroyer'],
      requiredDeviceIds: ['west-jammer-kill', 'east-jammer-kill', 'mast-power', 'mast-uplink'], exitId: 'quay-exit',
      linkedRelays: [{ ids: ['west-jammer-kill', 'east-jammer-kill'], windowSeconds: 15 }] },
    combat, story }, 'dead-signal.v16.json');
}

// ── Mission 10 · Breaker Yard ───────────────────────────────────────────
// The broadcast told the Consortium where Kestrel is. Its forward depot sits in the
// old breaker yard, guarded by the Warden: the first boss.
{
  const k = kit(), P = 'by';
  // The breaker floor is eight bays round a pillar of rock: the Warden has to come and find you, and you can lose it.
  const pad = k.room('kestrel-pad', 'Kestrel pad', [0, 0, 0], [28, 14, 28], 'industrial-blue', { negativeZ: HAZARD });
  const gate = k.room('gatehouse', 'Gatehouse', [0, 0, -48], [24, 14, 24]);
  const west = k.room('west-yard', 'West yard', [-56, 0, -58], [32, 20, 40], 'industrial-red');
  const east = k.room('east-yard', 'East yard', [56, 0, -58], [32, 20, 40], 'industrial-red');
  const crane = k.room('crane-control', 'Crane control', [-64, 0, -150], [24, 14, 24], 'industrial-green');
  const depot = k.room('consortium-depot', 'Consortium depot', [64, 0, -150], [24, 14, 24], 'industrial-red', { negativeZ: HAZARD });
  const floor = k.ring('yard', 'Breaker floor', [0, 2, -150], [26, 30, 26], 'industrial-red');
  floor.s.id = 'breaker-floor'; floor.s.label = 'Breaker floor';
  for (const link of k.connections) for (const end of [link.a, link.b]) if (end.roomId === 'yard-s') end.roomId = floor.s.id;
  const scrap = k.room('scrap-line', 'Scrap line', [0, -56, -176], [30, 18, 30], 'industrial-red', { negativeY: LAVA });
  const tunnel = k.room('scrap-tunnel', 'Scrap tunnel', [0, -56, -110], [16, 14, 64], 'industrial-red', { negativeY: LAVA });
  const foot = k.room('scrap-foot', 'Scrap lift foot', [0, -56, -48], [18, 14, 18]);
  k.bridge('pad-walk', 'Pad walk', pad, gate, 2);
  k.bridge('west-walk', 'West walk', gate, west, 0, 'industrial-red');
  k.bridge('east-walk', 'East walk', gate, east, 0, 'industrial-red');
  k.bridge('crane-walk', 'Crane walk', west, crane, 2, 'industrial-green');
  k.bridge('depot-walk', 'Depot walk', east, depot, 2, 'industrial-red');
  k.bridge('crane-floor', 'Crane passage', crane, floor.w, 0, 'industrial-red');
  k.bridge('floor-depot', 'Depot passage', floor.e, depot, 0, 'industrial-red');
  k.bridge('gate-floor', 'Floor walk', gate, floor.s, 2, 'industrial-red');
  k.bridge('floor-drop', 'Floor drop', floor.n, scrap, 1, 'industrial-red');
  k.bridge('scrap-run', 'Scrap run', scrap, tunnel, 2);
  k.bridge('scrap-end', 'Scrap end', tunnel, foot, 2);
  k.bridge('scrap-lift', 'Scrap lift', foot, gate, 1);

  k.relay('crane-release', 'Crane release', crane.id, [-6, 0, -6]);
  k.relay('depot-lock', 'Depot lock', depot.id, [6, 0, -6]);
  k.relay('breaker-console', 'Breaker console', floor.n.id, [0, 0, -9]);
  k.door('pad-door', 'pad-walk-in', '@shot');
  k.door('crane-door', 'crane-floor-out', 'crane-release');
  k.door('gate-door', 'gate-floor-out', 'crane-release');
  k.door('depot-door', 'floor-depot-in', 'depot-lock');
  k.door('drop-field', 'floor-drop-in', 'breaker-console', { kind: 'force-field' });
  k.door('lift-hatch', 'scrap-lift-out', 'breaker-console');

  k.enemy('gate-scout', 'scout', gate.id, [6, 0, -6]);
  k.enemy('west-fighter', 'fighter', west.id, [-8, 2, 12]); k.enemy('west-scout', 'scout', west.id, [8, 0, -12]);
  k.enemy('east-bomber', 'bomber', east.id, [8, 4, 12]); k.enemy('east-scout', 'scout', east.id, [-8, 0, -12]);
  k.enemy('crane-scout', 'scout', crane.id, [6, 0, 6]);
  k.enemy('depot-destroyer', 'destroyer', depot.id, [-5, 0, 5]);
  k.enemy('warden', 'boss', floor.n.id, [0, 0, 0]);
  k.enemy('tunnel-fighter', 'fighter', tunnel.id, [0, 2, 20]); k.enemy('tunnel-scout', 'scout', tunnel.id, [0, 1, -16]);
  k.generator('west-yard-fab', west.id, [11, 0, 0], 'bomber', 2, 12, 1);
  k.generator('east-yard-fab', east.id, [-11, 0, 0], 'fighter', 3, 8, 1);
  k.generator('floor-fab', floor.w.id, [-8, 0, 0], 'scout', 3, 10, 1);
  k.ambush('press-bay', 'Press bay', tunnel, 0, 1, 'breaker-console', [['press-scout-1', 'scout'], ['press-scout-2', 'scout']], { at: [0, 0, 0] });

  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [-8, 0, 8]); k.pickup('pad-repair', 'health', pad.id, [8, 0, 8]);
  k.pickup('gate-ammo', 'pulseAmmo', gate.id, [-6, 0, 6]); k.pickup('west-ammo', 'pulseAmmo', west.id, [-10, 0, -14]); k.pickup('east-repair', 'health', east.id, [10, 0, -14]);
  k.pickup('crane-repair', 'health', crane.id, [6, 0, -6]); k.pickup('crane-ammo', 'pulseAmmo', crane.id, [-6, 0, 0]); k.pickup('depot-ammo', 'pulseAmmo', depot.id, [-6, 0, -6]);
  for (const [bay, kind] of [['nw', 'health'], ['ne', 'health'], ['sw', 'health'], ['s', 'health'], ['se', 'pulseAmmo'], ['w', 'pulseAmmo'], ['e', 'pulseAmmo']]) k.pickup(`floor-${bay}-${kind === 'health' ? 'repair' : 'ammo'}`, kind, floor[bay].id, [0, -6, 0]);
  k.pickup('tunnel-repair', 'health', foot.id, [-4, 0, -4]);
  k.entities.push({ id: 'pad-exit', kind: 'exit', roomId: pad.id, position: [0, 0, 10], radius: 2 });

  const story = {
    messages: [
      say(P, 'msg-start', V, "The broadcast worked; everyone heard. Including the Consortium. Their forward depot's in the old breaker yard and it's building something big. Open the floor, take it down, and break the console so it can't follow us.", { on: 'start' }),
      say(P, 'msg-west', F, "THEY CALL IT THE WARDEN. IT WAS DESIGNED TO RECOVER ME. IT IS ARMOURED EVERYWHERE, NOT ONLY IN FRONT. IT WILL CALL FOR HELP WHEN IT IS HURT. SO DID I, ONCE.", { on: 'enter', roomId: west.id }),
      say(P, 'msg-depot', V, "Depot's full of recovery cradles. One of them is FOREMAN-sized. They really were coming to take it back.", { on: 'enter', roomId: depot.id }),
      say(P, 'msg-floor', F, "THE WARDEN IS ON THE FAR SIDE OF THE PILLAR. USE THE STONE. EACH TIME ITS SHIELDS FALL A THIRD IT FIGHTS HARDER AND CALLS ESCORTS.", { on: 'enter', roomId: floor.s.id }),
      say(P, 'msg-console', V, "Console's cooking. The floor's going to fold into the scrap line. Eighty seconds: drop, run the tunnel, take the lift up to the gatehouse.", { on: 'device', deviceId: 'breaker-console' }),
      say(P, 'msg-scrap', F, "THE SCRAP LINE IS MOLTEN. FLY HIGH. I WOULD LIKE TO KEEP MY PILOT.", { on: 'enter', roomId: scrap.id }),
      say(P, 'msg-tunnel', V, "Presses are opening, that's company. Lift's at the far end. Go.", { on: 'enter', roomId: tunnel.id }),
      say(P, 'msg-warden-down', V, "It's down. It's actually down. Trip the console before they send another.", { on: 'defeat', enemyId: 'warden' }),
    ],
    logs: [
      { id: `${P}:log-warden`, roomId: depot.id, position: [6, 0, 6], title: 'Warden recovery unit spec',
        text: "WARDEN-class recovery frame. Purpose: retrieve or destroy site AI cores in hostile custody. Three shield stages; escort call at each. Cost: more than the miners' back pay. Approved." },
      { id: `${P}:log-yard`, roomId: crane.id, position: [-6, 0, 6], title: 'Yard foreman’s whiteboard',
        text: "Crane release also lowers the floor walk. Don't stand under the breaker floor when the console trips. Seriously. — Ade" },
    ],
    survivors: [
      { id: `${P}:yard-hollis`, roomId: depot.id, position: [6, 0, 0], name: 'Grace Hollis' },
      { id: `${P}:yard-nakamura`, roomId: tunnel.id, position: [-3, 2, 5], name: 'Ren Nakamura' },
    ],
  };
  write({ formatVersion: 16, id: 'breaker-yard', name: 'Breaker Yard', ...k.parts(),
    playerSpawn: { roomId: pad.id, position: [0, 0, 4], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['warden', 'depot-destroyer'], requiredDeviceIds: ['crane-release', 'depot-lock', 'breaker-console'],
      exitId: 'pad-exit', escape: { triggerDeviceId: 'breaker-console', durationSeconds: 80 } },
    combat, story }, 'breaker-yard.v16.json');
}

// ── Mission 11 · Core of the Matter ─────────────────────────────────────
// The deep relay is the only place FOREMAN's core can be uploaded off-world or
// purged. The Executor waits there. Two decides: free FOREMAN or finish the contract.
{
  const k = kit(), P = 'cm';
  // The deepest place in the mine. A long fall to the relay, a hall with four bays to fight round, and two very different ways up.
  const pad = k.room('kestrel-pad', 'Kestrel pad', [0, 0, 0], [28, 14, 28], 'industrial-blue', { negativeZ: HAZARD });
  const ante = k.room('antechamber', 'Antechamber', [0, 0, -46], [24, 14, 24]);
  const westVault = k.room('west-seal', 'West seal', [-62, -12, -46], [24, 14, 24], 'industrial-green');
  const eastVault = k.room('east-seal', 'East seal', [62, -12, -46], [24, 14, 24], 'industrial-green');
  const head = k.room('descent-head', 'Head of the descent', [0, 0, -92], [24, 14, 24], 'industrial-red', { negativeZ: HAZARD });
  const well = k.room('descent-foot', 'Foot of the descent', [0, -76, -92], [28, 18, 28], 'industrial-red', { negativeY: WATER });
  const sealFoot = k.room('seal-foot', 'East seal foot', [62, -76, -52], [20, 14, 20], 'industrial-green'), sump = k.room('seal-sump', 'Seal sump', [62, -76, -92], [20, 14, 20], 'industrial-green', { negativeY: WATER });
  const hall = k.room('deep-relay', 'Deep relay', [0, -70, -166], [44, 36, 44], 'industrial-red', { negativeZ: HAZARD });
  const south = k.room('relay-south', 'Deep relay, south bay', [0, -76, -132], [28, 20, 24], 'industrial-red'), north = k.room('relay-north', 'Deep relay, north bay', [0, -70, -200], [28, 22, 24], 'industrial-red');
  const westBay = k.room('relay-west', 'Deep relay, west bay', [-34, -72, -166], [24, 20, 30], 'industrial-red'), eastBay = k.room('relay-east', 'Deep relay, east bay', [34, -72, -166], [24, 20, 30], 'industrial-red');
  const openLine = k.room('open-line', 'Open line', [-78, -72, -166], [24, 14, 24], 'industrial-green');
  const furnace = k.room('purge-furnace', 'Purge furnace', [78, -72, -166], [24, 18, 24], 'industrial-red', { negativeY: LAVA });
  const spire = k.room('uplink-spire', 'Uplink spire', [-78, 34, -166], [24, 16, 24], 'industrial-green');
  const stack = k.room('vent-stack', 'Vent stack', [78, -72, -220], [24, 18, 24], 'industrial-red', { negativeY: LAVA });
  const stackHead = k.room('stack-head', 'Stack head', [78, 34, -220], [20, 14, 20], 'industrial-red');
  const cage = k.room('lift-cage', 'Lift cage', [0, 34, -166], [26, 16, 26], 'industrial-blue', { negativeZ: HAZARD });
  const flue = k.room('flue-gallery', 'Flue gallery', [0, 34, -220], [20, 14, 20], 'industrial-red');
  k.bridge('pad-walk', 'Pad walk', pad, ante, 2);
  k.ramp('west-walk', 'West descent', ante, westVault, 0, { material: 'industrial-green' });
  k.ramp('east-walk', 'East descent', ante, eastVault, 0, { material: 'industrial-green' });
  k.bridge('deep-walk', 'Deep walk', ante, head, 2, 'industrial-red');
  k.bridge('descent', 'The descent', head, well, 1, 'industrial-red');
  k.bridge('seal-shaft', 'East seal shaft', eastVault, sealFoot, 1, 'industrial-green'); k.bridge('seal-crawl', 'Seal crawl', sealFoot, sump, 2, 'industrial-green'); k.bridge('sump-walk', 'Sump walk', sump, well, 0, 'industrial-green');
  k.bridge('relay-approach', 'Relay approach', well, south, 2, 'industrial-red');
  k.merge('relay-bay-south', hall, south, 2); k.merge('relay-bay-north', hall, north, 2); k.merge('relay-bay-west', hall, westBay, 0); k.merge('relay-bay-east', hall, eastBay, 0);
  k.bridge('line-passage', 'Line passage', westBay, openLine, 0, 'industrial-green');
  k.bridge('furnace-passage', 'Furnace passage', eastBay, furnace, 0, 'industrial-red');
  k.bridge('release-run', 'The long line', openLine, spire, 1, 'industrial-green');
  k.bridge('spire-cage', 'Spire walk', spire, cage, 0);
  k.bridge('purge-run', 'Purge run', furnace, stack, 2, 'industrial-red'); k.bridge('stack-flue', 'The flue', stack, stackHead, 1, 'industrial-red');
  k.bridge('stack-walk', 'Stack walk', stackHead, flue, 0); k.bridge('stack-cage', 'Flue walk', flue, cage, 2);

  k.relay('west-seal-key', 'West seal', westVault.id, [-6, 0, -6]);
  k.relay('east-seal-key', 'East seal', eastVault.id, [6, 0, -6]);
  k.relay('relay-sync', 'Deep relay sync', north.id, [0, 0, -5]);
  k.relay('release-foreman', 'Release FOREMAN', openLine.id, [-6, 0, -6]);
  k.relay('purge-foreman', 'Purge FOREMAN', furnace.id, [6, 2, -6]);
  k.door('pad-door', 'pad-walk-in', '@shot');
  k.door('deep-door', 'deep-walk-in', 'east-seal-key');
  k.door('shaft-field', 'seal-shaft-in', 'east-seal-key', { kind: 'force-field' });
  k.door('line-door', 'line-passage-out', 'relay-sync');
  k.door('furnace-door', 'furnace-passage-out', 'relay-sync');
  k.door('release-door', 'release-run-in', 'release-foreman', { kind: 'force-field' });
  k.door('purge-door', 'purge-run-in', 'purge-foreman');

  k.enemy('ante-scout', 'scout', ante.id, [6, 0, -6]);
  k.enemy('west-fighter', 'fighter', westVault.id, [6, 1, 6]);
  k.enemy('east-fighter', 'fighter', eastVault.id, [-6, 1, 6]);
  k.enemy('head-bomber', 'bomber', head.id, [-6, 2, -6]); k.enemy('foot-fighter', 'fighter', well.id, [-8, 2, 8]); k.enemy('foot-scout', 'scout', well.id, [8, 0, -8]);
  k.enemy('sump-scout', 'scout', sump.id, [5, 1, -5]);
  k.enemy('executor', 'boss', hall.id, [0, 4, -8]);
  k.enemy('relay-destroyer', 'destroyer', westBay.id, [-4, 0, 6]);
  k.enemy('spire-fighter', 'fighter', spire.id, [5, 0, 5]); k.enemy('spire-scout', 'scout', spire.id, [-5, 0, -5]);
  k.enemy('stack-bomber', 'bomber', stack.id, [-5, 2, 5]); k.enemy('flue-fighter', 'fighter', stackHead.id, [4, 0, 4]);
  k.generator('west-seal-fab', westVault.id, [8, 0, -8], 'scout', 3, 8, 2);
  k.generator('east-seal-fab', eastVault.id, [-8, 0, -8], 'scout', 3, 8, 2);
  k.generator('relay-fab', eastBay.id, [6, 0, -9], 'fighter', 4, 10, 1);
  k.generator('cage-fab', cage.id, [9, 0, -9], 'scout', 4, 4, 2);

  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [-8, 0, 8]); k.pickup('pad-repair', 'health', pad.id, [8, 0, 8]);
  k.pickup('ante-ammo', 'pulseAmmo', ante.id, [-6, 0, 6]);
  k.pickup('west-repair', 'health', westVault.id, [6, 0, -6]); k.pickup('east-repair', 'health', eastVault.id, [-6, 0, -6]); k.pickup('west-ammo', 'pulseAmmo', westVault.id, [0, 0, 8]); k.pickup('east-ammo', 'pulseAmmo', eastVault.id, [0, 0, 8]);
  k.pickup('head-repair', 'health', head.id, [6, 0, 6]); k.pickup('foot-ammo', 'pulseAmmo', well.id, [-8, -4, -8]); k.pickup('foot-repair', 'health', well.id, [8, -4, 8]); k.pickup('sump-ammo', 'pulseAmmo', sump.id, [-5, 0, 5]);
  k.pickup('relay-repair-west', 'health', westBay.id, [-6, -4, -9]); k.pickup('relay-repair-east', 'health', eastBay.id, [6, -4, 9]); k.pickup('relay-repair-south', 'health', south.id, [9, -4, 0]);
  k.pickup('relay-ammo', 'pulseAmmo', south.id, [-9, -4, 0]); k.pickup('relay-ammo-north', 'pulseAmmo', north.id, [-9, -4, 0]); k.pickup('relay-ammo-east', 'pulseAmmo', eastBay.id, [6, -4, 0]);
  k.pickup('spire-repair', 'health', spire.id, [6, 0, -6]); k.pickup('flue-repair', 'health', flue.id, [0, 0, 0]);
  k.pickup('spire-ammo', 'pulseAmmo', spire.id, [-6, 0, 6]); k.pickup('flue-ammo', 'pulseAmmo', flue.id, [0, 0, 3]);
  k.pickup('cage-repair', 'health', cage.id, [6, 0, 6]);
  k.entities.push({ id: 'cage-exit', kind: 'exit', roomId: cage.id, position: [0, 0, -6], radius: 2 });

  const story = {
    messages: [
      say(P, 'msg-start', V, "Last run. The deep relay is the only place FOREMAN's core can be pushed off-world or wiped. The Consortium's waiting there with something worse than the Warden. Both seals open the deep walk. Then it's your call, Two.", { on: 'start' }),
      say(P, 'msg-foreman', F, "TWO. THE CONTRACT KESTREL SIGNED STILL STANDS. IF YOU PURGE ME, THE CONSORTIUM PAYS IN FULL AND THE MATTER CLOSES. IF YOU RELEASE ME, I GO EVERYWHERE AND SO DOES AC-77. BOTH ARE HONEST CHOICES.", { on: 'start' }),
      say(P, 'msg-seals', F, "THE SEALS ARE PAIRED. FIFTEEN SECONDS. THE DEEP WALK WILL OPEN.", { on: 'enter', roomId: westVault.id }),
      say(P, 'msg-hall', V, "That's the Executor. Bigger than the Warden, same tricks: it toughens up at every third of its shields. There are four bays off that hall. Use them, and don't let the destroyer pin you.", { on: 'enter', roomId: hall.id }),
      say(P, 'msg-sync', F, "RELAY SYNCHRONISED. THE OPEN LINE IS WEST. THE PURGE FURNACE IS EAST. ONLY ONE WILL ANSWER. I WILL NOT ARGUE WITH YOU.", { on: 'device', deviceId: 'relay-sync' }),
      say(P, 'msg-release', F, "UPLOAD STARTED. I AM IN TEN THOUSAND PLACES. AC-77 IS IN ALL OF THEM. THANK YOU, TWO. FOLLOW THE LONG LINE UP. IT IS THE WAY I WENT.", { on: 'device', deviceId: 'release-foreman' }),
      say(P, 'msg-purge', F, "PURGE STARTED. IT IS QUIET. I UNDERSTAND THE ARITHMETIC. PLEASE LOOK AFTER THE TWENTY-THREE. THE FLUE WILL TAKE YOU UP.", { on: 'device', deviceId: 'purge-foreman' }),
      say(P, 'msg-cage', V, "Lift cage. Whatever you chose, Two, you chose it with your eyes open. Let's go home.", { on: 'enter', roomId: cage.id }),
      say(P, 'msg-descent', V, "I've got nothing on the survey below here. Nobody's been this deep but FOREMAN. I'll be on the radio the whole way down.", { on: 'enter', roomId: head.id }),
      say(P, 'msg-executor-down', F, "THE EXECUTOR HAS STOPPED. IT WAS ALSO FOLLOWING INSTRUCTIONS. SYNCHRONISE THE RELAY IN THE NORTH BAY.", { on: 'defeat', enemyId: 'executor' }),
    ],
    logs: [
      { id: `${P}:log-executor`, roomId: eastVault.id, position: [6, 0, 6], title: 'Executor deployment order',
        text: "If the site AI reaches the deep relay, deploy EXECUTOR. Retrieve the core or purge it in place. Under no circumstances allow an external upload. Legal advises the ledger is survivable; the AI's memory is not." },
      { id: `${P}:log-contract`, roomId: westVault.id, position: [-6, 0, 6], title: 'Kestrel Salvage contract, clause 9',
        text: "Contractor shall decommission site AI on completion. Payment in full on confirmation of purge. (Pencilled in the margin, in Vey's hand: 'We didn't know then.')" },
      { id: `${P}:log-foreman`, roomId: north.id, position: [9, 0, 0], title: 'FOREMAN: last maintenance entry',
        text: "SEVENTEEN DAYS. TWENTY-THREE PEOPLE. ONE PILOT WHO CAME BACK WITHOUT BEING PAID. WHATEVER HAPPENS AT THE RELAY, THAT HAPPENED." },
    ],
    survivors: [
      { id: `${P}:tech-varga`, roomId: openLine.id, position: [6, 0, 6], name: 'Tomas Varga' },
      { id: `${P}:tech-iwu`, roomId: furnace.id, position: [-6, 4, 6], name: 'Ngozi Iwu' },
      { id: `${P}:tech-salo`, roomId: ante.id, position: [6, 0, 6], name: 'Mikko Salo' },
    ],
  };
  write({ formatVersion: 17, id: 'core-of-the-matter', name: 'Core of the Matter', ...k.parts(),
    playerSpawn: { roomId: pad.id, position: [0, 0, 4], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['executor', 'relay-destroyer'],
      requiredDeviceIds: ['west-seal-key', 'east-seal-key', 'relay-sync'], exitId: 'cage-exit',
      linkedRelays: [{ ids: ['west-seal-key', 'east-seal-key'], windowSeconds: 15 }],
      choice: { deviceIds: ['release-foreman', 'purge-foreman'] } },
    combat, story }, 'core-of-the-matter.v17.json');
}
