# VR prototype

Status: **prototype**, updated December 21, 2026. First flown on a Meta Quest around December 20: it worked at 75–80 frames a second, but felt queasy and had no cabin beyond the front dash. A second flight on December 21, with the full cabin, slower roll and fewer draw calls, felt much better. Auto-level, the pilot's body, and mission select, hangar and map in VR have **not been tried in a headset yet**.

Fly a mission seated in a VR headset through WebXR, alone or in an online room with desktop pilots. The world, simulation, missions and controls are the same game; only presentation and input change.

**Surfaces (December 22):** walls, floors, lava and water use the same painted textures in VR as on desktop. In the headset's cheaper drawing they added about 0.3 ms a frame on a laptop's Intel graphics at roughly one Quest eye's resolution; not yet measured on a Quest.

## How to try it

1. Serve the game over **HTTPS** or from `localhost` (WebXR needs a secure origin). `npm run dev` on the PC works for PC VR. For a standalone headset, open the deployed site in the headset's browser.
2. Choose **Enter VR** (bottom right), on the main menu or during a mission. From the main menu, your next campaign mission waits, paused, behind the mission list. A running mission pauses by itself. The title card covers the first 2.5 seconds while the graphics are prepared (trigger or A skips it; `src/js/xr/VrSplash.js`); online matches start without it. The button only appears when the browser reports `immersive-vr` support.
3. Put on the headset. The mission is still paused: press **Y** to fly.
4. From then on you can stay in the headset: pausing, restarting, choosing missions, the hangar and moving to the next mission all happen in the VR menu. **Leave VR** in that menu, or the headset's system button, pauses the mission and brings back the desktop screens.

**PC VR:** Chrome or Edge with SteamVR, Oculus/Meta Link, or Windows Mixed Reality running. **Standalone (Quest):** the built-in Meta Browser.

## Controls

| Control | Action |
| --- | --- |
| Left stick | Thrust forward/back, slide left/right |
| Left trigger · left grip | Slide up · slide down (analog) |
| Left stick click (hold) | Fusion boost |
| Right stick | Turn and pitch (uses *Settings → Controls* stick sensitivity and invert) |
| Right grip + right stick ← → | Roll |
| Right trigger | Fire |
| A · B | Activate relay · next weapon |
| X · Y | Headlights · pause / resume |
| Right stick click | 3D map on / off, to the left of the line of sight. While paused: a large one to study |
| In the VR menu | Either stick ↑ ↓ to choose (hold to run through a list) · trigger or A to select · B back a page · Y resumes from pause |

The ship aims where its nose points; looking around with your head does not turn the ship.

## VR menu

HTML menus can't be seen in a headset, so a panel at eye height takes over whenever the mission isn't in flight:

| When | Choices |
| --- | --- |
| Paused | Resume · Restart mission · Mine map · Select mission · Hangar · Level builder · Comfort · Leave VR |
| Mission complete | Medal, time and the first debrief lines; then Next mission (when there is one) · Fly it again · Select mission · Hangar · Level builder · Leave VR |
| Ship lost | What did the most damage (or the meltdown); then Try again · Select mission · Hangar · Level builder · Leave VR |
| Comfort page | Vignette (Off / Gentle / Strong) · Turning (Smooth / Snap 30°) · Roll (Slow / Normal / Off) · Auto-level (On / Off) · World size (Large / Medium / Small) |
| Select mission page | Every campaign, team (flown solo) and practice mission with its briefing, medal and best time; the daily challenge; My levels; and the difficulty |
| My levels page (from Select mission) | Campaigns you made, each at its next mission, and every level saved in this browser |
| Hangar pages | Ships (buy, choose), Workshop (buy and fit parts on the ship you fly), Upgrades. Buying takes two presses. Changes count from the next mission or restart |

For 1.2 seconds after a mission ends the menu takes no choice, so a trigger still held from the fight can't start the next mission. **Level builder** asks for a second press, then leaves VR and opens the designer page: a browser ends the VR session when the page changes, so press **Build in VR** there.

The full desktop debrief and leaderboard result are still on the desktop screen after you leave VR. So are paint, ship names and selling in the hangar, sharing levels online and the mission log.

## 3D map

The explored mine floats in the cabin as a glowing model you can lean around. It shows what the desktop's M key shows: entered rooms (yours is green), passages between them (orange when shut), force fields and their relays (purple) and reactors (red). Rooms you have not entered stay hidden.

- **In flight** (right stick click): about 35 cm wide, to the left. It turns with the ship, so ahead on the model is ahead of you, and leans towards you so a flat mine does not look like a line.
- **Paused** (right stick click, or *Mine map* in the menu): about 60 cm wide, in place of the menu. The right stick turns and tilts it, the left stick zooms in on your ship; B goes back to the menu, Y flies on. Online, the match keeps running meanwhile.

In the biggest mine (48 rooms, 7,000 triangles) the map made no measurable difference to drawing time on a desktop's integrated graphics (December 22, 2026). Not yet measured on a Quest.

## Sound

Sounds have a place in the mine: robots' shots, warnings and engines, explosions, doors and other pilots. In a headset the direction follows your head as well as the ship. See [SOUND.md](SOUND.md).

## World size

The Comfort page changes how big the mine feels; the cabin, the ship's speed and collisions stay the same. *Large* (default) makes rooms feel twice their desktop size, *Medium* about 1.4 times, *Small* the desktop size. It is saved as `vrWorldSize`. If the ship feels too small for the rooms, try Medium. In the smaller sizes, leaning far can put your eyes through a nearby wall.

## Comfort

- **Vignette:** while the ship turns faster than about 0.5 rad/s, a soft dark ring closes in from the edge of view, and it opens again when the turn stops. *Gentle* by default; change it on the VR menu's Comfort page (saved with the other settings as `vrComfort`).
- **Turning:** *Smooth* by default. *Snap 30°* turns the ship at once for each sideways push of the right stick (held over, every 0.45 s), so nothing sweeps past; pitch stays smooth and the vignette stays open. Saved as `vrTurn`. For the game it is the same as mouse look, so recorded runs and online play work with it.
- **Roll:** rolling was what felt worst on the first flight. It now runs at 35% speed in VR unless changed on the Comfort page (saved as `vrRoll`), and it counts 2.5 times as much toward the vignette. *Off* makes the right grip do nothing; the ship can still end up tilted from combined turning and pitching. The desktop is unchanged.
- **Auto-level:** after 1.5 seconds without touching any stick, trigger, grip or button, the ship rolls slowly upright (at most 20° a second). It rolls about the nose, so the aim doesn't move, and any touch stops it. *Upright* means the world's up, also in tilted rooms; with the nose within about 24° of straight up or down it does nothing. Turn it off on the Comfort page (saved as `vrAutoLevel`).
- **Hit cue:** the same ring pulses red when the ship is hit. It's dimmer and doesn't flash with *Visual hit cues* off in Settings.
- **No shake:** hit and bump shake are off in VR, and the headset pose overrides the reactor's camera tremor.
- **No judder:** the ship, robots, shots, offline wingmates, explosions, shield flashes and health bars are drawn between simulation steps. The desktop game now does the same, for monitors faster than 60 Hz; mouse look is still shown at once.

## Level building in VR

Choose **Build levels in VR** on the main menu (next to **Enter VR**), or open the level designer (`/editor.html`), in the headset's browser or on a PC with a headset connected. Pick a starter world, then press the large **Build in VR** button under the 3D view. Both buttons are shown only where VR is available. You start at the player start, in the mine at full size, with real robot models.

**To add a hallway:** point at a wall. It lights up and its name appears. Pull the trigger, choose **Hallway** (its outline shows through the wall) and pull the trigger again. The doorway is cut for you. Fly in and do the same on its far wall to go on.

| Control | Action |
| --- | --- |
| Right trigger on a wall, floor or ceiling | Menu: hallway, room, cavern, ramps and bends (shafts on a floor or ceiling), a hallway straight to the room it faces, its doorway, **Paint it** for its pattern, and **Put up a billboard** |
| Right trigger on a doorway's frame or a door | Menu: open, shoot to open, opens with a relay, force field, hidden door, wall it up |
| Right trigger on an item (hold) | Carry it; let go to place it |
| Right stick ↑ ↓ while carrying | Push away, pull closer |
| A | On an item: delete it, or change it. Elsewhere: place a robot or item where the ray ends |
| B · X | Undo · redo (B while carrying: put it back) |
| Left stick (hold in: faster) | Fly where you look, through walls |
| Left trigger · left grip | Up · down |
| Right stick ← → | Turn in 30° steps |
| Y | Menu: change the room you are in (size, shape, delete), undo, redo, save to My Levels, save and fly it, world size, start from another world, leave VR |

**Save and fly it** saves the mine and opens the main menu, which ends the VR session; the VR button there then reads *Fly “your mine” in VR* and starts it. The mine must be free of problems first.

Items can be carried into another room. They keep to the half-unit grid and stop at the walls; one that does not fit turns red and goes back when you let go. Robots, pickups, relays, reactors, data logs, miners, the player start and the exit can be moved. Wall colours, exact opening sizes, robot generators and texts are still edited on the page.

Every change is an ordinary designer edit (`EditorDocument`), with the same rules, undo steps and draft saving, so you can carry on at the desk. Drafts and My Levels are kept per browser: to build on a mine from another device, use Export JSON and Import JSON.

`src/js/editor/VrBuilder.js` draws it; `src/js/editor/QuickBuild.js` decides what fits where, for the headset and the page's build bar alike. Building rooms and doors in VR (December 24) has been tried only with the stand-in headset below, **not yet in a real one**. During development, `/editor.html?vrpreview` exposes `window.vrBuilder`, which runs without a headset if given a stand-in session.

## Testing without a headset

`tests/helpers/fake-headset.mjs` is a stand-in headset with two controllers, drawn through a projection layer as on the Quest. `tests/browser/vr-session.spec.js` uses it on the production build: main menu to a flown mission, the menus after a lost ship and a finished mission, and building in the designer. `window.headset.yaw` and `pitch` turn the head. Test VR changes there too: the first version of the VR menus worked in development but went black in production, because the minifier broke one line. `npm run build` now also runs `scripts/check-bundle.mjs`, which fails on names that nothing defines.

## Mixed online rooms

VR and desktop pilots share the same rooms; nobody needs to choose a mode.

- **Fair by construction:** a VR pilot sends the same flight input as a gamepad, and the ship still aims where its nose points (not where the head looks). The server runs both kinds of pilot the same way.
- **What others see:** a VR pilot's ship has a helmet above the canopy that turns where they look, and a **VR** badge above their name tag.
- **On the wire:** VR inputs carry `vr: true` and, on every third input (20 times a second), the head's turn relative to the ship. The server cleans it (normalised, rounded, at most about 150° from straight ahead) and echoes it in snapshots as `vr`/`h`. Both fields are optional and cosmetic, so the protocol version is unchanged and older clients ignore them.
- **VR menu online:** Resume, Comfort and Leave VR only. There's no restart, mission select or hangar because the server runs the match, which keeps going while you're paused (as on the desktop). If the connection drops, VR ends and the desktop shows the usual message.

## Performance on standalone headsets

On a standalone headset's browser (Meta Quest, Pico, Wolvic), a **low-power profile** turns on while presenting, and everything is put back on leaving VR (`src/js/xr/VrLowPower.js`):

- Each room's fixed walls and fixtures are drawn as one mesh per surface pattern, with a simple diffuse material instead of the bump-mapped, physically based one. Doors, force fields, lava, water and devices are untouched, and so is collision. Levels without rooms (training, endless) are not merged.
- Robots, pickups, miners and logs in rooms that can't be seen are skipped.
- One headlight at double strength replaces the pair, and robots lose their accent lights.
- The cabin uses simple materials, and its instruments redraw 4 times a second instead of 10.

Resolution and refresh rate are left to the headset. three.js already asks for the strongest foveation.

The cabin's own parts are merged per material everywhere, on the desktop too.

Measured on a desktop at the start of Signal Breach, one view, both passes: **270 draw calls before, 117 after**. A headset draws this once per eye. This says nothing certain about the frame rate on a Quest, which still needs measuring there.

Page address options, for headset testing:

| Option | Effect |
| --- | --- |
| `?vrstats` | Frame rate, frame time, script time and draw calls in the corner of the cockpit panel. Script time close to the frame time means the processor is the limit; much lower means the graphics are |
| `?vrscale=0.8` | Headset render resolution, 0.5–1.5 of the default (lower is faster, blurrier) |
| `?vrlowpower=1` / `=0` | Force the low-power profile on (PC VR) or off (standalone) |

## How it works

| Part | Where | Notes |
| --- | --- | --- |
| Session, button, input, panel, reticle | `src/js/xr/VrMode.js` | Reference space `local` (seated, origin at the starting head position). Recentre with the headset's own recentre gesture |
| Controller mapping | `src/js/xr/XrControllers.js` | `xr-standard` gamepads, mapped to the same analog flight values as a standard gamepad; merged in `InputManager.updateMovement` |
| Menu | `src/js/xr/VrMenu.js` | `vrMenuContent` decides the choices from the session phase; `VrMenu` draws and navigates them |
| Menu pages | `src/js/xr/VrPages.js` | Mission select and hangar, on the same `Hangar`, progress and settings objects as the desktop screens |
| Map | `src/js/xr/VrMap.js` | One mesh and one shader; edges keep their thickness in metres at every zoom. Checked 4 times a second, rebuilt only when something new is known |
| Vignette and hit cue | `src/js/xr/VrComfort.js` | Head-locked ring, a child of the cockpit camera, drawn over everything |
| Auto-level | `src/js/xr/VrAutoLevel.js` | Asks for roll through the ordinary flight input, so the server and run recordings need nothing new |
| Smooth motion | `src/js/xr/PoseSmoother.js`, `SimulationStepper.alpha` | The simulation stays at 60 Hz. The ship, robots, shots and offline wingmates are drawn between their last two steps (one step of visual delay) so 72–120 Hz headsets do not judder, then the exact poses are restored before anything reads them. Online, other ships already move smoothly from snapshots |
| Frame loop | `Game.startLoop` | `renderer.setAnimationLoop`, which the headset drives while presenting |
| World scale | `VR_WORLD_SCALES` in `VrMode.js` | At the default, one metre of head movement is half a world unit: rooms feel twice their desktop size and the cabin fits inside the ship's 0.5-unit collision radius |
| Cabin | `CockpitView.render(..., xr)` | Same lit cabin scene, drawn in a second stereo pass on top of the world, so it never clips into walls. Sized in metres (`VR_CABIN`). The sides, floor, canopy frame, seat, rear bulkhead and the seated pilot (`cabinSurround` in `CockpitInterior.js`) show only in VR |
| Online VR | `Protocol.cleanHead`, `MatchRoom.snapshot`, `OnlineMatch.vrFields` | The VR flag and head pose travel with inputs and come back in snapshots |
| VR pilots seen by others | `src/js/xr/VrPilotMarker.js` | Helmet and badge on remote ships, turned toward the head pose |
| Low-power profile | `src/js/xr/VrLowPower.js`, `utils/mergeStaticMeshes.js`, `vrOptions` | Picked from the browser, or forced from the address |
| Culling | `VrMode.cullingCamera` | Room visibility uses a 140° stand-in camera at the last head pose, so neither eye loses rooms at the edge of view |
| No shake | `GameState.takeDamage`, `InputManager.activateCollisionFeedback` | Skipped while VR is active |

In flight, a small panel under the line of sight shows the objective line and the current radio message or newest notice.

**Desktop layout preview:** `npm run dev`, then open `/?vrpreview`. It shows the VR cabin, panel, reticle and menu on the monitor at 90° field of view, with step smoothing on. Use it to check layout changes without a headset. The desktop pause menu covers the VR menu there; hide it in the browser's developer tools to see the VR one. Add `&vrlowpower=1` to see the standalone look.

## Known limits (next steps)

- **Next headset check:** open the game with `?vrstats` on the Quest and note the frame rate and script time, in Signal Breach and in a bigger mine. The pilot named rolling as the worst part of the first flight; compare short flights with roll on *Slow* and *Off*, and the *Strong* vignette. Stop as soon as it feels bad. Then check world size, reticle depth and text readability.
- **Vignette strength and turn thresholds are untuned.** Check them in a headset alongside world scale.
- The mission log, paint shop and online lobby are desktop only.
- Online play in VR is covered by automated tests only. First headset check online: one VR and one desktop pilot in a room, confirming that the helmet follows the head and nobody feels lag that the desktop pilot doesn't.
- If the low-power profile isn't enough on a Quest: with high script time, look at the 60 Hz simulation and hidden HUD work; otherwise lower `?vrscale`, then bake the mine lights into the vertex colours.
- Pickups, doors and robots' moving parts still animate at 60 Hz (they move little, so judder is less visible).
