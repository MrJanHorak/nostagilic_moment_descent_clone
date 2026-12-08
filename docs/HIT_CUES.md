# Visual hit cues (Dec 8, 2026)

Suggested by a playtester: not everyone plays with sound, so hits need to be visible.

## Your shot hits a robot
- **Shield flash:** a wireframe shield lattice flashes around the robot for about 0.3 s, with a bright spark where the shot struck. The flash follows the robot as it moves.
  - Cyan: a normal hit.
  - Amber: off a destroyer's front armour (reduced damage, so flank it).
  - White: the killing blow.
- **Hit marker:** four ticks flash around the crosshair, with a dark outline so they read over bright impacts.
  - White: a hit.
  - Amber: off armour.
  - Red and bigger: a kill.
  - It shows only for this screen's own shots; other pilots' hits show the shield flash alone.
- **Online:** your shots are already traced on your screen, so both cues show at once; the server still decides the damage.

## You are hit
- **Screen-edge glow** in the colour of what hit you (robot laser colour, bomb orange), on the edge facing where it came from, over a faint rim all round.
  - Straight-ahead hits glow all round.
  - Hits from behind glow at the bottom edge, or on the side they came from.
  - Lava and scripted damage, which have no direction, show the rim alone.
- **Shield flash on your own ship**, in the external camera view only (the other views sit inside the ship).
- **Other pilots** (co-op, Anarchy) show the shield flash around their ships when hit. In Anarchy, your crosshair marks your hits on them.

## How it works
- `GameState.takeDamage(amount, pilot, attackerId, { splash, from, color })`. Robot shots, bombs, rams and pilots' shots pass where they came from and their colour.
- `Game.pilotHurt()` draws the shield flash and attacker marker for any pilot.
  - On the game server it also raises a `hurt` event `{id, by, f, c}` in snapshots, so every screen can show it.
  - Older clients ignore the event; the protocol stays at version 2 (from the fusion boost).
- `EffectsManager.createShieldImpact()` draws the flash from pooled meshes; the server's headless game skips it.
- `UIManager.showHitMarker()` and `UIManager.hitFlash()` are DOM overlays. The online fallback (shields dropped with no event) shows only the rim, and never replaces a directional flash for the same hit.

## Setting
**Settings → Visual hit cues** (on by default). Turning it off removes the markers and glows, for players who avoid flashing; being hit then shows only a faint red tint, as before.

## Tests
`tests/hit-cues.test.mjs`:
- the shield flash (placement, following its target, fading back into the pool, none on the server);
- markers for your own shots only (amber and kill variants);
- the source and colour reaching the flash;
- the server's `hurt` event;
- the online event handling;
- the setting.
