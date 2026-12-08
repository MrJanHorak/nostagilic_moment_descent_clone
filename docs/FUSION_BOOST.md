# Fusion boost (Dec 8, 2026)

Hold **B** (remappable) or the controller's **left trigger** to burn fusion fuel.

## How it works
- **Burning:** the ship thrusts forward hard, at 3× acceleration, and its speed limit rises to 1.8×. Sideways and vertical keys still steer while burning.
- **Afterwards:** when the burn stops (key released or tank empty), the extra speed bleeds off over about a second instead of stopping dead.
- **The tank** holds 100 and burns 25 per second, so a full tank lasts 4 seconds.
  - Every ship starts a mission with 25 (one second, enough to try it).
  - A respawn in co-op or Anarchy refills to 25.
- **The numbers** are all in `BOOST` (`src/js/entities/Spaceship.js`). The physics is in `Spaceship.update`, so single player, the game server and online prediction share one rule.

## Fuel sources
- **Fusion cells** (`fusionCell`, orange) add 25. A cell stays where it is if your tank is full.
  - In mission levels, **every robot that is shot down leaves a fusion cell** just above its salvage. The cell is named `fusion:<robot id>`, so online clients and the server agree on it.
  - In endless mode, fusion cells replace the old timed `speedBoost` in the random drop table. That pickup type still exists but no longer drops.
- **Reactor escape:** when a reactor goes critical, every pilot's tank is filled, and the message says to boost out.

## Gauges
- **HUD:** an orange FUSION BOOST bar under SHIELD INTEGRITY, showing the bound key and the percentage. It glows and reads BURNING while in use.
- **Cockpit:** a fusion bar and percentage on the round defence screen, under the speed readout (which turns amber while burning).
- **External view:** the engines flare while the boost burns.

## Online (protocol version 2)
- Flight input carries `boost`, and snapshots carry each pilot's fuel `f`.
- Client prediction replays from the server's fuel, so a burn is never counted twice.
- **Deploy the server and the Netlify client together.** Older clients are refused with "The server runs a different version of the game. Reload the page."
- **Bug fixed while adding this:** the headless game (which the game server runs) never connected robots to the pickup manager.
  - So in online co-op, a destroyed robot's salvage appeared in browsers but did not exist on the server, and nobody could collect it.
  - The server now spawns robot drops (salvage and fusion cells) like the browser does, and its snapshots tell browsers when they are taken.

## Controls
- Keyboard: `boost` is a hold action in the Flight group. Default B; remappable in Settings.
- Controller: LT (held past half travel) boosts. LT used to select the previous weapon; Y still cycles weapons.

## Tests
`tests/fusion-boost.test.mjs`:
- burn, drain, speed limit and bleed-off;
- an empty tank does nothing; a full burn lasts four seconds;
- cells and their cap;
- key and trigger bindings, including old saves that already use B;
- the protocol field and replaying from the server's fuel;
- robot drops in a mission (also on the server's headless game);
- the reactor escape refill.
