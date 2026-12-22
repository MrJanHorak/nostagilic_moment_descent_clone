# Hangar ships, workshop and paint shop (Phase 8, steps 1–2)

The main menu's **HANGAR** button opens a four-tab screen (formerly upgrades only) with a turning 3D preview of the ship you're looking at.

| Tab | What it does |
| --- | --- |
| SHIPS | Buy hulls, choose the one you fly, sell them back. |
| WORKSHOP | Buy parts once and fit them into any owned ship's bays, within its reactor power. Hover or focus a part to see the change in stats and power. |
| PAINT | Name each ship and pick hull and trim colours, pattern, emblem, engine glow and canopy tint. Colours are free; some patterns and emblems cost credits and then work on every ship. You can preview paint on ships you don't own. |
| ENGINEERING | The four original upgrades. They apply to every ship. |

Everything sells back for its full price.

**Status:** steps 1 (hangar screens) and 2 (flying the ships) are done. In single-player missions you fly the ship chosen in SHIPS, with its parts and the engineering upgrades. The daily challenge and online play still fly the stock Kestrel, shown in the pilot's own Kestrel paint on their own screen only; online loadouts are step 4.

## Catalog (`src/js/core/ShipCatalog.js`)
- **Hulls:**
  - Kestrel: stock, free.
  - Ferry: sturdy utility shuttle on hover pods, 800.
  - Wasp: interceptor, 900.
  - Magpie: support ship that revives twice as fast, 1,100.
  - Mule: heavy tug with two secondary bays, 1,200.
  - Heron: gull-winged duelist with the tightest turn, 1,300.
  - Raven: flat arrowhead strike interceptor, fastest and most fragile, 1,400.
  - Lancer: two primary mounts, no secondary, 1,500.
  - Pathfinder: long survey cruiser, toughest and slowest, three utility bays and the biggest reactor, 2,200.

  The hangar lists them cheapest first. All are original designs.
  
  Each hull has shields, speed, acceleration, turn rate, a bay layout, a reactor power budget and Anarchy points. **Every hull keeps `PLAYER_RADIUS`**, because levels are validated against it.
- **Parts:**
  - primary: twin pulse, laser mount, plasma mount;
  - secondary: concussion rack, homing rack;
  - shield: regenerative, hardened;
  - utility: armour plating, extended magazine, salvage magnet, vector thrusters, field repair kit.
  
  Pulse and the standard shield are stock. Every ship keeps at least one gun and a shield generator.
- `shipStats(hull, fit, engineering)` combines the hull, its parts and the engineering upgrades. The workshop bars use it, and step 2 will use it to set up the ship in flight.
- `ANARCHY_POINT_BUDGET` (10) and `loadoutPoints()` are for Anarchy rooms (step 4).

## In flight (`Game.applyHangarShip`, step 2)
Each session start sets up the local ship from `shipStats(hull, fit, engineering)`:
- **Handling:**
  - shields become the pilot's maximum health;
  - top speed, acceleration and turn rate go to `Spaceship.hangarSpeed`, `hangarAcceleration` and `hangarTurn`;
  - turn rate applies to keyboard and controller turning; mouse aim stays direct, so the sensitivity setting is respected.
- **Firepower:** damage goes to `GameState.hangarPower`.
  - **Twin pulse:** each trigger pull fires a pair of pulse shots side by side, each at 60% strength (`TWIN_SHOT_STRENGTH`), so 1.2× damage per round of ammunition. Single player has no fire-rate limit (one shot per click), so a faster-firing gun would mean nothing.
- **Starting weapons:**
  - laser and plasma mounts and the missile racks unlock their weapon with ammunition at mission start; pickups still refill them;
  - **homing rack:** missiles steer toward the nearest live robot within 30 units in front of them.
- **Shields:**
  - **regenerative:** recharges 5 per second after 4 s without a hit (`REGEN_DELAY_MS`), never above the maximum;
  - **hardened:** halves blast and splash damage (bomber bombs, and splash in Anarchy), via `takeDamage(…, {splash: true})`.
- **Salvage magnet:** pickup reach × 2.
- **Size:** every hull has a `size` (Raven 0.85, Wasp 0.9, Heron 0.95, Kestrel and Magpie 1, Lancer and Ferry 1.05, Mule 1.15, Pathfinder 1.25).
  - It scales the model and the radius robot fire must hit (`PLAYER_HIT_RADIUS × size`), so small ships are harder to hit and big ones easier.
  - **The wall-collision radius stays `PLAYER_RADIUS` (0.5) for every ship**, because every level is validated against it; a bigger collision body could get stuck in passages built for 0.5.
  - The hangar's stat panel shows "Small target" or "Big target".
- **Model:** `Spaceship.setHull()` swaps the external-view model for the chosen hull, in its paint and at its size. The painted body stays the first child.
- **Not yet:** the Magpie's and the field repair kit's faster revives only matter in co-op, which is online, so they arrive with online loadouts in step 4.

## Save and sync
- Ships, parts and paint are stored in the existing `descended.hangar.v1` record, field `garage` (an early working name, kept so saves stay compatible): `{hulls, parts, cosmetics, active, ships: {hullId: {look, fit}}}`. Account sync, backups and the server's progress checks carry it with **no server change**.
- `cleanGarage()` repairs tampered or old saves: it drops unknown items, refits illegal setups and resets the active ship to one you own.
- **Sync merge (`ProgressSync.mergeHangar`)** compares each item against the last synced copy, so a ship sold on one computer stays sold. Credits are the last synced total, plus what each computer earned, minus the cost of everything the merged hangar added (`inventoryValue`).
  - This fixes the old offline double-spend, where buying on two computers while offline gave one item free.
  - The same item bought on both computers is charged once.
  - If the total would fall below zero, this computer's newest purchases are sold back, most expensive first.

## Models (`src/js/entities/meshBuilders/HullMeshBuilder.js`)
- `buildHull(hullId, look)` builds each hull from simple shapes, about the Kestrel's size and facing −Z. The painted body is always `children[0]`, because online play recolours it.
- Emblems are canvas decals and are left out in the headless game.

## Anarchy rule (decided Dec 8; built in step 4)
The host picks in the room setup:
- **Open hangar** (default): equal points budget, own hulls, parts and paint.
- **Stock**: identical Kestrels, each in its owner's paint.

## Tests
`tests/hangar-flight.test.mjs`: each in-flight effect in a headless game, including the daily challenge staying stock. `tests/hangar-ships.test.mjs`: catalog consistency, a model for every hull, buying and selling, fitting and power, stats, paint shop, cleaning tampered saves, and three sync cases.

## Models

`HullMeshBuilder.js` shapes each hull; `HullFittings.js` adds plating, canopy ribs, nozzles, vents, guns and lights, joined into one mesh per material. The painted body stays the first child, because online play recolours it. Looks only: the hit radius is the same for every ship.
