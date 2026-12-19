# VR prototype

Status: **prototype**, December 18, 2026, on branch `vr-prototype`. Not yet flown in a real headset: the desktop layout preview and automated tests pass, and the headset check below is still open.

Fly a single-player mission seated in a VR headset through WebXR. The world, simulation, missions and controls are the same game; only presentation and input change.

## How to try it

1. Serve the game over **HTTPS** or from `localhost` (WebXR needs a secure origin). `npm run dev` on the PC works for PC VR. For a standalone headset, open the deployed site in the headset's browser.
2. Start a mission, press **Esc** to pause, and click **Enter VR** (bottom right). The button only appears when the browser reports `immersive-vr` support and a mission is running or paused.
3. Put on the headset. The mission is still paused: press **Y** to fly.
4. Leaving VR (the headset's system button) pauses the mission and brings back the desktop pause menu.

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

The ship aims where its nose points; looking around with your head does not turn the ship. When a mission ends, any button leaves VR so the debrief can be read.

## How it works

| Part | Where | Notes |
| --- | --- | --- |
| Session, button, input, panel, reticle | `src/js/xr/VrMode.js` | Reference space `local` (seated, origin at the starting head position). Recentre with the headset's own recentre gesture |
| Controller mapping | `src/js/xr/XrControllers.js` | `xr-standard` gamepads, mapped to the same analog flight values as a standard gamepad; merged in `InputManager.updateMovement` |
| Smooth motion | `src/js/xr/PoseSmoother.js`, `SimulationStepper.alpha` | The simulation stays at 60 Hz. The ship is drawn between its last two steps (one step of visual delay) so 72–120 Hz headsets do not judder, then the exact pose is restored before anything reads it |
| Frame loop | `Game.startLoop` | `renderer.setAnimationLoop`, which the headset drives while presenting |
| World scale | `VR_WORLD_SCALE = 0.5` | One metre of head movement is half a world unit: rooms feel twice their desktop size and the cabin fits inside the ship's 0.5-unit collision radius |
| Cabin | `CockpitView.render(..., xr)` | Same lit cabin scene, drawn in a second stereo pass on top of the world, so it never clips into walls. Sized in metres (`VR_CABIN`) |
| Culling | `VrMode.cullingCamera` | Room visibility uses a 140° stand-in camera at the last head pose, so neither eye loses rooms at the edge of view |
| Comfort | `GameState.takeDamage`, `InputManager.activateCollisionFeedback` | No hit or bump shake in VR. The reactor's camera tremor is overridden by the headset pose |

HTML can't be shown in a headset. A small panel under the line of sight shows the objective line, the current radio message or newest notice, the pause state and the end of a mission.

**Desktop layout preview:** `npm run dev`, then open `/?vrpreview`. It shows the VR cabin, panel and reticle on the monitor at 90° field of view, with step smoothing on. Use it to check layout changes without a headset.

## Known limits (next steps)

- **Not yet tried in a headset.** First check: a 10-minute flight in Signal Breach for comfort, reticle depth, text readability, cabin height and world scale. Tune `VR_WORLD_SCALE`, `VR_CABIN` and the panel position from that.
- Only the player's ship is smoothed between steps; robots and shots still move at 60 Hz.
- Menus, mission select, hangar, map (M), mission log and the debrief are desktop only.
- Online play in VR is untested. Input goes through the normal path, so it should work, but other players can't see that a pilot is in VR.
- No comfort options yet: vignette while turning, snap turn, or a choice of world scale.
- Standalone headset performance is not measured. Expect to need fewer point lights, foveation tuning and a lower render scale on Quest.
- Hit and damage flashes are HTML overlays and don't show in the headset. The cockpit warning light still flashes.
