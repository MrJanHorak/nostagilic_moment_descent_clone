# VR prototype

Status: **prototype**, December 18, 2026, on branch `vr-prototype`. Not yet flown in a real headset: the desktop layout preview and automated tests pass, and the headset check below is still open.

Fly a mission seated in a VR headset through WebXR, alone or in an online room with desktop pilots. The world, simulation, missions and controls are the same game; only presentation and input change.

## How to try it

1. Serve the game over **HTTPS** or from `localhost` (WebXR needs a secure origin). `npm run dev` on the PC works for PC VR. For a standalone headset, open the deployed site in the headset's browser.
2. Start a mission, press **Esc** to pause, and click **Enter VR** (bottom right). The button only appears when the browser reports `immersive-vr` support and a mission is running or paused.
3. Put on the headset. The mission is still paused: press **Y** to fly.
4. From then on you can stay in the headset: pausing, restarting, finishing a mission and moving to the next one all happen in the VR menu. **Leave VR** in that menu, or the headset's system button, pauses the mission and brings back the desktop screens.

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
| In the VR menu | Either stick ↑ ↓ to choose · trigger or A to select · Y resumes from pause |

The ship aims where its nose points; looking around with your head does not turn the ship.

## VR menu

HTML menus can't be seen in a headset, so a panel at eye height takes over whenever the mission isn't in flight:

| When | Choices |
| --- | --- |
| Paused | Resume · Restart mission · Comfort vignette (Off / Gentle / Strong) · Leave VR |
| Mission complete | Medal, time and the first debrief lines; then Next mission (when there is one) · Fly it again · Leave VR |
| Ship lost | What did the most damage (or the meltdown); then Try again · Leave VR |

The full desktop debrief, hangar credits and leaderboard result are still on the desktop screen after you leave VR.

## Comfort

- **Vignette:** while the ship turns faster than about 0.5 rad/s, a soft dark ring closes in from the edge of view, and it opens again when the turn stops. *Gentle* by default; change it in the VR pause menu (saved with the other settings as `vrComfort`).
- **Hit cue:** the same ring pulses red when the ship is hit. It's dimmer and doesn't flash with *Visual hit cues* off in Settings.
- **No shake:** hit and bump shake are off in VR, and the headset pose overrides the reactor's camera tremor.
- **No judder:** the ship, robots, shots and offline wingmates are drawn between simulation steps.

## Mixed online rooms

VR and desktop pilots share the same rooms; nobody needs to choose a mode.

- **Fair by construction:** a VR pilot sends the same flight input as a gamepad, and the ship still aims where its nose points (not where the head looks). The server runs both kinds of pilot the same way.
- **What others see:** a VR pilot's ship has a helmet above the canopy that turns where they look, and a **VR** badge above their name tag.
- **On the wire:** VR inputs carry `vr: true` and, on every third input (20 times a second), the head's turn relative to the ship. The server cleans it (normalised, rounded, at most about 150° from straight ahead) and echoes it in snapshots as `vr`/`h`. Both fields are optional and cosmetic, so the protocol version is unchanged and older clients ignore them.
- **VR menu online:** Resume, comfort and Leave VR only. There's no restart or next mission because the server runs the match, which keeps going while you're paused (as on the desktop). If the connection drops, VR ends and the desktop shows the usual message.

## Performance on standalone headsets

On a standalone headset's browser (Meta Quest, Pico, Wolvic), a **low-power profile** turns on while presenting. Robots spawn without their accent point lights, and those already in the mine are hidden, once, while the mission is still paused. The lights come back on leaving VR. Mines, shots and pickups keep their lights.

Page address options, for headset testing:

| Option | Effect |
| --- | --- |
| `?vrstats` | Frame rate, frame time and draw calls in the corner of the cockpit panel |
| `?vrscale=0.8` | Headset render resolution, 0.5–1.5 of the default (lower is faster, blurrier) |
| `?vrlowpower=1` / `=0` | Force the low-power profile on (PC VR) or off (standalone) |

## How it works

| Part | Where | Notes |
| --- | --- | --- |
| Session, button, input, panel, reticle | `src/js/xr/VrMode.js` | Reference space `local` (seated, origin at the starting head position). Recentre with the headset's own recentre gesture |
| Controller mapping | `src/js/xr/XrControllers.js` | `xr-standard` gamepads, mapped to the same analog flight values as a standard gamepad; merged in `InputManager.updateMovement` |
| Menu | `src/js/xr/VrMenu.js` | `vrMenuContent` decides the choices from the session phase; `VrMenu` draws and navigates them |
| Vignette and hit cue | `src/js/xr/VrComfort.js` | Head-locked ring, a child of the cockpit camera, drawn over everything |
| Smooth motion | `src/js/xr/PoseSmoother.js`, `SimulationStepper.alpha` | The simulation stays at 60 Hz. The ship, robots, shots and offline wingmates are drawn between their last two steps (one step of visual delay) so 72–120 Hz headsets do not judder, then the exact poses are restored before anything reads them. Online, other ships already move smoothly from snapshots |
| Frame loop | `Game.startLoop` | `renderer.setAnimationLoop`, which the headset drives while presenting |
| World scale | `VR_WORLD_SCALE = 0.5` | One metre of head movement is half a world unit: rooms feel twice their desktop size and the cabin fits inside the ship's 0.5-unit collision radius |
| Cabin | `CockpitView.render(..., xr)` | Same lit cabin scene, drawn in a second stereo pass on top of the world, so it never clips into walls. Sized in metres (`VR_CABIN`) |
| Online VR | `Protocol.cleanHead`, `MatchRoom.snapshot`, `OnlineMatch.vrFields` | The VR flag and head pose travel with inputs and come back in snapshots |
| VR pilots seen by others | `src/js/xr/VrPilotMarker.js` | Helmet and badge on remote ships, turned toward the head pose |
| Low-power profile | `VrMode.options`, `vrOptions` | Picked from the browser, or forced from the address |
| Culling | `VrMode.cullingCamera` | Room visibility uses a 140° stand-in camera at the last head pose, so neither eye loses rooms at the edge of view |
| No shake | `GameState.takeDamage`, `InputManager.activateCollisionFeedback` | Skipped while VR is active |

In flight, a small panel under the line of sight shows the objective line and the current radio message or newest notice.

**Desktop layout preview:** `npm run dev`, then open `/?vrpreview`. It shows the VR cabin, panel, reticle and menu on the monitor at 90° field of view, with step smoothing on. Use it to check layout changes without a headset. The desktop pause menu covers the VR menu there; hide it in the browser's developer tools to see the VR one.

## Known limits (next steps)

- **Not yet tried in a headset.** First check: a 10-minute flight in Signal Breach for comfort, reticle depth, text readability, cabin height and world scale. Tune `VR_WORLD_SCALE`, `VR_CABIN` and the panel position from that.
- **Vignette strength and turn thresholds are untuned.** Check them in a headset alongside world scale.
- Mission select, hangar, map (M), mission log and the full debrief are desktop only. Starting VR still needs a paused mission.
- Online play in VR is covered by automated tests only. First headset check online: one VR and one desktop pilot in a room, confirming that the helmet follows the head and nobody feels lag that the desktop pilot doesn't.
- No snap turn and no choice of world scale yet.
- Standalone performance isn't measured yet. Use `?vrstats` on a Quest. If the low-power profile isn't enough, the next steps are mine lights (baked into vertex colours) and foveation.
- Explosions, pickups and effects still animate at 60 Hz (they move little, so judder is less visible).
