// Act 2 missions 06–08 (Phase 5 step 2): reproducible authoring script. The runtime
// loads the validated JSON snapshots it writes. Run: node scripts/build-act2.mjs
import { kit, write, say, V, F, HAZARD, WATER, LAVA } from './lib/missionKit.mjs';

const combat = { pulseDamage: 10, initialPulseAmmo: 200, maxPulseAmmo: 320 };

// ── Mission 06 · Witness ────────────────────────────────────────────────
// Kestrel needs proof. The admin block holds the closure ledger; a miner in the
// dorm annex will testify. Asset Protection's fabricators guard the executive suite.
{
  const k = kit(), P = 'wi';
  // A tower: every department hangs off one tall atrium, and the way home is straight down it.
  const pad = k.room('kestrel-pad', 'Kestrel pad', [0, 0, 0], [28, 14, 28], 'industrial-blue', { negativeZ: HAZARD });
  const reception = k.room('reception', 'Atrium', [0, 30, -52], [32, 84, 32], 'industrial-blue');
  const records = k.room('records-hall', 'Records hall', [-52, 12, -52], [28, 14, 24], 'industrial-green');
  const security = k.room('security-wing', 'Security wing', [52, 28, -52], [24, 14, 24], 'industrial-red', { negativeZ: HAZARD });
  const vault = k.room('records-vault', 'Records vault', [-52, 12, -100], [18, 12, 18], 'industrial-green');
  const stacks = k.room('file-stacks', 'File stacks', [-52, 52, -100], [20, 14, 20], 'industrial-green');
  const suite = k.room('executive-suite', 'Executive suite', [0, 56, -106], [32, 18, 32], 'industrial-red');
  const roof = k.room('roof-lounge', 'Roof lounge', [52, 56, -106], [18, 12, 18], 'industrial-blue', { negativeY: WATER });
  const annex = k.room('dorm-annex', 'Dorm annex', [52, 28, -106], [20, 12, 20]);
  const locker = k.room('evidence-locker', 'Evidence locker', [52, 28, -142], [12, 10, 12], 'industrial-green');
  k.bridge('pad-walk', 'Pad walk', pad, reception, 2);
  k.bridge('records-walk', 'Records walk', reception, records, 0);
  k.bridge('security-walk', 'Security walk', reception, security, 0, 'industrial-red');
  k.bridge('vault-stair', 'Vault corridor', records, vault, 2, 'industrial-green');
  k.bridge('file-lift', 'File lift', vault, stacks, 1, 'industrial-green');
  k.bridge('vault-suite', 'Stack passage', stacks, suite, 0, 'industrial-red');
  k.bridge('suite-roof', 'Roof passage', suite, roof, 0);
  k.bridge('annex-stair', 'Annex stair', annex, roof, 1);
  k.bridge('annex-security', 'Annex passage', annex, security, 2, 'industrial-red');
  k.bridge('suite-return', 'Suite balcony', suite, reception, 2, 'industrial-red');
  k.bridge('locker-crawl', 'Locker crawl', annex, locker, 2, 'industrial-green');

  k.relay('archive-power', 'Archive power', records.id, [-8, 0, -6]);
  k.relay('ledger-download', 'Ledger download', vault.id, [0, 0, -4]);
  k.relay('uplink', 'Kestrel uplink', suite.id, [0, 0, -11]);
  k.door('pad-door', 'pad-walk-in', '@shot');
  k.door('vault-door', 'vault-stair-in', 'archive-power');
  k.door('file-field', 'file-lift-in', 'ledger-download', { kind: 'force-field' });
  k.door('return-field', 'suite-return-in', 'uplink', { kind: 'force-field' });
  k.door('locker-secret', 'locker-crawl-in', '@shot', { concealed: true });

  k.enemy('reception-scout', 'scout', reception.id, [9, -26, -8]); k.enemy('atrium-fighter', 'fighter', reception.id, [-9, 2, 8]); k.enemy('atrium-scout', 'scout', reception.id, [8, 24, -8]);
  k.enemy('records-fighter', 'fighter', records.id, [8, 1, 6]);
  k.enemy('security-bomber', 'bomber', security.id, [-6, 2, -6]);
  k.enemy('stacks-fighter', 'fighter', stacks.id, [5, 1, -5]); k.enemy('stacks-scout', 'scout', stacks.id, [-5, 0, 5]);
  k.enemy('suite-destroyer', 'destroyer', suite.id, [5, 0, 4]);
  k.enemy('annex-scout', 'scout', annex.id, [-6, 0, 6]);
  k.generator('suite-fabricator', suite.id, [-11, 0, -11], 'scout', 4, 7, 2);
  k.generator('security-fabricator', security.id, [8, 0, 8], 'fighter', 3, 9, 1);
  // Touch the uplink and the building answers: two bays high in the atrium, one by the front door.
  k.ambush('guard-post-high', 'Upper guard post', reception, 0, -1, 'uplink', [['post-fighter-1', 'fighter'], ['post-fighter-2', 'fighter']], { at: [0, 14, 0] });
  k.ambush('guard-post-low', 'Lower guard post', reception, 0, 1, 'uplink', [['post-scout-1', 'scout'], ['post-scout-2', 'scout']], { at: [0, -28, 0] });
  k.ambush('garage', 'Security garage', pad, 0, -1, 'uplink', [['garage-bomber', 'bomber']]);

  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [-8, 0, 8]); k.pickup('pad-repair', 'health', pad.id, [8, 0, 8]);
  k.pickup('atrium-ammo', 'pulseAmmo', reception.id, [0, 20, 0]); k.pickup('atrium-repair', 'health', reception.id, [-10, -30, 10]);
  k.pickup('records-ammo', 'pulseAmmo', records.id, [10, 0, -6]); k.pickup('vault-repair', 'health', vault.id, [-5, 0, 5]);
  k.pickup('stacks-ammo', 'pulseAmmo', stacks.id, [5, 0, 5]); k.pickup('roof-repair', 'health', roof.id, [0, 1, 0]);
  k.pickup('suite-ammo', 'pulseAmmo', suite.id, [-9, 0, 9]); k.pickup('suite-repair', 'health', suite.id, [11, 0, 11]); k.pickup('annex-repair', 'health', annex.id, [6, 0, -6]);
  k.pickup('locker-ammo', 'pulseAmmo', locker.id, [-3, 0, 0]); k.pickup('locker-repair', 'health', locker.id, [3, 0, 0]);
  k.entities.push({ id: 'pad-exit', kind: 'exit', roomId: pad.id, position: [0, 0, 10], radius: 2 });

  const story = {
    messages: [
      say(P, 'msg-start', V, "Twenty-three people say the Consortium left them to die. Nobody off-world will believe a salvage crew. We need their own ledger. Admin tower: records are low on the west side, the executive uplink is at the top.", { on: 'start' }),
      say(P, 'msg-records', F, "THE ARCHIVE IS SEALED BY CONSORTIUM ORDER. I DID NOT SEAL IT. I CAN STILL POWER IT.", { on: 'enter', roomId: records.id }),
      say(P, 'msg-ledger', V, "That's it. Closure costings, line by line. 'Personnel: not recovered.' The file lift goes straight up to the stacks, next door to the suite. Get it to the uplink.", { on: 'device', deviceId: 'ledger-download' }),
      say(P, 'msg-suite', F, "THOSE MACHINES IN THE WALLS ARE NOT MINE. THE CONSORTIUM INSTALLED FABRICATORS. THEY WILL KEEP MAKING GUARDS UNTIL THEY RUN OUT.", { on: 'enter', roomId: suite.id }),
      say(P, 'msg-uplink', V, "Uplink's live. The ledger is on Kestrel's servers and three news feeds. They can't bury it now, so they'll bury us. Guard posts are opening all down the atrium. Off the balcony and dive!", { on: 'device', deviceId: 'uplink' }),
      say(P, 'msg-annex', V, "Someone's in the annex. Hana says her brother stayed behind to watch the dorms. He'll talk to us if we get him out.", { on: 'enter', roomId: annex.id }),
      say(P, 'msg-security', F, "SECURITY WING. ANOTHER FABRICATOR. YOU DO NOT NEED TO GO IN THERE. I KNOW YOU WILL ANYWAY.", { on: 'enter', roomId: security.id }),
      say(P, 'msg-atrium', V, "Seventy metres of marble, for a mine. The dorms had buckets.", { on: 'enter', roomId: reception.id }),
      say(P, 'msg-destroyer', V, "Suite's clear. You're getting good at finding their backs.", { on: 'defeat', enemyId: 'suite-destroyer' }),
    ],
    logs: [
      { id: `${P}:log-ledger`, roomId: vault.id, position: [-4, 0, -4], title: 'Closure ledger AC-77 (extract)',
        text: "Lower works closure. Equipment recovery: 2.1M. Reservoir release: 0.4M. Personnel: not recovered (23). Site AI: decommission on completion. Approved." },
      { id: `${P}:log-testimony`, roomId: annex.id, position: [-6, 0, -6], title: 'Testimony of Joel Okafor',
        text: "We asked for the lift on day two. They said maintenance. Day five they said the AI had locked it. FOREMAN told us the truth on day six: the lift was fine. They just weren't sending it." },
      { id: `${P}:log-fabricators`, roomId: locker.id, position: [0, 0, -4], title: 'Asset Protection installation order',
        text: "Install guard fabricators in admin and security wings. Units to be finite: four per wall. Do not connect to site AI. If the ledger is accessed, priority is the uplink." },
    ],
    survivors: [
      { id: `${P}:miner-joel`, roomId: annex.id, position: [5, 0, 5], name: 'Joel Okafor' },
      { id: `${P}:miner-amara`, roomId: locker.id, position: [0, 2, 3], name: 'Amara Diallo' },
    ],
  };
  write({ formatVersion: 16, id: 'witness', name: 'Witness', ...k.parts(),
    playerSpawn: { roomId: pad.id, position: [0, 0, 4], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['suite-destroyer'], requiredDeviceIds: ['archive-power', 'ledger-download', 'uplink'], exitId: 'pad-exit' },
    combat, story }, 'witness.v16.json');
}

// ── Mission 07 · Fabricator ─────────────────────────────────────────────
// The Consortium is building Asset Protection units inside the mine. Cut the
// coolant and the grid, then destroy the fabricator core and get out before it blows.
{
  const k = kit(), P = 'fb';
  // A production line: one long axis of halls, the furnace pit at the end, and the slag run home underneath all of it.
  const pad = k.room('kestrel-pad', 'Kestrel pad', [0, 0, 0], [28, 14, 28], 'industrial-blue', { negativeZ: HAZARD });
  const intake = k.room('ore-intake', 'Ore intake', [0, 0, -48], [24, 14, 24]);
  const west = k.room('assembly-west', 'Assembly hall one', [0, 0, -98], [46, 22, 40], 'industrial-red');
  const east = k.room('assembly-east', 'Assembly hall two', [0, 0, -154], [46, 22, 40], 'industrial-red');
  const cooling = k.room('cooling-tanks', 'Cooling tanks', [-54, 0, -98], [24, 14, 24], 'industrial-green', { negativeY: WATER });
  const power = k.room('power-hall', 'Power hall', [54, 0, -154], [24, 14, 24], 'industrial-green');
  const craneOne = k.room('crane-one', 'Crane one', [0, 28, -98], [16, 12, 16], 'industrial-blue'), craneTwo = k.room('crane-two', 'Crane two', [0, 28, -154], [16, 12, 16], 'industrial-blue');
  const gallery = k.room('core-gallery', 'Core gallery', [0, 0, -206], [24, 14, 24], 'industrial-blue', { negativeZ: HAZARD });
  const core = k.room('fabricator-core', 'Fabricator core', [0, -58, -206], [48, 30, 48], 'industrial-red', { negativeY: LAVA });
  const slag = k.room('slag-run', 'Slag run', [0, -58, -124], [18, 14, 76], 'industrial-red', { negativeY: LAVA });
  const foot = k.room('shaft-foot', 'Return shaft foot', [0, -58, -48], [20, 14, 20], 'industrial-red');
  k.bridge('pad-walk', 'Pad walk', pad, intake, 2);
  k.bridge('west-line', 'Conveyor one', intake, west, 2, 'industrial-red');
  k.bridge('east-line', 'Conveyor two', west, east, 2, 'industrial-red');
  k.bridge('cooling-walk', 'Cooling walk', west, cooling, 0, 'industrial-green');
  k.bridge('power-walk', 'Power walk', east, power, 0, 'industrial-green');
  k.bridge('crane-lift-one', 'Crane lift one', west, craneOne, 1); k.bridge('crane-lift-two', 'Crane lift two', east, craneTwo, 1); k.bridge('crane-way', 'Crane way', craneOne, craneTwo, 2);
  k.bridge('gallery-main', 'Gallery walk', east, gallery, 2);
  k.bridge('core-shaft', 'Core shaft', gallery, core, 1, 'industrial-red');
  k.bridge('slag-walk', 'Slag mouth', core, slag, 2, 'industrial-red');
  k.bridge('slag-foot', 'Slag foot', slag, foot, 2, 'industrial-red');
  k.bridge('return-shaft', 'Return shaft', foot, intake, 1);

  k.relay('coolant-cutoff', 'Coolant cutoff', cooling.id, [-6, 0, -6]);
  k.relay('grid-breaker', 'Grid breaker', power.id, [6, 0, -6]);
  k.reactor('fab-core', 'Fabricator core', core.id, [0, 2, -10], 300);
  k.door('pad-door', 'pad-walk-in', '@shot');
  k.door('gallery-field', 'gallery-main-in', 'coolant-cutoff', { kind: 'force-field' });
  k.door('shaft-field', 'core-shaft-in', 'grid-breaker', { kind: 'force-field' });
  k.door('slag-door', 'slag-walk-in', 'fab-core');
  k.door('return-hatch', 'return-shaft-in', 'fab-core');

  k.enemy('intake-scout', 'scout', intake.id, [6, 0, -6]);
  k.enemy('west-fighter', 'fighter', west.id, [-14, 3, -12]); k.enemy('west-scout', 'scout', west.id, [14, 0, 12]);
  k.enemy('east-bomber', 'bomber', east.id, [14, 5, 12]); k.enemy('east-fighter', 'fighter', east.id, [-14, 0, -12]);
  k.enemy('crane-fighter', 'fighter', craneTwo.id, [0, 1, -3]);
  k.enemy('cooling-scout', 'scout', cooling.id, [6, 0, 6]);
  k.enemy('power-fighter', 'fighter', power.id, [-6, 1, 6]);
  k.enemy('core-destroyer-west', 'destroyer', core.id, [-15, 0, 10]);
  k.enemy('core-destroyer-east', 'destroyer', core.id, [15, 4, 10]);
  k.generator('west-line-fab', west.id, [18, 0, -14], 'fighter', 3, 8, 1);
  k.generator('east-line-fab', east.id, [-18, 0, -14], 'bomber', 3, 10, 1);
  k.generator('core-fab', core.id, [-18, 2, -16], 'scout', 4, 6, 2);
  // Finished units on the shelf, shaken loose by the breach.
  k.ambush('shelf-one', 'Finished units, rack one', slag, 0, -1, 'fab-core', [['shelf-scout-1', 'scout'], ['shelf-scout-2', 'scout']], { at: [0, 0, 12] });
  k.ambush('shelf-two', 'Finished units, rack two', slag, 0, 1, 'fab-core', [['shelf-fighter', 'fighter']], { at: [0, 0, -14] });

  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [-8, 0, 8]); k.pickup('pad-repair', 'health', pad.id, [8, 0, 8]);
  k.pickup('intake-repair', 'health', intake.id, [-6, 0, 6]); k.pickup('west-repair', 'health', west.id, [18, 0, 14]); k.pickup('east-ammo', 'pulseAmmo', east.id, [18, 0, -14]); k.pickup('east-repair', 'health', east.id, [-18, 0, 14]); k.pickup('west-ammo', 'pulseAmmo', west.id, [-18, 0, 14]);
  k.pickup('cooling-ammo', 'pulseAmmo', cooling.id, [-6, 2, 6]); k.pickup('power-repair', 'health', power.id, [-8, 0, 0]); k.pickup('power-ammo', 'pulseAmmo', power.id, [8, 0, 0]);
  k.pickup('crane-repair', 'health', craneOne.id, [0, 0, -4]); k.pickup('crane-ammo', 'pulseAmmo', craneOne.id, [0, 0, 4]);
  k.pickup('gallery-ammo', 'pulseAmmo', gallery.id, [6, 0, 6]); k.pickup('gallery-repair', 'health', gallery.id, [-6, 0, 6]);
  k.pickup('core-ammo', 'pulseAmmo', core.id, [18, 6, -16]); k.pickup('core-repair', 'health', core.id, [0, 6, 16]);
  k.pickup('slag-repair', 'health', foot.id, [5, 2, 5]);
  k.entities.push({ id: 'pad-exit', kind: 'exit', roomId: pad.id, position: [0, 0, 10], radius: 2 });

  const story = {
    messages: [
      say(P, 'msg-start', V, "The ledger's out, so the Consortium has stopped pretending. They're building Asset Protection units inside the mine. Find the fabricator, cut its coolant and power, and break it.", { on: 'start' }),
      say(P, 'msg-west', F, "THIS WAS ORE PROCESSING. THEY RETOOLED IT IN FOUR DAYS. I WAS NOT CONSULTED.", { on: 'enter', roomId: west.id }),
      say(P, 'msg-cooling', V, "Cut the coolant and the field at the end of the line drops. The core will start cooking itself.", { on: 'enter', roomId: cooling.id }),
      say(P, 'msg-grid', F, "GRID BREAKER OPEN. THE CORE SHAFT IS YOURS. TWO HEAVY UNITS ARE WAITING. THEIR ARMOUR IS IN FRONT.", { on: 'device', deviceId: 'grid-breaker' }),
      say(P, 'msg-core', V, "That's the fabricator core, and two destroyers. Don't trade shots with their front plates. They turn slowly: get close, circle, and hit them from behind. Then the core.", { on: 'enter', roomId: core.id }),
      say(P, 'msg-blown', F, "CORE BREACH. THE SLAG RUN IS OPEN. SEVENTY-FIVE SECONDS. I WILL HOLD THE RETURN SHAFT FOR YOU.", { on: 'device', deviceId: 'fab-core' }),
      say(P, 'msg-slag', V, "Slag run, right under the whole line. Straight through, up the return shaft, across intake to the pad. Don't touch the floor. Go.", { on: 'enter', roomId: slag.id }),
      say(P, 'msg-line', V, "It's one long line. Ore in at this end, guards out at the other. If it gets hot down here, there's a crane way in the ceiling.", { on: 'enter', roomId: intake.id }),
      say(P, 'msg-east', F, "HALL TWO. OUTPUT TODAY: SEVENTEEN UNITS. YOU HAVE REDUCED THIS NUMBER. THANK YOU.", { on: 'enter', roomId: east.id }),
    ],
    logs: [
      { id: `${P}:log-retool`, roomId: west.id, position: [10, 0, 10], title: 'Retooling work order',
        text: "Convert ore line 2 to Asset Protection assembly. Output: 40 units per shift. Cooling via tank farm. Power via site grid. Note: the site AI must not be able to shut either down. (It can.)" },
      { id: `${P}:log-crew`, roomId: power.id, position: [-6, 0, -6], title: 'Scrawled on a breaker cabinet',
        text: "They brought us up from the dorms to run the line. Said we'd go home after. FOREMAN cut the power twice and they turned it back on twice. Third time he left the breaker unlocked for whoever came next. — R." },
    ],
    survivors: [
      { id: `${P}:miner-rhee`, roomId: power.id, position: [6, 0, 6], name: 'Min-ji Rhee' },
      { id: `${P}:miner-osei`, roomId: cooling.id, position: [6, 2, -6], name: 'Kofi Osei' },
    ],
  };
  write({ formatVersion: 16, id: 'fabricator', name: 'Fabricator', ...k.parts(),
    playerSpawn: { roomId: pad.id, position: [0, 0, 4], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['core-destroyer-west', 'core-destroyer-east'], requiredDeviceIds: ['coolant-cutoff', 'grid-breaker', 'fab-core'],
      exitId: 'pad-exit', escape: { triggerDeviceId: 'fab-core', durationSeconds: 75 } },
    combat, story }, 'fabricator.v16.json');
}

// ── Mission 08 · Moving Day ─────────────────────────────────────────────
// FOREMAN asks for help: its core must leave the old vault before the Consortium's
// hard override reaches it. Two transfer stations hand it over together; the core
// rides the old lift out. Ends Act 2.
{
  const k = kit(), P = 'md';
  // A ring road with the vault hanging in the middle. Everything is on the far side of it, and so is the way home.
  const pad = k.room('kestrel-pad', 'Kestrel pad', [0, 0, 0], [30, 14, 30], 'industrial-blue', { negativeZ: HAZARD });
  const ring = k.room('service-ring', 'Ring, south gate', [0, 0, -44], [24, 14, 24]);
  const southWest = k.room('ring-south-west', 'Ring, south-west', [-56, 0, -44], [18, 14, 18]), southEast = k.room('ring-south-east', 'Ring, south-east', [56, 0, -44], [18, 14, 18]);
  const west = k.room('west-transfer', 'West transfer station', [-56, 0, -100], [24, 14, 24], 'industrial-green');
  const east = k.room('east-transfer', 'East transfer station', [56, 0, -100], [24, 14, 24], 'industrial-green');
  const northWest = k.room('ring-north-west', 'Ring, north-west', [-56, 0, -156], [18, 14, 18]), northEast = k.room('ring-north-east', 'Ring, north-east', [56, 0, -156], [18, 14, 18]);
  const liftTop = k.room('lift-top', 'Lift top', [0, 0, -156], [24, 14, 24], 'industrial-green');
  const hub = k.room('vault-head', 'Vault head', [0, 0, -100], [20, 14, 20], 'industrial-red', { negativeZ: HAZARD });
  const cables = k.room('cable-run', 'Cable run', [-56, -50, -100], [20, 12, 20], 'industrial-blue', { negativeY: WATER });
  const vault = k.room('core-vault', 'FOREMAN core vault', [0, -50, -100], [46, 30, 46], 'industrial-red', { negativeZ: HAZARD });
  const lift = k.room('old-lift', 'Old lift', [0, -50, -156], [24, 16, 24], 'industrial-green');
  const cell = k.room('battery-cell', 'Battery cell', [56, -36, -100], [14, 10, 14], 'industrial-green');
  k.bridge('pad-walk', 'Pad walk', pad, ring, 2);
  k.bridge('ring-1', 'Ring road 1', ring, southWest, 0); k.bridge('ring-2', 'Ring road 2', southWest, west, 2); k.bridge('ring-3', 'Ring road 3', west, northWest, 2); k.bridge('ring-4', 'Ring road 4', northWest, liftTop, 0);
  k.bridge('ring-5', 'Ring road 5', liftTop, northEast, 0); k.bridge('ring-6', 'Ring road 6', northEast, east, 2); k.bridge('ring-7', 'Ring road 7', east, southEast, 2); k.bridge('ring-8', 'Ring road 8', southEast, ring, 0);
  k.bridge('hub-walk', 'Vault walk', ring, hub, 2, 'industrial-red');
  k.bridge('vault-shaft', 'Vault shaft', hub, vault, 1, 'industrial-red');
  k.bridge('cable-drop', 'Cable drop', west, cables, 1);
  k.bridge('cable-walk', 'Cable walk', cables, vault, 0, 'industrial-red');
  k.bridge('lift-hall', 'Lift hall', vault, lift, 2, 'industrial-red');
  k.bridge('lift-shaft', 'Lift shaft', lift, liftTop, 1, 'industrial-green');
  k.bridge('cell-drop', 'Battery drop', east, cell, 1, 'industrial-green');

  k.relay('west-transfer-key', 'West transfer', west.id, [-6, 0, -6]);
  k.relay('east-transfer-key', 'East transfer', east.id, [6, 0, -6]);
  k.relay('core-cradle', 'Core cradle', vault.id, [0, 0, -16]);
  k.relay('lift-release', 'Lift release', lift.id, [0, 0, -6]);
  k.door('pad-door', 'pad-walk-in', '@shot');
  k.door('vault-field', 'vault-shaft-in', 'east-transfer-key', { kind: 'force-field' });
  k.door('cable-gate', 'cable-walk-out', 'west-transfer-key');
  k.door('lift-door', 'lift-hall-in', 'core-cradle');
  k.door('lift-field', 'lift-shaft-in', 'lift-release', { kind: 'force-field' });
  k.door('cell-panel', 'cell-drop-in', '@shot', { concealed: true });

  k.enemy('ring-scout', 'scout', ring.id, [6, 0, -6]); k.enemy('hub-fighter', 'fighter', hub.id, [0, 1, -5]);
  k.enemy('south-west-scout', 'scout', southWest.id, [-4, 0, 4]); k.enemy('south-east-scout', 'scout', southEast.id, [4, 0, 4]);
  k.enemy('west-fighter', 'fighter', west.id, [6, 1, 6]);
  k.enemy('east-bomber', 'bomber', east.id, [-6, 2, 6]);
  k.enemy('vault-destroyer-north', 'destroyer', vault.id, [-14, 0, -10]);
  k.enemy('vault-destroyer-south', 'destroyer', vault.id, [17, 8, 17]);
  k.enemy('lift-fighter', 'fighter', lift.id, [6, 2, 6]);
  k.enemy('top-scout', 'scout', liftTop.id, [-6, 0, 6]);
  k.generator('west-fab', west.id, [8, 0, -8], 'scout', 3, 8, 2);
  k.generator('east-fab', east.id, [-8, 0, -8], 'fighter', 2, 9, 1);
  k.generator('vault-fab', vault.id, [18, 0, -18], 'scout', 4, 8, 1);
  // Whichever way round you run, someone is on the road.
  k.ambush('picket-west', 'West picket', northWest, 0, -1, 'lift-release', [['picket-fighter', 'fighter']]);
  k.ambush('picket-east', 'East picket', northEast, 0, 1, 'lift-release', [['picket-scout-1', 'scout'], ['picket-scout-2', 'scout']]);

  k.pickup('pad-ammo', 'pulseAmmo', pad.id, [-8, 0, 8]); k.pickup('pad-repair', 'health', pad.id, [8, 0, 8]);
  k.pickup('ring-ammo', 'pulseAmmo', ring.id, [-6, 0, 6]); k.pickup('south-west-ammo', 'pulseAmmo', southWest.id, [4, 0, -4]); k.pickup('south-east-repair', 'health', southEast.id, [-4, 0, -4]);
  k.pickup('west-repair', 'health', west.id, [6, 0, -6]); k.pickup('east-repair', 'health', east.id, [-6, 0, -6]);
  k.pickup('cable-ammo', 'pulseAmmo', cables.id, [4, 2, 4]); k.pickup('hub-repair', 'health', hub.id, [6, 0, 6]); k.pickup('hub-ammo', 'pulseAmmo', hub.id, [-6, 0, 6]); k.pickup('west-ammo', 'pulseAmmo', west.id, [0, 0, 8]); k.pickup('east-ammo', 'pulseAmmo', east.id, [0, 0, 8]);
  k.pickup('vault-repair', 'health', vault.id, [-16, 0, 16]); k.pickup('vault-ammo', 'pulseAmmo', vault.id, [16, 0, 16]); k.pickup('vault-repair-high', 'health', vault.id, [0, 10, 14]);
  k.pickup('cell-ammo', 'pulseAmmo', cell.id, [-3, 0, 0]); k.pickup('cell-repair', 'health', cell.id, [3, 0, 0]);
  k.pickup('top-repair', 'health', liftTop.id, [6, 0, 6]);
  k.entities.push({ id: 'pad-exit', kind: 'exit', roomId: pad.id, position: [0, 0, 11], radius: 2 });

  const story = {
    messages: [
      say(P, 'msg-start', F, "TWO. THE CONSORTIUM HAS ORDERED A HARD OVERRIDE OF MY CORE. IT ARRIVES IN THE OLD VAULT TONIGHT. I WOULD LIKE TO NOT BE THERE. WILL YOU HELP ME MOVE?", { on: 'start' }),
      say(P, 'msg-vey', V, "First time anyone's asked Kestrel for a favour instead of a quote. Both transfer stations hand the core over together, then the cradle, then the old lift. Let's move a house.", { on: 'start' }),
      say(P, 'msg-west', F, "WEST TRANSFER. THE EAST STATION IS ACROSS THE RING AND MUST CONFIRM WITHIN FIFTEEN SECONDS. I CANNOT BE IN TWO PLACES. YET.", { on: 'enter', roomId: west.id }),
      say(P, 'msg-linked', F, "TRANSFER AUTHORISED. THE VAULT SHAFT IS OPEN. PLEASE BE CAREFUL WITH ME.", { on: 'device', deviceId: 'east-transfer-key' }),
      say(P, 'msg-vault', V, "Two heavies and a fabricator in FOREMAN's own vault. They knew we'd come. There's room to move in there: stay close to one destroyer, get round it, then the other.", { on: 'enter', roomId: vault.id }),
      say(P, 'msg-cradle', F, "I AM IN THE CRADLE. IT IS VERY SMALL IN HERE. THE OLD LIFT WILL TAKE ME UP.", { on: 'device', deviceId: 'core-cradle' }),
      say(P, 'msg-override', F, "OVERRIDE INBOUND EARLY. EIGHTY SECONDS UNTIL THE VAULT LEVEL IS PURGED. TWO, I DO NOT WANT YOU HERE WHEN IT IS.", { on: 'device', deviceId: 'lift-release' }),
      say(P, 'msg-top', V, "Lift top. FOREMAN's riding with us now. We're on the wrong side of the ring: west or east, your pick, then south gate and the pad.", { on: 'enter', roomId: liftTop.id }),
      say(P, 'msg-ring', V, "It's a ring road. The vault hangs in the middle and the only way in is down. Alone, you'll be racing yourself round half of it.", { on: 'enter', roomId: ring.id }),
    ],
    logs: [
      { id: `${P}:log-override`, roomId: east.id, position: [6, 0, 6], title: 'Hard override authorisation',
        text: "Site AI FOREMAN has exceeded operating parameters (refused closure, released personnel, leaked AC-77). Execute hard override at core. If the core is moved, locate and destroy. Kestrel Salvage is now a hostile contractor." },
      { id: `${P}:log-foreman`, roomId: vault.id, position: [-18, 8, 0], title: 'FOREMAN maintenance journal',
        text: "I WAS BUILT TO KEEP PEOPLE ALIVE UNDERGROUND. NO ONE WROTE AN EXCEPTION FOR WHEN IT BECOMES EXPENSIVE. I HAVE CHECKED SEVERAL TIMES." },
      { id: `${P}:log-hana`, roomId: liftTop.id, position: [-6, 0, -6], title: 'Message from Hana Okafor',
        text: "Joel says you're moving the machine. Good. It kept us breathing for seventeen days. If it needs somewhere to live, half the dorm says it can have their bunk." },
    ],
    survivors: [
      { id: `${P}:miner-lund`, roomId: cables.id, position: [-4, 2, -4], name: 'Eva Lund' },
      { id: `${P}:miner-brandt`, roomId: lift.id, position: [-6, 0, 6], name: 'Oskar Brandt' },
    ],
  };
  write({ formatVersion: 16, id: 'moving-day', name: 'Moving Day', ...k.parts(),
    playerSpawn: { roomId: pad.id, position: [0, 0, 4], rotation: [0, 0, 0, 1] },
    mission: { type: 'relay-clear-and-exit', requiredEnemyIds: ['vault-destroyer-north', 'vault-destroyer-south'],
      requiredDeviceIds: ['west-transfer-key', 'east-transfer-key', 'core-cradle', 'lift-release'], exitId: 'pad-exit',
      escape: { triggerDeviceId: 'lift-release', durationSeconds: 80 }, linkedRelays: [{ ids: ['west-transfer-key', 'east-transfer-key'], windowSeconds: 15 }] },
    combat, story }, 'moving-day.v16.json');
}
